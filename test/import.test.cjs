const { test } = require("node:test"),
  a = require("node:assert/strict"),
  fs = require("node:fs/promises"),
  path = require("node:path");
const { importBsp, localSafe } = require("../out/importer");
const { hash, digest, snapshot } = require("../out/build");

// Read-only fake of the ADT filestore (listing feeds and raw file bytes).
function fakeReader(bsp, files) {
  const calls = [];
  const folders = new Set();
  for (const f of Object.keys(files)) {
    const parts = f.split("/");
    for (let i = 1; i < parts.length; i++)
      folders.add(parts.slice(0, i).join("/"));
  }
  const reply = (status, body = Buffer.alloc(0)) => ({
    status,
    headers: {},
    body: Buffer.from(body),
  });
  return {
    calls,
    async read(u) {
      calls.push(u);
      const full = decodeURIComponent(/objects\/([^/?]+)\/content/.exec(u)[1]);
      const rel = full === bsp ? "" : full.slice(bsp.length + 1);
      if (rel === "" || folders.has(rel)) {
        const kids = [...folders]
          .map((p) => [p, "folder"])
          .concat(Object.keys(files).map((p) => [p, "file"]))
          .filter(([p]) => p.slice(0, Math.max(0, p.lastIndexOf("/"))) === rel);
        return reply(
          200,
          "<feed>" +
            kids
              .map(
                ([p, t]) =>
                  `<entry><title>${bsp}/${p}</title><category term="${t}"/></entry>`,
              )
              .join("") +
            "</feed>",
        );
      }
      return rel in files ? reply(200, files[rel]) : reply(404);
    },
  };
}
const app = {
  "manifest.json": '{"sap.app":{"id":"demo.imported"}}',
  "Component.js": "sap.ui.define([],function(){});\r\n",
  "view/Main.view.xml": "<mvc:View/>",
  "img/logo.png": Buffer.from([0x89, 0x50, 0x4e, 0x47, 0, 13, 10, 0xff]),
  "Component-preload.js": "preload",
};

test("import writes byte-exact files, scaffolding and the remote index", async (t) => {
  const dir = await fs.mkdtemp(path.resolve("test/tmp-imp-"));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const dest = path.join(dir, "zapp");
  const s = fakeReader("ZAPP", app);
  const seen = [];
  const r = await importBsp(s, "ZAPP", true, dest, (d, n) =>
    seen.push(d + "/" + n),
  );
  a.equal(r.files, 5);
  a.equal(r.id, "demo.imported");
  a.deepEqual(r.generated, ["ui5.yaml", "package.json"]);
  a.equal(r.built, false);
  a.equal(seen.at(-1), "5/5");
  for (const [n, b] of Object.entries(app)) {
    const local = await fs.readFile(path.join(dest, "webapp", n));
    a.equal(hash(local), hash(Buffer.from(b)), n);
    a.equal(r.index[n], digest(Buffer.from(b)));
  }
  a.match(
    await fs.readFile(path.join(dest, "ui5.yaml"), "utf8"),
    /name: demo\.imported/,
  );
  a.equal(
    JSON.parse(await fs.readFile(path.join(dest, "package.json"))).version,
    "1.0.0",
  );
  // The imported project is a valid deploy source for the snapshot step.
  const snap = await snapshot(dest);
  a.equal(snap.id, "demo.imported");
  a.ok(!snap.files.has("Component-preload.js"));
  a.ok(
    s.calls.every((u) =>
      u.startsWith("/sap/bc/adt/filestore/ui5-bsp/objects/"),
    ),
  );
});
test("import refuses non-empty targets and missing apps, never overwrites", async (t) => {
  const dir = await fs.mkdtemp(path.resolve("test/tmp-imp-"));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  await fs.writeFile(path.join(dir, "keep.txt"), "mine");
  await a.rejects(
    importBsp(fakeReader("ZAPP", app), "ZAPP", true, dir),
    /not empty/,
  );
  a.equal(await fs.readFile(path.join(dir, "keep.txt"), "utf8"), "mine");
  const empty = {
    async read() {
      return { status: 404, headers: {}, body: Buffer.alloc(0) };
    },
  };
  await a.rejects(
    importBsp(empty, "ZAPP", true, path.join(dir, "x")),
    /not found/,
  );
  await a.rejects(
    importBsp(empty, "ZAPP", false, path.join(dir, "y")),
    /not advertised/,
  );
  await a.rejects(
    importBsp(empty, "bad name", true, path.join(dir, "z")),
    /Invalid BSP/,
  );
});
test("unsafe or colliding remote names are rejected before any write", async (t) => {
  for (const bad of ["con.js", "a/NUL", "x.", "a /b", 'q"x', "lpt1.txt"])
    a.throws(() => localSafe(bad), /Unsafe remote file name/, bad);
  localSafe("controller/Main.controller.js");
  const dir = await fs.mkdtemp(path.resolve("test/tmp-imp-"));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const dest = path.join(dir, "out");
  await a.rejects(
    importBsp(
      fakeReader("ZAPP", { "a.js": "1", "A.js": "2" }),
      "ZAPP",
      true,
      dest,
    ),
    /Case-colliding/,
  );
  await a.rejects(
    importBsp(
      fakeReader("ZAPP", { "aux.js": "1" }),
      "ZAPP",
      true,
      path.join(dir, "o2"),
    ),
    /Unsafe remote file name/,
  );
  await a.rejects(fs.access(path.join(dir, "o2", "webapp")));
});
test("build output is flagged", async (t) => {
  const dir = await fs.mkdtemp(path.resolve("test/tmp-imp-"));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const r = await importBsp(
    fakeReader("ZAPP", { ...app, "Component-dbg.js": "x" }),
    "ZAPP",
    true,
    path.join(dir, "b"),
  );
  a.equal(r.built, true);
});
test("application catalogue parser: names, descriptions, hostile input", () => {
  const { parseApps } = require("../out/filestore");
  const e = (t, s, term = "folder") =>
    `<atom:entry><atom:category term="${term}"/><atom:summary type="text">${s}</atom:summary><atom:title>${t}</atom:title></atom:entry>`;
  const apps = parseApps(
    `<atom:feed>${e("ZB_APP", "B &amp; more")}${e("/ABC/APP1", "Namespaced")}${e("ZA", "")}${e("bad name", "x")}${e("ZFILE", "x", "file")}</atom:feed>`,
  );
  a.deepEqual(apps, [
    { name: "/ABC/APP1", description: "Namespaced" },
    { name: "ZA", description: "" },
    { name: "ZB_APP", description: "B & more" },
  ]);
  a.throws(() => parseApps("<atom:feed>"), /Unexpected document/);
  a.throws(() => parseApps("<!DOCTYPE x><atom:feed></atom:feed>"));
  a.throws(
    () => parseApps('<atom:feed><atom:link rel="next" href="x"/></atom:feed>'),
    /Paged/,
  );
});

test("a cancelled import stops reading and removes what it wrote (SA-08)", async (t) => {
  const { Cancelled } = require("../out/build");
  const dir = await fs.mkdtemp(path.resolve("test/tmp-imp-"));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const ls = async (d) => (await fs.readdir(d)).sort();
  // Cancel after the second file: the new folder is gone again.
  let s = fakeReader("ZAPP", app);
  let done = 0;
  await a.rejects(
    importBsp(
      s,
      "ZAPP",
      true,
      path.join(dir, "new"),
      (d) => (done = d),
      1,
      () => done >= 2,
    ),
    Cancelled,
  );
  a.equal(done, 2);
  a.deepEqual(await ls(dir), []);
  const reads = s.calls.length;
  a.ok(reads < 3 + Object.keys(app).length, "no read after the cancel");
  // An empty folder that was there before stays, empty.
  await fs.mkdir(path.join(dir, "empty"));
  done = 0;
  await a.rejects(
    importBsp(
      fakeReader("ZAPP", app),
      "ZAPP",
      true,
      path.join(dir, "empty"),
      (d) => (done = d),
      1,
      () => done >= 1,
    ),
    Cancelled,
  );
  a.deepEqual(await ls(dir), ["empty"]);
  a.deepEqual(await ls(path.join(dir, "empty")), []);
  // Cancel while the folders are listed: nothing is created or read further.
  s = fakeReader("ZAPP", app);
  await a.rejects(
    importBsp(
      s,
      "ZAPP",
      true,
      path.join(dir, "early"),
      undefined,
      1,
      () => s.calls.length >= 1,
    ),
    Cancelled,
  );
  a.equal(s.calls.length, 1);
  a.deepEqual(await ls(dir), ["empty"]);
  // Cancel after the last file: no scaffolding, nothing left.
  done = 0;
  await a.rejects(
    importBsp(
      fakeReader("ZAPP", app),
      "ZAPP",
      true,
      path.join(dir, "late"),
      (d) => (done = d),
      1,
      () => done >= Object.keys(app).length,
    ),
    Cancelled,
  );
  a.deepEqual(await ls(dir), ["empty"]);
  // A folder with content is refused before the cancel is even asked, and
  // is never touched.
  await fs.mkdir(path.join(dir, "mine"));
  await fs.writeFile(path.join(dir, "mine", "keep.txt"), "mine");
  await a.rejects(
    importBsp(
      fakeReader("ZAPP", app),
      "ZAPP",
      true,
      path.join(dir, "mine"),
      undefined,
      1,
      () => true,
    ),
    /not empty/,
  );
  a.equal(
    await fs.readFile(path.join(dir, "mine", "keep.txt"), "utf8"),
    "mine",
  );
});
