const { test } = require("node:test"),
  a = require("node:assert/strict"),
  https = require("node:https"),
  fs = require("node:fs"),
  os = require("node:os"),
  path = require("node:path");
const { SapSession } = require("../out/session");
const fsx = require("../out/filestore");
const {
  diagnose,
  fidelity,
  parseDiscovery,
  scrub,
  listingFields,
} = require("../out/diagnostics");
const { hash } = require("../out/build");

const BIN = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x00, 0xff, 0x0d, 0x0a, 0x80]);
const remote = {
  "Component.js": Buffer.from("sap.ui.define([],function(){});\n"),
  "manifest.json": Buffer.from('{\r\n"a":1\r\n}'),
  "img/logo.png": BIN,
  "controller/Main.controller.js": Buffer.from("remote edit"),
  "Component-preload.js": Buffer.from("preload"),
  ["__proto__"]: Buffer.from("odd name"),
};
const local = new Map([
  ["Component.js", remote["Component.js"]],
  ["manifest.json", Buffer.from('{\n"a":1\n}')],
  ["img/logo.png", BIN],
  ["controller/Main.controller.js", Buffer.from("local edit")],
  ["view/New.view.xml", Buffer.from("<View/>")],
]);
const entry = (title, term) =>
  `<atom:entry><atom:title>${title}</atom:title><atom:category term="${term}"/></atom:entry>`;
function feed(dir) {
  const kids = new Map();
  for (const f of Object.keys(remote)) {
    const parts = f.split("/");
    for (let i = 1; i <= parts.length; i++) {
      const p = parts.slice(0, i).join("/"),
        parent = parts.slice(0, i - 1).join("/");
      if (parent === dir) kids.set(p, i === parts.length ? "file" : "folder");
    }
  }
  return (
    '<atom:feed xmlns:atom="http://www.w3.org/2005/Atom">' +
    [...kids].map(([p, t]) => entry("ZAPP/" + p, t)).join("") +
    "</atom:feed>"
  );
}
const DISCOVERY = `<app:service xmlns:app="http://www.w3.org/2007/app" xmlns:atom="http://www.w3.org/2005/Atom" xmlns:adtcomp="http://www.sap.com/adt/compatibility">
<app:workspace><atom:title>Filestore</atom:title>
<app:collection href="/sap/bc/adt/filestore/ui5-bsp/objects"><atom:title>UI5 BSP</atom:title>
<atom:category term="filestore-ui5-bsp" scheme="http://www.sap.com/adt/categories/filestore"/>
<app:accept>application/octet-stream</app:accept>
<adtcomp:templateLinks><adtcomp:templateLink rel="x" template="/sap/bc/adt/filestore/ui5-bsp/objects/{name}/content"/></adtcomp:templateLinks>
</app:collection>
<app:collection href="/sap/bc/adt/cts/transports"><atom:title>Transports</atom:title><atom:category term="transports"/></app:collection>
<app:collection href="/sap/bc/adt/oo/classes"><atom:title>Classes</atom:title><atom:category term="classes"/></app:collection>
</app:workspace></app:service>`;

async function server(t) {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "fdm-fs-")),
    ca = path.join(d, "cert"),
    key = path.join(d, "key");
  t.after(() => fs.rmSync(d, { recursive: true, force: true }));
  require("node:child_process").execFileSync(
    "openssl",
    [
      "req",
      "-x509",
      "-newkey",
      "rsa:2048",
      "-nodes",
      "-keyout",
      key,
      "-out",
      ca,
      "-days",
      "1",
      "-subj",
      "/CN=localhost",
      "-addext",
      "subjectAltName=IP:127.0.0.1",
    ],
    { stdio: "ignore" },
  );
  const seen = [];
  const s = https.createServer(
    { cert: fs.readFileSync(ca), key: fs.readFileSync(key) },
    (q, r) => {
      seen.push(q.method + " " + q.url);
      const u = new URL(q.url, "https://x");
      if (u.pathname === "/sap/bc/adt/discovery") return r.end(DISCOVERY);
      if (u.pathname.endsWith("$metadata"))
        return r.end(
          '<edmx:Edmx><EntitySet Name="Repositories"/><FunctionImport Name="Calc"/></edmx:Edmx>',
        );
      const m =
        /^\/sap\/bc\/adt\/filestore\/ui5-bsp\/objects\/([^/]+)\/content$/.exec(
          u.pathname,
        );
      if (!m) return r.writeHead(404).end();
      const full = decodeURIComponent(m[1]);
      if (full === "ZLOGIN")
        return r.end(
          "<atom:feed>" + entry("ZLOGIN/a.js", "file") + "</atom:feed>",
        );
      if (full === "ZLOGIN/a.js")
        return r
          .writeHead(200, { "content-type": "text/html" })
          .end("<html>logon</html>");
      if (full === "ZHOSTILE")
        return r.end(
          "<atom:feed>" + entry("ZOTHER/x.js", "file") + "</atom:feed>",
        );
      if (full !== "ZAPP" && !full.startsWith("ZAPP/"))
        return r.writeHead(404).end();
      const rel = full.slice(5);
      if (Object.hasOwn(remote, rel))
        return r
          .writeHead(200, {
            "content-type": "application/octet-stream",
            etag: '"1"',
          })
          .end(remote[rel]);
      r.end(feed(rel));
    },
  );
  await new Promise((resolve) => s.listen(0, "127.0.0.1", resolve));
  t.after(() => {
    s.closeAllConnections();
    s.close();
  });
  const pass = require("node:crypto").randomUUID();
  const profile = {
    url: "https://127.0.0.1:" + s.address().port,
    user: "dev",
    ca,
    client: "100",
    timeout: 3000,
  };
  return { session: new SapSession(profile, pass), seen, pass, profile };
}

test("content URLs encode the full path once and reject traversal", () => {
  a.equal(
    fsx.contentUrl("ZAPP", "controller/Main.controller.js"),
    "/sap/bc/adt/filestore/ui5-bsp/objects/ZAPP%2Fcontroller%2FMain.controller.js/content",
  );
  a.equal(
    fsx.contentUrl("ZAPP"),
    "/sap/bc/adt/filestore/ui5-bsp/objects/ZAPP/content",
  );
  a.throws(() => fsx.contentUrl("ZAPP", "../x"));
  a.throws(() => fsx.bspName("zapp"));
  a.throws(() => fsx.bspName("ZAPP/../X"));
  a.equal(fsx.bspName("/NS/ZAPP"), "/NS/ZAPP");
});
test("listing parser rejects foreign and unsafe titles", () => {
  a.throws(() =>
    fsx.parseListing("<feed>" + entry("ZOTHER/a", "file") + "</feed>", "ZAPP"),
  );
  a.throws(() =>
    fsx.parseListing("<feed>" + entry("ZAPP/../a", "file") + "</feed>", "ZAPP"),
  );
  a.throws(() => fsx.parseListing("<html/>", "ZAPP"));
  a.deepEqual(
    fsx.parseListing(
      "<feed>" + entry("ZAPP/a&amp;b.js", "file") + "</feed>",
      "ZAPP",
    ),
    [{ path: "a&b.js", type: "file" }],
  );
  // A decoded character reference passes the same guards as a written one.
  for (const title of [
    "ZAPP/..&#x2F;a",
    "ZAPP&#47;..&#47;a",
    "ZAPP/a&#x202E;b",
  ])
    a.throws(
      () =>
        fsx.parseListing("<feed>" + entry(title, "file") + "</feed>", "ZAPP"),
      title,
    );
  a.deepEqual(
    fsx.parseListing(
      "<feed>" + entry("ZAPP/caf&#xE9;.js", "file") + "</feed>",
      "ZAPP",
    ),
    [{ path: "café.js", type: "file" }],
  );
});
test("fidelity classes", () => {
  const x = Buffer.from("a\nb");
  a.equal(fidelity(x, x), "identical");
  a.equal(fidelity(x, Buffer.from("a\r\nb")), "line-endings");
  a.equal(
    fidelity(x, Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), x])),
    "bom",
  );
  a.equal(fidelity(x, Buffer.from("z")), "different");
  a.equal(fidelity(x, undefined), "remote-missing");
});
test("discovery parser keeps href, term, accept and templates", () => {
  const c = parseDiscovery(DISCOVERY);
  a.equal(c.length, 3);
  a.equal(c[0].term, "filestore-ui5-bsp");
  a.deepEqual(c[0].accept, ["application/octet-stream"]);
  a.match(c[0].templates[0], /\{name\}\/content$/);
});
test("loopback inventory: recursive listing, raw binary bytes, absence and hostile feed", async (t) => {
  const { session, seen } = await server(t);
  const inv = await fsx.inventory(session, "ZAPP", true);
  a.equal(inv.exists, true);
  a.deepEqual(Object.keys(inv.index).sort(), Object.keys(remote).sort());
  a.equal(inv.index["img/logo.png"], hash(BIN));
  a.equal(inv.sizes["img/logo.png"], BIN.length);
  a.equal(inv.beyond, 0);
  a.deepEqual(inv.folders, ["controller", "img"]);
  a.ok(seen.some((x) => x.includes("objects/ZAPP%2Fcontroller/content")));
  a.equal(inv.dir, "", "the application at the root");
  a.deepEqual(inv.outside, []);
  a.deepEqual(await fsx.inventory(session, "ZNONE", true), {
    exists: false,
    index: {},
    sizes: {},
    folders: [],
    dir: "",
    outside: [],
    beyond: 0,
  });
  await a.rejects(fsx.inventory(session, "ZNONE", false), /not advertised/);
  await a.rejects(
    fsx.inventory(session, "ZHOSTILE", true),
    /Unexpected document/,
  );
  await a.rejects(fsx.inventory(session, "ZLOGIN", true), {
    message:
      "This system asks for a browser sign-in (SSO). Only user name and password sign-in is supported at the moment.",
  });
  a.ok(seen.every((x) => x.startsWith("GET ")));
});
test("diagnostic report: collections, entity sets, fidelity tally and no secrets", async (t) => {
  const { session, seen, pass, profile } = await server(t);
  const r = await diagnose(session, { bsp: "ZAPP", local });
  a.equal(r.discovery.total, 3);
  a.deepEqual(
    r.discovery.relevant.map((c) => c.term),
    ["filestore-ui5-bsp", "transports"],
  );
  a.deepEqual(r.repositoryService.entitySets, ["Repositories"]);
  a.equal(r.bsp.fileCount, 6);
  a.deepEqual(r.bsp.fidelity, {
    identical: 2,
    "line-endings": 1,
    different: 1,
    "local-missing": 2,
    "remote-missing": 1,
  });
  a.equal(r.bsp.sampleHeaders.etag, true);
  const text = JSON.stringify(r);
  for (const secret of [
    pass,
    profile.url,
    "127.0.0.1",
    "remote edit",
    "local edit",
  ])
    a.ok(!text.includes(secret), secret);
  a.ok(seen.every((x) => x.startsWith("GET ")));
  const missing = await diagnose(session, { bsp: "ZNONE" });
  a.equal(missing.bsp.exists, false);
});

test("index keeps a __proto__ file and hostile listings are rejected", () => {
  const feedOf = (...e) => "<feed>" + e.join("") + "</feed>";
  a.throws(() => fsx.parseListing("<feed>" + entry("ZAPP/a", "file"), "ZAPP"));
  a.throws(() =>
    fsx.parseListing(
      feedOf(entry("ZAPP/a", "file"), '<link rel="next" href="x"/>'),
      "ZAPP",
    ),
  );
  a.throws(() =>
    fsx.parseListing('<!DOCTYPE x [<!ENTITY y "z">]><feed/>', "ZAPP"),
  );
  const start = Date.now();
  a.throws(() => fsx.parseListing("<entry ".repeat(400000), "ZAPP"));
  a.throws(() => parseDiscovery("<collection " + "a".repeat(1000000) + ">"));
  a.throws(() =>
    fsx.parseListing("<feed><entry " + "x".repeat(8000) + "=", "ZAPP"),
  );
  a.ok(Date.now() - start < 2000, "linear parsing");
});
test("scrub removes host strings and truncates", () => {
  const r = scrub(
    { href: "https://sap.example:44300/sap/bc/adt/x", t: ["y".repeat(1000)] },
    ["https://sap.example:44300", "sap.example:44300", "sap.example"],
  );
  a.equal(r.href, "<redacted>/sap/bc/adt/x");
  a.ok(r.t[0].length < 400);
  // Any letter case, and percent-encoded as in a URL.
  const s = scrub(
    {
      a: "user DevUser at HTTPS://SAP.EXAMPLE:44300",
      b: "?u=dev%40user&v=dev%40USER",
      c: "a.b*c is a.b*c, not axb*c",
    },
    ["devuser", "dev@user", "https://sap.example:44300", "a.b*c"],
  );
  a.equal(s.a, "user <redacted> at <redacted>");
  a.equal(s.b, "?u=<redacted>&v=<redacted>");
  a.equal(s.c, "<redacted> is <redacted>, not axb*c");
});
test("write guard: only POST/PUT under the filestore, conditional PUT needs a real ETag", async () => {
  const s = new SapSession(
    { url: "https://127.0.0.1:1", user: "u", client: "100", timeout: 1000 },
    "p",
  );
  await a.rejects(
    s.write("DELETE", fsx.contentUrl("ZAPP", "a.js"), Buffer.from("x")),
    /Write blocked/,
  );
  await a.rejects(
    s.write("POST", "/sap/bc/adt/cts/transports", Buffer.from("x")),
    /Write blocked/,
  );
  await a.rejects(
    s.write(
      "PUT",
      "/sap/opu/odata/UI5/ABAP_REPOSITORY_SRV/Repositories('ZAPP')",
      Buffer.from("x"),
    ),
    /Write blocked/,
  );
  await a.rejects(
    s.write(
      "PUT",
      fsx.contentUrl("ZAPP", "a.js"),
      Buffer.from("x"),
      "bad\nvalue",
    ),
    /Write blocked/,
  );
  const calls = [];
  const w = {
    write: async (...x) => (
      calls.push(x),
      { status: 201, headers: {}, body: Buffer.alloc(0) }
    ),
  };
  await a.rejects(
    fsx.updateFile(w, "ZAPP", "a.js", Buffer.from("x"), { pkg: "$TMP" }, "*"),
    /ETag/,
  );
  await a.rejects(
    fsx.updateFile(w, "ZAPP", "a.js", Buffer.from("x"), { pkg: "$TMP" }),
    /ETag/,
  );
  await a.rejects(
    fsx.createFile(w, "ZAPP", "a.js", Buffer.alloc(0), { pkg: "$TMP" }),
    /Empty/,
  );
  await fsx.createFile(w, "ZAPP", "c/a.js", Buffer.from("x"), {
    pkg: "$TMP",
    request: "DEVK900001",
  });
  await fsx.updateFile(
    w,
    "ZAPP",
    "c/a.js",
    Buffer.from("y"),
    { pkg: "$TMP" },
    'W/"abc"',
  );
  a.equal(calls[0][0], "POST");
  a.match(
    calls[0][1],
    /objects\/ZAPP%2Fc\/content\?type=file&isBinary=false&name=a\.js&devclass=%24TMP&charset=UTF-8&corrNr=DEVK900001$/,
  );
  a.equal(calls[1][0], "PUT");
  a.match(
    calls[1][1],
    /objects\/ZAPP%2Fc%2Fa\.js\/content\?isBinary=false&charset=UTF-8$/,
  );
  a.equal(calls[1][3], 'W/"abc"');
  a.equal(calls.length, 2);
});

test("stored mode from the ETag: timestamp = text, GUID = binary", () => {
  a.equal(fsx.storedAsBinary("20261215093131"), false);
  a.equal(fsx.storedAsBinary("0200002497011FE1BE86BC5935BEB34F"), true);
  a.equal(fsx.storedAsBinary('W/"abc"'), undefined);
});
test("loopback inventory: a cancel stops between two reads, nothing is returned", async (t) => {
  const { Cancelled } = require("../out/build");
  const { session, seen } = await server(t);
  const all = async () => {
    seen.length = 0;
    await fsx.inventory(session, "ZAPP", true);
    return seen.length;
  };
  const total = await all();
  for (const after of [0, 1, total - 1]) {
    seen.length = 0;
    // One read at a time: the server has seen exactly the reads started.
    // Parallel reads are cancelled in parallel.test.cjs.
    await a.rejects(
      fsx.inventory(session, "ZAPP", true, () => seen.length >= after, 1),
      Cancelled,
    );
    a.equal(seen.length, after);
  }
  a.ok(seen.every((x) => x.startsWith("GET ")));
  // Not cancelled: the complete snapshot, as before.
  a.equal(
    Object.keys((await fsx.inventory(session, "ZAPP", true, () => false)).index)
      .length,
    Object.keys(remote).length,
  );
});

test("the message of a refused write is one bounded plain line", () => {
  const { adtMessage } = require("../out/filestore");
  const body = (text) => ({
    status: 500,
    headers: {},
    body: Buffer.from(
      '<exc:exception xmlns:exc="x"><message lang="EN">' +
        text +
        "</message></exc:exception>",
    ),
  });
  a.equal(adtMessage(body("Object is locked")), "HTTP 500 Object is locked");
  const hostile = adtMessage(
    body(
      "line one\r\nResult: Verified\n[Sign in](command:x)‮​\u0007 " +
        "x".repeat(1000),
    ),
  );
  a.match(
    hostile,
    /^HTTP 500 line one Result: Verified Sign in\(command:x\) x+$/,
  );
  a.equal(hostile.length, 209);
  a.ok(!/[\x00-\x1f\x7f-\x9f[\]‮​]/.test(hostile));
  a.equal(adtMessage(body("")), "HTTP 500");
  a.equal(
    adtMessage({ status: 403, headers: {}, body: Buffer.from("<<<") }),
    "HTTP 403",
  );
});

test("appFolder: webapp/ or WebContent/ only when SAP holds the application there alone, else the BSP's root", () => {
  const f = fsx.appFolder;
  a.equal(f(["manifest.json", "Component.js"]), "");
  a.equal(f(["webapp/manifest.json", "package.json", "ui5.yaml"]), "webapp/");
  a.equal(
    f(["WebContent/manifest.json", "WebContent/Component.js"]),
    "WebContent/",
  );
  // More than one copy: the root, for an import; a deployment refuses.
  a.equal(f(["manifest.json", "webapp/manifest.json"]), "");
  a.equal(f(["webapp/manifest.json", "WebContent/manifest.json"]), "");
  a.equal(f(["webapp/Component.js"]), "", "no manifest: the root");
  a.equal(f([]), "");
  const two = (files) => () => fsx.twoCopies("ZAPP", files);
  a.throws(
    two(["Component.js", "manifest.json", "WebContent/manifest.json"]),
    /BSP application ZAPP holds the application more than once, with a manifest.json in its root and WebContent\/\. /,
  );
  a.throws(
    two(["webapp/manifest.json", "WebContent/manifest.json"]),
    /in webapp\/ and WebContent\//,
  );
  two(["WebContent/manifest.json", "ui5.yaml"])();
  two(["manifest.json", "webapp/x.js"])();
});

test("diagnostics: listing field names are local names, of the first entry only, without values", async () => {
  a.deepEqual(
    listingFields(
      '<atom:feed xmlns:atom="x"><atom:entry><atom:link href="SECRETVALUE" rel="b" type="c"/><atom:title>HIDDENTEXT</atom:title><atom:updated>u</atom:updated></atom:entry><atom:entry><atom:extra/></atom:entry></atom:feed>',
    ),
    ["entry", "href", "link", "rel", "title", "type", "updated"],
  );
  a.deepEqual(listingFields("<feed/>"), []);
  a.deepEqual(listingFields('<feed><entry a="1"/><extra/></feed>'), [
    "a",
    "entry",
  ]);
});
test("diagnostics: listing fields and how SAP stores each file, still read-only (mock)", async () => {
  const tags = {
    "a.js": "20261215000001",
    "b.png": "0123456789ABCDEF0123456789ABCDEF",
    "c.txt": '"other"',
    "d.txt": undefined,
  };
  const s = {
    get: async () => "<service/>",
    read: async (p) => {
      const n = /objects\/ZAPP%2F([^/]+)\/content/.exec(p)?.[1];
      if (n)
        return {
          status: 200,
          headers: tags[n] === undefined ? {} : { etag: tags[n] },
          body: Buffer.from("x"),
        };
      return {
        status: 200,
        headers: {},
        body: Buffer.from(
          "<feed>" +
            Object.keys(tags)
              .map(
                (x) =>
                  `<entry etag="SECRETVALUE"><title>ZAPP/${x}</title><category term="file"/><updated>HIDDENTEXT</updated></entry>`,
              )
              .join("") +
            "</feed>",
        ),
      };
    },
  };
  const { bsp } = await diagnose(s, { bsp: "ZAPP" });
  a.deepEqual(bsp.listingFields, [
    "category",
    "entry",
    "etag",
    "term",
    "title",
    "updated",
  ]);
  a.deepEqual(Object.fromEntries(bsp.files.map((f) => [f.path, f.storage])), {
    "a.js": "text",
    "b.png": "binary",
    "c.txt": "unknown",
    "d.txt": "unknown",
  });
  a.doesNotMatch(JSON.stringify(bsp), /SECRETVALUE|HIDDENTEXT/);
});
