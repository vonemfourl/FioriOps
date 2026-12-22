const { test } = require("node:test"),
  a = require("node:assert/strict"),
  https = require("node:https"),
  fs = require("node:fs"),
  fsp = require("node:fs/promises"),
  os = require("node:os"),
  path = require("node:path");
const pull = require("../out/pull");
const { SapSession, message } = require("../out/session");
const { digest, preload } = require("../out/build");
const { Simulator, deploy, plan } = require("../out/core");
const { remote } = require("../out/diff");

const win = process.platform === "win32";
/** A project with webapp/ and a few files; removed after the test. */
function project(t, files = {}) {
  const dir = fs.realpathSync(
      fs.mkdtempSync(path.join(os.tmpdir(), "fdm-pull-")),
    ),
    root = path.join(dir, "app");
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  for (const [n, b] of Object.entries({ "manifest.json": "{}", ...files })) {
    const f = path.join(root, "webapp", ...n.split("/"));
    fs.mkdirSync(path.dirname(f), { recursive: true });
    fs.writeFileSync(f, b);
  }
  return { dir, root, web: path.join(root, "webapp") };
}
/** Every entry below a folder: type, link target or content. */
function tree(dir, prefix = "") {
  const out = {};
  for (const n of fs.readdirSync(dir).sort()) {
    const p = path.join(dir, n),
      st = fs.lstatSync(p);
    if (st.isSymbolicLink()) out[prefix + n] = "link:" + fs.readlinkSync(p);
    else if (st.isDirectory())
      Object.assign(
        out,
        { [prefix + n + "/"]: "dir" },
        tree(p, prefix + n + "/"),
      );
    else out[prefix + n] = fs.readFileSync(p).toString("base64");
  }
  return out;
}
const fails = async (promise, text) => {
  const e = await promise.then(
    () => undefined,
    (x) => x,
  );
  a.ok(e instanceof Error, "must reject: " + text);
  a.match(e.message, text);
  return e;
};
const UNSAFE = [
  "../x.js",
  "a/../../x.js",
  "a/./b.js",
  "/etc/passwd",
  "a//b.js",
  "",
  "a\\b.js",
  "..\\x.js",
  "C:/x.js",
  "a\u0000.js",
  "a\tb.js",
  "a\nb.js",
  "a\u007f.js",
  "a\u0085.js",
  "view/trailing.",
  "view/trailing ",
  "dir./a.js",
  "dir /a.js",
  "CON",
  "con.js",
  "view/NUL",
  "nul.view.xml",
  "AUX.txt",
  "PRN",
  "COM1",
  "com9.js",
  "LPT1.txt",
  "lpt0",
  "NUL .txt",
  "CONIN$",
  "conout$.js",
  "a<b.js",
  'a"b.js',
  "a|b.js",
  "a?b.js",
  "a*b.js",
  "x".repeat(256),
];

test("a remote path maps to the file under webapp/", (t) => {
  const { root, web } = project(t);
  a.equal(pull.localPath(root, "Component.js"), path.join(web, "Component.js"));
  a.equal(
    pull.localPath(root, "view/sub/Main.view.xml"),
    path.join(web, "view", "sub", "Main.view.xml"),
  );
  // Names that are fine: dots inside, spaces inside, reserved words as a part.
  for (const n of ["a..b.js", "my file.js", "console.js", "com10.js"])
    a.equal(pull.localPath(root, n), path.join(web, n));
  // A dot name is configuration for local tools: never written by a pull.
  a.throws(() => pull.localPath(root, ".hidden"), /^Error: Unsafe remote/);
});

test("unsafe remote paths are rejected and nothing is written", async (t) => {
  const { dir, root } = project(t, { "a.js": "local" });
  const before = tree(dir);
  for (const n of UNSAFE) {
    a.throws(
      () => pull.localPath(root, n),
      /^Error: Unsafe remote file name/,
      n,
    );
    await fails(pull.inspect(root, n), /^Unsafe remote file name/);
    await fails(
      pull.replace(root, n, Buffer.from("evil")),
      /^Unsafe remote file name/,
    );
  }
  // One bad name among good ones: no read from SAP, no write.
  let reads = 0;
  for (const n of UNSAFE)
    await fails(
      pull.collect(root, ["a.js", n, "new/b.js"], {}, async () => {
        reads++;
        return Buffer.from("evil");
      }),
      /^Unsafe remote file name/,
    );
  a.equal(reads, 0);
  a.deepEqual(tree(dir), before);
});

test("links at the target or at any folder above it are refused", async (t) => {
  const { dir, root, web } = project(t, {
    "a.js": "local",
    "real/in.js": "inside",
  });
  const outside = path.join(dir, "outside");
  fs.mkdirSync(outside);
  fs.writeFileSync(path.join(outside, "secret.js"), "outside");
  // File link, folder link, dangling link, and a link deeper down.
  fs.symlinkSync(path.join(outside, "secret.js"), path.join(web, "link.js"));
  fs.symlinkSync(outside, path.join(web, "linked"), "dir");
  fs.symlinkSync(path.join(dir, "nowhere"), path.join(web, "dangling.js"));
  fs.symlinkSync(outside, path.join(web, "real", "deep"), "dir");
  // A link that stays inside the project is refused as well.
  fs.symlinkSync(path.join(web, "real"), path.join(web, "inner"), "dir");
  const before = tree(dir);
  for (const n of [
    "link.js",
    "linked/secret.js",
    "linked/new.js",
    "linked/sub/new.js",
    "dangling.js",
    "real/deep/secret.js",
    "real/deep/new.js",
    "inner/in.js",
  ]) {
    const e = await fails(
      pull.inspect(root, n),
      /^Linked local path: webapp\//,
    );
    a.ok(!e.message.includes(dir), "no absolute path in the message");
    await fails(
      pull.replace(root, n, Buffer.from("evil")),
      /^Linked local path/,
    );
    await fails(
      pull.collect(root, ["a.js", n], {}, async () => Buffer.from("evil")),
      /^Linked local path/,
    );
  }
  a.deepEqual(tree(dir), before);
});

test("a linked webapp/ or project folder is refused", async (t) => {
  const { dir, root } = project(t, { "a.js": "local" });
  // webapp/ is a link to a folder elsewhere.
  const other = path.join(dir, "other");
  fs.mkdirSync(path.join(other, "webapp"), { recursive: true });
  fs.writeFileSync(path.join(other, "webapp", "a.js"), "other");
  const linkedWeb = path.join(dir, "app2");
  fs.mkdirSync(linkedWeb);
  fs.symlinkSync(
    path.join(other, "webapp"),
    path.join(linkedWeb, "webapp"),
    "dir",
  );
  // The project folder itself is a link.
  const linkedRoot = path.join(dir, "app3");
  fs.symlinkSync(root, linkedRoot, "dir");
  const before = tree(dir);
  for (const r of [linkedWeb, linkedRoot])
    for (const n of ["a.js", "new.js", "sub/new.js"]) {
      await fails(
        pull.inspect(r, n),
        /^Linked local path: (webapp|project folder)$/,
      );
      await fails(
        pull.replace(r, n, Buffer.from("evil")),
        /^Linked local path/,
      );
    }
  a.deepEqual(tree(dir), before);
});

test(
  "a Windows directory junction is refused",
  {
    skip: win
      ? false
      : "junctions exist on Windows only; the folder link cases above cover the same check here",
  },
  async (t) => {
    const { dir, root, web } = project(t);
    const outside = path.join(dir, "outside");
    fs.mkdirSync(outside);
    fs.writeFileSync(path.join(outside, "secret.js"), "outside");
    fs.symlinkSync(outside, path.join(web, "junction"), "junction");
    const before = tree(dir);
    for (const n of ["junction/secret.js", "junction/new.js"]) {
      await fails(pull.inspect(root, n), /^Linked local path/);
      await fails(
        pull.replace(root, n, Buffer.from("evil")),
        /^Linked local path/,
      );
    }
    a.deepEqual(tree(dir), before);
  },
);

test("folders, files in the way and names differing in case are refused", async (t) => {
  const { dir, root } = project(t, {
    "a.js": "local",
    "view/Main.view.xml": "<View/>",
  });
  const before = tree(dir);
  const refused = async (n, text) => {
    await fails(pull.inspect(root, n), text);
    await fails(pull.replace(root, n, Buffer.from("evil")), text);
  };
  await refused("view", /^Not a regular local file: webapp\/view$/);
  await refused("a.js/b.js", /^Not a folder: webapp\/a\.js$/);
  await refused("a.js/deep/b.js", /^Not a folder: webapp\/a\.js$/);
  await refused("A.js", /^Local name differs only in case: webapp\/A\.js$/);
  await refused(
    "View/New.view.xml",
    /^Local name differs only in case: webapp\/View$/,
  );
  await refused("view/main.view.xml", /^Local name differs only in case/);
  // Two remote names that would be one local file on Windows and macOS.
  await fails(
    pull.collect(root, ["new/B.js", "new/b.js"], {}, async () =>
      Buffer.from("x"),
    ),
    /^Case-colliding remote files/,
  );
  await fails(
    pull.inspect(path.join(dir, "no-such-project"), "a.js"),
    /^Could not read webapp\/a\.js$/,
  );
  a.deepEqual(tree(dir), before);
});

test("a file is overwritten or created with exactly the bytes given", async (t) => {
  const { dir, root, web } = project(t, {
    "a.js": "local\n",
    "other.js": "untouched\n",
  });
  const crlf = Buffer.from("one\r\ntwo\r\n"),
    png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0, 0xff, 13, 10, 0x80]);
  a.deepEqual(await pull.inspect(root, "a.js"), {
    name: "a.js",
    file: path.join(web, "a.js"),
    exists: true,
  });
  a.deepEqual(await pull.inspect(root, "img/deep/logo.png"), {
    name: "img/deep/logo.png",
    file: path.join(web, "img", "deep", "logo.png"),
    exists: false,
  });
  if (!win) fs.chmodSync(path.join(web, "a.js"), 0o640);
  await pull.replace(root, "a.js", crlf, true);
  await pull.replace(root, "img/deep/logo.png", png, false);
  await pull.replace(root, "view/New.view.xml", Buffer.from("<View/>"));
  a.deepEqual(fs.readFileSync(path.join(web, "a.js")), crlf);
  a.deepEqual(fs.readFileSync(path.join(web, "img/deep/logo.png")), png);
  if (!win) a.equal(fs.statSync(path.join(web, "a.js")).mode & 0o777, 0o640);
  // Nothing else: no temporary file, the other file as it was.
  a.deepEqual(Object.keys(tree(dir)).sort(), [
    "app/",
    "app/webapp/",
    "app/webapp/a.js",
    "app/webapp/img/",
    "app/webapp/img/deep/",
    "app/webapp/img/deep/logo.png",
    "app/webapp/manifest.json",
    "app/webapp/other.js",
    "app/webapp/view/",
    "app/webapp/view/New.view.xml",
  ]);
  a.equal(fs.readFileSync(path.join(web, "other.js"), "utf8"), "untouched\n");
});

test("a hard-linked target is replaced, the other name keeps its content", async (t) => {
  const { dir, root, web } = project(t, { "a.js": "shared" });
  const twin = path.join(dir, "twin.js");
  fs.linkSync(path.join(web, "a.js"), twin);
  await pull.replace(root, "a.js", Buffer.from("from SAP"));
  a.equal(fs.readFileSync(path.join(web, "a.js"), "utf8"), "from SAP");
  a.equal(fs.readFileSync(twin, "utf8"), "shared");
});

test("a failed write leaves the old content, no temporary file and no new folder", async (t) => {
  const { dir, root } = project(t, { "a.js": "local" });
  const before = tree(dir);
  const eperm = Object.assign(
    new Error("EPERM: operation not permitted, rename '" + dir + "'"),
    { code: "EPERM" },
  );
  // The rename fails after the temporary file was written in full.
  let tmp = [];
  const noRename = {
    ...fsp,
    rename: async (from) => {
      tmp.push(from);
      a.equal(fs.readFileSync(from, "utf8"), "from SAP");
      throw eperm;
    },
  };
  for (const n of ["a.js", "new/deep/b.js"]) {
    const e = await fails(
      pull.replace(root, n, Buffer.from("from SAP"), undefined, noRename),
      /^Could not write webapp\//,
    );
    a.ok(!e.message.includes(dir), "no absolute path in the message");
    a.equal(e.cause, eperm);
    a.equal(message(e.cause).includes(dir), false);
  }
  a.equal(tmp.length, 2);
  for (const f of tmp) {
    a.match(path.basename(f), /^\.fdm-pull-[0-9a-f]{12}\.tmp$/);
    a.equal(fs.existsSync(f), false);
  }
  // The write of the temporary file itself fails.
  const noWrite = {
    ...fsp,
    writeFile: async (f, b, o) => {
      await fsp.writeFile(f, b.subarray(0, 3), o);
      throw Object.assign(new Error("ENOSPC"), { code: "ENOSPC" });
    },
  };
  for (const n of ["a.js", "new/deep/b.js"])
    await fails(
      pull.replace(root, n, Buffer.from("from SAP"), undefined, noWrite),
      /^Could not write webapp\//,
    );
  a.deepEqual(tree(dir), before);
});

test("a file that appeared or vanished after the confirmation stops the write", async (t) => {
  const { dir, root } = project(t, { "a.js": "local" });
  const before = tree(dir);
  await fails(
    pull.replace(root, "a.js", Buffer.from("x"), false),
    /^Local files changed since the confirmation: webapp\/a\.js$/,
  );
  await fails(
    pull.replace(root, "b.js", Buffer.from("x"), true),
    /^Local files changed since the confirmation: webapp\/b\.js$/,
  );
  // A link put in place while the temporary file is written.
  const swap = {
    ...fsp,
    writeFile: async (f, b, o) => {
      await fsp.writeFile(f, b, o);
      fs.rmSync(path.join(root, "webapp", "a.js"));
      fs.symlinkSync(
        path.join(dir, "elsewhere.js"),
        path.join(root, "webapp", "a.js"),
      );
    },
  };
  await fails(
    pull.replace(root, "a.js", Buffer.from("x"), true, swap),
    /^Linked local path: webapp\/a\.js$/,
  );
  a.equal(fs.existsSync(path.join(dir, "elsewhere.js")), false);
  a.deepEqual(
    Object.keys(tree(dir)).filter((n) => /\.tmp$/.test(n)),
    [],
  );
});

test("only rows under Conflicts and Kept on SAP of the current preview can be pulled", () => {
  const pv = {
    id: "p1",
    root: "/w/app",
    source: "webapp",
    index: { "c.js": "h", "kept.js": "h", "up.js": "h", [preload]: "h" },
    conflicts: ["c.js", "gone.js", preload],
    kept: ["kept.js", "baseline-only.js"],
  };
  const row = (file, root = "/w/app") =>
    pull.pullRows(pv, { preview: "p1", root, file });
  a.deepEqual(row("c.js"), ["c.js"]);
  a.deepEqual(row("kept.js"), ["kept.js"]);
  // Upload and Unchanged rows, generated files, files SAP no longer has.
  for (const file of [
    "up.js",
    "never.js",
    preload,
    "gone.js",
    "baseline-only.js",
    "../../etc/passwd",
    "__proto__",
    "constructor",
    "",
    undefined,
    7,
  ])
    a.equal(row(file), undefined, String(file));
  a.equal(row("c.js", "/w/other"), undefined);
  a.equal(pull.pullRows(pv, { preview: "p1", file: "c.js" }), undefined);
  a.equal(
    pull.pullRows(undefined, { preview: "p1", root: "/w/app", file: "c.js" }),
    undefined,
  );
  a.equal(pull.pullRows(pv, undefined), undefined);
  a.equal(pull.pullRows(pv, "c.js"), undefined);
  // Build files: the local files are generated output, nothing is pulled.
  const dist = { ...pv, source: "dist" };
  a.equal(
    pull.pullRows(dist, { preview: "p1", root: "/w/app", file: "c.js" }),
    undefined,
  );
  a.equal(
    pull.pullRows(dist, { preview: "p1", root: "/w/app" }, true),
    undefined,
  );
  // Pull all: the names come from the preview, never from the argument.
  a.deepEqual(
    pull.pullRows(
      pv,
      { preview: "p1", root: "/w/app", children: [{ file: "up.js" }] },
      true,
    ),
    ["c.js"],
  );
  a.equal(
    pull.pullRows(pv, { preview: "p1", root: "/w/other" }, true),
    undefined,
  );
  a.equal(pull.pullRows(pv, undefined, true), undefined);
  a.equal(
    pull.pullRows(
      { ...pv, conflicts: [preload, "gone.js"] },
      { preview: "p1", root: "/w/app" },
      true,
    ),
    undefined,
  );
});

test("the confirmation lists exact paths, split into overwritten and created", () => {
  const item = (n, exists) => ({ name: n, file: "/w/app/webapp/" + n, exists });
  a.equal(
    pull.listing([
      item("a.js", true),
      item("new/b.js", false),
      item("c.js", true),
    ]),
    "2 files will be overwritten:\n/w/app/webapp/a.js\n/w/app/webapp/c.js\n\n" +
      "1 file will be created:\n/w/app/webapp/new/b.js",
  );
  a.equal(
    pull.listing([item("a.js", true)]),
    "1 file will be overwritten:\n/w/app/webapp/a.js",
  );
  const many = Array.from({ length: 23 }, (_, i) =>
    item("f" + i + ".js", true),
  );
  // Every path is shown: nothing hides behind "and N more". collect()
  // refuses more files than the dialog can show (test/names.test.cjs).
  const text = pull.listing([...many, item("z.js", false)]);
  a.ok(text.startsWith("23 files will be overwritten:\n/w/app/webapp/f0.js\n"));
  for (const m of many) a.ok(text.includes(m.file + "\n"), m.file);
  a.ok(
    text.endsWith(
      "/w/app/webapp/f22.js\n\n1 file will be created:\n/w/app/webapp/z.js",
    ),
  );
  a.ok(!text.includes(" more"));
});

/** Loopback HTTPS filestore: serves GET, fails and records everything else. */
async function server(t, files) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "fdm-pull-tls-")),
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
      if (q.method !== "GET") return r.writeHead(500).end("write attempted");
      const m = /\/objects\/([^/]+)\/content$/.exec(
        new URL(q.url, "https://x").pathname,
      );
      const full = m ? decodeURIComponent(m[1]) : "";
      if (full === "ZAPP/expired.js") return r.writeHead(401).end();
      return Object.hasOwn(files, full)
        ? r.end(files[full])
        : r.writeHead(404).end();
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

test("a pull reads with GET only and changes nothing on SAP (loopback mock)", async (t) => {
  const sap = {
    "ZAPP/a.js": Buffer.from("hotfix on SAP\r\n"),
    "ZAPP/view/Main.view.xml": Buffer.from("<View>\r\n</View>\r\n"),
    "ZAPP/img/logo.png": Buffer.from([0x89, 0x50, 0x4e, 0x47, 0, 0xff, 13, 10]),
  };
  const served = JSON.stringify(sap);
  const { session, seen } = await server(t, sap);
  const { dir, root, web } = project(t, {
    "a.js": "local edit\n",
    "view/Main.view.xml": "<View>\n</View>\n",
    "other.js": "my own change\n",
  });
  const read = (n) => remote(session, "ZAPP", n);
  const index = {
    "a.js": digest(Buffer.from("older on SAP")),
    "view/Main.view.xml": digest(sap["ZAPP/view/Main.view.xml"]),
    "img/logo.png": digest(sap["ZAPP/img/logo.png"]),
  };
  const items = await pull.collect(
    root,
    ["a.js", "view/Main.view.xml", "img/logo.png"],
    index,
    read,
  );
  a.deepEqual(
    items.map((i) => [i.name, i.exists, i.changed]),
    [
      ["a.js", true, true],
      ["view/Main.view.xml", true, false],
      ["img/logo.png", false, false],
    ],
  );
  // Read but not confirmed: nothing on disk has changed.
  a.equal(fs.readFileSync(path.join(web, "a.js"), "utf8"), "local edit\n");
  a.equal(fs.existsSync(path.join(web, "img")), false);
  a.deepEqual(await pull.write(root, items), {
    written: ["a.js", "view/Main.view.xml", "img/logo.png"],
    error: undefined,
  });
  // Exactly the bytes SAP returned, CRLF included.
  for (const [full, b] of Object.entries(sap))
    a.deepEqual(fs.readFileSync(path.join(web, full.slice(5))), b);
  a.equal(
    fs.readFileSync(path.join(web, "other.js"), "utf8"),
    "my own change\n",
  );
  // A file SAP no longer has, or a failed read: the whole pull is rejected.
  const before = tree(dir);
  await fails(
    pull.collect(root, ["a.js", "gone.js"], index, read),
    /^No longer on SAP: gone\.js$/,
  );
  const e = await fails(
    pull.collect(root, ["a.js", "expired.js"], index, read),
    /./,
  );
  a.equal(message(e), "Authentication failed or expired");
  a.deepEqual(tree(dir), before);
  a.ok(seen.length >= 5);
  a.deepEqual(
    seen.filter((x) => !x.startsWith("GET ")),
    [],
    "no request that could change SAP",
  );
  a.equal(JSON.stringify(sap), served);
});

test("several files: a write that fails stops the pull and names what was written", async (t) => {
  const { root, web } = project(t, { "a.js": "1", "b.js": "2", "c.js": "3" });
  const items = await pull.collect(
    root,
    ["a.js", "b.js", "c.js"],
    {},
    async (n) => Buffer.from("sap " + n),
  );
  let renames = 0;
  const io = {
    ...fsp,
    rename: async (from, to) => {
      if (++renames === 2)
        throw Object.assign(new Error("EBUSY"), { code: "EBUSY" });
      return fsp.rename(from, to);
    },
  };
  const r = await pull.write(root, items, io);
  a.deepEqual(r.written, ["a.js"]);
  a.match(r.error.message, /^Could not write webapp\/b\.js$/);
  a.deepEqual(tree(web), {
    "a.js": Buffer.from("sap a.js").toString("base64"),
    "b.js": Buffer.from("2").toString("base64"),
    "c.js": Buffer.from("3").toString("base64"),
    "manifest.json": Buffer.from("{}").toString("base64"),
  });
  // The baseline follows the written files only.
  const base = {
    index: { "a.js": "old-a", "b.js": "old-b", "c.js": "old-c" },
    build: "B",
  };
  a.deepEqual(pull.patched(base, items, r.written, new Set()), {
    index: {
      "a.js": digest(Buffer.from("sap a.js")),
      "b.js": "old-b",
      "c.js": "old-c",
    },
    build: "B",
  });
  a.deepEqual(base.index["a.js"], "old-a", "the stored record is not mutated");
});

test("after a pull the file is no conflict and every other file keeps its state", async (t) => {
  const v1 = {
    "a.js": "a v1\n",
    "b.js": "b v1\n",
    "c.js": "c v1\n",
    "only-sap.js": "kept\n",
    [preload]: "preload v1",
  };
  const idx = (o) =>
    Object.fromEntries(
      Object.entries(o).map(([n, s]) => [n, digest(Buffer.from(s))]),
    );
  // Baseline: v1 everywhere. Then SAP changes a.js and b.js, a new file
  // appears there, and the developer edits b.js and c.js locally.
  const base = { index: idx(v1), build: "B" };
  const sap = {
    ...v1,
    "a.js": "a hotfix\r\n",
    "b.js": "b hotfix\r\n",
    "extra.js": "x\n",
  };
  const { root } = project(t, {
    "a.js": v1["a.js"],
    "b.js": "b mine\n",
    "c.js": "c mine\n",
  });
  const local = () => {
    const files = new Map([[preload, Buffer.from("preload v1")]]);
    for (const n of ["a.js", "b.js", "c.js", "extra.js"])
      if (fs.existsSync(path.join(root, "webapp", n)))
        files.set(n, fs.readFileSync(path.join(root, "webapp", n)));
    return files;
  };
  const state = (p, n) =>
    ["conflicts", "upload", "added", "modified", "unchanged", "deleted"].filter(
      (k) => p[k].includes(n),
    );
  const before = plan(local(), "B", idx(sap), base);
  a.deepEqual(before.conflicts, ["a.js", "b.js"]);
  const pv = {
    id: "p1",
    root,
    source: "webapp",
    index: idx(sap),
    conflicts: before.conflicts,
    kept: before.deleted,
  };
  a.deepEqual(pull.pullRows(pv, { preview: "p1", root }, true), [
    "a.js",
    "b.js",
  ]);
  // Pull one of the two conflicts.
  const names = pull.pullRows(pv, { preview: "p1", root, file: "b.js" });
  a.deepEqual(names, ["b.js"]);
  const items = await pull.collect(root, names, pv.index, async (n) =>
    Buffer.from(sap[n]),
  );
  const done = await pull.write(root, items);
  const next = pull.patched(base, items, done.written, local());
  a.deepEqual(
    Object.keys(next.index).filter((n) => next.index[n] !== base.index[n]),
    ["b.js"],
  );
  a.equal(next.build, base.build);
  const after = plan(local(), "B", idx(sap), next);
  a.deepEqual(after.conflicts, ["a.js"]);
  a.deepEqual(state(after, "b.js"), ["unchanged"]);
  a.deepEqual(state(before, "c.js"), ["upload", "modified"]);
  for (const n of ["a.js", "c.js", "only-sap.js", "extra.js", preload])
    a.deepEqual(state(after, n), state(before, n), n);
  a.equal(
    fs.readFileSync(path.join(root, "webapp", "c.js"), "utf8"),
    "c mine\n",
  );
  // Pull a file that exists on SAP only: it joins the project.
  const kept = pull.pullRows(pv, { preview: "p1", root, file: "extra.js" });
  const more = await pull.collect(root, kept, pv.index, async (n) =>
    Buffer.from(sap[n]),
  );
  a.equal(more[0].exists, false);
  const again = plan(
    (await pull.write(root, more), local()),
    "B",
    idx(sap),
    pull.patched(next, more, ["extra.js"], local()),
  );
  a.deepEqual(again.upload, after.upload);
  a.deepEqual(state(again, "extra.js"), ["unchanged"]);
  a.deepEqual(state(again, "c.js"), state(before, "c.js"));
  // Without a baseline nothing is invented: the direct comparison is true.
  const direct = plan(local(), "B", idx(sap), { index: idx(sap), build: "" });
  a.deepEqual(direct.conflicts, []);
  a.deepEqual(state(direct, "b.js"), ["unchanged"]);
});

const MANIFEST = '{"sap.app":{"id":"demo.pull"}}';
test("a pulled file that is never deployed gets no baseline entry", async (t) => {
  const { snapshot } = require("../out/build");
  const { root, web } = project(t, {
    "manifest.json": MANIFEST,
    "Component.js": "c\n",
    "a.js": "a\n",
  });
  fs.writeFileSync(
    path.join(root, "fdm.config.json"),
    '{"exclude":["notes/**"]}',
  );
  const staged = async () =>
    new Map([...(await snapshot(root)).files, [preload, Buffer.from("p")]]);
  const sap = {
    "manifest.json": MANIFEST,
    "Component.js": "c\n",
    "a.js": "a\n",
    [preload]: "p",
    "Component-dbg.js": "debug copy\n",
    ".hidden": "dot\n",
    "notes/todo.txt": "excluded\n",
    "new-on-sap.js": "new\n",
  };
  const idx = (o) =>
    Object.fromEntries(
      Object.entries(o).map(([n, s]) => [n, digest(Buffer.from(s))]),
    );
  const base = {
    index: idx({
      "manifest.json": MANIFEST,
      "Component.js": "c\n",
      "a.js": "a\n",
      [preload]: "p",
    }),
    build: "B",
  };
  const before = plan(await staged(), "B", idx(sap), base);
  a.deepEqual(before.upload, []);
  // A dot name stays on SAP: it is not offered and a pull of it is refused.
  a.equal(
    pull.pullRows(
      {
        root,
        source: "webapp",
        index: idx(sap),
        conflicts: [],
        kept: [".hidden"],
      },
      { preview: "p1", root, file: ".hidden" },
    ),
    undefined,
  );
  await fails(
    pull.collect(root, [".hidden"], idx(sap), async (n) => Buffer.from(sap[n])),
    /^Unsafe remote file names: 1 of 1 /,
  );
  const names = ["Component-dbg.js", "notes/todo.txt"];
  const pv = {
    id: "p1",
    root,
    source: "webapp",
    index: idx(sap),
    conflicts: [],
    kept: before.deleted,
  };
  for (const n of names)
    a.deepEqual(pull.pullRows(pv, { preview: "p1", root, file: n }), [n]);
  const items = await pull.collect(root, names, pv.index, async (n) =>
    Buffer.from(sap[n]),
  );
  const done = await pull.write(root, items);
  a.deepEqual(done.written, names);
  for (const n of names)
    a.equal(fs.readFileSync(path.join(web, n), "utf8"), sap[n]);
  // The files are on disk, the baseline and the plan are as before.
  const next = pull.patched(base, items, done.written, await staged());
  a.deepEqual(next, base);
  const after = plan(await staged(), "B", idx(sap), next);
  for (const k of ["upload", "conflicts", "added", "modified", "unchanged"])
    a.deepEqual(after[k], before[k], k);
  a.deepEqual(after.deleted.sort(), before.deleted.sort());
  // A file a deployment takes gets its entry, and nothing is uploaded.
  const more = await pull.collect(
    root,
    ["new-on-sap.js"],
    pv.index,
    async (n) => Buffer.from(sap[n]),
  );
  await pull.write(root, more);
  const last = pull.patched(next, more, ["new-on-sap.js"], await staged());
  a.equal(last.index["new-on-sap.js"], pv.index["new-on-sap.js"]);
  const end = plan(await staged(), "B", idx(sap), last);
  a.deepEqual(end.upload, []);
  a.deepEqual(end.conflicts, []);
});

test("Simulation: a pull reads the content the simulator kept", async (t) => {
  const target = {
    system: "SIM",
    client: "000",
    user: "me",
    pkg: "$TMP",
    request: "",
    bsp: "ZTEST",
  };
  const files = new Map([
    ["a.js", Buffer.from("one\r\ntwo\r\n")],
    ["gone-locally.js", Buffer.from("still on simulated SAP\n")],
    [preload, Buffer.from("preload")],
  ]);
  const sim = new Simulator("$TMP", "Test", []);
  await deploy(
    sim,
    target,
    files,
    plan(files, "b", await sim.inventory(), undefined, true),
    { completed: [], failed: [], uncertain: [], result: "Running" },
    async () => {},
  );
  const saved = JSON.parse(
    JSON.stringify({ index: await sim.inventory(), bodies: sim.bodies }),
  );
  const { root, web } = project(t, { "a.js": "local\n" });
  const read = async (n) =>
    new Simulator("", "", [], saved.index, false, saved.bodies).body(n);
  const items = await pull.collect(
    root,
    ["a.js", "gone-locally.js"],
    saved.index,
    read,
  );
  a.deepEqual(
    items.map((i) => [i.exists, i.changed]),
    [
      [true, false],
      [false, false],
    ],
  );
  await pull.write(root, items);
  a.deepEqual(fs.readFileSync(path.join(web, "a.js")), files.get("a.js"));
  a.deepEqual(
    fs.readFileSync(path.join(web, "gone-locally.js")),
    files.get("gone-locally.js"),
  );
  // Content that was not kept is an error, never an empty local file.
  const old = async (n) => new Simulator("", "", [], saved.index).body(n);
  await fails(
    pull.collect(root, ["a.js"], saved.index, old),
    /^No simulated content for this file/,
  );
  a.deepEqual(fs.readFileSync(path.join(web, "a.js")), files.get("a.js"));
});

test("a pull holds at most 64 MiB of file content in memory (SA-09)", async (t) => {
  const { root, web } = project(t, { "a.js": "1" });
  a.equal(pull.MAX_PULL_BYTES, 64 * 1024 * 1024);
  const big = Buffer.alloc(pull.MAX_PULL_BYTES / 2 + 1, 0x61);
  const read = [];
  await fails(
    pull.collect(root, ["a.js", "b.js", "c.js"], {}, async (n) => {
      read.push(n);
      return big;
    }),
    /^Too large to pull at once$/,
  );
  // Stopped at the file that crossed the limit; nothing was written.
  a.deepEqual(read, ["a.js", "b.js"]);
  a.deepEqual(fs.readdirSync(web).sort(), ["a.js", "manifest.json"]);
  a.equal(fs.readFileSync(path.join(web, "a.js"), "utf8"), "1");
});

test(
  "a replaced file keeps its mode under any umask; a new file follows it",
  {
    skip: win && "POSIX modes only",
  },
  async (t) => {
    // process.umask() cannot be set in worker threads: one child per mask.
    const { execFileSync } = require("node:child_process");
    for (const [mask, created] of [
      [0o022, 0o644],
      [0o077, 0o600],
    ]) {
      const { dir, root, web } = project(t, { "a.js": "local\n" });
      fs.chmodSync(path.join(web, "a.js"), 0o640);
      const script = `
      process.umask(${mask});
      const pull = require(${JSON.stringify(path.resolve("out/pull.js"))});
      (async () => {
        await pull.replace(${JSON.stringify(root)}, "a.js", Buffer.from("sap\\n"), true);
        await pull.replace(${JSON.stringify(root)}, "b.js", Buffer.from("new\\n"), false);
        const io = { ...require("node:fs/promises"), rename: async () => { throw Object.assign(Error("EPERM"), { code: "EPERM" }); } };
        await pull.replace(${JSON.stringify(root)}, "a.js", Buffer.from("lost\\n"), true, io).then(() => process.exit(3), () => {});
      })().catch((e) => { console.error(e); process.exit(2); });`;
      execFileSync(process.execPath, ["-e", script]);
      const m = (n) => fs.statSync(path.join(web, n)).mode & 0o777;
      a.equal(fs.readFileSync(path.join(web, "a.js"), "utf8"), "sap\n");
      a.equal(m("a.js"), 0o640, "umask " + mask.toString(8));
      a.equal(m("b.js"), created, "umask " + mask.toString(8));
      a.deepEqual(
        Object.keys(tree(dir)).filter((n) => n.includes(".fdm-pull-")),
        [],
        "no temporary file after the failed replacement",
      );
    }
  },
);

test("a local save after the confirmation stops the write: same length, line ends only, or just before the rename", async (t) => {
  const { hash } = require("../out/build");
  const { dir, root, web } = project(t, { "a.js": "// one\n" });
  const file = path.join(web, "a.js");
  const sap = async () => Buffer.from("from SAP\n");
  const changed = /^Local files changed since the confirmation: webapp\/a\.js$/;
  const tmps = () => Object.keys(tree(dir)).filter((n) => /\.tmp$/.test(n));
  let [item] = await pull.collect(root, ["a.js"], {}, sap);
  // The raw bytes, not the digest that reads CRLF as LF.
  a.deepEqual(item.held, { sha: hash(Buffer.from("// one\n")), size: 7 });
  for (const saved of ["// two\n", "// one\r\n"]) {
    fs.writeFileSync(file, saved);
    const r = await pull.write(root, [item]);
    a.deepEqual(r.written, []);
    a.match(r.error.message, changed);
    a.ok(r.error instanceof pull.LocalChanged);
    a.equal(fs.readFileSync(file, "utf8"), saved);
    fs.writeFileSync(file, "// one\n");
  }
  // Saved while the temporary file is written: the rename does not happen.
  const late = {
    ...fsp,
    writeFile: async (f, b, o) => {
      await fsp.writeFile(f, b, o);
      fs.writeFileSync(file, "// two\n");
    },
  };
  const r = await pull.write(root, [item], late);
  a.match(r.error.message, changed);
  a.equal(fs.readFileSync(file, "utf8"), "// two\n");
  a.deepEqual(tmps(), []);
  // An editor that holds unsaved changes of the file, even when it gets
  // them only after the temporary file was written.
  fs.writeFileSync(file, "// one\n");
  [item] = await pull.collect(root, ["a.js"], {}, sap);
  let dirty = false;
  const typing = {
    ...fsp,
    writeFile: async (f, b, o) => {
      await fsp.writeFile(f, b, o);
      dirty = true;
    },
  };
  const seen = [];
  const busy = (f) => (seen.push(f), dirty ? "unsaved" : undefined);
  const e = (await pull.write(root, [item], typing, busy)).error;
  a.match(e.message, /^Save or revert your changes first: webapp\/a\.js$/);
  a.ok(e instanceof pull.LocalChanged);
  a.equal(seen.at(-1), file);
  a.equal(fs.readFileSync(file, "utf8"), "// one\n");
  a.deepEqual(tmps(), []);
  // Unchanged and not open: written.
  dirty = false;
  a.deepEqual(await pull.write(root, [item], fsp, busy), {
    written: ["a.js"],
    error: undefined,
  });
  a.equal(fs.readFileSync(file, "utf8"), "from SAP\n");
});

test("several files: a local save of the second keeps it and its baseline entry; the first is pulled", async (t) => {
  const { root, web } = project(t, { "a.js": "1", "b.js": "2" });
  const base = { index: { "a.js": "old a", "b.js": "old b" }, build: "" };
  const items = await pull.collect(root, ["a.js", "b.js"], {}, async (n) =>
    Buffer.from("sap " + n),
  );
  fs.writeFileSync(path.join(web, "b.js"), "3");
  const r = await pull.write(root, items);
  a.deepEqual(r.written, ["a.js"]);
  a.match(
    r.error.message,
    /^Local files changed since the confirmation: webapp\/b\.js$/,
  );
  a.equal(fs.readFileSync(path.join(web, "a.js"), "utf8"), "sap a.js");
  a.equal(fs.readFileSync(path.join(web, "b.js"), "utf8"), "3");
  a.deepEqual(pull.patched(base, items, r.written, new Set()).index, {
    "a.js": digest(Buffer.from("sap a.js")),
    "b.js": "old b",
  });
});

test("several files: a local save of the middle one keeps it and every later file, on disk and in the baseline", async (t) => {
  const { root, web } = project(t, { "a.js": "1", "b.js": "2", "c.js": "3" });
  const names = ["a.js", "b.js", "c.js"];
  const base = { index: { "a.js": "A", "b.js": "B", "c.js": "C" }, build: "" };
  const items = await pull.collect(root, names, {}, async (n) =>
    Buffer.from("sap " + n),
  );
  fs.unlinkSync(path.join(web, "b.js"));
  const r = await pull.write(root, items);
  a.deepEqual(r.written, ["a.js"]);
  a.ok(r.error instanceof pull.LocalChanged, "a deleted file is a change");
  a.equal(fs.existsSync(path.join(web, "b.js")), false);
  a.equal(fs.readFileSync(path.join(web, "c.js"), "utf8"), "3");
  a.deepEqual(pull.patched(base, items, r.written, new Set()).index, {
    "a.js": digest(Buffer.from("sap a.js")),
    "b.js": "B",
    "c.js": "C",
  });
});

test("pullMany: one stale row refuses all; generated and tool files are left out", () => {
  const pv = {
    id: "p1",
    root: "/w/app",
    source: "webapp",
    index: { "a.js": "1", "b.js": "2", "x.config.js": "3", [preload]: "4" },
    conflicts: ["a.js", "x.config.js", preload],
    kept: ["b.js"],
  };
  const r = (file, id = "p1") => ({ root: "/w/app", preview: id, file });
  a.deepEqual(
    pull.pullMany(pv, [r("a.js"), r("b.js"), r(preload), r("x.config.js")]),
    { names: ["a.js", "b.js"], left: 2 },
  );
  a.equal(pull.pullMany(pv, [r("a.js"), r("b.js", "p0")]), undefined);
  a.equal(pull.pullMany(pv, [r(preload)]), undefined);
  // A group selected with its files adds nothing.
  a.deepEqual(
    pull.pullMany(pv, [r("a.js"), { root: "/w/app", preview: "p1" }]),
    { names: ["a.js"], left: 0 },
  );
});
