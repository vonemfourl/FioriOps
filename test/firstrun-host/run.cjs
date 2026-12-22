// Inside the editor of test/run-firstrun.cjs: the packaged extension in a
// clean profile, from the empty Applications view to a verified deployment
// of the demo. Records every request, process and secret of the extension,
// then shows with a connection test that such a request would be seen.
const v = require("vscode"),
  fs = require("node:fs"),
  path = require("node:path");

/** Records calls whose stack passes through `folder`; never stops them. */
function watch(folder) {
  const seen = { network: [], spawn: [] };
  const wrap = (o, name, kind, note) => {
    const real = o[name];
    o[name] = function (...args) {
      const { stackTraceLimit } = Error;
      Error.stackTraceLimit = 100;
      const from = new Error().stack.includes(folder);
      Error.stackTraceLimit = stackTraceLimit;
      if (from && note(args)) seen[kind].push(name);
      return Reflect.apply(real, this, args);
    };
  };
  const any = () => true;
  for (const m of ["node:https", "node:http"])
    for (const name of ["request", "get"])
      wrap(require(m), name, "network", any);
  wrap(require("node:net"), "connect", "network", any);
  wrap(require("node:net").Socket.prototype, "connect", "network", any);
  wrap(require("node:tls"), "connect", "network", any);
  wrap(globalThis, "fetch", "network", any);
  for (const name of ["execFile", "spawn"])
    wrap(require("node:child_process"), name, "spawn", ([c]) => c !== "git");
  return seen;
}
async function until(ok, what, ms = 300000) {
  for (const end = Date.now() + ms; !ok();) {
    if (Date.now() > end) throw Error("Timed out: " + what);
    await new Promise((r) => setTimeout(r, 100));
  }
}
exports.run = async () => {
  const t0 = Date.now();
  const ext = v.extensions.getExtension("keivi.fioriops");
  const seen = watch(ext.extensionPath);
  const api = await ext.activate();
  await api.refresh;
  if (api.views[0].rows.length) throw Error("The profile is not empty");
  const answers = [],
    errors = [];
  let questions = 0,
    opened;
  const ask = async (s) => {
    questions++;
    if (!answers.length) throw Error("Not expected: " + s);
    return answers.shift();
  };
  api.inject({
    showInputBox: (o) => ask(o?.prompt),
    showQuickPick: async (items, o) => (await items)[await ask(o?.title)],
    showWarningMessage: async (s, o) => (o?.modal ? ask(s) : undefined),
    showErrorMessage: async (s) => void errors.push(s),
    showInformationMessage: async () => undefined,
  });
  api.openWith(async (f) => void (opened = f));

  const t1 = Date.now();
  await v.commands.executeCommand("fdm.playground");
  if (!opened) throw Error("No demo folder: " + errors.join());
  // The window has a multi-root workspace: adding a folder to it does not
  // restart the extension host, which would end this script.
  v.workspace.updateWorkspaceFolders(1, 0, { uri: v.Uri.file(opened) });
  await until(
    () => api.views[0].rows.length === 1,
    "the demo is listed",
    60000,
  );
  const { root } = api.views[0].rows[0];
  answers.push("Continue");
  await v.commands.executeCommand("fdm.full", { label: "", root });
  await until(
    () => api.history()[0]?.result === "Verified" || errors.length,
    "a verified deployment",
  );
  const end = Date.now();
  // The guided edit: two files, one question.
  const [[from, to]] = JSON.parse(
    fs.readFileSync(
      path.join(ext.extensionPath, "samples/playground/states.json"),
      "utf8",
    ),
  ).edited.edits;
  const file = path.join(root, "webapp/controller/Main.controller.js");
  fs.writeFileSync(
    file,
    fs.readFileSync(file, "utf8").replace(from, () => to),
  );
  answers.push("Deploy");
  await v.commands.executeCommand("fdm.incremental");
  const line = {
    editor: v.version,
    version: ext.packageJSON.version,
    elapsed: end - t0,
    fromDemo: end - t1,
    questions,
    network: seen.network.length,
    secrets: api.secrets.length,
    spawn: seen.spawn.length,
    result: api.history()[0]?.result,
    changed: api.history()[0]?.completed.length,
  };
  console.log("FIRSTRUN " + JSON.stringify(line));
  const quiet = !line.network && !line.secrets && !line.spawn;
  if (!quiet || line.result !== "Verified" || line.changed !== 2)
    throw Error("First run failed: " + JSON.stringify([line, seen, errors]));

  // The watch does see a request: one connection test to a reserved name.
  answers.push("T", "https://example.invalid", "100", "", "demo", "2000", "");
  answers.push(require("node:crypto").randomUUID());
  await v.commands.executeCommand("fdm.add");
  answers.push(0); // which connection
  await v.commands.executeCommand("fdm.test");
  if (!seen.network.length || !api.secrets.length)
    throw Error("The watch saw no request: " + JSON.stringify([seen, errors]));
  console.log("PASS first run: offline, then the control request was seen.");
};
