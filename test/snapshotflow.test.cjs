// Recovery snapshots through the commands, against Simulation: what is kept
// without consent (nothing), before a deployment and in its history entry.
const test = require("node:test"),
  a = require("node:assert/strict"),
  crypto = require("node:crypto"),
  fs = require("node:fs"),
  path = require("node:path");
const { digest } = require("../out/build");
const { SnapshotStore } = require("../out/snapshots");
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

test("no policy: nothing is stored; the entry says what happened to each file", async (t) => {
  const x = await app(t);
  const { ed, at } = x;
  const before = x.base().index[JS];
  x.edit("two");
  fs.mkdirSync(at("view"));
  fs.writeFileSync(at("view/New.view.xml"), "<mvc:View xmlns:mvc='x'/>");
  await x.deploy();
  a.deepEqual(x.runs(), []);
  a.ok(!fs.existsSync(path.join(x.dir, "..")));
  const [h, first] = x.history();
  a.deepEqual(h.snapshot, { state: "off", reason: "policy" });
  a.equal(h.schema, 2);
  const intended = digest(fs.readFileSync(at(JS)));
  a.deepEqual(h.files[JS], { before, intended, observed: intended });
  a.equal(h.files["view/New.view.xml"].before, null);
  a.deepEqual(
    [h.created, h.folders, h.bspCreated, h.requestCreated],
    [["view/New.view.xml"], ["view"], false, false],
  );
  a.equal(first.bspCreated, true);
  a.match(x.newest().tooltip, /\nNo recovery content$/);
});
test("with a policy the previous versions are stored before the upload", async (t) => {
  const x = await app(t, { policy });
  const { ed } = x;
  a.equal(x.runs().length, 1, "the first run found nothing to copy");
  const old = x.body(JS);
  x.edit("two");
  await x.deploy();
  const [h] = x.history();
  a.equal(h.snapshot.state, "complete");
  a.equal(h.snapshot.run, h.id);
  a.deepEqual(fs.readdirSync(path.join(x.dir, h.id)).sort(), [
    "0.bin",
    "1.bin",
    "m.bin",
  ]);
  a.ok(
    ed.messages.some((m) =>
      /2 files is stored on this computer first/.test(m.detail),
    ),
  );
  a.match(x.newest().tooltip, /\nRecovery content stored$/);

  // Compared with the version that followed: only once a later run on the
  // same target has stored that one.
  ed.answers.push(JS, undefined);
  await ed.run("fdm.compareVersions", x.newest());
  a.match(x.last().detail, /^The following version is not stored\./);
  const two = x.body(JS);
  x.edit("three");
  await x.deploy();
  ed.answers.push(JS);
  await ed.run("fdm.compareVersions", x.row0(1));
  const d = x.diffs().at(-1);
  a.match(d.title, /^Component\.js · before and after the run of /);
  a.deepEqual([d.left, d.right], [old, two]);
  a.equal(x.diffs().length, 1);
});
test("a version that cannot be read stops the deployment before it writes", async (t) => {
  const x = await app(t);
  const { ed, st } = x;
  await ed.ctx.globalState.update("snapshotPolicy", policy);
  const bodies = { ...st.get(bodiesKey) };
  delete bodies[JS];
  await st.update(bodiesKey, bodies);
  const index = JSON.stringify(x.base().index);
  x.edit("two");
  await x.deploy();
  a.ok(
    x.said(
      /^The previous version of Component\.js could not be read for the recovery snapshot\. Nothing was uploaded\./,
    ),
  );
  a.ok(
    ed.messages.some((m) => m.buttons.includes("Configure Recovery Snapshots")),
  );
  a.equal(x.history().length, 1);
  a.equal(JSON.stringify(x.base().index), index);
  a.deepEqual(x.runs(), []);
});
test("no key or no folder: the check stops the run before the question", async (t) => {
  const x = await app(t);
  const { ed, root } = x;
  await ed.ctx.globalState.update("snapshotPolicy", policy);
  const storage = path.join(x.dir, "..", "..");
  fs.mkdirSync(storage, { recursive: true });
  fs.writeFileSync(path.join(storage, "snapshots"), "");
  x.edit("two");
  ed.answers.push("Simulation");
  await ed.run("fdm.incremental", { label: "", root });
  a.equal(ed.answers.length, 0);
  a.ok(x.said(/^Not ready to deploy: Recovery: .* cannot be stored\./));
  a.equal(x.history().length, 1);
});
test("a remote window needs its own consent", async (t) => {
  const x = await app(t, { policy, remote: "ssh-remote" });
  a.deepEqual(x.history()[0].snapshot, { state: "off", reason: "remote" });
  a.deepEqual(x.runs(), []);
  const { ed } = x;
  const keep = "Keep encrypted copies of overwritten SAP files";
  ed.answers.push(keep, "64 MiB", "7 days", "Continue", undefined);
  await ed.run("fdm.snapshots");
  const now = () => ed.ctx.globalState.get("snapshotPolicy");
  a.deepEqual(now(), policy, "not confirmed for the host: unchanged");
  ed.answers.push(keep, "64 MiB", "7 days", "Continue", "Continue");
  await ed.run("fdm.snapshots");
  a.deepEqual(now(), {
    mode: "content",
    quotaMiB: 64,
    days: 7,
    remote: "ssh-remote",
  });
  a.ok(ed.messages.some((m) => m.detail?.includes(x.dir)));
  x.edit("two");
  await x.deploy();
  a.equal(x.runs().length, 1);
  // Off: what is stored stays, until it is deleted.
  ed.answers.push("Metadata only");
  await ed.run("fdm.snapshots");
  a.equal(now().mode, "metadata");
  a.equal(x.runs().length, 1);
  ed.answers.push("Delete all stored copies now", "Continue");
  await ed.run("fdm.snapshots");
  a.deepEqual(x.runs(), []);
  a.ok(x.said(/^Deleted the stored copies of 1 run\.$/));
});
test("what a snapshot holds is nowhere else", async (t) => {
  const mark = "m" + crypto.randomUUID();
  const x = await app(t, { policy });
  const { ed } = x;
  x.edit(mark);
  await x.deploy();
  x.edit("later");
  await x.deploy();
  // Simulated SAP itself keeps what was sent to it; that is not this store.
  const held = (s) =>
    s.keys().filter((k) => {
      const v = JSON.stringify(s.get(k)) ?? "";
      return (
        v.includes(mark) || v.includes(Buffer.from(mark).toString("base64"))
      );
    });
  const run = x.history()[0];
  a.equal(run.snapshot.state, "complete");
  ed.answers.push(JS);
  await ed.run("fdm.compareVersions", x.row0(1));
  a.ok(x.diffs().at(-1).right.includes(mark));
  for (const kind of ["JSON", "Markdown"]) {
    ed.answers.push(kind, "Save");
    await ed.run("fdm.exportReport", x.newest());
  }
  a.deepEqual(held(x.st).concat(held(ed.ctx.globalState)), []);
  a.ok(!ed.log.join("\n").includes(mark));
  const files = fs
    .readdirSync(ed.ctx.globalStorageUri.fsPath, { recursive: true })
    .map((f) => path.join(ed.ctx.globalStorageUri.fsPath, f))
    .filter((f) => fs.statSync(f).isFile());
  a.ok(files.length > 3);
  for (const f of files) a.ok(!fs.readFileSync(f).includes(mark), f);
});
test("a report is saved only after its preview, without the names of the target", async (t) => {
  const x = await app(t);
  const { ed, root } = x;
  const dir = path.join(ed.ctx.globalStorageUri.fsPath, "diagnostics");
  const saved = () => (fs.existsSync(dir) ? fs.readdirSync(dir) : []);
  ed.answers.push("Markdown", undefined);
  await ed.run("fdm.exportReport", x.newest());
  a.deepEqual(saved(), []);
  // From the Command Palette the run is chosen first.
  ed.answers.push(0, "JSON", "Save");
  await ed.run("fdm.exportReport");
  a.equal(saved().length, 1);
  const text = fs.readFileSync(path.join(dir, saved()[0]), "utf8");
  a.equal(JSON.parse(text).result, "Verified");
  a.ok(!text.includes(root) && !text.includes("ZAPP"), text);
});
test("an entry of an earlier version reads as before", async (t) => {
  const x = await app(t);
  const { ed, st } = x;
  const [h] = x.history();
  const old = Object.fromEntries(
    Object.entries(h).filter(
      ([k]) =>
        ![
          "schema",
          "files",
          "created",
          "folders",
          "bspCreated",
          "requestCreated",
          "snapshot",
        ].includes(k),
    ),
  );
  await st.update("history", [old]);
  await ed.run("fdm.refresh");
  a.match(x.newest().description, /^Verified · 3 files/);
  a.match(x.newest().tooltip, /No recovery content$/);
  await ed.run("fdm.compareVersions", x.newest());
  a.match(x.last().text, /^This run was recorded without the details/);
  ed.answers.push("Markdown", "Save");
  await ed.run("fdm.exportReport", x.newest());
});
