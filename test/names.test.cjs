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
const FOLDED = [
  "node_module\u017F/x/index.js",
  "package.j\u017Fon",
  "u\u01315.yaml",
  "sub/webapp/manife\u017Ft.json",
];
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
  "model/app.config-dbg.js",
  "tsconfig.json",
  "sub/jsconfig.json",
  "TSCONFIG.json",
  // Letters that toLowerCase() keeps but a case-insensitive file system may
  // fold: long s (U+017F), dotless i (U+0131), and compatibility forms.
  ...FOLDED,
  "\uFF0Egit/config",
  "\uFF4Eode_modules/x.js",
  "PACKAGE.J\u017FON",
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
    // Invisible without being format characters.
    "a\u034F.js",
    "a\u3164.js",
    "a\u115F.js",
    "a\uFE0F.js",
    "a\u180E.js",
    "a\u2060.js",
    // C1 control characters and DEL.
    "a\u0085.js",
    "a\u007F.js",
    "a\u009F.js",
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
  // The shape of a Windows 8.3 short name is refused for import and pull.
  for (const n of ["GIT~1/config", "ESLINT~1.JS", "NODE_M~1/x.js", "a/X~12"])
    a.throws(() => localSafe(n), /^Error: Unsafe remote file name: /, n);
  for (const n of ["a~b.js", "x~.js", "~x/1.js", "v1~beta.js"]) localSafe(n);
  // A bare address cannot become a link in the log, "$(" names no icon, and
  // a long text is cut before any expression runs over it.
  a.equal(
    names.plain(
      "HTTP 500 see https://evil.example/x and http://y $(alert)",
      300,
    ),
    "HTTP 500 see https: //evil.example/x and http: //y $ (alert)",
  );
  const start = process.hrtime.bigint();
  a.equal(names.plain(" \u200B".repeat(8e6) + "x", 50), "");
  a.equal(names.plain("a b ".repeat(4e6), 5), "a b a");
  a.ok(Number(process.hrtime.bigint() - start) / 1e6 < 2000);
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

test("the notification wrapper cleans the text and nothing else", async () => {
  const calls = [];
  const thenable = { then() {} };
  const channel = {};
  const api = {
    showInformationMessage: (...args) => (
      calls.push(["info", ...args]),
      thenable
    ),
    showWarningMessage: (...args) => (
      calls.push(["warn", ...args]),
      "Continue"
    ),
    showErrorMessage: (...args) => (calls.push(["error", ...args]), undefined),
    showQuickPick: (...args) => (calls.push(["pick", ...args]), "picked"),
    withProgress: (o, task) => task(o),
    createOutputChannel: () => channel,
    createTreeView: (id) => ({ id }),
    activeTextEditor: { document: 1 },
    get tabGroups() {
      return { all: [calls.length] };
    },
  };
  const w = names.guard(api);
  const hostile =
    "BSP ZAPP [Sign in](command:x)\nsee https://evil.example \u202E";
  const options = { modal: true, detail: "[kept](command:y)\nline two" };
  a.equal(w.showInformationMessage(hostile, "Open [1]", "Later"), thenable);
  a.equal(w.showWarningMessage(hostile, options, "Continue"), "Continue");
  a.equal(w.showErrorMessage(hostile), undefined);
  const clean = "BSP ZAPP Sign in(command:x) see https: //evil.example";
  a.deepEqual(calls, [
    ["info", clean, "Open [1]", "Later"],
    ["warn", clean, options, "Continue"],
    ["error", clean],
  ]);
  a.equal(calls[1][2], options, "the options object itself is passed on");
  w.showInformationMessage("x".repeat(2000));
  a.equal(calls[3][1].length, 1000);
  // Everything else is the member of the API, untouched.
  for (const k of [
    "showQuickPick",
    "withProgress",
    "createOutputChannel",
    "createTreeView",
    "activeTextEditor",
  ])
    a.equal(w[k], api[k], k);
  a.equal(w.showQuickPick(["[a](b)"]), "picked");
  a.deepEqual(calls[4], ["pick", ["[a](b)"]]);
  a.equal(
    w.withProgress({ title: "[t]" }, (o) => o.title),
    "[t]",
  );
  a.equal(w.createOutputChannel(), channel);
  a.deepEqual(w.tabGroups, { all: [5] });
  a.equal(w.missing, undefined);
  // An injected function wins, and its text is cleaned too.
  const seen = [];
  const t = names.guard(api, {
    showErrorMessage: (m) => (seen.push(m), "injected"),
    showQuickPick: () => "other",
  });
  a.equal(t.showErrorMessage("a [b](c)"), "injected");
  a.deepEqual(seen, ["a b(c)"]);
  a.equal(t.showQuickPick(), "other");
  a.equal(t.createTreeView, api.createTreeView);
  a.equal(calls.length, 5);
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

test("a hostile listing cannot make import or pull read or write a tool file (loopback mock)", async (t) => {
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
  const tools = Object.keys(hostile).filter(names.toolName).sort();
  a.equal(tools.length, 5);
  const r = await importBsp(session, "ZAPP", true, path.join(dir, "zapp"));
  a.deepEqual(r.tools.slice().sort(), tools, "listed, not imported");
  a.deepEqual(
    everything(path.join(dir, "zapp", "webapp")).filter((f) =>
      tools.some((n) => f.includes(n.split("/")[0])),
    ),
    [],
    "no tool file was written",
  );
  for (const n of tools)
    a.ok(!seen.some((x) => x.startsWith("file ") && x.includes(n)), n);
  fs.rmSync(path.join(dir, "zapp"), { recursive: true, force: true });
  seen.length = 0;
  // Pull: the same names as conflicts of an existing project.
  const root = path.join(dir, "app");
  fs.mkdirSync(path.join(root, "webapp"), { recursive: true });
  fs.writeFileSync(path.join(root, "webapp", "manifest.json"), "{}");
  const before = everything(dir);
  const index = Object.fromEntries(
    Object.keys(hostile).map((n) => [n, "0".repeat(64)]),
  );
  const pv = {
    id: "p1",
    root,
    source: "webapp",
    index,
    conflicts: Object.keys(hostile),
    kept: [],
  };
  const read = async (n) => (await readFile(session, "ZAPP", n)).body;
  // Pull all leaves them out and lists them; collect() refuses them all the same.
  const all = pull.pullRows(pv, { preview: "p1", root }, true);
  a.equal(all.length, 6);
  a.deepEqual(pull.toolConflicts(pv).slice().sort(), tools);
  await a.rejects(
    pull.collect(root, Object.keys(hostile), index, read),
    /^Error: Unsafe remote file names: 5 of 11 /,
  );
  a.deepEqual(everything(dir), before, "pull wrote nothing");
  for (const n of Object.keys(hostile).filter(names.toolName)) {
    // No row offers the file, and each layer below refuses it by itself.
    a.equal(pull.canPull(pv, n), false, n);
    a.equal(pull.pullRows(pv, { preview: "p1", root, file: n }), undefined, n);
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

test("each refused name alone is left on SAP by an import: listed, never read or written", async (t) => {
  const dir = scratch(t);
  for (const [i, bad] of REFUSED.filter(
    (n) => !names.housekeeping(n),
  ).entries()) {
    const { ...files } = APP;
    files[bad] = "x";
    const reader = fake(files);
    const r = await importBsp(reader, "ZAPP", true, path.join(dir, "d" + i));
    a.deepEqual(r.tools, [bad], bad);
    a.equal(reader.files, Object.keys(APP).length, bad);
    a.ok(!fs.existsSync(path.join(dir, "d" + i, "webapp", bad)), bad);
  }
});

test("letters a file system may fold do not get a name past import or pull", async (t) => {
  const dir = scratch(t);
  const root = path.join(dir, "app");
  fs.mkdirSync(path.join(root, "webapp"), { recursive: true });
  fs.writeFileSync(path.join(root, "webapp", "Component.js"), "local");
  for (const [i, bad] of FOLDED.entries()) {
    a.equal(names.fold(bad).includes("\u017F"), false);
    // Import, with the names as a stub reader lists them.
    const reader = fake({ ...APP, [bad]: "x" });
    const r = await importBsp(reader, "ZAPP", true, path.join(dir, "i" + i));
    a.deepEqual(r.tools, [bad], bad);
    a.equal(reader.files, Object.keys(APP).length);
    fs.rmSync(path.join(dir, "i" + i), { recursive: true, force: true });
    // Pull: no button, and every layer refuses.
    const index = { [bad]: "0".repeat(64), "a.js": "0".repeat(64) };
    const pv = {
      id: "p1",
      root,
      source: "webapp",
      index,
      conflicts: [bad, "a.js"],
      kept: [],
    };
    a.equal(pull.canPull(pv, bad), false);
    let reads = 0;
    const read = async () => (reads++, Buffer.from("evil"));
    a.deepEqual(pull.pullRows(pv, { preview: "p1", root }, true), ["a.js"]);
    await a.rejects(
      pull.collect(root, [bad, "a.js"], index, read),
      /^Error: Unsafe remote file names: 1 of 2 /,
    );
    await a.rejects(pull.inspect(root, bad), /^Error: Unsafe remote/);
    await a.rejects(
      pull.replace(root, bad, Buffer.from("evil")),
      /^Error: Unsafe remote/,
    );
    a.equal(reads, 0);
  }
  // A name that only differs by such a letter is the same name.
  await a.rejects(
    importBsp(
      fake({ ...APP, "Component.j\u017F": "x" }),
      "ZAPP",
      true,
      path.join(dir, "c"),
    ),
    /^Error: Case-colliding remote files: [\x20-\x7e]+$/,
  );
  await a.rejects(
    pull.collect(root, ["view/a.js", "view/a.j\u017F"], {}, async () =>
      Buffer.from("x"),
    ),
    /^Error: Case-colliding remote files: /,
  );
  await a.rejects(
    pull.inspect(root, "Component.j\u017F"),
    /^Error: Local name differs only in case: /,
  );
  a.deepEqual(everything(dir), [
    "app/",
    "app/webapp/",
    "app/webapp/Component.js",
  ]);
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
    id: "p1",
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

test("the deploy direction leaves out project files and secrets, not application files", async (t) => {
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
    "sub/PACKAGE.JSON": "{}",
    "x/webapp/manifest.json": "{}",
    "x/webapp/Component.js": "nested",
    "eslint.config.js": "x",
    "model/app.config.js": "x",
    "model/app.config-dbg.js": "x",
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
  // Application files that an import or a pull refuses are deployed: a
  // *.config.js module and a manifest.json in a folder named webapp.
  const kept = [
    "Component.js",
    "eslint.config.js",
    "manifest.json",
    "model/app.config.js",
    "view/Main.view.xml",
    "x/webapp/Component.js",
    "x/webapp/manifest.json",
  ];
  write(path.join(dir, "app", "webapp"), tree);
  // Left out by name, and reported: the preview counts and the log names
  // them. Dot names are left out without a report, as before.
  const left = [
    "cert/client.p12",
    "cert/client.pfx",
    "cert/id.key",
    "cert/id.pem",
    "lib/node_modules/",
    "package.json",
    "prod.env",
    "sub/PACKAGE.JSON",
    "sub/ui5-local.yaml",
    "ui5.yaml",
  ];
  const s = await snapshot(path.join(dir, "app"));
  a.deepEqual([...s.files.keys()].sort(), kept);
  // In source mode node_modules and -dbg.js copies were never taken (and
  // are not reported); what is new there is reported.
  a.deepEqual(
    s.left,
    left.filter((n) => n !== "lib/node_modules/"),
  );
  write(path.join(dir, "dist"), { ...tree, [preload]: "p" });
  const d = await stage(path.join(dir, "dist"), {
    exclude: [],
    preloadExclude: [],
  });
  a.deepEqual(
    [...d.files.keys()].sort(),
    [preload, "model/app.config-dbg.js", ...kept].sort(),
  );
  a.deepEqual(d.left, left);
  for (const n of [...s.left, ...d.left])
    a.ok(names.projectName(n) || /\.(pem|key|p12|pfx|env)$/.test(n), n);
  // What a deployment leaves out by name is narrower than what an import
  // or a pull refuses.
  for (const n of ["model/app.config.js", "x/webapp/manifest.json", ".npmrc"]) {
    a.equal(names.projectName(n), false, n);
    a.equal(names.toolName(n), true, n);
  }
  for (const n of [
    "a/node_module\u017f/x.js",
    "sub/Ui5-Local.YML",
    "tsconfig.json",
    "sub/JSConfig.json",
  ])
    a.equal(names.projectName(n), true, n);
  for (const n of ["tsconfig.base.json", "my-tsconfig.json"])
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
