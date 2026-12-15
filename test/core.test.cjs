const { test } = require("node:test"),
  a = require("node:assert/strict"),
  fs = require("node:fs/promises"),
  path = require("node:path");
const { prepare, snapshot, hash, safe, preload } = require("../out/build");
const {
  Simulator,
  createTransport,
  deploy,
  key,
  plan,
} = require("../out/core");
const target = {
  system: "SIM",
  client: "000",
  user: "me",
  pkg: "$TMP",
  request: "",
  bsp: "ZTEST",
};
const journal = () => ({
  completed: [],
  failed: [],
  uncertain: [],
  result: "Running",
});
const repo = () => new Simulator("$TMP", "Test", []);
const small = new Map([
  ["a", Buffer.from("1")],
  ["b", Buffer.from("2")],
  [preload, Buffer.from("3")],
]);
async function fixture(t) {
  const dir = await fs.mkdtemp(path.resolve("test/tmp-"));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  await fs.cp("test/freestyle", dir, { recursive: true });
  return dir;
}
test("SHA-256 and traversal rejection", () => {
  a.equal(
    hash("abc"),
    "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
  );
  for (const p of ["../bad", "/bad", "a\\b", "a/%2e", "a//b"])
    a.throws(() => safe(p));
});
test("baseline isolation", () => {
  a.equal(
    new Set(
      [
        target,
        ...["system", "client", "bsp"].map((k) => ({ ...target, [k]: "X" })),
      ]
        .map((t) => key(t, "a"))
        .concat(key(target, "b")),
    ).size,
    5,
  );
});
test("real UI5 Elements build", async () =>
  a.ok(
    (await prepare(path.resolve("test/elements"))).files.get(preload).length >
      50,
  ));
test("200 originals, binary, four-file delta, add, deletion, no changes and stale preview", async (t) => {
  const dir = await fixture(t),
    write = (n, b) => fs.writeFile(path.join(dir, "webapp", n), b);
  const names = ["Main.controller.js", "Detail.controller.js", "Main.view.xml"];
  for (const n of names)
    await write(
      n,
      n.endsWith("xml") ? "<View/>" : "var value = 1; // original",
    );
  const bytes = Buffer.from([0, 255, 145]);
  await write("image.png", bytes);
  for (let i = 0; i < 194; i++) await write(i + ".txt", "hello");
  await write("x.map", "excluded");
  await write("x-dbg.js", "excluded");
  const r = repo(),
    sent = [];
  r.put = async (n, b, h) => {
    sent.push(n);
    await Simulator.prototype.put.call(r, n, b, h);
  };
  let base;
  async function cycle() {
    sent.length = 0;
    const { files, build } = await prepare(dir);
    const p = plan(files, build, await r.inventory(), base, !base);
    base = await deploy(r, target, files, p, journal(), async () => {});
    return p;
  }
  await cycle();
  a.equal(sent.length, 201);
  a.equal(sent.at(-1), preload);
  a.equal(r.index["image.png"], hash(bytes));
  a.equal(r.index[names[0]], hash("var value = 1; // original"));
  a.ok(!r.index["x.map"] && !r.index["x-dbg.js"]);
  for (const n of names)
    await write(n, n.endsWith("xml") ? '<View id="x"/>' : "var value = 2;");
  await cycle();
  a.deepEqual(sent, [...names.sort(), preload]);
  await write("New.controller.js", "var x=3;");
  await cycle();
  a.deepEqual(sent, ["New.controller.js", preload]);
  await fs.unlink(path.join(dir, "webapp/New.controller.js"));
  a.deepEqual((await cycle()).deleted, ["New.controller.js"]);
  a.deepEqual(sent, [preload]);
  a.ok(r.index["New.controller.js"]);
  await cycle();
  a.equal(sent.length, 0);
  const preview = await prepare(dir);
  await write("a.txt", "late");
  await a.rejects(preview.verify);
});
test("bad UI5 configuration stops preparation and symlinks blocked", async (t) => {
  const dir = await fixture(t);
  await fs.writeFile(path.join(dir, "ui5.yaml"), "broken: [");
  await a.rejects(prepare(dir), /Preload/);
  // Windows file symlinks need elevation; a directory junction exercises the
  // same link rejection everywhere.
  await fs.mkdir(path.join(dir, "linked"));
  await fs.symlink(
    path.join(dir, "linked"),
    path.join(dir, "webapp/link"),
    "junction",
  );
  await a.rejects(snapshot(dir), /Linked/);
});
test("missing baseline and third-party conflict block writes", async () => {
  const r = repo(),
    p = plan(small, "1", {});
  await a.rejects(
    deploy(r, target, small, p, journal(), async () => {}),
    /baseline/,
  );
  r.index.a = "external";
  const delta = plan(small, "1", await r.inventory(), p.next);
  a.ok(delta.conflicts.includes("a"));
  await a.rejects(
    deploy(r, target, small, delta, journal(), async () => {}),
    /conflict/,
  );
  a.equal(r.index.a, "external");
});
test("transport task, release, mismatch and lock checks", async () => {
  const x = createTransport("demo", "me", "ZFIORI"),
    t = { ...target, pkg: x.pkg, request: x.label };
  const r = new Simulator(x.pkg, "demo", [x]);
  await r.validate(t);
  await a.rejects(r.validate({ ...t, user: "other" }));
  await a.rejects(r.validate(target));
  r.locked = true;
  await a.rejects(r.validate(t));
  r.locked = false;
  x.status = "Released";
  await a.rejects(r.validate(t));
});
test("partial failure, write-ahead journal and readback retry", async () => {
  const r = repo(),
    j = journal(),
    records = [];
  const initial = plan(small, "1", {}, undefined, true);
  await deploy(r, target, small, initial, journal(), async () => {});
  const files = new Map([...small].map(([n, b]) => [n, Buffer.concat([b, b])]));
  const p = plan(files, "2", await r.inventory(), initial.next);
  r.put = async (n, b, h) => {
    if (n === preload) throw Error();
    await Simulator.prototype.put.call(r, n, b, h);
  };
  await a.rejects(
    deploy(r, target, files, p, j, async () =>
      records.push(structuredClone(j)),
    ),
  );
  a.deepEqual(j.completed, ["a", "b"]);
  a.deepEqual(j.failed, [preload]);
  a.deepEqual(records.at(-2).uncertain, [preload]);
  const retry = plan(files, "2", await r.inventory(), initial.next);
  a.deepEqual(retry.upload, [preload]);
  delete r.put;
  await deploy(r, target, files, retry, journal(), async () => {});
});
test("lost acknowledgment reconciled by digest", async () => {
  const r = repo(),
    j = journal();
  r.put = async (n, b, h) => {
    await Simulator.prototype.put.call(r, n, b, h);
    throw Error();
  };
  await a.rejects(
    deploy(
      r,
      target,
      small,
      plan(small, "1", {}, undefined, true),
      j,
      async () => {},
    ),
  );
  a.deepEqual(j.completed, ["a"]);
  a.equal(j.result, "Interrupted");
});
test("config-only change forces preload, unchanged file drift blocks execution", async () => {
  const r = repo();
  const b = plan(small, "A", {}, undefined, true);
  await deploy(r, target, small, b, journal(), async () => {});
  const p = plan(small, "B", await r.inventory(), b.next);
  a.deepEqual(p.upload, [preload]);
  r.index.a = "changed";
  await a.rejects(
    deploy(r, target, small, p, journal(), async () => {}),
    /Remote changed/,
  );
});
test("failed ambiguous readback remains uncertain", async () => {
  const r = repo(),
    j = journal();
  r.put = async (n) => {
    r.index[n] = "unknown";
    throw Error();
  };
  await a.rejects(
    deploy(
      r,
      target,
      small,
      plan(small, "1", {}, undefined, true),
      j,
      async () => {},
    ),
  );
  a.deepEqual(j.uncertain, ["a"]);
  a.equal(j.result, "Interrupted");
});
test("final acknowledgment lost: reconcile matching state without repeating write", async () => {
  const r = repo(),
    j = journal(),
    p = plan(small, "1", {}, undefined, true);
  r.put = async (n, b, h) => {
    await Simulator.prototype.put.call(r, n, b, h);
    if (n === preload) throw Error();
  };
  await a.rejects(deploy(r, target, small, p, j, async () => {}));
  a.equal(j.result, "Interrupted");
  a.equal(require("../out/core").matches(await r.inventory(), p.next), true);
});
