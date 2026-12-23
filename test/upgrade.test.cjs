// An update from an earlier release: the state that release really stored
// (test/upgrade-fixtures.cjs ran it) is opened by this version. Loopback mock
// and Simulation only.
const test = require("node:test"),
  a = require("node:assert/strict"),
  fs = require("node:fs"),
  os = require("node:os"),
  path = require("node:path");
const { editor, load } = require("./vscode-fake.cjs");
const { serve } = require("./fake-sap.cjs");
const { expand } = require("./upgrade-fixtures.cjs");
const { key } = require("../out/core"),
  { hash } = require("../out/build");

const RELEASES = ["0.2.0", "0.3.3", "0.3.4", "0.3.6"];
const PASSWORD = "x";

/** A workspace as release `v` left it, with the SAP content of that moment. */
async function updated(t, v, { change = () => {} } = {}) {
  const ws = fs.realpathSync.native(
    fs.mkdtempSync(path.join(os.tmpdir(), "fdm-up-")),
  );
  t.after(() => fs.rmSync(ws, { recursive: true, force: true }));
  for (const app of ["freestyle", "other"]) {
    fs.cpSync("test/freestyle", path.join(ws, app), { recursive: true });
    fs.symlinkSync(
      path.resolve("node_modules"),
      path.join(ws, app, "node_modules"),
      "junction",
    );
  }
  const { sap, seen, profile } = await serve(t, undefined, {
    password: PASSWORD,
  });
  const f = expand(v, { key, hash }, profile.url, ws);
  sap.pkg = "ZDEMO";
  sap.exists();
  for (const [n, b] of Object.entries(f.sap))
    sap.external(n, Buffer.from(b, "base64"));
  // The mock keeps a file set from outside as binary; SAP held these as text.
  let version = 20261214000000;
  for (const file of sap.files.values())
    Object.assign(file, { text: true, etag: String(++version) });
  // The certificate of the mock is made for each test.
  f.global.connections[0].ca = profile.ca;
  change(f);
  const ed = editor(ws);
  for (const [k, x] of Object.entries(f.global))
    await ed.ctx.globalState.update(k, x);
  for (const [k, x] of Object.entries(f.workspace))
    await ed.ctx.workspaceState.update(k, x);
  await ed.ctx.secrets.store("c1", PASSWORD);
  ed.ctx.extensionMode = ed.vscode.ExtensionMode.Test;
  const { api } = load(ed);
  await api.refresh;
  return {
    ed,
    f,
    sap,
    seen,
    ws,
    root: path.join(ws, "freestyle"),
    st: ed.ctx.workspaceState,
    g: ed.ctx.globalState,
  };
}
const errors = (ed) =>
  ed.messages.filter((m) => m.level === "error").map((m) => m.text);
/** The one edit the interrupted run of the fixture was planned with. */
const edit = (root) =>
  fs.appendFileSync(
    path.join(root, "webapp/Component.js"),
    "\nwindow.changed = 1;\n",
  );

for (const v of RELEASES) {
  test(`${v}: starts without a request, a message or a lost connection`, async (t) => {
    const { ed, f, seen, g, st } = await updated(t, v);
    a.deepEqual(seen, []);
    a.deepEqual(ed.messages, []);
    a.deepEqual(g.get("connections"), f.global.connections);
    a.equal(g.get("active"), "c1");
    a.equal(await ed.ctx.secrets.get("c1"), PASSWORD);
    a.deepEqual(st.get("history"), f.workspace.history);
    a.equal(ed.trees.fdm3?.getChildren().length ?? 3, 3);
  });

  test(`${v}: the row's Incremental keeps target and request and sends the one change`, async (t) => {
    const { ed, root, sap, st } = await updated(t, v);
    edit(root);
    sap.lockedIn = "D01K900001"; // where that release deployed it
    ed.answers.push("Continue");
    await ed.run("fdm.incremental", { label: "", root });
    a.deepEqual(errors(ed), []);
    a.equal(ed.answers.length, 0, JSON.stringify(ed.asked));
    const e = st.get("history")[0];
    a.equal(e.result, "Verified");
    a.equal(e.target.bsp, "ZAPP");
    a.equal(e.target.request, "D01K900001");
    a.deepEqual(sap.log.toSorted(), [
      "PUT Component-preload.js",
      "PUT Component.js",
    ]);
  });

  test(`${v}: Continue Deployment finishes the run that release left interrupted`, async (t) => {
    const { ed, root, sap, st } = await updated(t, v);
    const id = st.get("history")[0].id;
    edit(root);
    ed.answers.push("Continue");
    await ed.run("fdm.retry", { label: "", root, id });
    a.deepEqual(errors(ed), []);
    a.equal(ed.answers.length, 0, JSON.stringify(ed.asked));
    a.equal(st.get("history")[0].result, "Verified");
    a.match(sap.files.get("Component.js").bytes.toString(), /window\.changed/);
  });

  test(`${v}: a run of that release has nothing to restore and says so`, async (t) => {
    const { ed, root, st, sap } = await updated(t, v);
    const before = st.get("history");
    await ed.run("fdm.restore", { label: "", root, id: before[1].id });
    a.equal(ed.messages.length, 1);
    a.match(ed.messages[0].text, /^No run with stored previous versions/);
    a.deepEqual(sap.log, []);
    a.deepEqual(st.get("history"), before);
  });

  test(`${v}: its Simulation goes on, beside the application on SAP`, async (t) => {
    const { ed, ws, st, sap } = await updated(t, v);
    const root = path.join(ws, "other");
    edit(root);
    ed.answers.push("Simulation", "Continue");
    await ed.run("fdm.incremental", { label: "", root });
    a.deepEqual(errors(ed), []);
    a.equal(ed.answers.length, 0, JSON.stringify(ed.asked));
    a.equal(st.get("history")[0].result, "Verified");
    a.equal(st.get("history")[0].target.bsp, "ZSIM");
    a.deepEqual(sap.log, []);
  });
}

test("0.3.4: an import's hand-off counts for 30 days and is then dropped", async (t) => {
  const hk = (f) => Object.keys(f.global).find((k) => k.startsWith("handoff"));
  let k;
  const kept = await updated(t, "0.3.4", {
    change: (f) => (f.global[(k = hk(f))].ts = Date.now() - 29 * 864e5),
  });
  a.ok(kept.g.get(k));
  const old = await updated(t, "0.3.4", {
    change: (f) => (f.global[(k = hk(f))].ts = Date.now() - 31 * 864e5),
  });
  await new Promise((r) => setTimeout(r, 50));
  a.equal(old.g.get(k), undefined);
});

test("0.3.4: two applications in two workspace folders keep their own target and runs", async (t) => {
  const { ed, ws, root } = await updated(t, "0.3.4");
  const other = path.join(ws, "other");
  ed.vscode.workspace.workspaceFolders = [root, other].map((p) => ({
    uri: ed.vscode.Uri.file(p),
    name: path.basename(p),
  }));
  ed.foldersChanged();
  await new Promise((r) => setTimeout(r, 200));
  const rows = ed.trees.fdm0.getChildren();
  const of = (p) => rows.find((r) => r.root === p).tooltip;
  a.match(of(root), /ZAPP/);
  a.doesNotMatch(of(root), /ZSIM/);
  a.match(of(other), /ZSIM/);
  a.doesNotMatch(of(other), /ZAPP/);
});

test("0.3.4: source and build files both still preview", async (t) => {
  const { ed, root } = await updated(t, "0.3.4");
  await ed.run("fdm.preview", { label: "", root });
  a.deepEqual(errors(ed), []);
  a.ok(ed.rows().length);
  fs.cpSync(path.join(root, "webapp"), path.join(root, "dist"), {
    recursive: true,
  });
  const st = ed.ctx.workspaceState;
  await st.update("sel" + root, { ...st.get("sel" + root), source: "dist" });
  await ed.run("fdm.preview", { label: "", root });
  a.deepEqual(errors(ed), []);
  a.equal(st.get("sel" + root).source, "dist");
});

test("every command of 0.3.4 is still there under its id", () => {
  const ids = fs
    .readFileSync("test/fixtures/upgrade/commands-0.3.4.txt", "utf8")
    .trim()
    .split("\n");
  const now = require("../package.json").contributes.commands.map(
    (c) => c.command,
  );
  a.deepEqual(
    ids.filter((x) => !now.includes(x)),
    [],
  );
});
