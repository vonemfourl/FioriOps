const v = require("vscode"),
  assert = require("node:assert/strict");
exports.run = async () => {
  const ext = v.extensions.getExtension("internal-tools.fiori-deploy-manager");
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
    showQuickPick: async (items) => {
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
    assert.equal(answers.length, 0, JSON.stringify(errors));
  }
  const pass = require("crypto").randomUUID();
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
  assert.equal(api.profiles().length, 1);
  assert.ok(!JSON.stringify(api.profiles()).includes(pass));
  await exec("manage", 0, "Delete", "Continue");
  assert.equal(api.profiles().length, 0);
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
  await exec("incremental", 0, 0, 0, 0, 0, 1);
  assert.ok(
    notices.some((s) => s.includes("up to date")),
    JSON.stringify({ notices, errors, warnings }),
  );
  assert.equal(api.history().length, 1);
  // Remaining commands: root, target, source (0 = source files, 1 = build
  // files), package, BSP, request (+ mode/confirm).
  await exec("preview", 0, 0, 0, 0, 0, 1);
  await exec("deploy", 0, 0, 0, 0, 0, 1, "Preview");
  await exec("reconcile", 0, 0, 0, 0, 0, 1, "Continue");
  await exec("retry", 0, 0, 0, 0, 0);
  // Build files for the same target: the preview lists the built files and
  // nothing is deployed.
  await exec("preview", 0, 0, 1, 0, 0, 1);
  assert.ok(
    api.views[2].rows.some((r) =>
      r.children?.some(
        (c) => c.label === "Component-dbg.js" && c.command !== "vscode.open",
      ),
    ),
    JSON.stringify({ errors, warnings }),
  );
  await exec("package", 0, 0);
  await exec("bsp", 0, 0, 0);
  await exec("transport", 0, 0, 1);
  await exec("create", 0, 0, "Second fixture transport", "Continue");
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
  assert.deepEqual(errors, []);
  assert.equal(api.history().length, 1);
  console.log(
    "PASS preview, deploy/preview, reconcile, retry guard, package, BSP, transport, create, logs, refresh, history and offline diagnostics report.",
  );
  console.log(
    "PASS scripted native command handlers: add/delete, error, BSP, request/task, full and unchanged simulation.",
  );
}
