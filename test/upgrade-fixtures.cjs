// Records what an earlier release really stores: that release's own compiled
// extension runs in the scripted editor against the mock and Simulation, and
// its state is written to test/fixtures/upgrade/. Run by hand, once a release:
//   git archive <commit> | tar -x -C <dir>; link node_modules; npx tsc -p <dir>
//   node test/upgrade-fixtures.cjs <dir> <version> <commit>
// Paths, the mock's address and hashed keys become placeholders, which
// expand() turns back for a test's own folder and mock.
const fs = require("node:fs"),
  os = require("node:os"),
  path = require("node:path"),
  Module = require("node:module");

const APPS = ["freestyle", "other"];
const BSPS = ["ZAPP", "ZSIM"];
/** Every hashed key or name that a fixture can hold, for these places. */
function hashes({ key, hash }, url, ws) {
  const at = {};
  const roots = [...APPS.map((a) => path.join(ws, a)), importedTo(ws)];
  const name = (r) => (r ? path.relative(ws, r).replaceAll("\\", "/") : "");
  for (const [system, client] of [
    ["SIM", "000"],
    [url, "100"],
  ])
    for (const bsp of BSPS)
      for (const root of ["", ...roots])
        at[key({ system, client, bsp }, root)] =
          `{KEY ${system === "SIM" ? "SIM" : "SAP"} ${bsp} ${name(root)}}`;
  for (const root of roots) if (root) at[hash(root)] = `{HASH ${name(root)}}`;
  return at;
}
const importedTo = (ws) => path.join(ws, "import", "zapp");
const swap = (text, pairs) =>
  pairs.reduce((s, [from, to]) => s.replaceAll(from, to), text);
/** A fixture for one folder and mock address, with this build's keys. */
function expand(name, engine, url, ws) {
  const text = fs.readFileSync(
    path.join(__dirname, "fixtures", "upgrade", name + ".json"),
    "utf8",
  );
  const quoted = (s) => JSON.stringify(s).slice(1, -1);
  const f = JSON.parse(
    swap(text, [
      ...Object.entries(hashes(engine, url, ws)).map(([h, p]) => [p, h]),
      ["{WS}/import/zapp", quoted(importedTo(ws))],
      ...APPS.map((a) => ["{WS}/" + a, quoted(path.join(ws, a))]),
      ["{WS}", quoted(ws)],
      ["https://sap.example.com", url],
    ]),
  );
  return f;
}

async function record(dir, version, commit) {
  // Built here, so that the old and the new code never share a module.
  const old = (n) => require(path.join(dir, "out", n + ".js"));
  const { serve } = require("./fake-sap.cjs");
  const { editor } = require("./vscode-fake.cjs");
  const after = [];
  const t = { after: (f) => after.push(f) };
  const ws = fs.realpathSync.native(
    fs.mkdtempSync(path.join(os.tmpdir(), "fdm-old-")),
  );
  after.push(() => fs.rmSync(ws, { recursive: true, force: true }));
  for (const a of APPS) {
    fs.cpSync(path.join(dir, "test/freestyle"), path.join(ws, a), {
      recursive: true,
    });
    fs.symlinkSync(
      path.join(dir, "node_modules"),
      path.join(ws, a, "node_modules"),
      "junction",
    );
  }
  const { sap, profile } = await serve(t, undefined, { password: "x" });
  sap.pkg = "ZDEMO";
  const ed = editor(ws);
  const g = ed.ctx.globalState,
    state = ed.ctx.workspaceState;
  await g.update("connections", [profile]);
  await g.update("active", profile.id);
  await ed.ctx.secrets.store(profile.id, "x");
  // Answers by what is asked: the releases ask in different orders.
  let want;
  const w = ed.vscode.window;
  const item = (list, test) =>
    list.find((x) => test(typeof x === "string" ? x : x.label));
  w.showQuickPick = async (items, o = {}) => {
    const list = await items;
    const q = o.title ?? "";
    const pick = /which system/i.test(q)
      ? item(list, (l) => l.startsWith(want.system))
      : /package/i.test(q)
        ? (item(list, (l) => l === want.pkg) ??
          item(list, (l) => /enter/i.test(l)))
        : /request/i.test(q)
          ? item(list, (l) => l.startsWith(sap.requests[0]))
          : /import/i.test(q)
            ? item(list, (l) => l === want.bsp)
            : /BSP/i.test(q)
              ? (item(list, (l) => l === want.bsp) ??
                item(list, (l) => /new/i.test(l)))
              : /application/i.test(q)
                ? (item(list, (l) => l === want.app) ?? list[0])
                : list[0];
    if (!pick) throw Error("No answer for " + q + JSON.stringify(list));
    return pick;
  };
  w.showInputBox = async (o = {}) =>
    /package/i.test(o.prompt)
      ? want.pkg
      : /description/i.test(o.prompt)
        ? "Demo application"
        : want.bsp;
  w.showWarningMessage = async (_, o, ...buttons) =>
    o?.modal
      ? (buttons.find((b) => /continue|deploy/i.test(b)) ?? buttons[0])
      : undefined;
  // Dismissed: one release waits for this after an import.
  w.showInformationMessage = async () => undefined;
  w.showOpenDialog = async () => {
    fs.mkdirSync(path.dirname(importedTo(ws)), { recursive: true });
    return [ed.vscode.Uri.file(path.dirname(importedTo(ws)))];
  };
  const load = Module._load;
  Module._load = function (request, ...rest) {
    return request === "vscode" ? ed.vscode : load.call(this, request, ...rest);
  };
  old("extension").activate(ed.ctx);
  Module._load = load;
  const run = async (command, app, target) => {
    want = { app, ...target };
    await ed.run(command, { label: "", root: path.join(ws, app) });
    const e = state.get("history", [])[0];
    console.log(command, app, e?.result, ed.log.at(-1));
  };
  const SIM = { system: "Simulation", pkg: "$TMP", bsp: "ZSIM" },
    LIVE = { system: "DEV", pkg: "ZDEMO", bsp: "ZAPP" };
  await run("fdm.full", "other", SIM);
  await run("fdm.full", "freestyle", LIVE);
  want = LIVE;
  await ed.run("fdm.import");
  // The same change as test/upgrade.test.cjs makes, and SAP fails on it.
  fs.appendFileSync(
    path.join(ws, "freestyle/webapp/Component.js"),
    "\nwindow.changed = 1;\n",
  );
  const write = sap.write;
  sap.write = async () => ({ status: 503 });
  await run("fdm.incremental", "freestyle", LIVE);
  sap.write = write;
  const dump = (m) => Object.fromEntries(m.keys().map((k) => [k, m.get(k)]));
  const quoted = (s) => JSON.stringify(s).slice(1, -1);
  const { ca, ...rest } = profile;
  await g.update("connections", [rest]);
  const text = swap(
    JSON.stringify(
      {
        _commit: commit,
        global: dump(g),
        workspace: dump(state),
        sap: Object.fromEntries(
          [...sap.files].map(([n, f]) => [n, f.bytes.toString("base64")]),
        ),
      },
      null,
      2,
    ),
    [
      ...Object.entries(
        hashes(
          { key: old("core").key, hash: old("build").hash },
          profile.url,
          ws,
        ),
      ),
      [quoted(ws), "{WS}"],
      [profile.url, "https://sap.example.com"],
    ],
  );
  fs.writeFileSync(
    path.join(__dirname, "fixtures", "upgrade", version + ".json"),
    text + "\n",
  );
  for (const f of after.reverse()) await f();
}
module.exports = { expand, importedTo };
if (require.main === module) {
  const [dir, version, commit] = process.argv.slice(2);
  record(path.resolve(dir), version, commit).then(
    () => process.exit(0),
    (e) => {
      console.error(e);
      process.exit(1);
    },
  );
}
