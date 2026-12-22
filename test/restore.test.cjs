// Restore Previous Version: the decision per file, and the flow against
// Simulation (test/live.test.cjs has it against the live mock).
const test = require("node:test"),
  a = require("node:assert/strict"),
  fs = require("node:fs"),
  path = require("node:path");
const { digest } = require("../out/build");
const { SnapshotStore } = require("../out/snapshots");
const { decide, restorePlan, unbundled } = require("../out/restore");
const { setup, bodiesKey } = require("./app.cjs");

const policy = { mode: "content", quotaMiB: 256, days: 30 };
const JS = "Component.js";
async function app(t, o) {
  const x = await setup(t, o);
  const { ed, st, root } = x;
  x.dir = SnapshotStore.folder(ed.ctx.globalStorageUri.fsPath);
  x.runs = () => (fs.existsSync(x.dir) ? fs.readdirSync(x.dir) : []);
  x.history = () => st.get("history");
  x.edit = (s) => {
    const js = fs.readFileSync(x.at(JS), "utf8");
    fs.writeFileSync(
      x.at(JS),
      js.replace(
        /manifest: "json"(, v: "[^"]*")?/,
        `manifest: "json", v: "${s}"`,
      ),
    );
  };
  x.deploy = async (answer = "Continue") => {
    ed.answers.push("Simulation", answer);
    await ed.run("fdm.incremental", { label: "", root });
    a.equal(ed.answers.length, 0, JSON.stringify(ed.asked));
  };
  x.newest = () => x.row0(0);
  x.row0 = (i) => ed.trees.fdm3.getChildren()[i];
  x.last = () => ed.messages.at(-1);
  x.diffs = () =>
    ed.executed
      .filter((e) => e.name === "vscode.diff")
      .map(({ args: [left, right, title] }) => ({
        title,
        left: ed.text(left),
        right: ed.text(right),
      }));
  return x;
}

const P = "Component-preload.js",
  NEW = "view/New.view.xml",
  VIEW = '<mvc:View xmlns:mvc="sap.ui.core.mvc" xmlns="sap.m"/>';
const run = (o = {}) => ({
  completed: ["a.js"],
  files: { "a.js": { before: "old", intended: "new" } },
  ...o,
});
const one = (e, current) => {
  const [d] = decide(e, current);
  return [d.kind, d.why];
};
test("each file of a run is decided from what SAP holds now", () => {
  a.deepEqual(one(run(), { "a.js": "old" }), [
    "skip",
    "already the earlier version",
  ]);
  a.deepEqual(one(run(), { "a.js": "new" }), [
    "restore",
    "the version before that run",
  ]);
  a.deepEqual(one(run(), { "a.js": "theirs" }), [
    "reconcile",
    "changed on SAP after that run",
  ]);
  a.deepEqual(one(run(), {}), ["reconcile", "missing on SAP"]);
  // Not completed: whatever SAP holds, except the earlier version itself.
  for (const now of ["new", "theirs"])
    a.deepEqual(one(run({ completed: [] }), { "a.js": now }), [
      "reconcile",
      "that run's write is uncertain",
    ]);
  a.equal(one(run({ completed: [] }), { "a.js": "old" })[0], "skip");
  const made = run({ files: { "a.js": { before: null, intended: "new" } } });
  for (const now of [{}, { "a.js": "new" }, { "a.js": "theirs" }])
    a.equal(one(made, now)[0], "retain");
  a.deepEqual(decide({ completed: [] }, {}), []);
  // A name such as this one is no inherited property.
  a.deepEqual(
    one(
      run({
        completed: ["toString"],
        files: { toString: { before: "x", intended: "y" } },
      }),
      {},
    ),
    ["reconcile", "missing on SAP"],
  );
});
test("a created module is named when the earlier preload lacks it", () => {
  const d = (path, kind) => ({ path, kind, why: "" });
  const made = [d(NEW, "retain"), d("logo.png", "retain")];
  a.deepEqual(unbundled([d(P, "restore"), ...made]), [NEW]);
  a.deepEqual(unbundled([d(P, "skip"), ...made]), []);
});
test("the plan writes only what is restored, the preload last", () => {
  const files = new Map([
    [P, Buffer.from("p")],
    ["z.js", Buffer.from("z")],
    ["a.js", Buffer.from("a")],
  ]);
  const now = { [P]: "1", "z.js": "2", "a.js": "3", "other.js": "4" };
  const p = restorePlan(files, now);
  a.deepEqual(p.upload, ["a.js", "z.js", P]);
  a.deepEqual(p.remote, now);
  a.deepEqual(Object.keys(p.next.index).sort(), [P, "a.js", "z.js"]);
  a.equal(p.bytes, 3);
});

/** Two runs with copies; the second changed one file and created one. */
async function twice(t) {
  const x = await app(t, { policy });
  x.old = [JS, P].map(x.body);
  x.edit("two");
  fs.mkdirSync(path.dirname(x.at(NEW)), { recursive: true });
  fs.writeFileSync(x.at(NEW), VIEW);
  await x.deploy();
  x.two = [JS, P].map(x.body);
  x.restore = async (row, ...answers) => {
    x.ed.messages.length = 0;
    x.ed.answers.push(...answers);
    await x.ed.run("fdm.restore", row);
    a.equal(x.ed.answers.length, 0, JSON.stringify(x.ed.asked));
  };
  x.now = () => [JS, P].map(x.body);
  return x;
}
test("restore writes the earlier versions back and keeps created files", async (t) => {
  const x = await twice(t);
  const { ed } = x;
  a.notDeepEqual(x.two, x.old);
  const [e] = x.history(),
    before = JSON.stringify(e),
    row = x.newest();
  a.equal(row.contextValue ?? row.context, "run restorable");
  const project = fs.readFileSync(x.at(JS), "utf8");
  const base = x.base();
  await x.restore(row, "Continue");
  a.deepEqual(x.now(), x.old);
  a.equal(x.body(NEW), VIEW, "a created file stays");
  const q = ed.messages.find((m) => /^Restore 2 files on ZAPP/.test(m.text));
  a.match(q.detail, /\nWrites: Component\.js, Component-preload\.js\n/);
  a.match(
    q.detail,
    /\nStays on SAP \(created by that run, never deleted\): view\/New\.view\.xml\. Review it in SE80\./,
  );
  a.match(
    q.detail,
    /view\/New\.view\.xml is not in the restored Component-preload\.js/,
  );
  a.match(
    q.detail,
    /This is a new deployment of earlier content\. Nothing is deleted\. Files are read back to verify them\./,
  );
  a.doesNotMatch(JSON.stringify(ed.messages), /rollback|undo/i);
  a.ok(
    ed.messages.some((m) =>
      /^Restored and verified 2 files on ZAPP.*Your project still holds the newer version\..*not in the restored Component-preload\.js/.test(
        m.text,
      ),
    ),
  );
  // The new run, linked; the restored one is as it was.
  const [r, was] = x.history();
  a.deepEqual(
    [r.mode, r.parent, r.result, r.created, r.completed, r.snapshot.state],
    ["Restore", e.id, "Verified", [], [JS, P], "complete"],
  );
  a.equal(JSON.stringify(was), before);
  a.equal(fs.readFileSync(x.at(JS), "utf8"), project);
  // The baseline follows: the project's version is a local change again.
  const after = x.base();
  a.equal(after.index[JS], digest(Buffer.from(x.old[0])));
  a.equal(after.index[NEW], base.index[NEW]);
  a.equal(after.build, "");
  await x.deploy();
  a.deepEqual(x.now(), x.two);
});
test("a second restore finds nothing to do; a restore can be restored", async (t) => {
  const x = await twice(t);
  const second = x.newest();
  await x.restore(second, "Continue");
  await x.restore(second);
  a.match(
    x.last().text,
    /^Nothing to restore: SAP already holds the earlier version\.$/,
  );
  a.equal(x.history().length, 3);
  await x.restore(x.newest(), "Continue");
  a.deepEqual(x.now(), x.two);
  a.equal(x.history()[0].parent, x.history()[1].id);
});
test("one file changed on SAP since blocks the whole restore", async (t) => {
  const x = await twice(t);
  await x.sap("// a teammate's", JS);
  const now = x.now();
  await x.restore(x.newest());
  a.match(
    x.last().text,
    /^Nothing was restored\. Component\.js · changed on SAP after that run/,
  );
  a.deepEqual(x.now(), now);
  a.equal(x.history().length, 2);
  a.ok(!x.ed.messages.some((m) => /^Restore 2/.test(m.text)));
  const rows = x.ed.rows();
  a.deepEqual(
    [rows[1].label, rows[1].description],
    [JS, "changed on SAP after that run"],
  );
});
test("without intact content of this project nothing is asked or written", async (t) => {
  const x = await twice(t);
  const { ed } = x;
  const now = x.now(),
    row = x.newest(),
    file = path.join(x.dir, x.history()[0].id, "0.bin"),
    bytes = fs.readFileSync(file);
  const refused = async (re, r = row) => {
    await x.restore(r);
    a.match(x.last().text, re);
    a.deepEqual(x.now(), now);
    a.equal(x.history().length, 2);
  };
  fs.writeFileSync(file, Buffer.concat([bytes, Buffer.from("x")]));
  await refused(/^The recovery content of this run is damaged\./);
  fs.writeFileSync(file, bytes);
  const [e, first] = x.history();
  // The entry says one thing, the stored manifest another.
  await x.st.update("history", [
    { ...e, target: { ...e.target, bsp: "ZOTHER" } },
    first,
  ]);
  await refused(/^This recovery content belongs to another target\./);
  await x.st.update("history", [e, { ...first, snapshot: undefined }]);
  a.equal(x.row0(1).contextValue ?? x.row0(1).context, "run restorable");
  await refused(/^No recovery content for this run\./, {
    label: "",
    root: x.root,
    journal: first.id,
  });
  const secrets = ed.ctx.secrets;
  const get = secrets.get;
  secrets.get = async (k) =>
    /snapshots/.test(k) ? undefined : get.call(secrets, k);
  await refused(/^The recovery content cannot be read: its key/);
  secrets.get = get;
  fs.rmSync(path.join(x.dir, e.id), { recursive: true });
  await refused(/^The recovery content of this run is no longer stored\./);
});
test("Show Differences writes nothing and offers the restore again", async (t) => {
  const x = await twice(t);
  await x.restore(x.newest(), "Show Differences", JS);
  const d = x.diffs().at(-1);
  a.equal(d.title, "Component.js (SAP now ↔ Version to restore)");
  a.deepEqual([d.left, d.right], [x.two[0], x.old[0]]);
  a.equal(x.last().text, "Nothing was restored yet.");
  a.deepEqual(x.now(), x.two);
  a.equal(x.history().length, 2);
});
test("cancelling the question writes nothing", async (t) => {
  const x = await twice(t);
  const runs = x.runs();
  await x.restore(x.newest(), undefined);
  a.deepEqual(x.now(), x.two);
  a.equal(x.history().length, 2);
  a.deepEqual(x.runs(), runs);
});
/** The restore above as it is recorded when it stopped after one file. */
async function stoppedRestore(t) {
  const x = await twice(t);
  await x.restore(x.newest(), "Continue");
  const [r, ...rest] = x.history();
  await x.sap(x.two[1], P);
  await x.st.update("history", [
    { ...r, result: "Cancelled", completed: [JS] },
    ...rest,
  ]);
  // As before that restore: the baseline moves only at its end.
  const base = x.base();
  await x.st.update(x.baseKey, {
    ...base,
    index: {
      ...base.index,
      [JS]: digest(Buffer.from(x.two[0])),
      [P]: digest(Buffer.from(x.two[1])),
    },
  });
  return x;
}
test("Retry refuses after a stopped restore and names the way on", async (t) => {
  const x = await stoppedRestore(t);
  const { ed } = x;
  const now = x.now();
  ed.messages.length = 0;
  await ed.run("fdm.retry", {
    label: "",
    root: x.root,
    journal: x.history()[1].id,
  });
  a.equal(
    x.last().text,
    "The last run was a restore. Run Restore Previous Version again from History.",
  );
  a.deepEqual(x.now(), now);
  // The views say the same, and their row continues the restore.
  await x.touch(NEW, VIEW + "\n");
  const row = ed.rows()[0];
  a.equal(row.label, "Restore Previous Version");
  a.match(
    row.description,
    /^Restore stopped · 1 of 2 files restored · run Restore Previous Version again/,
  );
  ed.messages.length = 0;
  ed.answers.push("Continue");
  await ed.run(
    row.command.command ?? row.command,
    ...(row.args ?? row.command.arguments),
  );
  a.deepEqual(x.now(), x.old);
  a.match(
    ed.messages.find((m) => /^Restore 1 file/.test(m.text)).detail,
    /\nWrites: Component-preload\.js\n1 file already the earlier version/,
  );
  // Both files are the agreed state now, and the stopped attempt is over.
  a.equal(x.base().index[JS], digest(Buffer.from(x.old[0])));
  a.equal(x.base().index[P], digest(Buffer.from(x.old[1])));
  a.ok(!ed.rows().some((r) => r.label === "Restore Previous Version"));
});
test("a restore that only lacked its final check is over once SAP was read", async (t) => {
  const x = await stoppedRestore(t);
  await x.sap(x.old[1], P);
  await x.restore(
    x.history()[1] && { label: "", root: x.root, journal: x.history()[1].id },
  );
  a.match(x.last().text, /^Nothing to restore/);
  a.ok(x.history()[0].settled);
  a.equal(x.base().index[JS], digest(Buffer.from(x.old[0])));
});
test("from the palette only runs with stored content are offered", async (t) => {
  const x = await app(t);
  await x.ed.run("fdm.restore");
  a.match(x.last().text, /^No run with stored previous versions/);
});
test("a run that created the application has nothing to go back to", async (t) => {
  const x = await app(t, { policy });
  const now = x.body(JS);
  x.ed.messages.length = 0;
  await x.ed.run("fdm.restore", x.newest());
  a.equal(
    x.last().text,
    "Nothing to restore: that run created the application.",
  );
  a.equal(x.body(JS), now);
});
