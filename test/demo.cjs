// The demo opened from a first window, and the window VS Code opens for it.
const fs = require("node:fs"),
  os = require("node:os"),
  path = require("node:path");
const { editor, load } = require("./vscode-fake.cjs");
const { states } = require("./playground-fixtures.cjs");

const CONTROLLER = "controller/Main.controller.js";
/** An empty workspace with the extension just activated. */
async function clean(t, wire) {
  const ws = fs.mkdtempSync(path.join(os.tmpdir(), "fdm-first-"));
  t.after(() => fs.rmSync(ws, { recursive: true, force: true }));
  const ed = editor(ws);
  // Outside the workspace, as in the editor.
  const storage = fs.mkdtempSync(path.join(os.tmpdir(), "fdm-storage-"));
  t.after(() => fs.rmSync(storage, { recursive: true, force: true }));
  ed.ctx.globalStorageUri = ed.vscode.Uri.file(storage);
  wire?.watch(ed);
  await load(ed).api.refresh;
  return ed;
}
/** Try the Interactive Demo: the folder it asks the editor to open. */
async function openDemo(ed) {
  ed.executed.length = 0;
  await ed.run("fdm.playground");
  const [x] = ed.executed.filter((e) => e.name === "vscode.openFolder");
  return { root: x?.args[0].fsPath, options: x?.args[1] };
}
/** The demo's own window: its own workspace state, the same storage. */
async function demoWindow(t, first, root, { wire, connections } = {}) {
  const ed = editor(root);
  wire?.watch(ed);
  ed.ctx.globalStorageUri = first.ctx.globalStorageUri;
  if (connections) await ed.ctx.globalState.update("connections", connections);
  ed.ctx.extensionMode = ed.vscode.ExtensionMode.Test;
  const { api } = load(ed);
  await api.refresh;
  // The tutorial opens beside the views, a moment later.
  const opened = () => ed.executed.some((e) => e.name === "vscode.open");
  for (let i = 0; i < 100 && !opened(); i++)
    await new Promise((r) => setTimeout(r, 20));
  const file = path.join(root, "webapp", CONTROLLER);
  /** One exact replacement of the tutorial. */
  const edit = (from, to) => {
    const text = fs.readFileSync(file, "utf8");
    if (text.split(from).length !== 2) throw Error("not once: " + from);
    fs.writeFileSync(
      file,
      text.replace(from, () => to),
    );
  };
  return { ed, api, root, file, edit, st: ed.ctx.workspaceState };
}
const STEP3 = () => states().edited.edits[0],
  STEP5 = () => [states().edited.edits[0][1], states().local.edits[0][1]];
async function demo(t, o = {}) {
  const first = await clean(t, o.wire);
  const { root } = await openDemo(first);
  return { first, ...(await demoWindow(t, first, root, o)) };
}
module.exports = {
  CONTROLLER,
  STEP3,
  STEP5,
  clean,
  demo,
  demoWindow,
  openDemo,
};
