// The first minutes with FioriOps in a clean profile: nothing leaves the
// computer, nothing is stored, and every message says what to do next.
const test = require("node:test"),
  a = require("node:assert/strict"),
  fs = require("node:fs"),
  path = require("node:path");
const { tripwire } = require("./tripwire.cjs");
const { editor, load } = require("./vscode-fake.cjs");
const { STEP3, clean, demo } = require("./demo.cjs");

const NEXT = [
  "Open",
  "Preview again",
  "reset the demo",
  "use your own project",
  "Add SAP Connection",
];
/** Every warning and error so far names a next step. */
function actionable(ed) {
  for (const m of ed.messages.filter((m) => m.level !== "info" && m.click))
    a.ok(
      NEXT.some((n) => m.text.includes(n)),
      m.text,
    );
}

test("an empty window: no request, no secret, no process, nothing stored", async (t) => {
  const wire = tripwire(t);
  const ed = await clean(t, wire);
  await new Promise((r) => setTimeout(r, 100));
  a.deepEqual(ed.ctx.workspaceState.keys(), []);
  a.deepEqual(ed.ctx.globalState.keys(), []);
  a.deepEqual(ed.messages, []);
  await ed.trees.fdm4.getChildren();
  await ed.run("fdm.preview");
  a.deepEqual(
    ed.messages.map((m) => [m.level, m.text]),
    [["warning", "Open a local project with webapp/manifest.json."]],
  );
  actionable(ed);
  a.deepEqual(ed.asked, []);
  a.deepEqual(wire.seen, wire.quiet);
});

test("the demo from its button to a reset stays offline; each refusal names a next step", async (t) => {
  const wire = tripwire(t);
  const { ed, root, edit, file, st, first } = await demo(t, { wire });
  await ed.run("fdm.preview", { label: "", root });
  ed.answers.push("Continue");
  await ed.run("fdm.full", { label: "", root });
  edit(...STEP3());
  ed.answers.push("Deploy");
  await ed.run("fdm.incremental");
  a.deepEqual(
    st.get("history").map((e) => e.result),
    ["Verified", "Verified"],
  );
  fs.appendFileSync(file, "// mine\n");
  await ed.run("fdm.preview", { label: "", root });
  ed.answers.push("Continue");
  await ed.run("fdm.playgroundReset");
  await first.run("fdm.playgroundReset");
  a.deepEqual(ed.answers, []);
  a.equal(ed.messages.filter((m) => m.level === "error").length, 1);
  a.equal(first.messages.filter((m) => m.level === "error").length, 1);
  actionable(ed);
  actionable(first);
  a.deepEqual(wire.seen, wire.quiet);
});

test("the tripwire sees a connection test", async (t) => {
  const wire = tripwire(t);
  const ed = await clean(t, wire);
  await ed.ctx.globalState.update("connections", [
    {
      id: "p",
      name: "T",
      url: "https://example.invalid",
      client: "100",
      user: "DEMO",
      timeout: 2000,
    },
  ]);
  await ed.ctx.secrets.store("p", "x");
  ed.answers.push(0);
  await ed.run("fdm.test");
  a.ok(wire.seen.network.length > 0);
  a.ok(wire.seen.secrets.length > 1);
});

test("each question of the first preview can be dismissed: no error, nothing kept", async (t) => {
  const answers = ["Simulation", 0, "$TMP", "New BSP", "ZAPP", "App"];
  for (let n = 0; n < answers.length; n++) {
    const ed = await clean(t);
    const ws = ed.vscode.workspace.workspaceFolders[0].uri.fsPath;
    const root = path.join(ws, "freestyle");
    fs.cpSync(path.resolve("test/freestyle"), root, { recursive: true });
    ed.answers.push(...answers.slice(0, n), undefined);
    await ed.run("fdm.preview", { label: "", root });
    a.equal(ed.asked.length, n + 1, answers[n]);
    a.deepEqual(ed.messages, [], answers[n]);
    a.deepEqual(ed.ctx.workspaceState.keys(), [], answers[n]);
  }
});
