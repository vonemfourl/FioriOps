const { test } = require("node:test"),
  a = require("node:assert/strict"),
  https = require("node:https"),
  fs = require("node:fs"),
  os = require("node:os"),
  path = require("node:path");
const { SapSession, message, MAX_BYTES } = require("../out/session");
const { digest, hash, preload } = require("../out/build");
const { Simulator, NO_SIM_BODY, deploy, plan } = require("../out/core");
const d = require("../out/diff");

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x00, 0xff, 0x0d, 0x0a, 0x80]);

test("URI parts round-trip, also for namespaced BSPs and odd file names", () => {
  for (const ref of [
    { conn: "5f0c", bsp: "ZAPP", ts: 1765800000000, name: "Component.js" },
    { conn: "5f0c", bsp: "/NS/APP", ts: 1, name: "view/My View.view.xml" },
    { conn: d.SIMULATION, bsp: "ZSIM", ts: 0, name: "i18n/i18n_de.properties" },
  ]) {
    const u = d.uri(ref);
    a.ok(u.path.endsWith("/" + ref.name), "file path stays last");
    a.equal(u.path.split("/").length, 3 + ref.name.split("/").length);
    a.deepEqual(d.parse(u), ref);
  }
  a.equal(
    d.uri({ conn: "c", bsp: "/NS/APP", ts: 7, name: "a.js" }).path,
    "/c/%2FNS%2FAPP/a.js",
  );
});
test("URI parsing rejects unsafe paths and malformed input", () => {
  for (const u of [
    { path: "/c/ZAPP/../secret", query: "ts=1" },
    { path: "/c/ZAPP/a//b.js", query: "ts=1" },
    { path: "/c/ZAPP", query: "ts=1" },
    { path: "c/ZAPP/a.js", query: "ts=1" },
    { path: "/c/ZAPP/a.js", query: "" },
    { path: "/c/ZAPP/a.js", query: "ts=1&x=2" },
    { path: "/c/ZAPP/a.js", query: "ts=-1" },
    { path: "//ZAPP/a.js", query: "ts=1" },
  ])
    a.throws(() => d.parse(u), /Unsafe file path|Invalid comparison/);
  a.throws(
    () => d.uri({ conn: "c", bsp: "Z", ts: 1, name: "../x" }),
    /Unsafe file path/,
  );
});

test("a file that differs only in LF/CRLF compares as equal text", () => {
  const local = Buffer.from("a\nb\nc\n"),
    sap = Buffer.from("a\r\nb\r\nc\r\n");
  const c = d.compare("view/A.view.xml", local, sap, digest(sap));
  a.equal(c.kind, "text");
  a.equal(c.sap, c.local);
});
test("CRLF on SAP with one edited line leaves exactly that line different", () => {
  const local = Buffer.from("one\ntwo\nthree\n"),
    sap = Buffer.from("one\r\nTWO on SAP\r\nthree\r\n");
  const c = d.compare("a.js", local, sap, digest(sap));
  a.equal(c.kind, "text");
  const l = c.local.split("\n"),
    s = c.sap.split("\n");
  a.equal(s.length, l.length);
  a.deepEqual(
    s.flatMap((x, i) => (x === l[i] ? [] : [i])),
    [1],
  );
  a.ok(!c.sap.includes("\r"));
});
test("the SAP text follows a local file that uses CRLF", () => {
  const local = Buffer.from("a\r\nb\r\n"),
    sap = Buffer.from("a\nb\n");
  const c = d.compare("a.js", local, sap, digest(sap));
  a.equal(c.sap, "a\r\nb\r\n");
  a.equal(c.sap, c.local);
});
test("a byte order mark is not shown as a difference", () => {
  const bom = Buffer.from("\uFEFFvar a;\n"),
    plain = Buffer.from("var a;\r\n");
  a.deepEqual(d.compare("bom.js", bom, plain, digest(plain)), {
    kind: "text",
    sap: "var a;\n",
    local: "var a;\n",
  });
  a.equal(d.compare("bom.js", plain, bom, digest(bom)).sap, "var a;\r\n");
});
test("one-sided files get an empty document on the missing side", () => {
  const added = d.compare("new.js", Buffer.from("x\n"), undefined, undefined);
  a.deepEqual(added, { kind: "text", sap: "", local: "x\n" });
  const sap = Buffer.from("kept\r\n");
  a.deepEqual(d.compare("old.js", undefined, sap, digest(sap)), {
    kind: "text",
    sap: "kept\n",
    local: "",
  });
});
test("a preview that no longer matches SAP is reported as stale", () => {
  const then = Buffer.from("then\n"),
    now = Buffer.from("now\n"),
    local = Buffer.from("mine\n");
  a.equal(d.compare("a.js", local, now, digest(then)).kind, "stale");
  // Deleted on SAP after the preview, or created there after it.
  a.equal(d.compare("a.js", local, undefined, digest(then)).kind, "stale");
  a.equal(d.compare("a.js", local, now, undefined).kind, "stale");
  // Line endings alone are not a change.
  a.equal(
    d.compare("a.js", local, Buffer.from("then\r\n"), digest(then)).kind,
    "text",
  );
  a.match(
    d.STALE,
    /^SAP changed again since this preview\. Run Preview again\.$/,
  );
});
test("binary files never become a text comparison", () => {
  const other = Buffer.concat([PNG, Buffer.from([1])]);
  const c = d.compare("img/logo.png", PNG, other, digest(other));
  a.equal(c.kind, "binary");
  a.ok(c.summary.includes(PNG.length + " bytes"));
  a.ok(c.summary.replaceAll(" ", "").includes(hash(PNG)));
  a.ok(c.summary.replaceAll(" ", "").includes(hash(other)));
  a.match(c.summary, /Different\./);
  a.match(
    d.compare("img/logo.png", PNG, PNG, digest(PNG)).summary,
    /Identical\./,
  );
  // By name alone, by content alone, and when only one side is binary.
  const text = Buffer.from("text\n");
  a.equal(d.compare("font.woff2", text, text, digest(text)).kind, "binary");
  a.equal(d.compare("data.js", PNG, undefined, undefined).kind, "binary");
  a.equal(d.compare("data.js", text, PNG, digest(PNG)).kind, "binary");
  a.equal(d.compare("data.js", undefined, PNG, digest(PNG)).kind, "binary");
  a.match(
    d.compare("data.js", undefined, PNG, digest(PNG)).summary,
    /Local: no file/,
  );
});

test("row commands act only on files of the current preview", () => {
  const pv = {
    id: "p1",
    root: "/w/app",
    source: "webapp",
    index: { "a.js": "h", "kept.js": "h", [preload]: "h" },
    files: new Map([
      ["a.js", Buffer.from("x")],
      ["new.js", Buffer.from("x")],
      [preload, Buffer.from("x")],
    ]),
  };
  const row = (file, root = "/w/app") =>
    d.rowFile(pv, { preview: "p1", root, file });
  a.deepEqual(row("a.js"), { name: "a.js", onDisk: true });
  a.deepEqual(row("new.js"), { name: "new.js", onDisk: true });
  a.deepEqual(row("kept.js"), { name: "kept.js", onDisk: false });
  a.deepEqual(row(preload), { name: preload, onDisk: false });
  a.deepEqual(
    d.rowFile(
      { ...pv, source: "dist" },
      { preview: "p1", root: "/w/app", file: "a.js" },
    ),
    {
      name: "a.js",
      onDisk: false,
    },
  );
  // Never a row: other names, traversal, inherited keys, other roots, no preview.
  for (const file of [
    "never.js",
    "../../etc/passwd",
    "a.js/../../x",
    "__proto__",
    "constructor",
    "toString",
    "",
    undefined,
    7,
  ])
    a.equal(row(file), undefined, String(file));
  a.equal(row("a.js", "/w/other"), undefined);
  a.equal(d.rowFile(pv, { preview: "p1", file: "a.js" }), undefined);
  a.equal(
    d.rowFile(undefined, { preview: "p1", root: "/w/app", file: "a.js" }),
    undefined,
  );
  a.equal(d.rowFile(pv, undefined), undefined);
  a.equal(d.rowFile(pv, "a.js"), undefined);
});
test("the cache tells an empty document from a missing one", () => {
  const c = new d.Cache(),
    ref = { conn: "c1", bsp: "ZAPP", ts: 1, name: "a.js" };
  a.equal(c.get(d.SAP, ref), undefined);
  c.set(d.SAP, ref, "");
  a.equal(c.get(d.SAP, ref), "");
  a.equal(c.get(d.LOCAL, ref), undefined);
  a.equal(c.get(d.SAP, { ...ref, ts: 2 }), undefined, "new preview, new key");
});
test("the cache is bounded and evicts the least recently used document", () => {
  const c = new d.Cache(10),
    ref = (name) => ({ conn: "c1", bsp: "ZAPP", ts: 1, name });
  c.set(d.SAP, ref("a"), "aaaa");
  c.set(d.SAP, ref("b"), "bbbb");
  a.equal(c.get(d.SAP, ref("a")), "aaaa");
  c.set(d.SAP, ref("c"), "cccc");
  a.equal(c.get(d.SAP, ref("b")), undefined);
  a.equal(c.get(d.SAP, ref("a")), "aaaa");
  a.equal(c.get(d.SAP, ref("c")), "cccc");
  a.equal(c.bytes, 8);
  c.set(d.SAP, ref("a"), "é");
  a.equal(c.bytes, 6, "replacing counts UTF-8 bytes once");
  a.throws(
    () => c.set(d.SAP, ref("big"), "x".repeat(11)),
    /Response too large/,
  );
  a.equal(c.get(d.SAP, ref("big")), undefined);
  a.equal(new d.Cache().bytes, 0);
  new d.Cache().set(d.SAP, ref("a"), "x".repeat(1024));
  a.throws(
    () => new d.Cache().set(d.SAP, ref("a"), "x".repeat(MAX_BYTES + 1)),
    /Response too large/,
  );
});
test("the cache is cleared per connection and per preview", () => {
  const c = new d.Cache(),
    ref = (conn, ts) => ({ conn, bsp: "ZAPP", ts, name: "a.js" });
  c.set(d.SAP, ref("c1", 1), "one");
  c.set(d.LOCAL, ref("c1", 1), "one local");
  c.set(d.SAP, ref("c1", 2), "two");
  c.set(d.SAP, ref("c2", 1), "other");
  c.clear("c1", 1);
  a.equal(c.get(d.SAP, ref("c1", 1)), undefined);
  a.equal(c.get(d.LOCAL, ref("c1", 1)), undefined);
  a.equal(c.get(d.SAP, ref("c1", 2)), "two");
  c.clear("c1");
  a.equal(c.get(d.SAP, ref("c1", 2)), undefined);
  a.equal(c.get(d.SAP, ref("c2", 1)), "other");
  a.equal(c.bytes, 5);
  c.clear();
  a.equal(c.bytes, 0);
});

async function server(t, handler) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "fdm-diff-")),
    ca = path.join(dir, "cert"),
    key = path.join(dir, "key");
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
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
      const m = /\/objects\/([^/]+)\/content$/.exec(
        new URL(q.url, "https://x").pathname,
      );
      handler(m ? decodeURIComponent(m[1]) : "", r);
    },
  );
  await new Promise((resolve) => s.listen(0, "127.0.0.1", resolve));
  t.after(() => s.close());
  const session = new SapSession(
    {
      id: "p",
      name: "Mock",
      url: "https://127.0.0.1:" + s.address().port,
      client: "100",
      sid: "",
      user: "demo",
      timeout: 2000,
      ca,
    },
    "pw",
  );
  return { session, seen };
}
test("reading the SAP side: content, absence and failures (loopback mock)", async (t) => {
  const { session, seen } = await server(t, (full, r) => {
    if (full === "/NS/APP/view/Main.view.xml")
      return r.end("<View>\r\n</View>\r\n");
    if (full === "ZAPP/expired.js") return r.writeHead(401).end();
    if (full === "ZAPP/forbidden.js") return r.writeHead(403).end();
    if (full === "ZAPP/broken.js") return r.writeHead(500).end("dump");
    if (full === "ZAPP/login.js")
      return r
        .writeHead(200, { "content-type": "text/html; charset=utf-8" })
        .end("<html>Logon</html>");
    if (full === "ZAPP/index.html")
      return r.writeHead(200, { "content-type": "text/html" }).end("<html/>");
    if (full === "ZAPP/huge.js") {
      r.writeHead(200);
      const chunk = Buffer.alloc(1024 * 1024, 0x61);
      for (let i = 0; i <= 16; i++) r.write(chunk);
      return r.end();
    }
    if (full === "ZAPP/cut.js") return r.destroy();
    r.writeHead(404).end();
  });
  a.equal(
    (await d.remote(session, "/NS/APP", "view/Main.view.xml")).toString(),
    "<View>\r\n</View>\r\n",
  );
  a.equal(await d.remote(session, "ZAPP", "missing.js"), undefined);
  a.equal(
    (await d.remote(session, "ZAPP", "index.html")).toString(),
    "<html/>",
  );
  // Never an empty SAP side: every failure rejects with an allowlisted text.
  const fails = async (name, text) => {
    const e = await d.remote(session, "ZAPP", name).then(
      () => undefined,
      (x) => x,
    );
    a.ok(e instanceof Error, name + " must reject");
    a.equal(message(e), text);
  };
  await fails("forbidden.js", "Missing authorization");
  await fails("broken.js", "Unexpected HTTP 500");
  await fails(
    "login.js",
    "This system asks for a browser sign-in (SSO). Only user name and password sign-in is supported at the moment.",
  );
  await fails("huge.js", "Response too large");
  await fails("cut.js", "Check SAP host and connectivity");
  await a.rejects(d.remote(session, "ZAPP", "../x"), /Unsafe file path/);
  // Last: after a refused password the session sends nothing more (SA-15).
  await fails("expired.js", "Authentication failed or expired");
  const sent = seen.length;
  await fails("index.html", "Authentication failed or expired");
  a.equal(seen.length, sent);
  a.ok(
    seen.every((x) => x.startsWith("GET ")),
    "reads only",
  );
});

const target = {
  system: "SIM",
  client: "000",
  user: "me",
  pkg: "$TMP",
  request: "",
  bsp: "ZTEST",
};
test("the simulator keeps what it received, across a save and reload", async () => {
  const files = new Map([
    ["a.js", Buffer.from("one\ntwo\n")],
    ["img/logo.png", PNG],
    [preload, Buffer.from("preload")],
  ]);
  const sim = new Simulator("$TMP", "Test", []);
  const j = { completed: [], failed: [], uncertain: [], result: "Running" };
  await deploy(
    sim,
    target,
    files,
    plan(files, "b", await sim.inventory(), undefined, true),
    j,
    async () => {},
  );
  // What the extension stores in workspace state, and reads back later.
  const saved = JSON.parse(
    JSON.stringify({ index: await sim.inventory(), bodies: sim.bodies }),
  );
  const again = new Simulator("", "", [], saved.index, false, saved.bodies);
  for (const [n, b] of files) {
    a.deepEqual(again.body(n), b);
    a.equal(digest(again.body(n)), saved.index[n]);
  }
  a.equal(again.body("never.js"), undefined);
  // Local edit, then compare with the simulated SAP copy.
  const c = d.compare(
    "a.js",
    Buffer.from("one\r\nTWO\r\n"),
    again.body("a.js"),
    saved.index["a.js"],
  );
  a.deepEqual(c, {
    kind: "text",
    sap: "one\r\ntwo\r\n",
    local: "one\r\nTWO\r\n",
  });
});
test("simulated content that was not kept is an error, not an empty file", async () => {
  // A workspace from before content was stored: digests only.
  const old = new Simulator("", "", [], { "a.js": digest(Buffer.from("x")) });
  a.throws(() => old.body("a.js"), { message: NO_SIM_BODY });
  // Content that no longer matches the index.
  const wrong = new Simulator(
    "",
    "",
    [],
    { "a.js": digest(Buffer.from("x")) },
    false,
    { "a.js": Buffer.from("y").toString("base64") },
  );
  a.throws(() => wrong.body("a.js"), { message: NO_SIM_BODY });
  // Over the cap: the digest is recorded, the content is not.
  const small = new Simulator("$TMP", "Test", [], {}, false, {}, 8);
  await small.put("a.js", Buffer.from("abc"), undefined);
  await small.put("b.js", Buffer.from("defg"), undefined);
  a.deepEqual(small.body("a.js"), Buffer.from("abc"));
  a.equal((await small.inventory())["b.js"], digest(Buffer.from("defg")));
  a.throws(() => small.body("b.js"), { message: NO_SIM_BODY });
  // An update replaces the kept content, or drops it when it no longer fits.
  await small.put("a.js", Buffer.from("xyz"), digest(Buffer.from("abc")));
  a.deepEqual(small.body("a.js"), Buffer.from("xyz"));
  await small.put("a.js", Buffer.alloc(9, 0x61), digest(Buffer.from("xyz")));
  a.throws(() => small.body("a.js"), { message: NO_SIM_BODY });
  a.deepEqual(small.bodies, {});
});
