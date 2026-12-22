// An editor whose application is deployed to Simulation, for the command
// tests that need a real baseline (test/vscode-fake.cjs).
const a = require("node:assert/strict"),
  fs = require("node:fs"),
  os = require("node:os"),
  path = require("node:path");
const { editor, load } = require("./vscode-fake.cjs");
const { digest } = require("../out/build");
const { key } = require("../out/core");

const target = { system: "SIM", client: "000", bsp: "ZAPP" };
const remoteKey = "remote" + key(target),
  bodiesKey = "bodies" + key(target);
/** An application deployed to Simulation from an editor with the setting. */
async function setup(t, o = {}) {
  const ws = fs.mkdtempSync(path.join(os.tmpdir(), "fdm-merge-"));
  t.after(() => fs.rmSync(ws, { recursive: true, force: true }));
  const root = path.join(ws, "freestyle");
  fs.cpSync(path.resolve("test/freestyle"), root, { recursive: true });
  fs.symlinkSync(
    path.resolve("node_modules"),
    path.join(root, "node_modules"),
    process.platform === "win32" ? "junction" : "dir",
  );
  const at = (n) => path.join(root, "webapp", ...n.split("/"));
  for (const [n, text] of Object.entries(o.files ?? {})) {
    fs.mkdirSync(path.dirname(at(n)), { recursive: true });
    fs.writeFileSync(at(n), text);
  }
  const ed = editor(ws);
  const st = ed.ctx.workspaceState;
  ed.settings["fdm.keepCommonVersions"] = o.keep ?? false;
  if (o.remote) ed.vscode.env.remoteName = o.remote;
  if (o.policy) await ed.ctx.globalState.update("snapshotPolicy", o.policy);
  ed.ctx.extensionMode = ed.vscode.ExtensionMode.Test; // for api.edits
  const { api } = load(ed);
  await api.refresh;
  ed.answers.push("Simulation", 0, "$TMP", "New BSP", "ZAPP", "App");
  ed.answers.push("Continue");
  await ed.run("fdm.full", { label: "", root });
  a.equal(ed.answers.length, 0, JSON.stringify(ed.asked));
  const store = path.join(ed.ctx.globalStorageUri.fsPath, "content-v1");
  const x = { ed, root, st, at, store, api };
  x.baseKey = st.keys().find((k) => st.get(k)?.index?.["manifest.json"]);
  x.base = () => st.get(x.baseKey);
  /** A teammate's change of one file on (simulated) SAP. */
  x.sap = async (text, n) => {
    const b = Buffer.from(text);
    await st.update(remoteKey, { ...st.get(remoteKey), [n]: digest(b) });
    await st.update(bodiesKey, {
      ...st.get(bodiesKey),
      [n]: b.toString("base64"),
    });
  };
  x.preview = async () => {
    ed.answers.push("Simulation");
    await ed.run("fdm.preview", { label: "", root });
    a.equal(ed.answers.length, 0);
  };
  x.row = (n) =>
    ed
      .rows()
      .flatMap((r) => r.children ?? [])
      .find((r) => r.label === n);
  x.group = (n) =>
    ed.rows().find((g) => g.children?.some((r) => r.label === n))?.label ?? "";
  /** The content simulated SAP holds. */
  x.body = (n) => {
    const b = st.get(bodiesKey)[n];
    return b === undefined ? undefined : Buffer.from(b, "base64").toString();
  };
  /** A file changed on disk, reported to the extension and handled. */
  x.touch = async (n, text) => {
    fs.writeFileSync(at(n), text);
    for (const w of ed.watchers)
      for (const h of w.change) h(ed.vscode.Uri.file(at(n)));
    await new Promise((r) => setTimeout(r, 450));
    await api.edits();
  };
  x.said = (re) => ed.messages.some((m) => re.test(m.text));
  return x;
}
module.exports = { setup, target, remoteKey, bodiesKey };
