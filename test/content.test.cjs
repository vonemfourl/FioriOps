// The store of common versions: src/content.ts and its encryption.
const test = require("node:test"),
  a = require("node:assert/strict"),
  fs = require("node:fs"),
  os = require("node:os"),
  path = require("node:path");
const { ContentStore, DAYS, MAX_FILE, QUOTA } = require("../out/content");
const { digest } = require("../out/build");
const { seal, unseal } = require("../out/vault");

const scope = { root: "/w/app", system: "S", client: "100", bsp: "ZAPP" };
const meta = { pkg: "$TMP", app: "demo.app" };
function store(t, o = {}) {
  const dir = o.dir ?? fs.mkdtempSync(path.join(os.tmpdir(), "fdm-content-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const held = o.held ?? new Map();
  const secrets = {
    get: async (k) => held.get(k),
    store: async (k, v) => void held.set(k, v),
    delete: async (k) => void held.delete(k),
  };
  return { dir, held, s: new ContentStore(dir, secrets, o.now) };
}
const files = (o) => Object.entries(o).map(([n, s]) => [n, Buffer.from(s)]);
const agreed = (list) =>
  Object.fromEntries(list.map(([n, b]) => [n, digest(b)]));
const put = (s, o, m = meta, at = scope) => {
  const list = files(o);
  return s.record(at, m, list, agreed(list));
};
const all = (dir) =>
  fs
    .readdirSync(dir, { recursive: true, withFileTypes: true })
    .map((e) => ({ e, p: path.join(e.parentPath, e.name) }));
const TEXT = "sap.ui.define('MARKER')\n";
const D = digest(Buffer.from(TEXT));

test("a copy comes back only for its folder, target, path, digest and application", async (t) => {
  const { s } = store(t);
  await put(s, { "a.js": TEXT });
  a.equal(String(await s.base(scope, meta, "a.js", D)), TEXT);
  const has = await s.has(scope, meta);
  a.equal(has("a.js", D), true);
  a.equal(has("a.js", undefined), false);
  a.equal(has("toString", D), false);
  for (const [sc, m, n, d] of [
    [{ ...scope, client: "200" }, meta, "a.js", D],
    [{ ...scope, root: "/w/b" }, meta, "a.js", D],
    [{ ...scope, bsp: "ZB" }, meta, "a.js", D],
    [scope, { ...meta, app: "other.app" }, "a.js", D],
    [scope, { ...meta, pkg: "ZPKG" }, "a.js", D],
    [scope, meta, "b.js", D],
    [scope, meta, "a.js", digest(Buffer.from("x"))],
  ]) {
    a.equal(await s.base(sc, m, n, d), undefined);
    a.equal((await s.has(sc, m))(n, d), false);
  }
  // An import does not know the package.
  await put(
    s,
    { "a.js": TEXT },
    { pkg: "", app: "demo.app" },
    { ...scope, bsp: "ZI" },
  );
  a.ok(await s.base({ ...scope, bsp: "ZI" }, meta, "a.js", D));
  // Another application in the same BSP starts afresh.
  await put(s, { "b.js": TEXT }, { ...meta, app: "other.app" });
  a.equal(await s.base(scope, meta, "a.js", D), undefined);
});
test("not kept: the preload, binary and large files, unsafe names, content that was not agreed", async (t) => {
  const { s } = store(t);
  const list = [
    ...files({ "Component-preload.js": TEXT, "../x.js": TEXT }),
    ["i.png", Buffer.from([137, 80, 78, 71, 0])],
    ["big.js", Buffer.alloc(MAX_FILE + 1, "a")],
  ];
  await s.record(scope, meta, list, agreed(list));
  await s.record(scope, meta, files({ "c.js": "local edit" }), { "c.js": D });
  a.equal((await s.usage()).files, 0);
});
test("on disk: encrypted, no names or content, private modes", async (t) => {
  const { s, dir, held } = store(t);
  await put(s, { "secretname.js": TEXT });
  a.equal(held.size, 1);
  for (const { e, p } of all(dir)) {
    a.doesNotMatch(p, /secretname|\.tmp$/);
    if (e.isFile())
      a.ok(!/MARKER|secretname/.test(fs.readFileSync(p, "latin1")));
    if (process.platform !== "win32")
      a.equal(fs.statSync(p).mode & 0o777, e.isFile() ? 0o600 : 0o700);
  }
});
test("a damaged or linked copy is missing; without its key nothing is readable and a new key starts afresh", async (t) => {
  const { s, dir, held } = store(t);
  await put(s, { "a.js": TEXT, "b.js": "b\n" });
  const blobs = path.join(dir, "content-v1", "blobs");
  for (const f of fs.readdirSync(blobs)) {
    const p = path.join(blobs, f),
      b = fs.readFileSync(p);
    b[b.length - 1] ^= 1;
    fs.writeFileSync(p, b);
  }
  a.equal(await s.base(scope, meta, "a.js", D), undefined);
  a.equal((await s.usage()).files, 1, "the damaged copy is removed");
  if (process.platform !== "win32") {
    await put(s, { "a.js": TEXT });
    for (const f of fs.readdirSync(blobs)) {
      const p = path.join(blobs, f),
        q = path.join(dir, f);
      fs.renameSync(p, q);
      fs.symlinkSync(q, p);
    }
    a.equal(await s.base(scope, meta, "a.js", D), undefined);
  }
  held.clear();
  const again = store(t, { dir, held });
  a.equal(await again.s.base(scope, meta, "a.js", D), undefined);
  a.equal(held.size, 0, "reading makes no key");
  await put(again.s, { "c.js": TEXT });
  a.equal((await again.s.usage()).files, 1);
});
test("purge: 90 days, then the quota with the oldest first; clear removes all", async (t) => {
  let now = 1e12;
  const { s, dir } = store(t, { now: () => now });
  await put(s, { "old.js": "old\n" });
  now += (DAYS - 1) * 864e5;
  await put(s, { "a.js": TEXT });
  now += 2 * 864e5;
  a.equal(
    (await s.has(scope, meta))("old.js", digest(Buffer.from("old\n"))),
    false,
  );
  await s.purge();
  a.equal((await s.usage()).files, 1);
  a.ok(await s.base(scope, meta, "a.js", D));
  const big = (i) => Buffer.alloc(MAX_FILE, String(i % 10) + "abc" + i + ";\n");
  const list = Array.from({ length: QUOTA / MAX_FILE }, (_, i) => [
    "f" + i + ".js",
    big(i),
  ]);
  now++;
  await s.record(scope, meta, list, agreed(list));
  a.equal(await s.base(scope, meta, "a.js", D), undefined, "the oldest goes");
  a.equal((await s.usage()).files, QUOTA / MAX_FILE);
  await s.clear();
  a.ok(!fs.existsSync(path.join(dir, "content-v1")));
  await put(s, { "a.js": TEXT });
  a.ok(await s.base(scope, meta, "a.js", D), "usable again");
});
test("seal: bound to its place and key", () => {
  const key = Buffer.alloc(32, 1);
  const x = seal(key, "here", Buffer.from("text"));
  a.equal(String(unseal(key, "here", x)), "text");
  for (const f of [
    () => unseal(key, "there", x),
    () => unseal(Buffer.alloc(32, 2), "here", x),
    () => unseal(key, "here", x.subarray(0, 20)),
    () =>
      unseal(key, "here", Buffer.from("plain text that is long enough ....")),
  ])
    a.throws(f, /damaged or its key is gone/);
});
