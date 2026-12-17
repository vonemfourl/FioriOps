// The registered commands of out/extension.js, run in an in-memory editor
// (test/vscode-fake.cjs) against Simulation. Nothing here talks to SAP.
const test = require("node:test"),
  a = require("node:assert/strict"),
  fs = require("node:fs"),
  os = require("node:os"),
  path = require("node:path");
const { editor, load, Memento } = require("./vscode-fake.cjs");
const { prepare, digest } = require("../out/build");
const { key } = require("../out/core");
const { trace, golden } = require("./trace.cjs");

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
    process.platform === "win32" ? "junction" : "dir",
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
  ed.ctx.extensionMode = ed.vscode.ExtensionMode.Test; // for api.edits
  const { api } = load(ed);
  await api.refresh;
  return { ed, root, st, api };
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
      golden("sim-stale-" + entry, trace(ed, root));
    });
});

/** Preview, change something, then press the tree's Deploy: nothing happens. */
async function staleAfter(name, change) {
  const { ed, root, st } = await setup();
  await preview(ed, root);
  const row = deployRow(ed);
  const before = st.get(remoteKey);
  await change({ ed, root, st });
  const after = st.get(remoteKey);
  ed.answers.push("Continue");
  await ed.run(row.command, ...row.args);
  a.deepEqual(st.get(remoteKey), after, "no file written");
  a.equal(st.get("history", []).length, 0, "no deployment ran");
  a.equal(st.get(key({ ...target }, root)), undefined, "no baseline");
  a.ok(
    ed.messages.some((m) => m.text.startsWith(STALE)),
    JSON.stringify(ed.messages.map((m) => m.text)),
  );
  golden("sim-stale-" + name, trace(ed, root));
  return { ed, before };
}

test("the reviewed Deploy refuses every change after the preview", async (t) => {
  const edit =
    (f) =>
    async ({ st }) =>
      st.update(remoteKey, f({ ...st.get(remoteKey) }));
  await t.test("a file added on SAP", () =>
    staleAfter(
      "added",
      edit((r) => ({ ...r, "extra.js": "x" })),
    ),
  );
  await t.test("a file deleted on SAP", () =>
    staleAfter(
      "deleted",
      edit((r) => {
        delete r["manifest.json"];
        return r;
      }),
    ),
  );
  await t.test("a local edit", () =>
    staleAfter("local", ({ root }) =>
      fs.promises.appendFile(
        path.join(root, "webapp", "Component.js"),
        "\n// edited\n",
      ),
    ),
  );
  await t.test("another target", () =>
    staleAfter("target", async ({ st, root }) => {
      await st.update("catalog", [
        ...st.get("catalog"),
        { label: "ZOTHER", description: "Other", pkg: "$TMP" },
      ]);
      await st.update("sel" + root, { ...st.get("sel" + root), bsp: "ZOTHER" });
    }),
  );
  await t.test("another deployment source", () =>
    staleAfter("source", async ({ st, root }) =>
      st.update("sel" + root, { ...st.get("sel" + root), source: "dist" }),
    ),
  );
  await t.test("an old notification after a newer preview", async () => {
    const { ed, root, st } = await setup();
    await preview(ed, root);
    const old = notification(ed);
    await ed.run("fdm.preview", { label: "", root });
    a.equal(
      ed.messages.filter((m) => /^Ready to deploy/.test(m.text)).length,
      2,
    );
    ed.answers.push("Continue");
    await ed.click(old, old.buttons[0]);
    a.equal(st.get("history", []).length, 0);
    a.ok(ed.messages.some((m) => m.text.startsWith(STALE)));
    golden("sim-stale-old-notification", trace(ed, root));
  });
});

test("an unchanged review deploys once; its button is then used up", async () => {
  const { ed, root, st } = await setup();
  await preview(ed, root);
  const row = deployRow(ed);
  const local = digest(
    fs.readFileSync(path.join(root, "webapp", "Component.js")),
  );
  ed.answers.push("Continue");
  await ed.run(row.command, ...row.args);
  a.equal(ed.answers.length, 0);
  a.equal(st.get(remoteKey)["Component.js"], local);
  a.equal(st.get("history")[0].result, "Verified");
  await ed.run(row.command, ...row.args);
  a.equal(st.get("history").length, 1, "the second press deploys nothing");
  a.ok(ed.messages.some((m) => m.text.startsWith(STALE)));
  golden("sim-review-once", trace(ed, root));
});

test("Deploy from the Command Palette still compares directly and says it overwrites", async () => {
  const { ed, root, st } = await setup();
  await preview(ed, root);
  await st.update(remoteKey, {
    ...st.get(remoteKey),
    "Component.js": "teammate-2",
  });
  ed.answers.push(0, "Simulation", 0, "$TMP", BSP, "Incremental", "Continue");
  await ed.run("fdm.deploy");
  a.equal(ed.answers.length, 0);
  const confirm = ed.messages.find((m) => m.detail && m.text.startsWith("Run"));
  a.match(confirm.detail, /Files that differ are overwritten/);
  a.equal(st.get("history")[0].result, "Verified");
  golden("sim-palette-deploy", trace(ed, root));
});

test("Simulation, transportable package: Preview creates no request; Deploy asks for it after the plan", async () => {
  const { ed, root, st } = await setup();
  ed.answers.push("Simulation", 0, "ZFIORI", "New BSP", "ZNEW", "New app");
  await ed.run("fdm.preview", { label: "", root });
  a.equal(ed.answers.length, 0);
  a.ok(!ed.asked.some((q) => /transport/i.test(q.title)), "no request asked");
  a.equal(st.get("requests", []).length, 0);
  ed.answers.push("Create simulated request", "Demo", "Continue", "Continue");
  await ed.run("fdm.full", { label: "", root });
  a.equal(ed.answers.length, 0, JSON.stringify(ed.messages.map((m) => m.text)));
  const [h] = st.get("history");
  a.equal(h.result, "Verified");
  a.match(h.target.request, /^SIMK/);
  a.equal(st.get("requests").length, 1);
  golden("sim-transport", trace(ed, root));
});

test("a file that cannot be uploaded stops the run before any request or write", async () => {
  const { ed, root, st } = await setup();
  // Valid files first, the empty one last in the upload order.
  fs.writeFileSync(path.join(root, "webapp", "zz-empty.txt"), "");
  ed.answers.push("Simulation", 0, "ZFIORI", "New BSP", "ZBAD", "Bad app");
  await ed.run("fdm.full", { label: "", root });
  a.equal(ed.answers.length, 0, "no request or confirmation asked");
  a.equal(st.get("requests", []).length, 0);
  a.equal(st.get("history", []).length, 0);
  a.ok(
    ed.messages.some((m) =>
      /^Some files cannot be uploaded: zz-empty\.txt \(empty\)/.test(m.text),
    ),
  );
  a.equal(ed.rows()[0].label, "Cannot deploy");
  golden("sim-unfit", trace(ed, root));
});

test("an import's baseline reaches the folder's other workspace, and a teammate's edit then blocks", async () => {
  const { ed, root, st } = await setup();
  const { hash } = require("../out/build");
  // As an import in another window records it: SAP's files at the import.
  await ed.ctx.globalState.update(
    "handoff" + hash(fs.realpathSync.native(root)),
    {
      ...target,
      index: st.get(remoteKey),
      ts: Date.now(),
    },
  );
  await st.update(remoteKey, {
    ...st.get(remoteKey),
    "Component.js": "teammate-2",
  });
  await preview(ed, root);
  a.ok(st.get(key(target, root)), "the imported baseline is used");
  a.equal(
    ed.ctx.globalState.keys().filter((k) => k.startsWith("handoff")).length,
    0,
  );
  const rows = ed.rows();
  a.match(rows[0].label, /changed on SAP/);
  a.equal(
    deployRow(ed),
    undefined,
    "nothing to deploy while the conflict stands",
  );
  golden("sim-import-conflict", trace(ed, root));
});

test("an existing baseline is never replaced by an import's", async () => {
  const { ed, root, st } = await setup();
  const { hash } = require("../out/build");
  const mine = { index: { "x.js": "1" }, build: "b" };
  await st.update(key(target, root), mine);
  await ed.ctx.globalState.update(
    "handoff" + hash(fs.realpathSync.native(root)),
    {
      ...target,
      index: {},
      ts: Date.now(),
    },
  );
  await preview(ed, root);
  a.deepEqual(st.get(key(target, root)), mine);
  a.equal(
    ed.ctx.globalState.keys().filter((k) => k.startsWith("handoff")).length,
    0,
  );
  golden("sim-import-kept", trace(ed, root));
});

test("a request created for a deployment that is then cancelled is reported as unused", async () => {
  const { ed, root, st } = await setup();
  ed.answers.push("Simulation", 0, "ZFIORI", "New BSP", "ZNEW", "New app");
  ed.answers.push("Create simulated request", "Demo", "Continue", undefined);
  await ed.run("fdm.full", { label: "", root });
  a.equal(ed.answers.length, 0);
  a.equal(st.get("history", []).length, 0);
  a.equal(st.get("requests").length, 1);
  a.ok(
    ed.messages.some((m) =>
      /^Transport request SIMK\d+ was created for this deployment, but no file was uploaded into it\.$/.test(
        m.text,
      ),
    ),
    JSON.stringify(ed.messages.map((m) => m.text)),
  );
  golden("sim-unused-request", trace(ed, root));
});

test("Use SAP Version as Baseline: only when SAP holds exactly the local files", async () => {
  const { ed, root, st } = await setup();
  // SAP differs (Component.js): refused, no baseline.
  ed.answers.push("Simulation", 0, "$TMP", BSP);
  await ed.run("fdm.reconcile", { label: "", root });
  a.equal(st.get(key(target, root)), undefined);
  a.ok(ed.messages.some((m) => /cannot be used as the baseline/.test(m.text)));
  // The same files on SAP: confirmed, then the baseline is SAP's index.
  const { files } = await prepare(root, "webapp");
  await st.update(remoteKey, {
    ...st.get(remoteKey),
    "Component.js": digest(files.get("Component.js")),
  });
  ed.answers.push("Continue");
  await ed.run("fdm.reconcile", { label: "", root });
  a.equal(ed.answers.length, 0, "every scripted answer was asked");
  a.deepEqual(st.get(key(target, root)).index, st.get(remoteKey));
  a.equal(st.get("history", []).length, 0, "nothing was deployed");
  golden("sim-reconcile", trace(ed, root));
});

test("Continue Deployment with nothing to continue says so and sends nothing", async () => {
  const { ed, root, st } = await setup();
  const before = st.get(remoteKey);
  ed.answers.push("Simulation", 0, "$TMP", BSP);
  await ed.run("fdm.retry", { label: "", root });
  a.ok(
    ed.messages.some(
      (m) =>
        m.text === "No interrupted or cancelled deployment for this target.",
    ),
  );
  a.deepEqual(st.get(remoteKey), before);
  golden("sim-retry-nothing", trace(ed, root));
});

test("Cancel after the first file: it stays, the rest is offered to continue", async () => {
  const { ed, root, st } = await setup();
  // deploy() reports once before the first file and once after each.
  ed.cancel.after = 2;
  ed.answers.push("Simulation", 0, "$TMP", BSP, "Full", "Continue");
  await ed.run("fdm.deploy", { label: "", root });
  a.equal(ed.answers.length, 0, "every scripted answer was asked");
  const h = st.get("history")[0];
  a.equal(h.result, "Cancelled");
  a.equal(h.completed.length, 1);
  a.equal(st.get(key(target, root)), undefined, "the baseline stays as it was");
  const rows = ed.rows();
  a.equal(rows[0].label, "Continue Deployment");
  a.deepEqual(rows[0].args, [{ label: "", root }]);
  a.equal(rows[1].label, "Uploaded (1)");
  a.match(rows[2].label, /^Not uploaded \(\d+\)$/);
  a.ok(ed.messages.some((m) => m.buttons.includes("Continue Deployment")));
  golden("sim-cancel", trace(ed, root));
});

test("Compare with SAP shows SAP's text beside the local file; Open opens the file", async () => {
  const { ed, root, st } = await setup();
  const teammate = Buffer.from("// teammate\n");
  await st.update(remoteKey, {
    ...st.get(remoteKey),
    "Component.js": digest(teammate),
  });
  await st.update("bodies" + key(target), {
    "Component.js": teammate.toString("base64"),
  });
  await preview(ed, root);
  const row = (rows) =>
    rows
      .flatMap((r) => [r, ...(r.children ?? [])])
      .find((r) => r.label === "Component.js" && r.command === "fdm.diff");
  const r = row(ed.rows());
  a.ok(r, "the conflict row compares");
  ed.executed.length = 0;
  await ed.run(r.command, ...(r.args ?? [r]));
  const [d] = ed.executed;
  a.equal(d.name, "vscode.diff");
  const [sap, local, title] = d.args;
  a.equal(ed.text(sap), "// teammate\n");
  a.equal(local.scheme, "file");
  a.equal(local.fsPath, path.join(root, "webapp", "Component.js"));
  a.equal(
    title,
    "freestyle · " + BSP + ": Component.js (Simulated SAP ↔ Local)",
  );

  ed.executed.length = 0;
  await ed.run("fdm.open", r);
  a.deepEqual(
    ed.executed.map((x) => [x.name, x.args[0].fsPath]),
    [["vscode.open", path.join(root, "webapp", "Component.js")]],
  );
  golden("sim-compare", trace(ed, root));
});

/** Past the watcher's pause, and its update finished. */
async function settled(api) {
  await new Promise((r) => setTimeout(r, 450));
  await api.edits();
}
const labels = (ed) =>
  ed
    .rows()
    .flatMap((r) => [
      r.label,
      ...(r.children ?? []).map((c) => "  " + c.label + " · " + c.description),
    ]);

test("after a deployment, local edits show in Changes to Deploy at once, without SAP", async () => {
  const { ed, root, st, api } = await setup();
  const web = (n) => path.join(root, "webapp", n);
  fs.writeFileSync(web("util.js"), "sap.ui.define([], function () {});\n");
  await preview(ed, root);
  ed.answers.push("Continue");
  await ed.run(deployRow(ed).command, ...deployRow(ed).args);
  a.equal(st.get("history")[0].result, "Verified");
  const remote = JSON.stringify(st.get(remoteKey)),
    asked = ed.asked.length;
  fs.appendFileSync(web("Component.js"), "\n// edited\n");
  ed.touch("change", web("Component.js"));
  fs.writeFileSync(web("extra.js"), "sap.ui.define([], function () {});\n");
  ed.touch("create", web("extra.js"));
  await settled(api);
  a.deepEqual(labels(ed), [
    "2 files changed since the last deployment",
    "Changed locally (2)",
    "  Component.js · changed",
    "  extra.js · new",
  ]);
  const head = ed.rows()[0];
  a.equal(
    head.command,
    "fdm.preview",
    "SAP was not asked: it offers a preview",
  );
  a.equal(head.args[0].root, root);
  // Deleting a deployed file: listed, and it stays on SAP.
  fs.rmSync(web("util.js"));
  ed.touch("delete", web("util.js"));
  await settled(api);
  a.deepEqual(labels(ed), [
    "3 files changed since the last deployment",
    "Changed locally (3)",
    "  Component.js · changed",
    "  extra.js · new",
    "  util.js · deleted here, stays on SAP",
  ]);
  // Undone: nothing changed since the deployment.
  fs.copyFileSync(
    path.resolve("test/freestyle/webapp/Component.js"),
    web("Component.js"),
  );
  fs.rmSync(web("extra.js"));
  fs.writeFileSync(web("util.js"), "sap.ui.define([], function () {});\n");
  ed.touch("change", web("Component.js"));
  ed.touch("delete", web("extra.js"));
  ed.touch("create", web("util.js"));
  await settled(api);
  a.deepEqual(labels(ed), ["No local changes since the last deployment"]);
  a.equal(ed.asked.length, asked, "no question was asked");
  a.equal(JSON.stringify(st.get(remoteKey)), remote, "SAP was not touched");
  a.equal(st.get("history").length, 1);
});

test("an edit after a preview marks it out of date; undoing the edit brings its Deploy back", async () => {
  const { ed, root, st, api } = await setup();
  await preview(ed, root);
  const before = JSON.stringify(ed.rows());
  const file = path.join(root, "webapp", "Component.js"),
    original = fs.readFileSync(file);
  fs.appendFileSync(file, "\n// edited\n");
  ed.touch("change", file);
  await settled(api);
  a.equal(
    ed.rows()[0].description,
    "the preview is out of date · preview again",
  );
  a.equal(ed.rows()[0].command, "fdm.preview");
  a.ok(!deployRow(ed), "no Deploy button for a plan that no longer holds");
  fs.writeFileSync(file, original);
  ed.touch("change", file);
  await settled(api);
  a.equal(JSON.stringify(ed.rows()), before, "the preview's rows are back");
  ed.answers.push("Continue");
  await ed.run(deployRow(ed).command, ...deployRow(ed).args);
  a.equal(st.get("history")[0].result, "Verified");
});

test("a file event during a command waits for its end", async () => {
  const { ed, root, api } = await setup();
  const file = path.join(root, "webapp", "Component.js");
  let during;
  // Fired while the preview asks its questions; the file itself is unchanged.
  ed.answers.push("Simulation", 0, "$TMP", async () => {
    ed.touch("change", file);
    await new Promise((r) => setTimeout(r, 600));
    during = JSON.stringify(ed.rows());
    return BSP;
  });
  await ed.run("fdm.preview", { label: "", root });
  a.equal(during, "[]", "the view did not change while the command ran");
  await settled(api);
  a.ok(deployRow(ed), "afterwards the preview's rows stand");
});

test("without a deployment from this workspace an edit only offers a preview", async () => {
  const { ed, root, api } = await setup();
  const file = path.join(root, "webapp", "Component.js");
  fs.appendFileSync(file, "\n// edited\n");
  ed.touch("change", file);
  await settled(api);
  a.deepEqual(labels(ed), ["Local files changed"]);
  a.equal(ed.rows()[0].command, "fdm.preview");
});

test("after Use SAP Version as Baseline, an edit is compared with that baseline", async () => {
  const { ed, root, st, api } = await setup();
  const { files } = await prepare(root, "webapp");
  await st.update(remoteKey, {
    ...st.get(remoteKey),
    "Component.js": digest(files.get("Component.js")),
  });
  ed.answers.push("Simulation", 0, "$TMP", BSP, "Continue");
  await ed.run("fdm.reconcile", { label: "", root });
  a.ok(st.get(key(target, root)), "the baseline is saved");
  a.equal(st.get("history", []).length, 0, "nothing in History");
  // The workspace opened again: the saved state, no preview.
  const again = editor(path.dirname(root), ed.ctx.globalState);
  again.ctx.workspaceState = new Memento(st.data);
  again.ctx.extensionMode = again.vscode.ExtensionMode.Test;
  const { api: reopened } = load(again);
  await reopened.refresh;
  const file = path.join(root, "webapp", "Component.js");
  fs.appendFileSync(file, "\n// edited\n");
  again.touch("change", file);
  await settled(reopened);
  a.deepEqual(labels(again), [
    "1 file changed since the baseline",
    "Changed locally (1)",
    "  Component.js · changed",
  ]);
});

test("an edit after Cancel keeps Continue Deployment first", async () => {
  const { ed, root, api } = await setup();
  ed.cancel.after = 2;
  ed.answers.push("Simulation", 0, "$TMP", BSP, "Full", "Continue");
  await ed.run("fdm.deploy", { label: "", root });
  ed.cancel.after = undefined;
  const file = path.join(root, "webapp", "Component.js");
  fs.appendFileSync(file, "\n// edited\n");
  ed.touch("change", file);
  await settled(api);
  const rows = ed.rows();
  a.equal(rows[0].label, "Continue Deployment");
  a.equal(rows[0].command, "fdm.retry");
  a.deepEqual(rows[0].args, [{ label: "", root }]);
  a.equal(rows[1].label, "Local files changed");
});

test("after a refused Deploy, an unchanged save brings back no Deploy button", async () => {
  const { ed, root, st, api } = await setup();
  await preview(ed, root);
  const row = deployRow(ed);
  await st.update(remoteKey, {
    ...st.get(remoteKey),
    "Component.js": "teammate-2",
  });
  ed.answers.push("Continue");
  await ed.run(row.command, ...row.args);
  a.ok(ed.messages.some((m) => m.text.startsWith(STALE)));
  ed.answers.length = 0;
  ed.touch("change", path.join(root, "webapp", "Component.js"));
  await settled(api);
  a.ok(!deployRow(ed), "the refused preview's Deploy does not come back");
  a.equal(ed.rows()[0].command, "fdm.preview");
});

test("build files: an edit keeps the preview's rows, marked out of date", async () => {
  const { ed, root, api } = await setup();
  const { localEdit } = require("../out/local");
  const rows = [
    { label: "Deploy 2 files", command: "fdm.deploy" },
    { label: "Upload (2)", children: [] },
  ];
  const shown = [];
  const c = {
    ui: { changes: (r) => shown.push(r), file: (f) => f },
    state: ed.ctx.workspaceState,
    counts: new Map(),
    preview: {
      root,
      source: "dist",
      base: "none",
      index: {},
      files: new Map(),
      conflicts: [],
    },
    planned: { root, rows, count: 2 },
  };
  a.equal(await localEdit(c, root, () => true), true);
  a.deepEqual(
    shown[0].map((r) => r.label),
    ["Local files changed since this preview", "Upload (2)"],
  );
  a.equal(shown[0][0].command, "fdm.preview");
  a.equal(
    await localEdit(c, root, () => false),
    false,
    "gives way to a command",
  );
  a.equal(shown.length, 1);
});

test("every contributed command is handled; an unknown one is logged and starts nothing", async () => {
  const { ws } = workspace();
  const ed = editor(ws);
  const pkg = require("../package.json");
  ed.ctx.extension = {
    packageJSON: {
      ...pkg,
      contributes: {
        ...pkg.contributes,
        commands: [...pkg.contributes.commands, { command: "fdm.bogus" }],
      },
    },
  };
  const { api } = load(ed);
  await api.refresh;
  for (const { command } of pkg.contributes.commands) {
    // Every dialog is cancelled: only the dispatch is under test.
    ed.answers.push(...Array(8).fill(undefined));
    await ed.run(command);
    ed.answers.length = 0;
  }
  a.deepEqual(
    ed.log.filter((s) => s.startsWith("Unknown command")),
    [],
  );
  const asked = ed.asked.length;
  await ed.run("fdm.bogus");
  a.deepEqual(
    ed.log.filter((s) => s.startsWith("Unknown command")),
    ["Unknown command: fdm.bogus"],
  );
  a.equal(ed.asked.length, asked, "no dialog was opened");
});

test("Show Log and History run during an operation; another operation is refused", async () => {
  const { ed, root } = await setup();
  const BUSY = "Another FioriOps operation is still running.";
  const run = (c) => ed.vscode.commands.executeCommand(c);
  ed.answers.push(
    async () => {
      // The preview waits at its first dialog.
      await run("fdm.history");
      await run("fdm.logs");
      await run("fdm.preview");
      return "Simulation";
    },
    0,
    "$TMP",
    BSP,
  );
  const lines = ed.log.length;
  await ed.run("fdm.preview", { label: "", root });
  a.deepEqual(
    ed.messages.filter((m) => m.text === BUSY).length,
    1,
    "only the second preview was refused",
  );
  a.ok(ed.log.slice(lines).includes("[]"), "History wrote the history");
  // The lock was not released by them: the preview ran to its end.
  a.equal(ed.answers.length, 0);
});

test("a hanging git does not hold the deployment: its branch and commit read as -", async (t) => {
  const bin = fs.mkdtempSync(path.join(os.tmpdir(), "fdm-git-"));
  fs.writeFileSync(path.join(bin, "git"), "#!/bin/sh\nexec sleep 60\n", {
    mode: 0o755,
  });
  const PATH = process.env.PATH;
  process.env.PATH = bin + path.delimiter + PATH;
  t.after(() => {
    process.env.PATH = PATH;
    fs.rmSync(bin, { recursive: true, force: true });
  });
  const { ed, root, st } = await setup();
  await preview(ed, root);
  const start = Date.now();
  ed.answers.push(...Array(4).fill("Continue"));
  await ed.run("fdm.full", { label: "", root });
  const [h] = st.get("history");
  a.equal(h.git, "- -");
  a.equal(h.result, "Verified");
  a.ok(Date.now() - start < 15000, "within the 5 s timeout and the run");
});

test("Deploy from a preview uses the preview's build; a local edit builds again and is refused", async () => {
  const BUILD = /^Building /;
  const { ed, root, st } = await setup();
  await preview(ed, root);
  a.equal(ed.progress.filter((x) => BUILD.test(x)).length, 1);
  ed.progress.length = 0;
  const row = deployRow(ed);
  ed.answers.push(...Array(4).fill("Continue"));
  await ed.run(row.command, ...row.args);
  a.deepEqual(
    ed.progress.filter((x) => BUILD.test(x)),
    [],
    "no second build",
  );
  a.equal(st.get("history")[0].result, "Verified");
  // After a local edit the preview's build is not used.
  const again = await setup();
  await preview(again.ed, again.root);
  fs.appendFileSync(path.join(again.root, "webapp", "Component.js"), "\n// x");
  again.ed.progress.length = 0;
  const r2 = deployRow(again.ed);
  await again.ed.run(r2.command, ...r2.args);
  a.equal(again.ed.progress.filter((x) => BUILD.test(x)).length, 1);
  a.ok(again.ed.messages.some((m) => m.text === STALE));
  a.equal(again.st.get("history", []).length, 0);
});
