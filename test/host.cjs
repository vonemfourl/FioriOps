const v = require("vscode"),
  assert = require("node:assert/strict");
exports.run = async () => {
  const ext = v.extensions.getExtension("keivi.fioriops");
  const api = await ext.activate();
  await api.refresh;
  assert.equal(api.views.length, 4);
  assert.equal(api.views[0].rows.length, 3);
  const commands = await v.commands.getCommands();
  for (const c of ext.packageJSON.contributes.commands)
    assert(commands.includes(c.command));
  await v.commands.executeCommand("fdm.history");
  const timer = setInterval(
    () => v.commands.executeCommand("workbench.action.closeQuickOpen"),
    300,
  );
  try {
    await v.commands.executeCommand("fdm.preview");
  } finally {
    clearInterval(timer);
  }
  await exercise(api);
  console.log(
    "PASS activation, four providers, three applications, command registration, history and wizard dismissal. trusted=" +
      v.workspace.isTrusted,
  );
};
async function exercise(api) {
  const errors = [],
    answers = [],
    notices = [],
    warnings = [];
  api.inject({
    showInputBox: async () => answers.shift(),
    showQuickPick: async (promised) => {
      const items = await promised;
      const q = answers.shift();
      if (typeof q === "number") return items[q];
      return q;
    },
    showWarningMessage: async (s, o) => {
      warnings.push(s + " | " + (o?.detail ?? ""));
      return answers.shift();
    },
    showErrorMessage: async (s) => errors.push(s),
    showInformationMessage: async (s) => notices.push(s),
  });
  async function exec(name, ...values) {
    answers.push(...values);
    await v.commands.executeCommand("fdm." + name);
    // The connections too: a Delete once seemed undone a moment later.
    assert.equal(
      answers.length,
      0,
      JSON.stringify({
        name,
        errors,
        connections: api.profiles().map((p) => p.name),
      }),
    );
  }
  const pass = require("crypto").randomUUID();
  // Connection counts only, for the message of a failed check (spec 036).
  const steps = [];
  const note = (step) =>
    steps.push(
      step + ": api " + api.profiles().length + ", stored " + api.stored(),
    );
  async function gone() {
    note("delete");
    await settle(() => api.stored() === 0, steps);
    await new Promise((r) => setTimeout(r, 500));
    note("settle 500 ms");
    assert.equal(api.profiles().length, 0, steps.join(" | "));
    assert.equal(api.stored(), 0, steps.join(" | "));
  }
  await exec(
    "add",
    "Test",
    "https://example.invalid",
    "100",
    "",
    "demo",
    "2000",
    "",
    pass,
  );
  note("add");
  assert.equal(api.profiles().length, 1);
  assert.ok(!JSON.stringify(api.profiles()).includes(pass));
  await exec("manage", 0, "Delete", "Continue");
  // Seen twice in CI (runs 49895136548, 49902242623): the deleted
  // connection was back, here or at the next command. Kept, with what it saw.
  assert.equal(api.profiles().length, 0, JSON.stringify(errors));
  await gone();
  await exec("test");
  assert.match(errors.pop(), /Add a connection/);
  await exec(
    "full",
    0,
    0,
    0,
    0,
    0,
    "ZHOST",
    "Fixture",
    0,
    "Fixture transport",
    "Continue",
    "Continue",
  );
  assert.deepEqual(errors, []);
  assert.equal(api.history()[0].result, "Verified");
  if (process.env.FDM_SCREENSHOT === "1") {
    await v.commands.executeCommand("workbench.action.closeAllEditors");
    await v.window.showTextDocument(
      await v.workspace.openTextDocument(
        require("path").join(api.history()[0].root, "webapp", "Component.js"),
      ),
    );
    await v.commands.executeCommand("workbench.view.extension.fdm");
    await v.commands.executeCommand("fdm.logs");
    await new Promise((resolve) => setTimeout(resolve, 1500));
    require("node:child_process").execFileSync("import", [
      "-window",
      "root",
      require("path").resolve(__dirname, "../evidence/simulation.png"),
    ]);
  }
  // The application only: the last verified target is used again (spec 042).
  await exec("incremental", 0);
  assert.ok(
    notices.some((s) => s.includes("up to date")),
    JSON.stringify({ notices, errors, warnings }),
  );
  assert.equal(api.history().length, 1);
  await localEdit(api);
  // Remaining commands: root, target, source (0 = source files, 1 = build
  // files), package, BSP (+ mode/confirm). The transport request is asked
  // only once a plan writes something (0.3.3).
  await exec("preview", 0, 0, 0, 0, 0);
  await exec("deploy", 0, 0, 0, 0, 0, "Preview");
  await exec("reconcile", 0, 0, 0, 0, 0, "Continue");
  await exec("retry", 0);
  // Build files for the same target: the preview lists the built files and
  // nothing is deployed.
  await exec("preview", 0, 0, 1, 0, 0);
  assert.ok(
    api.views[2].rows.some((r) =>
      r.children?.some((c) => c.label === "Component-dbg.js" && !c.command),
    ),
    JSON.stringify({ errors, warnings }),
  );
  await sourceFolder(api);
  await exec("logs");
  await exec("refresh");
  await exec("history");
  await exec(
    "add",
    "Diag",
    "https://example.invalid",
    "100",
    "",
    "demo",
    "2000",
    "",
    pass,
  );
  await exec("diagnostics", 0, "");
  await exec("manage", 0, "Delete", "Continue");
  await gone();
  assert.ok(
    !/example\.invalid/.test(steps.join()) && !steps.join().includes(pass),
  );
  assert.deepEqual(errors, []);
  assert.equal(api.history().length, 1);
  console.log(
    "PASS preview, deploy/preview, reconcile, retry guard, logs, refresh, history and offline diagnostics report.",
  );
  console.log(
    "PASS scripted native command handlers: add/delete, error, BSP, request/task, full and unchanged simulation.",
  );
}

/** Waits up to two seconds, then fails with the connection counts seen. */
async function settle(ok, steps) {
  for (let i = 0; i < 40 && !ok(); i++)
    await new Promise((r) => setTimeout(r, 50));
  assert.ok(ok(), steps.join(" | "));
}

const untilIn = (api) => async (ok, what) => {
  for (let i = 0; i < 50 && !ok(); i++)
    await new Promise((r) => setTimeout(r, 200));
  assert.ok(ok(), what + ": " + JSON.stringify(api.views[2].rows));
};

// The editor's watcher for the source folder that ui5.yaml names (spec 027).
// A build-files preview is open. The fixture is restored at the end.
async function sourceFolder(api) {
  const fs = require("node:fs"),
    path = require("node:path");
  const root = api.history()[0].root,
    ui = path.join(root, "ui"),
    yaml = path.join(root, "ui5.yaml");
  assert.ok(!fs.existsSync(ui), "the fixture has no ui/ folder");
  const before = fs.readFileSync(yaml);
  const edited = () =>
    api.views[2].rows.some((r) => /^Local files changed/.test(r.label));
  try {
    fs.cpSync(path.join(root, "webapp"), ui, { recursive: true });
    fs.appendFileSync(
      yaml,
      "\nresources:\n  configuration:\n    paths:\n      webapp: ui\n",
    );
    await new Promise((r) => setTimeout(r, 1500));
    assert.ok(!edited(), "nothing in the source folder was edited yet");
    fs.writeFileSync(path.join(ui, "fdm-host-ui.js"), "// new\n");
    await untilIn(api)(edited, "the edit in ui/ is noticed");
  } finally {
    fs.writeFileSync(yaml, before);
    fs.rmSync(ui, { recursive: true, force: true });
  }
}

// The editor's own file watcher: a file created in webapp/ shows under
// Local changes, and is gone from it once deleted. No SAP request.
async function localEdit(api) {
  const fs = require("node:fs"),
    path = require("node:path");
  const file = path.join(api.history()[0].root, "webapp", "fdm-host-edit.js");
  const listed = () =>
    api.views[2].rows.some((r) =>
      r.children?.some((c) => c.label === "fdm-host-edit.js"),
    );
  const until = untilIn(api);
  fs.writeFileSync(file, "sap.ui.define([], function () {});\n");
  try {
    await until(listed, "the new file is listed");
  } finally {
    fs.rmSync(file, { force: true });
  }
  await until(() => !listed(), "the deleted file is no longer listed");
}
