const { test, describe } = require("node:test"),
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
test("a config-only change with an identical preload uploads nothing; drift of an unchanged file still blocks execution", async () => {
  const r = repo();
  const b = plan(small, "A", {}, undefined, true);
  await deploy(r, target, small, b, journal(), async () => {});
  const p = plan(small, "B", await r.inventory(), b.next);
  a.deepEqual(p.upload, []);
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

// ---- Safe cancel (spec 004) ----------------------------------------------
const { Cancelled } = require("../out/build");
const { cancelText, simPace } = require("../out/core");
/** A simulator that counts its writes. */
function counting(r = repo()) {
  const puts = [];
  r.put = async (n, b, h) => {
    puts.push(n);
    await Simulator.prototype.put.call(r, n, b, h);
  };
  return { r, puts };
}
test("cancel before the first file: zero writes, Cancelled saved before the error", async () => {
  const { r, puts } = counting(),
    j = journal(),
    records = [];
  await a.rejects(
    deploy(
      r,
      target,
      small,
      plan(small, "1", {}, undefined, true),
      j,
      async () => records.push(structuredClone(j)),
      () => true,
    ),
    Cancelled,
  );
  a.deepEqual(puts, []);
  a.deepEqual(await r.inventory(), {});
  a.deepEqual(
    [j.result, j.completed, j.uncertain, j.failed],
    ["Cancelled", [], [], []],
  );
  a.equal(records.at(-1).result, "Cancelled");
});
test("cancel after file N: exactly N writes, nothing uncertain, baseline not returned", async () => {
  const p0 = plan(small, "1", {}, undefined, true);
  for (let n = 0; n < p0.upload.length; n++) {
    const { r, puts } = counting(),
      j = journal(),
      records = [];
    let base;
    await a.rejects(
      (async () => {
        base = await deploy(
          r,
          target,
          small,
          plan(small, "1", {}, undefined, true),
          j,
          async () => records.push(structuredClone(j)),
          () => j.completed.length >= n,
        );
      })(),
      Cancelled,
    );
    a.equal(base, undefined);
    a.deepEqual(puts, p0.upload.slice(0, n));
    a.deepEqual(j.completed, p0.upload.slice(0, n));
    a.deepEqual(j.uncertain, []);
    a.deepEqual(j.failed, []);
    a.equal(j.result, "Cancelled");
    a.deepEqual(records.at(-1), j);
    // Every saved record names at most the one file being written.
    a.ok(records.every((x) => x.uncertain.length <= 1));
    a.deepEqual(Object.keys(await r.inventory()), p0.upload.slice(0, n));
  }
});
test("cancel during a write: that file is finished and read back, the next is not started", async () => {
  const r = repo(),
    j = journal(),
    puts = [],
    reads = [];
  let stop = false;
  r.put = async (n, b, h) => {
    puts.push(n);
    if (n === "a") stop = true; // pressed while "a" is being written
    await Simulator.prototype.put.call(r, n, b, h);
  };
  r.digest = async (n) => {
    reads.push(n);
    return Simulator.prototype.digest.call(r, n);
  };
  const p = plan(small, "1", {}, undefined, true);
  await a.rejects(
    deploy(
      r,
      target,
      small,
      p,
      j,
      async () => {},
      () => stop,
    ),
    Cancelled,
  );
  a.deepEqual(puts, ["a"]);
  a.deepEqual(reads, ["a"]);
  a.equal((await r.inventory()).a, p.next.index.a);
  a.deepEqual([j.completed, j.uncertain, j.result], [["a"], [], "Cancelled"]);
});
test("cancel during the last write or the final verification still ends Verified", async () => {
  const { r, puts } = counting(),
    j = journal(),
    p = plan(small, "1", {}, undefined, true);
  let asked = 0;
  await deploy(
    r,
    target,
    small,
    p,
    j,
    async () => {},
    () => (asked++, false),
  );
  const before = asked;
  // Cancel pressed while the last file is written: nothing is left to stop.
  const r2 = repo(),
    j2 = journal();
  let stop = false;
  r2.put = async (n, b, h) => {
    if (n === preload) stop = true;
    await Simulator.prototype.put.call(r2, n, b, h);
  };
  r2.inventory = async (isCancelled) => {
    // The final verification is not cancellable: it gets no cancel check.
    if (stop) a.equal(isCancelled, undefined);
    return Simulator.prototype.inventory.call(r2);
  };
  await deploy(
    r2,
    target,
    small,
    plan(small, "1", {}, undefined, true),
    j2,
    async () => {},
    () => stop,
  );
  a.equal(j2.result, "Verified");
  a.equal(j.result, "Verified");
  a.equal(puts.length, p.upload.length);
  // Asked once per file, never after the last one.
  a.equal(before, p.upload.length);
});
test("a write that fails after a cancel request is Interrupted, not Cancelled", async () => {
  const r = repo(),
    j = journal();
  let stop = false;
  r.put = async (n) => {
    stop = true;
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
      () => stop,
    ),
    /Upload interrupted/,
  );
  a.equal(j.result, "Interrupted");
  a.deepEqual(j.uncertain, ["a"]);
});
test("cancel while the remote is read before the first write: zero writes, Cancelled", async () => {
  const { r, puts } = counting(),
    j = journal();
  r.inventory = async (isCancelled) => {
    if (isCancelled?.()) throw new Cancelled();
    return Simulator.prototype.inventory.call(r);
  };
  await a.rejects(
    deploy(
      r,
      target,
      small,
      plan(small, "1", {}, undefined, true),
      j,
      async () => {},
      () => true,
    ),
    Cancelled,
  );
  a.deepEqual(puts, []);
  a.equal(j.result, "Cancelled");
});
test("retry after a cancel in Simulation: only the rest is uploaded, then Verified", async () => {
  // Existing BSP with a baseline.
  const { r, puts } = counting();
  const first = plan(small, "1", {}, undefined, true);
  const base = await deploy(r, target, small, first, journal(), async () => {});
  const files = new Map([...small].map(([n, b]) => [n, Buffer.concat([b, b])]));
  const j = journal();
  puts.length = 0;
  await a.rejects(
    deploy(
      r,
      target,
      files,
      plan(files, "2", await r.inventory(), base),
      j,
      async () => {},
      () => j.completed.length === 1,
    ),
    Cancelled,
  );
  a.deepEqual(puts, ["a"]);
  puts.length = 0;
  // The cancelled run did not move the baseline.
  const retry = plan(files, "2", await r.inventory(), base);
  a.deepEqual(retry.conflicts, []);
  a.deepEqual(retry.upload, ["b", preload]);
  const j2 = journal();
  await deploy(r, target, files, retry, j2, async () => {});
  a.deepEqual(puts, ["b", preload]);
  a.equal(j2.result, "Verified");
  // New BSP, cancelled after one file: the retry has no baseline and compares
  // directly with the simulated SAP, as the extension does.
  const n = counting(),
    j3 = journal();
  await a.rejects(
    deploy(
      n.r,
      target,
      small,
      plan(small, "1", {}, undefined, true),
      j3,
      async () => {},
      () => j3.completed.length === 1,
    ),
    Cancelled,
  );
  n.puts.length = 0;
  const remote = await n.r.inventory();
  const rest = plan(small, "1", remote, { index: remote, build: "" });
  a.deepEqual(rest.conflicts, []);
  const j4 = journal();
  await deploy(n.r, target, small, rest, j4, async () => {});
  a.deepEqual(n.puts, ["b", preload]);
  a.equal(j4.result, "Verified");
});
test("cancel message: counts, target, not undone, preload wording", () => {
  a.equal(
    cancelText(4, 12, "ZMY_APP", true),
    "Cancelled. 4 of 12 files were uploaded to ZMY_APP and stay there: cancelling does not undo uploads. The app may still run the previous Component-preload.js until you finish the deployment.",
  );
  a.equal(
    cancelText(1, 3, "ZNEW", false),
    "Cancelled. 1 of 3 files was uploaded to ZNEW and stays there: cancelling does not undo uploads. The app has no Component-preload.js yet and is incomplete until you finish the deployment.",
  );
  a.equal(
    cancelText(0, 12, "ZMY_APP", true),
    "Cancelled. 0 of 12 files were uploaded to ZMY_APP. Nothing was changed there.",
  );
});
test("simulated uploads are paced; the default simulator is not", async () => {
  a.deepEqual([1, 12, 13, 200, 5000].map(simPace), [800, 800, 769, 50, 20]);
  // The pace is a timer in put(); without one, put() starts no timer at all.
  const timers = [],
    real = global.setTimeout;
  global.setTimeout = (f, ms) => (timers.push(ms), real(f, 0));
  try {
    await new Simulator("$TMP", "Test", [], {}, false, {}, undefined, 60).put(
      "a",
      Buffer.from("1"),
      undefined,
    );
    a.deepEqual(timers, [60]);
    await repo().put("a", Buffer.from("1"), undefined);
    a.deepEqual(timers, [60]);
  } finally {
    global.setTimeout = real;
  }
});
test("retry without a baseline overwrites what differs; with a baseline a foreign change is a conflict", async () => {
  const r = repo();
  const base = await deploy(
    r,
    target,
    small,
    plan(small, "1", {}, undefined, true),
    journal(),
    async () => {},
  );
  const files = new Map([...small].map(([n, b]) => [n, Buffer.concat([b, b])]));
  // Cancelled after "a"; then someone else changes "a" and "b" on SAP.
  const j = journal();
  await a.rejects(
    deploy(
      r,
      target,
      files,
      plan(files, "2", await r.inventory(), undefined, true),
      j,
      async () => {},
      () => j.completed.length === 1,
    ),
    Cancelled,
  );
  await r.put("a", Buffer.from("x"), (await r.inventory()).a);
  await r.put("b", Buffer.from("y"), (await r.inventory()).b);
  const remote = await r.inventory();
  // No baseline (as the extension plans it): listed as uploads, no conflict.
  const direct = plan(files, "2", remote, { index: remote, build: "" });
  a.deepEqual(direct.conflicts, []);
  a.deepEqual(direct.upload, ["a", "b", preload]);
  a.deepEqual(direct.modified, ["a", "b"]);
  // With a baseline both foreign changes are conflicts and deploy() refuses.
  const guarded = plan(files, "2", remote, base);
  a.deepEqual(guarded.conflicts, ["a", "b"]);
  await a.rejects(
    deploy(r, target, files, guarded, journal(), async () => {}),
    /Remote conflict/,
  );
  // A change after the retry's own read is refused before any write.
  await r.put("b", Buffer.from("z"), remote.b);
  await a.rejects(
    deploy(r, target, files, direct, journal(), async () => {}),
    /Remote changed/,
  );
  a.equal((await r.inventory()).a, remote.a);
});
test("cancelling the UI5 build stops it and reports Cancelled", async () => {
  const stop = new AbortController();
  const t = Date.now();
  setTimeout(() => stop.abort(), 50);
  await a.rejects(
    prepare(path.resolve("test/elements"), "webapp", false, stop.signal),
    Cancelled,
  );
  a.ok(Date.now() - t < 5000);
});

test("the changes list: each file in one place, conflicts never as uploads or unchanged", () => {
  const { digest } = require("../out/build");
  const files = new Map([
    ["only-sap.js", Buffer.from("mine")],
    ["same.js", Buffer.from("both")],
    ["local.js", Buffer.from("new local")],
    [preload, Buffer.from("preload")],
  ]);
  const d = (s) => digest(Buffer.from(s));
  const base = {
    build: "b1",
    index: {
      "only-sap.js": d("mine"),
      "same.js": d("old"),
      "local.js": d("old local"),
      "gone.js": d("gone"),
      [preload]: d("preload"),
    },
  };
  const remote = {
    "only-sap.js": d("teammate"),
    "same.js": d("both"),
    "local.js": d("old local"),
    "sap-only.js": d("x"),
    [preload]: d("preload"),
  };
  const p = plan(files, "b1", remote, base);
  a.deepEqual(p.conflicts, ["only-sap.js"]);
  a.deepEqual(p.upload, ["local.js"], "SAP already has this preload");
  a.deepEqual(p.unchanged, ["same.js"]);
  a.deepEqual(p.modified.sort(), ["local.js", "same.js"]);
  // gone.js is gone locally and on SAP: it is not "kept on SAP".
  a.deepEqual(p.deleted, ["sap-only.js"]);
  // Full: every file is uploaded, the conflict stays listed.
  const f = plan(files, "b1", remote, base, true);
  a.deepEqual(f.conflicts, ["only-sap.js"]);
  a.deepEqual(f.upload.sort(), [...files.keys()].sort());
  a.deepEqual(f.unchanged, []);
});

test("no baseline, SAP equals the project: nothing to upload, the preload included", () => {
  const { digests } = require("../out/build");
  const remote = digests(small);
  // As the direct comparison plans it: SAP's files are the baseline, with
  // no build fingerprint.
  const p = plan(small, "b1", remote, { index: remote, build: "" });
  a.deepEqual(p.upload, []);
  a.deepEqual(p.conflicts, []);
  // A recorded, different build with an identical preload uploads nothing.
  a.deepEqual(
    plan(small, "b2", remote, { index: remote, build: "b1" }).upload,
    [],
  );
});

test("a preload changed only on SAP is a conflict, uploaded only by Full", () => {
  const { digests } = require("../out/build");
  const mine = digests(small);
  const remote = { ...mine, [preload]: "teammate" };
  const p = plan(small, "b1", remote, { index: mine, build: "b1" });
  a.deepEqual(p.conflicts, [preload]);
  a.deepEqual(p.upload, []);
  const f = plan(small, "b1", remote, { index: mine, build: "b1" }, true);
  a.deepEqual(f.conflicts, [preload]);
  a.equal(f.upload.at(-1), preload);
});

test("a teammate's preload is no conflict once their source changes are in the project", () => {
  const { digests } = require("../out/build");
  const old = digests(small);
  const files = new Map(small).set("a", Buffer.from("theirs, from Git"));
  const now = digests(files);
  const base = { index: old, build: "b1" };
  const remote = { ...old, a: now.a, [preload]: "teammate" };
  const p = plan(files, "b2", remote, base);
  a.deepEqual(p.conflicts, []);
  a.deepEqual(p.replaced, [preload]);
  a.deepEqual(p.upload, [preload]);
  // Another source of theirs is not here yet: both stay conflicts.
  const q = plan(files, "b2", { ...remote, b: "teammate" }, base);
  a.deepEqual(q.conflicts.sort(), ["b", preload].sort());
  a.deepEqual(q.upload, []);
});

test("confirmed(): every confirmed file is planned against the value given for it", () => {
  const { confirmed } = require("../out/core");
  const { digests } = require("../out/build");
  const mine = digests(small);
  const base = { index: { a: "old", b: "old", [preload]: "old" }, build: "b1" };
  const asked = { a: "x", b: null, [preload]: "z" };
  const p = (remote) => plan(small, "b1", remote, confirmed(base, asked));
  const same = p({ a: "x", [preload]: "z" });
  a.deepEqual(same.conflicts, []);
  a.deepEqual(same.upload, ["a", "b", preload]);
  a.ok(mine.a);
  // "a" was changed again and "b" is back since the confirmation.
  const again = p({ a: "y", b: "back", [preload]: "z" });
  a.deepEqual(again.conflicts, ["a", "b"]);
  a.deepEqual(base.index, { a: "old", b: "old", [preload]: "old" });
});

// Spec 025: SAP held B at the last deployment and X when the user confirmed
// to overwrite it with L. What a retry may still do, by what SAP and the
// project hold now.
{
  const { digest, digests } = require("../out/build");
  const core = require("../out/core");
  const h = (s) => digest(Buffer.from(s));
  const P = preload;
  const project = (o) =>
    new Map(Object.entries(o).map(([n, s]) => [n, Buffer.from(s)]));
  const files = project({ "A.js": "L", [P]: "PL" });
  const base = { index: { "A.js": h("B"), [P]: h("P0") }, build: "b1" };
  const approved = { "A.js": { before: h("X"), intended: h("L") } };
  const D = { "D.js": { before: h("X"), intended: null } };
  const withD = { ...base, index: { ...base.index, "D.js": h("B") } };
  const legacy = () => core.approvals({ overwrites: { "A.js": h("X") } });
  const none = project({ [P]: "PL" });
  const rows = [
    // name, remote, what the plan must hold, { a: approvals, f: files, b: base }
    [
      "SAP still holds X: uploaded",
      { "A.js": "X" },
      { up: true, over: ["A.js"] },
    ],
    [
      "a colleague restored B: blocks",
      { "A.js": "B" },
      { conflicts: ["A.js"] },
    ],
    ["SAP holds Y: blocks", { "A.js": "Y" }, { conflicts: ["A.js"] }],
    ["SAP holds L: already written", { "A.js": "L" }, { up: false, over: [] }],
    ["deleted on SAP: blocks", {}, { conflicts: ["A.js"] }],
    [
      "confirmed as absent, now present: blocks",
      { "A.js": "B" },
      { conflicts: ["A.js"] },
      {
        a: () => ({ "A.js": { before: null, intended: h("L") } }),
        b: { index: { [P]: h("P0") }, build: "b1" },
      },
    ],
    [
      "changed in the project since: blocks",
      { "A.js": "X" },
      { conflicts: ["A.js"] },
      { f: project({ "A.js": "L2", [P]: "PL" }) },
    ],
    [
      "changed in the project, and SAP holds the same: no block",
      { "A.js": "L2" },
      { up: false },
      { f: project({ "A.js": "L2", [P]: "PL" }) },
    ],
    [
      "removed from the project, SAP holds X: stays on SAP",
      { "A.js": "X" },
      { deleted: ["A.js"] },
      { f: none },
    ],
    [
      "removed from the project, SAP holds Y: blocks",
      { "A.js": "Y" },
      { conflicts: ["A.js"] },
      { f: none },
    ],
    [
      "confirmed though not in the project: no block",
      { "A.js": "B", "D.js": "X" },
      { up: true, deleted: ["D.js"] },
      { a: () => D, b: withD },
    ],
    [
      "confirmed though not in the project, changed again: blocks",
      { "A.js": "B", "D.js": "Y" },
      { conflicts: ["D.js"] },
      { a: () => D, b: withD },
    ],
    [
      "an entry of 0.3.4: blocks",
      { "A.js": "X" },
      { conflicts: ["A.js"] },
      { a: legacy },
    ],
    [
      "an entry of 0.3.4, already written: skipped",
      { "A.js": "L" },
      { up: false },
      { a: legacy },
    ],
    [
      "a confirmed preload changed again: never replaced",
      { "A.js": "L", [P]: "PY" },
      { conflicts: [P] },
      {
        a: () => ({ ...approved, [P]: { before: h("PX"), intended: h("PL") } }),
      },
    ],
    [
      "a confirmed preload SAP already holds: no overwrite",
      { "A.js": "B", "C.js": "C1", [P]: "PL" },
      { up: true, over: [] },
      {
        a: () => ({ [P]: { before: h("PX"), intended: h("PL") } }),
        f: project({ "A.js": "L", "C.js": "C2", [P]: "PL" }),
        b: { ...base, index: { ...base.index, "C.js": h("C1") } },
      },
    ],
  ];
  for (const [
    name,
    on,
    want,
    { a: ap = () => approved, f = files, b = base } = {},
  ] of rows)
    test("retry consent: " + name, () => {
      const remote = { [P]: h("P0") };
      for (const [n, s] of Object.entries(on)) remote[n] = h(s);
      const asked = ap();
      const p = plan(
        f,
        "b1",
        remote,
        core.confirmed(b, core.consent(asked, digests(f))),
        false,
        Object.keys(asked),
      );
      a.deepEqual(p.conflicts, want.conflicts ?? []);
      a.deepEqual(p.replaced, []);
      if (want.conflicts) a.ok(!p.upload.includes(want.conflicts[0]));
      if (want.up !== undefined) a.equal(p.upload.includes("A.js"), want.up);
      if (want.deleted) a.deepEqual(p.deleted, want.deleted);
      if (want.over) a.deepEqual(core.approvedUploads(p, asked), want.over);
    });

  test("approvals(): legacy overwrites, malformed fields, approved first", () => {
    const { approvals } = core;
    a.deepEqual(approvals({ overwrites: { a: "x", b: null } }), {
      a: { before: "x", intended: null },
      b: { before: null, intended: null },
    });
    const approved = { a: { before: 1, intended: "y" } };
    const read = { a: { before: null, intended: "y" } };
    a.deepEqual(approvals({ approved }), read);
    a.deepEqual(approvals({ approved, overwrites: { b: "x" } }), read);
    a.deepEqual(approvals({}), {});
  });
}

// Spec 029: a teammate's preload may hold a module that only SAP has.
{
  const fs = require("node:fs"),
    os = require("node:os"),
    path = require("node:path");
  const build = require("../out/build");
  const P = preload;
  const h = (s) => build.digest(Buffer.from(s));
  const files = new Map([
    ["A.js", Buffer.from("local-new")],
    [P, Buffer.from("local-bundle")],
  ]);
  const now = build.digests(files);
  const base = { index: { ...now, "A.js": h("old") }, build: "b1" };
  const theirs = { ...now, [P]: h("sap-bundle") };
  const p = (more, b = base, inBundle) =>
    plan(files, "b1", { ...theirs, ...more }, b, false, [], inBundle);

  test("preload: a module only on SAP keeps a teammate's preload a conflict", () => {
    a.deepEqual(p({}).replaced, [P], "without one it is replaced");
    for (const n of [
      "New.controller.js",
      "view/Extra.view.xml",
      "model/extra.json",
      "i18n/i18n_de.properties",
    ]) {
      const x = p({ [n]: h("sap-only") });
      a.deepEqual(x.conflicts, [P, n]);
      a.deepEqual(x.unbundled, [n]);
      a.deepEqual([x.replaced, x.upload], [[], []]);
    }
  });

  test("preload: after the last conflict was pulled, a module only on SAP still blocks", () => {
    const pulled = { index: now, build: "b1", preload: h("sap-bundle") };
    a.deepEqual(p({}, pulled).replaced, [P]);
    const x = p({ "TeammateOnly.js": h("sap-only") }, pulled);
    a.deepEqual(x.conflicts, [P, "TeammateOnly.js"]);
    a.deepEqual(x.replaced, []);
  });

  test("preload: beside another conflict a missing module is listed at once, a changed one only once", () => {
    const b = { index: { ...now, "Gone.js": h("g1") }, build: "b1" };
    const x = p({ "A.js": h("theirs"), "New.js": h("n") }, b);
    a.deepEqual(x.conflicts, ["A.js", P, "New.js"]);
    const y = p({ "A.js": h("theirs"), "Gone.js": h("g2") }, b);
    a.deepEqual(y.conflicts, ["A.js", P, "Gone.js"]);
    a.deepEqual(y.unbundled, []);
    // A preload that changed alone has no such reason: it stays as it was.
    const z = p({ "New.js": h("n") }, { index: now, build: "b1" });
    a.deepEqual([z.conflicts, z.unbundled], [[P], []]);
  });

  test("preload: files that are never bundled do not block", () => {
    const inBundle = build.bundleInput("webapp", {
      exclude: ["ext/"],
      preloadExclude: ["lib/**"],
    });
    for (const n of [
      "img/logo.png",
      "controller/Main-dbg.controller.js",
      ".Ui5RepositoryIgnore",
      "test/x.js",
      "localService/m.xml",
      "ext/a.js",
      "lib/b.js",
    ]) {
      const x = p({ [n]: h("sap-only") }, base, inBundle);
      a.deepEqual([x.replaced, x.conflicts], [[P], []], n);
    }
    a.deepEqual(p({ "img/logo.png": h("x") }).replaced, [P]);
  });

  test("preload: a module SAP already had at the last deployment does not block", () => {
    const b = { ...base, kept: { "Old.js": h("v1") } };
    a.deepEqual(p({ "Old.js": h("v1") }, b).replaced, [P]);
    a.deepEqual(p({ "Old.js": h("v2") }, b).unbundled, ["Old.js"]);
  });

  test("plan: the next baseline records SAP's files outside the project", () => {
    const more = { "Old.js": h("v1"), "img/logo.png": h("png") };
    a.deepEqual(p(more).next.kept, more);
    a.deepEqual(p({}).next.kept, {});
  });

  test("plan: Full ignores the preload guard", () => {
    const remote = { ...theirs, "New.controller.js": h("sap-only") };
    const x = plan(files, "b1", remote, base, true);
    a.deepEqual(x.upload, ["A.js", P]);
    a.deepEqual(x.unbundled, []);
  });

  test("bundleInput: agrees with what snapshot() stages", async (t) => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "fdm-in-"));
    t.after(() => fs.rmSync(root, { recursive: true, force: true }));
    fs.cpSync("test/freestyle", root, { recursive: true });
    const config = { exclude: ["ext/"], preloadExclude: ["lib/**"] };
    fs.writeFileSync(
      path.join(root, "fdm.config.json"),
      JSON.stringify(config),
    );
    const names = [
      "x.config.js",
      "sub/test/y.js",
      "ext/a.js",
      "lib/b.js",
      "c-dbg.js",
      ".d.js",
      "model/m.json",
      "reuse/Component-preload.js",
    ];
    for (const n of names) {
      const f = path.join(root, "webapp", n);
      fs.mkdirSync(path.dirname(f), { recursive: true });
      fs.writeFileSync(f, "{}");
    }
    const staged = (await build.snapshot(root)).files;
    const source = build.bundleInput("webapp", config);
    for (const n of names)
      a.equal(source(n), staged.has(n) && !n.startsWith("lib/"), n);
    const dist = build.bundleInput("dist", config);
    a.ok(dist("sub/test/y.js") && dist("reuse/Component-preload.js"));
    a.ok(!dist("test/y.js") && !dist("node_modules/a/b.js"));
    a.equal(build.bundleInput()("Main-dbg.controller.js"), false);
  });
}

// Spec 030: the preload goes up when SAP's differs, for no other reason.
{
  const { digests } = require("../out/build");
  const same = digests(small);
  const p = (files, build, remote, base, full) =>
    plan(files, build, remote, base, full);

  test("an identical preload is not uploaded: a file only on SAP that the baseline lists", () => {
    for (const x of ["x.png", ".Ui5RepositoryIgnore"])
      for (const build of ["", "b1"]) {
        const r = { ...same, [x]: "x" };
        const q = p(small, "b1", r, { index: r, build });
        a.deepEqual([q.upload, q.deleted, q.conflicts], [[], [x], []]);
      }
  });
  test("an identical preload is not uploaded: SAP already holds the local edit", () => {
    const files = new Map(small).set("a", Buffer.from("9"));
    const q = p(files, "b1", digests(files), { index: same, build: "b1" });
    a.deepEqual([q.upload, q.modified, q.conflicts], [[], ["a"], []]);
  });
  test("an unbundled file changed or removed leaves an identical preload alone", () => {
    const r = { ...same, "i.png": "old" };
    const files = new Map(small).set("i.png", Buffer.from([1, 2]));
    const b = { index: r, build: "b1" };
    a.deepEqual(p(files, "b1", r, b).upload, ["i.png"]);
    const gone = p(small, "b1", r, b);
    a.deepEqual([gone.upload, gone.deleted], [[], ["i.png"]]);
  });
  test("a different or missing preload on SAP is uploaded last", () => {
    const files = new Map(small).set("a", Buffer.from("9"));
    const old = { ...same, [preload]: "old" };
    a.deepEqual(p(files, "b1", old, { index: old, build: "b1" }).upload, [
      "a",
      preload,
    ]);
    const { [preload]: _, ...none } = same;
    a.deepEqual(p(small, "b1", none, { index: none, build: "b1" }).upload, [
      preload,
    ]);
  });
  test("without a baseline, and with Full, the preload stays in the plan", () => {
    const q = p(small, "b1", same);
    a.deepEqual([q.upload, q.needsFull], [[preload], true]);
    const f = p(small, "b1", same, { index: same, build: "b1" }, true);
    a.equal(f.upload.at(-1), preload);
    a.equal(f.upload.length, small.size);
  });
}

// Spec 031: the application as SAP holds it after the run must be readable.
{
  const { unfit, storedSize, Simulator } = require("../out/core");
  const { MAX_TOTAL_BYTES } = require("../out/filestore");
  const MiB = 1048576;
  const h = "a".repeat(64);
  const ten = Buffer.alloc(10 * MiB, 0x89);
  const bundle = Buffer.from("bundle");
  const files = new Map([
    ["n1.bin", ten],
    ["n2.bin", ten],
    [preload, bundle],
  ]);
  const names = [...files.keys()];
  const remote = { "kept.bin": h, "same.bin": h, [preload]: h };
  const at = (kept) => ({
    sizes: { "kept.bin": kept, "same.bin": 100 * MiB, [preload]: 6 },
    folders: [],
  });
  const LARGER = "application larger than FioriOps can read: ";

  test("unfit: files kept on SAP count with their size", () => {
    a.deepEqual(unfit(files, names, remote, at(400 * MiB)), [
      {
        name: "",
        why:
          LARGER +
          "520.0 MiB on SAP after this deployment, more than 512.0 MiB; 20.0 MiB of local files to upload, 20.0 MiB as stored on SAP, 500.0 MiB already on SAP",
      },
    ]);
  });
  test("unfit: exactly 512 MiB fits, one byte more does not", () => {
    const kept =
      MAX_TOTAL_BYTES -
      100 * MiB -
      2 * ten.length -
      storedSize(preload, bundle);
    a.deepEqual(unfit(files, names, remote, at(kept)), []);
    a.equal(unfit(files, names, remote, at(kept + 1)).length, 1);
  });
  test("unfit: empty folders, and what the BSP has beside the application, count towards 5,000", () => {
    const one = new Map([[preload, bundle]]);
    const many = {};
    for (let i = 0; i < 4995; i++) many["f" + i + ".js"] = h;
    const at = (n, beyond) =>
      unfit(one, [preload], many, {
        sizes: {},
        folders: Array.from({ length: n }, (_, i) => "e" + i),
        beyond,
      });
    a.deepEqual(at(4), []);
    a.deepEqual(at(3, 1), []);
    for (const x of [at(5), at(0, 5)])
      a.deepEqual(x, [
        {
          name: "",
          why:
            LARGER +
            "5001 files and folders on SAP after this deployment, more than 5000",
        },
      ]);
  });
  test("unfit: a replaced file counts once, at its new size; a kept one at SAP's", () => {
    const f = new Map([
      ["big.js", Buffer.from("small")],
      [preload, bundle],
    ]);
    const layout = { sizes: { "big.js": MAX_TOTAL_BYTES }, folders: [] };
    a.deepEqual(unfit(f, [...f.keys()], { "big.js": h }, layout), []);
    a.equal(unfit(f, [preload], { "big.js": h }, layout).length, 1);
  });
  test("unfit: without a recorded size the local file's stored size counts", () => {
    const f = new Map([
      ["a.txt", Buffer.from("x\n")],
      [preload, bundle],
    ]);
    const at = (size) =>
      unfit(
        f,
        [preload],
        { "a.txt": h, "k.bin": h },
        { sizes: { "k.bin": size }, folders: [] },
      );
    a.deepEqual(at(MAX_TOTAL_BYTES - 9), []);
    a.equal(at(MAX_TOTAL_BYTES - 8).length, 1);
  });
  test("Simulator records the stored size of each upload", async () => {
    const s = new Simulator("$TMP", "T", []);
    await s.put("a.txt", Buffer.from("a\nb\n"), undefined);
    a.deepEqual(s.layout(), { sizes: { "a.txt": 6 }, folders: [] });
  });
}

// Spec 035: what others change on SAP while a deployment writes.
/** A run of two files with `during` called at the first write. */
async function driftRun(during, atPlan = () => {}) {
  const { digest } = require("../out/build");
  const sim = new Simulator("$TMP", "Test", [], {
    "kept.js": digest(Buffer.from("k")),
  });
  const files = new Map([
      ["a.js", Buffer.from("a")],
      ["b.js", Buffer.from("b")],
      [preload, Buffer.from("p")],
    ]),
    j = journal();
  const p = plan(files, "b", { ...sim.index }, undefined, true);
  const put = sim.put.bind(sim);
  let first = true;
  sim.put = async (...x) => {
    await put(...x);
    if (first) during(sim.index);
    first = false;
  };
  atPlan(sim.index);
  const run = deploy(sim, target, files, p, j, async () => {});
  return { run, j };
}
test("deploy: a file added, changed or removed on SAP during the writes is reported as drift; the run is Verified", async () => {
  const { run, j } = await driftRun((index) => {
    index["i18n/i18n_fr.properties"] = "x";
    index["kept.js"] = "y";
  });
  await run;
  a.equal(j.result, "Verified");
  a.deepEqual(j.drift, ["i18n/i18n_fr.properties", "kept.js"]);
  const gone = await driftRun((index) => delete index["kept.js"]);
  await gone.run;
  a.deepEqual(gone.j.drift, ["kept.js"]);
});
test("deploy: without changes by others there is no drift field", async () => {
  const { run, j } = await driftRun(() => {});
  await run;
  a.ok(!("drift" in j));
});
test("deploy: a planned file changed after its upload still fails the final check", async () => {
  const { run, j } = await driftRun((index) => {
    index["a.js"] = "theirs";
  });
  await a.rejects(run);
  a.notEqual(j.result, "Verified");
  a.ok(!("drift" in j));
});
test("deploy: a change to an untouched file between plan and first write still stops before writing", async () => {
  const { run, j } = await driftRun(
    () => a.fail("nothing is written"),
    (index) => (index["kept.js"] = "theirs"),
  );
  await a.rejects(run, /Remote changed/);
  a.deepEqual(j.completed, []);
});

// Spec 036: Cancel during the final check.
class SlowCheck extends Simulator {
  async inventory(isCancelled) {
    if (isCancelled?.()) throw new Cancelled();
    return super.inventory();
  }
}
test("deploy: a cancel during the final verification records Unverified and keeps the files", async () => {
  const { Unverified } = require("../out/core");
  const sim = new SlowCheck("$TMP", "Test", []),
    files = new Map([
      ["a.js", Buffer.from("a")],
      [preload, Buffer.from("p")],
    ]),
    j = journal(),
    p = plan(files, "b", {}, undefined, true);
  let saved;
  const e = await deploy(
    sim,
    target,
    files,
    p,
    j,
    async () => (saved = j.result),
    () => false,
    () => true,
  ).catch((x) => x);
  a.ok(e instanceof Unverified && !(e instanceof Cancelled));
  a.deepEqual([j.result, saved], ["Unverified", "Unverified"]);
  a.deepEqual(j.completed, p.upload);
  a.deepEqual(Object.keys(await sim.inventory()).sort(), [preload, "a.js"]);
});
test("deploy: a cancel during uploads is still Cancelled between two files", async () => {
  const sim = new SlowCheck("$TMP", "Test", []),
    files = new Map([
      ["a.js", Buffer.from("a")],
      [preload, Buffer.from("p")],
    ]),
    j = journal();
  await a.rejects(
    deploy(
      sim,
      target,
      files,
      plan(files, "b", {}, undefined, true),
      j,
      async () => {},
      () => j.completed.length > 0,
      () => true,
    ),
    Cancelled,
  );
  a.deepEqual([j.result, j.completed], ["Cancelled", ["a.js"]]);
});
describe("remote changes", () => {
  const { digest } = require("../out/build");
  const h = (s) => digest(Buffer.from(s));
  const png = "img/logo.png",
    js = "Main.controller.js";
  const files = new Map([
    [js, Buffer.from("mine")],
    [png, Buffer.from("logo")],
    [preload, Buffer.from("built")],
  ]);
  const base = {
    build: "b0",
    index: { [js]: h("old"), [png]: h("logo"), [preload]: h("p0") },
    kept: { "old.css": h("css") },
  };
  const sap = { ...base.index, ...base.kept };
  const p = (more, full = false, o, b = base, approved = []) =>
    plan(files, "b1", { ...sap, ...more }, b, full, approved, undefined, o);

  test("remote changes: an image changed on SAP neither blocks nor is uploaded", () => {
    const x = p({ [png]: h("theirs") });
    a.deepEqual(x.remoteChanged, [png]);
    a.deepEqual(x.conflicts, []);
    a.deepEqual(x.upload, [js, preload]);
    a.equal(x.next.index[png], h("logo"), "the baseline keeps B");
  });
  test("remote changes: a bundled file, a strict build and a changed preload on SAP still block", () => {
    const b = { ...base, index: { ...base.index, "b.js": h("b") } };
    const all = new Map([...files, ["b.js", Buffer.from("b")]]);
    const y = plan(all, "b1", { ...sap, "b.js": h("theirs") }, b);
    a.deepEqual(y.conflicts, ["b.js"]);
    a.equal(y.states.get("b.js").state, "remote");
    a.deepEqual(p({ [png]: h("t") }, false, { strict: true }).conflicts, [png]);
    a.deepEqual(p({ [png]: h("t"), [preload]: h("p9") }).conflicts, [
      png,
      preload,
    ]);
  });
  test("remote changes: a file removed on SAP is not created again; one added there is not 'kept'", () => {
    const { [png]: _, ...without } = sap;
    const gone = plan(files, "b1", without, base);
    a.deepEqual(gone.remoteChanged, [png]);
    a.equal(gone.states.get(png).kind, "remove");
    a.ok(!gone.upload.includes(png));
    const added = p({ "new.css": h("n"), "old.css": h("css2") });
    a.deepEqual(added.remoteChanged, ["old.css", "new.css"]);
    a.deepEqual(added.deleted, []);
    // Named once: the next deployment records them.
    const { kept } = added.next;
    a.deepEqual(kept, { "old.css": h("css2"), "new.css": h("n") });
    const next = plan(files, "b1", { ...sap, ...kept }, { ...base, kept });
    a.deepEqual(next.remoteChanged, []);
    a.deepEqual(next.deleted, ["old.css", "new.css"]);
    a.deepEqual(p({}).deleted, ["old.css"]);
  });
  test("remote changes: Full uploads every file and takes note of SAP's others", () => {
    const x = p({ [png]: h("theirs"), "new.css": h("n") }, true);
    a.deepEqual(x.upload, [js, png, preload]);
    a.deepEqual(x.conflicts, [png]);
    a.deepEqual(x.remoteChanged, []);
    a.deepEqual(Object.keys(x.next.kept).sort(), ["new.css", "old.css"]);
  });
  test("remote changes: a file confirmed to overwrite is a conflict, whichever side changed", () => {
    // Confirmed with other content, then restored here: B is the file now.
    const x = p({ [png]: h("theirs") }, false, {}, base, [png]);
    a.deepEqual(x.conflicts, [png]);
    a.equal(x.states.get(png).state, "conflict");
  });
  test("remote changes: every conflict is one in its state; an upload is local or first", () => {
    const x = p({ [js]: h("theirs"), [png]: h("t"), "n.js": h("n") });
    a.deepEqual(x.conflicts, [js]);
    a.equal(x.states.get(js).kind, "edit-edit");
    for (const n of p({}).upload)
      a.equal(p({}).states.get(n).state, "local", n);
    const direct = plan(
      files,
      "b1",
      sap,
      { index: sap, build: "" },
      false,
      [],
      undefined,
      { direct: true },
    );
    a.equal(direct.noCommon, true);
    for (const n of direct.upload) a.equal(direct.states.get(n).state, "first");
    a.equal(plan(files, "b1", {}, undefined, true).noCommon, false);
    a.equal(p({}).noCommon, false);
  });
  test("remote changes: the final check accepts what SAP held at the plan, and nothing newer", async () => {
    for (const later of [false, true]) {
      const r = new Simulator("$TMP", "Test", [], {
        ...sap,
        [png]: h("theirs"),
      });
      const x = plan(files, "b1", { ...r.index }, base);
      const put = r.put.bind(r);
      r.put = async (...y) => {
        await put(...y);
        if (later) r.index[png] = h("newer");
      };
      const run = deploy(r, target, files, x, journal(), async () => {});
      if (later) await a.rejects(run, /Final verification failed/);
      else a.equal((await run).index[png], h("logo"));
      if (!later) a.equal(r.index[png], h("theirs"));
    }
  });
});

test("reviewMismatch: another selection or another raw size is not what was reviewed", () => {
  const { reviewMismatch } = require("../out/core");
  const now = { selection: ["a.js"], sizes: { "a.js": 3 }, upload: ["a.js"] };
  a.equal(reviewMismatch({ id: "r", ...structuredClone(now) }, now), undefined);
  a.equal(reviewMismatch({ ...now, selection: [] }, now), "selection");
  a.equal(reviewMismatch({ ...now, sizes: { "a.js": 4 } }, now), "sizes");
});
