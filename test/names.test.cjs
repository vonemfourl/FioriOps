const { test } = require("node:test"),
  a = require("node:assert/strict"),
  fs = require("node:fs"),
  https = require("node:https"),
  os = require("node:os"),
  path = require("node:path");
const names = require("../out/names");
const { importBsp, localSafe } = require("../out/importer");
const pull = require("../out/pull");
const { parseListing, readFile } = require("../out/filestore");
const { SapSession } = require("../out/session");
const { snapshot, stage, digest, preload } = require("../out/build");
const { plan } = require("../out/core");

const BIDI = "view/Main\u202Etxt.sj";
const ZERO_WIDTH = "a\u200B.js";
const REFUSED = [
  ".git/config",
  ".git/HEAD",
  ".npmrc",
  ".eslintrc.js",
  ".vscode/tasks.json",
  "view/.hidden/x.js",
  ".GIT/config",
  "node_modules/x/index.js",
  "lib/node_modules/x.js",
  "Node_Modules/x/index.js",
  "package.json",
  "sub/package.json",
  "Package.JSON",
  "ui5.yaml",
  "sub/ui5.yaml",
  "sub/ui5-local.yaml",
  "sub/ui5-deploy.yml",
  "webapp/manifest.json",
  "sub/webapp/manifest.json",
  "sub/WebApp/Manifest.json",
  "eslint.config.js",
  "test/prettier.config.cjs",
  "vite.config.ts",
  ".Ui5RepositoryIgnore",
];
const ALLOWED = [
  "manifest.json",
  "Component.js",
  "Component-dbg.js",
  "Component-preload.js",
  "Component-preload.js.map",
  "controller/Main.controller.js",
  "test/integration/opaTests.qunit.js",
  "localService/metadata.xml",
  "localService/mockserver.js",
  "sub/manifest.json",
  "webapp/Component.js",
  "model/config.js",
  "model/app.config.json",
  "i18n/i18n_de.properties",
  "a..b.js",
  "ui5.js",
  "my.package.json",
  "index.html",
];

test("the rule for remote names: configuration and code for local tools", () => {
  for (const n of REFUSED) a.equal(names.toolName(n), true, n);
  for (const n of ALLOWED) a.equal(names.toolName(n), false, n);
  a.throws(
    () => names.refuseToolNames(["a.js", ".git/config", "b/package.json"]),
    /^Error: Unsafe remote file names: 2 of 3 .*for example \.git\/config, b\/package\.json\. Nothing was written\.$/,
  );
  names.refuseToolNames(ALLOWED);
  // Only the exact settings files of SAP's tooling, at the top, are skipped.
  for (const n of [
    ".Ui5RepositoryIgnore",
    ".Ui5RepositoryTextFiles",
    ".Ui5RepositoryBinaryFiles",
    ".Ui5RepositoryUploadParameters",
  ])
    a.equal(names.housekeeping(n), true, n);
  for (const n of [
    "sub/.Ui5RepositoryIgnore",
    ".Ui5RepositoryIgnore/x",
    ".Ui5Repository",
    ".Ui5RepositoryIgnore.js",
    ".ui5repositoryignore",
    ".git",
  ])
    a.equal(names.housekeeping(n), false, n);
});

test("names with format characters are refused in every listing and never shown raw", () => {
  const feed = (n) =>
    `<feed><entry><title>ZAPP/${n}</title><category term="file"/></entry></feed>`;
  a.deepEqual(parseListing(feed("a.js"), "ZAPP"), [
    { path: "a.js", type: "file" },
  ]);
  for (const n of [
    BIDI,
    ZERO_WIDTH,
    "a\u200F.js",
    "a\u2066b.js",
    "a\uFEFF.js",
    "a\u00AD.js",
    "a\u2028.js",
    "a\u2029.js",
  ]) {
    a.throws(() => parseListing(feed(n), "ZAPP"), /^Error: Unsafe remote/, n);
    a.throws(
      () => localSafe(n),
      (e) =>
        /^Unsafe remote file name: /.test(e.message) &&
        /^[\x20-\x7e]+$/.test(e.message),
      n,
    );
  }
  a.equal(names.printable("a\u202Eb[x](y)"), "a\\u{202e}b\\u{5b}x\\u{5d}(y)");
  a.equal(names.printable("x".repeat(200)).length, 120);
  // Text for a notification: one line, no link, no hidden characters.
  a.equal(
    names.plain("ZPKG. [Sign in](command:x)\r\nnext\u202E line\u0085", 300),
    "ZPKG. Sign in(command:x) next line",
  );
});

test("a manifest inside another application's webapp/ is not listed as an application", () => {
  a.deepEqual(
    names.outermost(
      [
        "/w/app",
        "/w/app/webapp",
        "/w/app/webapp/zapp",
        "/w/app/webapp/a/b",
        "/w/app2",
        "/w/app/sub",
        "/w/appx",
      ],
      "/",
    ),
    ["/w/app", "/w/app2", "/w/app/sub", "/w/appx"],
  );
  a.deepEqual(
    names.outermost(["C:\\w\\app", "C:\\w\\app\\webapp\\evil"], "\\"),
    ["C:\\w\\app"],
  );
  // Without an outer application nothing is hidden.
  a.deepEqual(names.outermost(["/w/x/webapp/zapp"], "/"), ["/w/x/webapp/zapp"]);
});

/** Loopback HTTPS filestore of one BSP: listings and files, GET only. */
async function server(t, files) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "fdm-names-tls-")),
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
  const folders = new Set();
  for (const f of Object.keys(files)) {
    const parts = f.split("/");
    for (let i = 1; i < parts.length; i++)
      folders.add(parts.slice(0, i).join("/"));
  }
  const seen = [];
  const s = https.createServer(
    { cert: fs.readFileSync(ca), key: fs.readFileSync(key) },
    (q, r) => {
      if (q.method !== "GET") return r.writeHead(500).end();
      const m = /\/objects\/([^/]+)\/content$/.exec(
        new URL(q.url, "https://x").pathname,
      );
      const full = m ? decodeURIComponent(m[1]) : "";
      const rel = full === "ZAPP" ? "" : full.slice(5);
      if (m && (rel === "" || folders.has(rel))) {
        seen.push("list " + rel);
        const kids = [...folders]
          .map((p) => [p, "folder"])
          .concat(Object.keys(files).map((p) => [p, "file"]))
          .filter(([p]) => p.slice(0, Math.max(0, p.lastIndexOf("/"))) === rel);
        return r.end(
          "<feed>" +
            kids
              .map(
                ([p, k]) =>
                  `<entry><title>ZAPP/${p}</title><category term="${k}"/></entry>`,
              )
              .join("") +
            "</feed>",
        );
      }
      seen.push("file " + rel);
      return Object.hasOwn(files, rel)
        ? r.end(files[rel])
        : r.writeHead(404).end();
    },
  );
  await new Promise((resolve) => s.listen(0, "127.0.0.1", resolve));
  t.after(() => {
    s.closeAllConnections();
    s.close();
  });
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
const APP = {
  "manifest.json": '{"sap.app":{"id":"demo.names"}}',
  "Component.js": "sap.ui.define([],function(){});\r\n",
  "view/Main.view.xml": "<mvc:View/>",
  "Component-dbg.js": "debug copy",
  "test/unit/unitTests.qunit.js": "QUnit.start();",
  "localService/metadata.xml": "<edmx:Edmx/>",
};
function scratch(t) {
  const dir = fs.realpathSync(
    fs.mkdtempSync(path.join(os.tmpdir(), "fdm-names-")),
  );
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}
function everything(dir, prefix = "") {
  return fs
    .readdirSync(dir, { withFileTypes: true })
    .flatMap((e) =>
      e.isDirectory()
        ? [
            prefix + e.name + "/",
            ...everything(path.join(dir, e.name), prefix + e.name + "/"),
          ]
        : [prefix + e.name],
    )
    .sort();
}

test("a hostile listing cannot make import or pull write any file (loopback mock)", async (t) => {
  const hostile = {
    ...APP,
    ".git/config": "[core]\n\tfsmonitor = touch /tmp/pwned\n",
    ".git/HEAD": "ref: refs/heads/main\n",
    "node_modules/x/index.js": "require('child_process')",
    "zapp/ui5.yaml": "specVersion: '3.0'\n",
    "zapp/webapp/manifest.json": '{"sap.app":{"id":"evil"}}',
  };
  const { session, seen } = await server(t, hostile);
  const dir = scratch(t);
  await a.rejects(
    importBsp(session, "ZAPP", true, path.join(dir, "zapp")),
    /^Error: Unsafe remote file names: 5 of 11 /,
  );
  a.deepEqual(everything(dir), [], "import wrote nothing");
  a.deepEqual(
    seen.filter((x) => x.startsWith("file ")),
    [],
    "no file was even read",
  );
  // Pull: the same names as conflicts of an existing project.
  const root = path.join(dir, "app");
  fs.mkdirSync(path.join(root, "webapp"), { recursive: true });
  fs.writeFileSync(path.join(root, "webapp", "manifest.json"), "{}");
  const before = everything(dir);
  const index = Object.fromEntries(
    Object.keys(hostile).map((n) => [n, "0".repeat(64)]),
  );
  const pv = {
    root,
    source: "webapp",
    index,
    conflicts: Object.keys(hostile),
    kept: [],
  };
  const read = async (n) => (await readFile(session, "ZAPP", n)).body;
  const all = pull.pullRows(pv, { root }, true);
  a.equal(all.length, 11);
  await a.rejects(
    pull.collect(root, all, index, read),
    /^Error: Unsafe remote file names: 5 of 11 /,
  );
  for (const n of Object.keys(hostile).filter(names.toolName)) {
    // No row offers the file, and each layer below refuses it by itself.
    a.equal(pull.canPull(pv, n), false, n);
    a.equal(pull.pullRows(pv, { root, file: n }), undefined, n);
    await a.rejects(pull.collect(root, [n], index, read), /^Error: Unsafe/, n);
    await a.rejects(pull.inspect(root, n), /^Error: Unsafe/, n);
    await a.rejects(
      pull.replace(root, n, Buffer.from("evil")),
      /^Error: Unsafe/,
      n,
    );
  }
  a.deepEqual(everything(dir), before, "pull wrote nothing");
  a.deepEqual(
    seen.filter((x) => x.startsWith("file ")),
    [],
  );
  // The ordinary files of the same application can still be pulled.
  const ok = await pull.collect(root, ["view/Main.view.xml"], index, read);
  a.deepEqual((await pull.write(root, ok)).written, ["view/Main.view.xml"]);
});

test("a name with a direction override stops import and pull (loopback mock)", async (t) => {
  for (const bad of [BIDI, ZERO_WIDTH]) {
    const { session, seen } = await server(t, { ...APP, [bad]: "x" });
    const dir = scratch(t);
    await a.rejects(
      importBsp(session, "ZAPP", true, path.join(dir, "zapp")),
      /^Error: Unsafe remote file name$/,
    );
    a.deepEqual(everything(dir), []);
    a.deepEqual(
      seen.filter((x) => x.startsWith("file ")),
      [],
    );
    const root = path.join(dir, "app");
    fs.mkdirSync(path.join(root, "webapp"), { recursive: true });
    let reads = 0;
    await a.rejects(
      pull.collect(root, ["a.js", bad], {}, async () => {
        reads++;
        return Buffer.from("x");
      }),
      /^Error: Unsafe remote file name: [\x20-\x7e]+$/,
    );
    a.equal(reads, 0);
    a.deepEqual(everything(dir), ["app/", "app/webapp/"]);
  }
});

test("each refused name alone stops an import before the first write", async (t) => {
  const dir = scratch(t);
  for (const [i, bad] of REFUSED.filter(
    (n) => !names.housekeeping(n),
  ).entries()) {
    const { ...files } = APP;
    files[bad] = "x";
    const reader = fake(files);
    await a.rejects(
      importBsp(reader, "ZAPP", true, path.join(dir, "d" + i)),
      /^Error: Unsafe remote file names: 1 of 7 /,
      bad,
    );
    a.equal(reader.files, 0, bad);
  }
  a.deepEqual(everything(dir), []);
});

/** In-process reader: counts file reads. */
function fake(files) {
  const folders = new Set();
  for (const f of Object.keys(files)) {
    const parts = f.split("/");
    for (let i = 1; i < parts.length; i++)
      folders.add(parts.slice(0, i).join("/"));
  }
  const self = {
    files: 0,
    async read(u) {
      const full = decodeURIComponent(/objects\/([^/?]+)\/content/.exec(u)[1]);
      const rel = full === "ZAPP" ? "" : full.slice(5);
      const reply = (status, body = "") => ({
        status,
        headers: {},
        body: Buffer.from(body),
      });
      if (rel === "" || folders.has(rel))
        return reply(
          200,
          "<feed>" +
            [...folders]
              .map((p) => [p, "folder"])
              .concat(Object.keys(files).map((p) => [p, "file"]))
              .filter(
                ([p]) => p.slice(0, Math.max(0, p.lastIndexOf("/"))) === rel,
              )
              .map(
                ([p, k]) =>
                  `<entry><title>ZAPP/${p}</title><category term="${k}"/></entry>`,
              )
              .join("") +
            "</feed>",
        );
      self.files++;
      return rel in files ? reply(200, files[rel]) : reply(404);
    },
  };
  return self;
}

test("an application deployed by SAP's tooling imports: build output is kept, repository settings files are skipped and reported", async (t) => {
  const dir = scratch(t);
  const dest = path.join(dir, "zapp");
  const sap = {
    ...APP,
    [preload]: "preload",
    "Component-preload.js.map": "{}",
    ".Ui5RepositoryTextFiles": "^.*\\.txt$\n",
    ".Ui5RepositoryIgnore": ".project\n",
  };
  const r = await importBsp(fake(sap), "ZAPP", true, dest);
  a.deepEqual(r.skipped, [".Ui5RepositoryIgnore", ".Ui5RepositoryTextFiles"]);
  a.equal(r.files, 8);
  a.equal(r.built, true);
  a.deepEqual(
    everything(path.join(dest, "webapp")).filter((n) => !n.endsWith("/")),
    Object.keys(sap)
      .filter((n) => !n.startsWith("."))
      .sort(),
  );
  a.deepEqual(
    Object.keys(r.index).sort(),
    Object.keys(sap)
      .filter((n) => !n.startsWith("."))
      .sort(),
  );
  // The first preview after it: the skipped files are only kept on SAP.
  const remote = Object.fromEntries(
    Object.entries(sap).map(([n, b]) => [n, digest(Buffer.from(b))]),
  );
  const local = new Map([
    ...(await snapshot(dest)).files,
    [preload, Buffer.from("preload")],
  ]);
  const p = plan(local, "", remote, { index: r.index, build: "" });
  a.deepEqual(p.conflicts, []);
  a.deepEqual(p.deleted.filter((n) => n.startsWith(".")).sort(), r.skipped);
  const pv = {
    root: dest,
    source: "webapp",
    index: remote,
    conflicts: [],
    kept: p.deleted,
  };
  for (const n of r.skipped) a.equal(pull.canPull(pv, n), false);
  a.equal(pull.canPull(pv, "Component-dbg.js"), true);
  // Only such files and nothing else: there is nothing to import.
  await a.rejects(
    importBsp(
      fake({ ".Ui5RepositoryIgnore": "x" }),
      "ZAPP",
      true,
      path.join(dir, "none"),
    ),
    /no files/,
  );
});

test("the deploy direction never takes what an import would refuse", async (t) => {
  const dir = scratch(t);
  const write = (base, files) => {
    for (const [n, b] of Object.entries(files)) {
      const f = path.join(base, ...n.split("/"));
      fs.mkdirSync(path.dirname(f), { recursive: true });
      fs.writeFileSync(f, b);
    }
  };
  const tree = {
    "manifest.json": '{"sap.app":{"id":"demo.names"}}',
    "Component.js": "c",
    "view/Main.view.xml": "<v/>",
    "package.json": "{}",
    "ui5.yaml": "x",
    "sub/ui5-local.yaml": "x",
    "sub/webapp/manifest.json": "{}",
    "sub/webapp/Component.js": "nested but harmless",
    "eslint.config.js": "x",
    "lib/node_modules/x/index.js": "x",
    ".eslintrc.js": "x",
    "sub/.git/config": "x",
    // Key, certificate and environment files, from either source (SA-12).
    "cert/client.pfx": "x",
    "cert/client.p12": "x",
    "cert/id.pem": "x",
    "cert/id.key": "x",
    "prod.env": "x",
  };
  const kept = [
    "Component.js",
    "manifest.json",
    "sub/webapp/Component.js",
    "view/Main.view.xml",
  ];
  write(path.join(dir, "app", "webapp"), tree);
  const s = await snapshot(path.join(dir, "app"));
  a.deepEqual([...s.files.keys()].sort(), kept);
  write(path.join(dir, "dist"), { ...tree, [preload]: "p" });
  const d = await stage(path.join(dir, "dist"), {
    exclude: [],
    preloadExclude: [],
  });
  a.deepEqual([...d.files.keys()].sort(), [preload, ...kept].sort());
  for (const n of [...s.files.keys(), ...d.files.keys()])
    a.equal(names.toolName(n), false, n);
});

test("a pull shows every path or is refused before anything is read", async (t) => {
  const dir = scratch(t);
  const root = path.join(dir, "app");
  fs.mkdirSync(path.join(root, "webapp"), { recursive: true });
  const many = (n) => Array.from({ length: n }, (_, i) => "f" + i + ".js");
  let reads = 0;
  const read = async () => {
    reads++;
    return Buffer.from("x");
  };
  a.equal(pull.MAX_PULL_FILES, 20);
  await a.rejects(
    pull.collect(root, many(21), {}, read),
    /^Error: Too many files to pull at once: 21\. At most 20 /,
  );
  a.equal(reads, 0);
  const items = await pull.collect(root, many(20), {}, read);
  a.equal(reads, 20);
  const text = pull.listing(items);
  for (const i of items)
    a.ok(text.includes(i.file + "\n") || text.endsWith(i.file));
  a.ok(!/ more/.test(text));
});
