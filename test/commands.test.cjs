// The registered commands of out/extension.js, run in an in-memory editor
// (test/vscode-fake.cjs) against Simulation. Nothing here talks to SAP.
const test = require("node:test"),
  a = require("node:assert/strict"),
  fs = require("node:fs"),
  os = require("node:os"),
  path = require("node:path");
const { editor, load } = require("./vscode-fake.cjs");
const { prepare, digest } = require("../out/build");
const { key } = require("../out/core");

const BSP = "ZREVIEW";
const target = { system: "SIM", client: "000", bsp: BSP };
const remoteKey = "remote" + key(target);
const STALE = "The deployment plan changed. Review the files again.";

/** test/freestyle in a new temporary workspace, UI5 tooling linked in. */
function workspace() {
  const ws = fs.mkdtempSync(path.join(os.tmpdir(), "fdm-cmd-"));
  const root = path.join(ws, "freestyle");
  fs.cpSync(path.resolve("test/freestyle"), root, { recursive: true });
  fs.symlinkSync(
    path.resolve("node_modules"),
    path.join(root, "node_modules"),
    "dir",
  );
  return { ws, root };
}

/**
 * An editor with the existing simulated BSP ZREVIEW in $TMP and no baseline:
 * SAP holds the local files, except Component.js.
 */
async function setup() {
  const { ws, root } = workspace();
  const ed = editor(ws);
  const { files } = await prepare(root, "webapp");
  const remote = {};
  for (const [n, b] of files) remote[n] = digest(b);
  remote["Component.js"] = "teammate-1";
  const st = ed.ctx.workspaceState;
  await st.update("catalog", [
    { label: BSP, description: "Review app", pkg: "$TMP" },
  ]);
  await st.update(remoteKey, remote);
  const { api } = load(ed);
  await api.refresh;
  return { ed, root, st };
}

/** The answers of a first Preview: Simulation, source files, $TMP, ZREVIEW. */
async function preview(ed, root) {
  ed.answers.push("Simulation", 0, "$TMP", BSP);
  await ed.run("fdm.preview", { label: "", root });
  a.equal(ed.answers.length, 0, "every scripted answer was asked");
}

const deployRow = (ed) =>
  ed.rows().find((r) => r.command === "fdm.deploy" && r.args?.[0]?.root);
const notification = (ed) =>
  ed.messages.find((m) => /^Ready to deploy/.test(m.text));

test("preview, then a teammate changes SAP: the reviewed Deploy changes nothing", async (t) => {
  for (const entry of ["tree", "notification"])
    await t.test(entry, async () => {
      const { ed, root, st } = await setup();
      await preview(ed, root);
      const row = deployRow(ed),
        note = notification(ed);
      a.ok(row, "the tree offers Deploy");
      a.ok(note, "the notification offers Deploy");
      // The teammate's second edit, after the preview.
      await st.update(remoteKey, {
        ...st.get(remoteKey),
        "Component.js": "teammate-2",
      });
      ed.answers.push("Continue"); // would confirm, if it were asked
      if (entry === "tree") await ed.run(row.command, ...row.args);
      else await ed.click(note, note.buttons[0]);
      a.equal(st.get(remoteKey)["Component.js"], "teammate-2");
      a.equal(st.get("history", []).length, 0, "no deployment ran");
      a.ok(
        ed.messages.some((m) => m.text.startsWith(STALE)),
        "the user is told to review again",
      );
    });
});
