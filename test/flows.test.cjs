// Connections, import and pull, run as commands against the loopback SAP
// of test/fake-sap.cjs; each run's trace must equal its golden file.
const test = require("node:test"),
  a = require("node:assert/strict"),
  fs = require("node:fs"),
  os = require("node:os"),
  path = require("node:path");
const { randomUUID } = require("node:crypto");
const { editor, load, Uri } = require("./vscode-fake.cjs");
const { serve } = require("./fake-sap.cjs");
const { trace, golden } = require("./trace.cjs");
const { key } = require("../out/core");

function workspace(t) {
  const ws = fs.mkdtempSync(path.join(os.tmpdir(), "fdm-flow-"));
  t.after(() => fs.rmSync(ws, { recursive: true, force: true }));
  const root = path.join(ws, "freestyle");
  fs.cpSync(path.resolve("test/freestyle"), root, { recursive: true });
  fs.symlinkSync(
    path.resolve("node_modules"),
    path.join(root, "node_modules"),
    process.platform === "win32" ? "junction" : "dir",
  );
  return { ws, root };
}
const reset = (ed, seen) =>
  (ed.asked.length = ed.messages.length = ed.log.length = seen.length = 0);
/** Until a message matching re is shown, then its button (or none). */
async function answer(ed, re, button) {
  for (let i = 0; i < 400; i++) {
    const m = ed.messages.find((x) => re.test(x.text));
    if (m) return m.click(button);
    await new Promise((r) => setTimeout(r, 10));
  }
  throw Error("No message " + re);
}

test("connections: add, test, reauthenticate and delete", async (t) => {
  const { ws, root } = workspace(t);
  // A random password: a short one can occur in the temporary CA path.
  const pass = require("node:crypto").randomUUID();
  const srv = await serve(t, undefined, { password: pass });
  const ed = editor(ws);
  const { api } = load(ed);
  await api.refresh;
  const p = srv.profile;
  ed.answers.push("DEV", p.url, "100", "DEV", "DEVELOPER", "5000", p.ca, pass);
  await ed.run("fdm.add");
  a.equal(ed.answers.length, 0, "every scripted answer was asked");
  const [c] = ed.ctx.globalState.get("connections");
  a.equal(c.url, p.url);
  a.equal(ed.ctx.globalState.get("active"), c.id);
  a.equal(await ed.ctx.secrets.get(c.id), pass);
  a.ok(!JSON.stringify(ed.ctx.globalState.get("connections")).includes(pass));
  ed.answers.push("DEV 100");
  await ed.run("fdm.test");
  a.ok(ed.log.some((l) => /^\/sap\/bc\/adt\/discovery OK/.test(l)));
  golden("flow-connection-add-test", trace(ed, root, srv.seen, p));

  reset(ed, srv.seen);
  ed.answers.push("DEV 100", "Reauthenticate", "pw2");
  await ed.run("fdm.manage");
  a.equal(await ed.ctx.secrets.get(c.id), "pw2");
  ed.answers.push("DEV 100", "Delete", "Continue");
  await ed.run("fdm.manage");
  a.deepEqual(ed.ctx.globalState.get("connections"), []);
  a.equal(await ed.ctx.secrets.get(c.id), undefined);
  a.deepEqual(srv.seen, [], "managing connections sends nothing");
  golden("flow-connection-manage", trace(ed, root, srv.seen, p));
});

test("a deleted connection stays deleted when the editor hands back an older state", async (t) => {
  const { ws } = workspace(t);
  const srv = await serve(t);
  const ed = editor(ws);
  const { api } = load(ed);
  await api.refresh;
  const p = srv.profile,
    g = ed.ctx.globalState;
  ed.answers.push("DEV", p.url, "100", "", "DEVELOPER", "5000", p.ca, "pw");
  await ed.run("fdm.add");
  const old = g.get("connections");
  a.equal(old.length, 1);
  ed.answers.push("DEV 100", "Delete", "Continue");
  await ed.run("fdm.manage");
  await g.update("connections", old); // as the editor does: see src/kept.ts
  ed.messages.length = 0;
  await ed.run("fdm.test");
  a.equal(ed.answers.length, 0);
  a.match(ed.messages.at(-1).text, /Add a connection/);
});

test("deleting or editing a connection removes its active mark, packages and requests", async (t) => {
  const { ws } = workspace(t);
  const srv = await serve(t);
  const ed = editor(ws);
  const g = ed.ctx.globalState;
  const p = srv.profile,
    other = { ...p, id: "other", name: "QAS" };
  await g.update("connections", [p, other]);
  await ed.ctx.secrets.store(p.id, srv.password);
  const keys = async (id) => {
    await g.update("pkgs" + id, ["ZA", "ZB"]);
    await g.update("req" + id + "ZA", "DEVK900001");
    await g.update("req" + id + "ZB", "DEVK900002");
  };
  const left = (id) =>
    ["pkgs" + id, "req" + id + "ZA", "req" + id + "ZB"].filter(
      (k) => g.get(k) !== undefined,
    );
  await keys(p.id);
  await keys(other.id);
  await g.update("active", p.id);
  const { api } = load(ed);
  await api.refresh;
  // Edit gives the connection a new id: the old one's keys go.
  ed.answers.push(p.name + " " + p.client, "Edit");
  ed.answers.push("DEV", p.url, "100", "DEV", "DEVELOPER", "5000", p.ca, "pw2");
  await ed.run("fdm.manage");
  a.equal(ed.answers.length, 0, "every scripted answer was asked");
  const edited = g.get("connections").find((x) => x.name === "DEV");
  a.notEqual(edited.id, p.id);
  a.equal(g.get("active"), edited.id);
  a.deepEqual(left(p.id), []);
  await keys(edited.id);
  ed.answers.push("DEV 100", "Delete", "Continue");
  await ed.run("fdm.manage");
  a.equal(g.get("active"), undefined);
  a.deepEqual(left(edited.id), []);
  a.equal(left(other.id).length, 3, "another connection keeps its keys");
});

/** An editor with the loopback connection and ZAPP deployed from root. */
async function deployed(t) {
  const { ws, root } = workspace(t);
  const password = randomUUID();
  const srv = await serve(t, undefined, { password });
  const ed = editor(ws);
  await ed.ctx.globalState.update("connections", [srv.profile]);
  await ed.ctx.secrets.store(srv.profile.id, password);
  ed.ctx.extensionMode = ed.vscode.ExtensionMode.Test; // for api.edits
  const { api } = load(ed);
  await api.refresh;
  ed.answers.push(
    "DEV 100",
    0,
    "New BSP application",
    "ZAPP",
    "$TMP",
    "Test app",
    "Continue",
  );
  await ed.run("fdm.full", { label: "", root });
  a.equal(ed.ctx.workspaceState.get("history")[0].result, "Verified");
  reset(ed, srv.seen);
  return { ws, root, ed, api, ...srv };
}

test("import: every file into a new folder, its baseline handed over", async (t) => {
  const { ws, root, ed, seen, profile } = await deployed(t);
  const parent = path.join(ws, "imports");
  fs.mkdirSync(parent);
  ed.settings["fdm.keepCommonVersions"] = true;
  ed.answers.push("DEV 100", "ZAPP", [Uri.file(parent)], "Continue");
  const done = ed.run("fdm.import");
  await answer(ed, /^Imported ZAPP/);
  await done;
  // The imported text files are the common version of project and SAP.
  const kept = path.join(ed.ctx.globalStorageUri.fsPath, "content-v1", "blobs");
  a.ok(fs.readdirSync(kept).length >= 2);
  a.equal(ed.answers.length, 0, "every scripted answer was asked");
  const folder = path.join(parent, "zapp");
  // As stored on SAP: text with CRLF line endings.
  const lf = (f) => fs.readFileSync(f, "utf8").replace(/\r\n/g, "\n");
  a.equal(
    lf(path.join(folder, "webapp", "Component.js")),
    lf(path.join(root, "webapp", "Component.js")),
  );
  a.ok(
    ed.ctx.globalState.keys().some((k) => k.startsWith("handoff")),
    "the baseline waits for the folder",
  );
  a.ok(
    seen.every((x) => x.startsWith("GET ")),
    "an import only reads",
  );
  golden("flow-import", trace(ed, root, seen, profile));
});

/**
 * ZAPP as some tools upload a whole project: the application in webapp/,
 * project files beside it.
 */
function asProject(sap, dir = "webapp") {
  const moved = [...sap.files].map(([n, f]) => [dir + "/" + n, f]);
  const dirs = [...sap.folders].map((d) => dir + "/" + d);
  sap.files.clear();
  sap.folders.clear();
  for (const d of [dir, ...dirs]) sap.folders.add(d);
  for (const [n, f] of moved) sap.files.set(n, f);
  sap.external("package.json", Buffer.from("{}"));
  sap.external("ui5.yaml", Buffer.from("specVersion: '3.0'"));
}
/** As after an import: no deployment from this workspace yet. */
async function firstFromHere(ed, root, profile) {
  const st = ed.ctx.workspaceState;
  const t = { system: profile.url, client: profile.client, bsp: "ZAPP" };
  await st.update(key(t, root), undefined);
  await st.update("history", []);
}

/** Changes Component.js so that the bundle changes too; a comment does not. */
function editCode(root) {
  const f = path.join(root, "webapp", "Component.js");
  const js = fs.readFileSync(f, "utf8");
  a.ok(js.includes('manifest: "json" }'));
  fs.writeFileSync(
    f,
    js.replace('manifest: "json" }', 'manifest: "json" }, edited: true'),
  );
}
for (const dir of ["webapp", "WebContent"])
  test(`a BSP that holds the application twice, at its root and in ${dir}/, is refused before any write`, async (t) => {
    const { root, ed, sap, profile } = await deployed(t);
    const top = [...sap.files];
    asProject(sap, dir);
    for (const [n, f] of top) sap.files.set(n, f);
    await firstFromHere(ed, root, profile);
    fs.appendFileSync(path.join(root, "webapp", "Component.js"), "\n// mine\n");
    sap.log.length = 0;
    ed.answers.push("Continue");
    await ed.run("fdm.deploy", { label: "", root });
    a.ok(!sap.log.some((l) => /^(PUT|POST)/.test(l)), sap.log.join("\n"));
    a.ok(
      ed.messages.some((m) =>
        m.text.startsWith(
          `BSP application ZAPP holds the application more than once, with a manifest.json in its root and ${dir}/.`,
        ),
      ),
      JSON.stringify(ed.messages.map((m) => m.text)),
    );
  });

test("a BSP from an Eclipse project: only the edited file goes up, into WebContent/", async (t) => {
  const { root, ed, sap, profile } = await deployed(t);
  asProject(sap, "WebContent");
  await firstFromHere(ed, root, profile);
  editCode(root);
  sap.log.length = 0;
  ed.answers.push("Continue");
  await ed.run("fdm.deploy", { label: "", root });
  a.equal(ed.answers.length, 0, JSON.stringify(ed.messages.map((m) => m.text)));
  a.equal(ed.ctx.workspaceState.get("history")[0].result, "Verified");
  a.deepEqual(sap.log, [
    "PUT WebContent/Component.js",
    "PUT WebContent/Component-preload.js",
  ]);
  a.ok(!sap.files.has("Component.js"), "nothing beside WebContent/");
  a.ok(
    ed.log.some((l) =>
      l.includes(
        "On SAP this application is in the folder ZAPP/WebContent/: your webapp/ is compared with it and written there.",
      ),
    ),
  );
});

test("a BSP that holds the whole project: only the edited file goes up, into webapp/", async (t) => {
  const { root, ed, sap, profile } = await deployed(t);
  asProject(sap);
  await firstFromHere(ed, root, profile);
  editCode(root);
  sap.log.length = 0;
  ed.answers.push("Continue");
  await ed.run("fdm.deploy", { label: "", root });
  a.equal(ed.answers.length, 0, JSON.stringify(ed.messages.map((m) => m.text)));
  a.equal(ed.ctx.workspaceState.get("history")[0].result, "Verified");
  a.deepEqual(sap.log, [
    "PUT webapp/Component.js",
    "PUT webapp/Component-preload.js",
  ]);
  a.ok(!sap.files.has("Component.js"), "nothing beside webapp/");
  a.equal(sap.files.get("package.json").bytes.toString(), "{}");
  a.ok(
    ed.log.some((l) =>
      l.includes(
        "On SAP this application is in the folder ZAPP/webapp/: your webapp/ is compared with it and written there.",
      ),
    ),
  );
  // Compare with SAP reads the file in webapp/ on SAP.
  const f = sap.files.get("webapp/Component.js");
  sap.files.set("webapp/Component.js", {
    ...f,
    bytes: Buffer.from("// teammate\r\n"),
  });
  await firstFromHere(ed, root, profile);
  await ed.run("fdm.preview", { label: "", root });
  const row = ed
    .rows()
    .flatMap((r) => [r, ...(r.children ?? [])])
    .find((r) => r.label === "Component.js" && r.command === "fdm.diff");
  a.ok(row, "Component.js differs from SAP and compares");
  ed.executed.length = 0;
  await ed.run(row.command, ...(row.args ?? [row]));
  const [d] = ed.executed;
  a.equal(d.name, "vscode.diff");
  a.equal(ed.text(d.args[0]), "// teammate\n");
});

for (const dir of ["webapp", "WebContent"])
  test(`import of a BSP that holds the whole project: its ${dir}/ becomes webapp/`, async (t) => {
    const { ws, root, ed, sap } = await deployed(t);
    asProject(sap, dir);
    const parent = path.join(ws, "imports");
    fs.mkdirSync(parent);
    ed.answers.push("DEV 100", "ZAPP", [Uri.file(parent)], "Continue");
    const done = ed.run("fdm.import");
    await answer(ed, /^Imported ZAPP/);
    await done;
    const folder = path.join(parent, "zapp");
    const lf = (f) => fs.readFileSync(f, "utf8").replace(/\r\n/g, "\n");
    a.equal(
      lf(path.join(folder, "webapp", "Component.js")),
      lf(path.join(root, "webapp", "Component.js")),
    );
    a.ok(!fs.existsSync(path.join(folder, "webapp", dir)));
    a.notEqual(
      fs.readFileSync(path.join(folder, "package.json"), "utf8"),
      "{}",
      "SAP's package.json stays on SAP",
    );
    a.ok(
      ed.log.some((l) =>
        l.includes(
          `Folder on SAP • ZAPP/${dir}/ holds the application; it was imported into webapp/. Not imported • package.json, ui5.yaml (beside it on SAP; they stay there)`,
        ),
      ),
      ed.log.join("\n"),
    );
  });

test("pull: a file changed on SAP replaces the local one after a confirmation", async (t) => {
  const { root, ed, sap, seen, profile } = await deployed(t);
  // A teammate changes Component.js on SAP; it is also edited here.
  const f = sap.files.get("Component.js");
  sap.files.set("Component.js", {
    ...f,
    bytes: Buffer.from("// teammate\r\n"),
    etag: "20261216999999",
  });
  fs.appendFileSync(path.join(root, "webapp", "Component.js"), "\n// mine\n");
  // The row button: the remembered target, nothing asked.
  await ed.run("fdm.preview", { label: "", root });
  a.equal(ed.asked.length, 0);
  const conflicts = ed.rows().find((r) => /^Conflicts/.test(r.label));
  a.ok(conflicts, "the change on SAP is a conflict");
  const row = conflicts.children.find((r) => r.label === "Component.js");
  a.match(row.context, / pull$/);
  ed.answers.push("Continue");
  await ed.run("fdm.pullFile", row);
  a.equal(ed.answers.length, 0, "every scripted answer was asked");
  a.equal(
    fs.readFileSync(path.join(root, "webapp", "Component.js"), "utf8"),
    "// teammate\r\n",
  );
  a.ok(
    seen.every((x) => x.startsWith("GET ") || x.endsWith("/transportchecks")),
    "pull changes nothing on SAP",
  );
  golden("flow-pull", trace(ed, root, seen, profile));
});

test("connections: edit replaces the connection and its password", async (t) => {
  const { ws, root } = workspace(t);
  const srv = await serve(t);
  const ed = editor(ws);
  const p = srv.profile;
  await ed.ctx.globalState.update("connections", [p]);
  await ed.ctx.secrets.store(p.id, srv.password);
  const { api } = load(ed);
  await api.refresh;
  ed.answers.push("DEV 100", "Edit");
  ed.answers.push("QAS", p.url, "100", "", "DEVELOPER", "5000", p.ca, "pw3");
  await ed.run("fdm.manage");
  a.equal(ed.answers.length, 0, "every scripted answer was asked");
  const [c, ...rest] = ed.ctx.globalState.get("connections");
  a.deepEqual(rest, []);
  a.equal(c.name, "QAS");
  a.notEqual(c.id, p.id);
  a.equal(ed.ctx.globalState.get("active"), c.id);
  a.equal(await ed.ctx.secrets.get(c.id), "pw3");
  a.equal(await ed.ctx.secrets.get(p.id), undefined, "the old password goes");
  a.deepEqual(srv.seen, [], "editing sends nothing");
  golden("flow-connection-edit", trace(ed, root, srv.seen, p));
});

test("diagnostics: a read-only report without the address or user is saved and opened", async (t) => {
  const { ws } = workspace(t);
  const srv = await serve(t);
  const ed = editor(ws);
  const p = srv.profile;
  await ed.ctx.globalState.update("connections", [p]);
  await ed.ctx.secrets.store(p.id, srv.password);
  const { api } = load(ed);
  await api.refresh;
  ed.answers.push("DEV 100", "");
  await ed.run("fdm.diagnostics");
  a.equal(ed.answers.length, 0, "every scripted answer was asked");
  const line = ed.log.find((l) => l.startsWith("Diagnostic report • "));
  a.ok(line, JSON.stringify(ed.log));
  const file = line.slice("Diagnostic report • ".length);
  a.equal(
    path.dirname(file),
    path.join(ws, ".global", "diagnostics"),
    "in the extension's storage",
  );
  const text = fs.readFileSync(file, "utf8");
  const report = JSON.parse(text);
  a.equal(report.client, "100");
  for (const s of [new URL(p.url).host, p.user]) a.ok(!text.includes(s), s);
  a.ok(
    srv.seen.every((x) => x.startsWith("GET ")),
    "diagnostics only read",
  );
});

test("the loopback SAP refuses a wrong password, as SAP does", async (t) => {
  const { ws } = workspace(t);
  const srv = await serve(t);
  const ed = editor(ws);
  await ed.ctx.globalState.update("connections", [srv.profile]);
  await ed.ctx.secrets.store(srv.profile.id, "wrong");
  const { api } = load(ed);
  await api.refresh;
  ed.answers.push("DEV 100");
  await ed.run("fdm.test");
  a.ok(
    ed.log.some((l) => /Authentication failed or expired/.test(l)),
    ed.log.join("\n"),
  );
  a.equal(srv.seen.length, 1, "nothing more after the refusal");
});

test("N1: moving the app on SAP from root to WebContent/ compares directly without false conflicts", async (t) => {
  const { root, ed, sap, seen } = await deployed(t);
  // Simulate SE80 cleanup: old root copies removed, app now lives in WebContent/
  // with an older Component.js that differs from the root-era baseline.
  const entries = [...sap.files.entries()];
  sap.files.clear();
  sap.folders.add("WebContent");
  for (const [k, v] of entries) {
    sap.files.set(
      "WebContent/" + k,
      k === "Component.js"
        ? {
            ...v,
            bytes: Buffer.from("// older eclipse version\r\n"),
            etag: "20261218000001",
          }
        : v,
    );
  }
  await ed.run("fdm.preview", { label: "", root });
  const rows = ed.rows();
  a.ok(
    !rows.some((r) => /^Conflicts/.test(r.label)),
    "no false conflicts after folder move",
  );
  const upload = rows.find((r) => /^Upload/.test(r.label));
  a.ok(
    upload?.children.some((c) => c.label === "Component.js"),
    "differing file is queued for upload",
  );
  a.ok(
    ed.log.some((l) =>
      /WebContent\/.*your last deployment wrote ZAPP\//.test(l),
    ),
    "summary explains the folder move",
  );
  // Deploy using the preview's button writes into WebContent/ and updates baseline folder.
  const deployBtn = rows.find((r) => r.command === "fdm.deploy");
  ed.answers.push("Continue");
  await ed.run(deployBtn.command, ...deployBtn.args);
  a.equal(ed.ctx.workspaceState.get("history")[0].result, "Verified");
  a.ok(
    seen.some((x) => x.includes("WebContent%2FComponent.js")),
    "wrote into WebContent/",
  );
});

test("N3/N4: pulling one conflict keeps other conflicts on screen with zero extra SAP reads or UI5 build", async (t) => {
  const { root, ed, sap, seen } = await deployed(t);
  const comp = sap.files.get("Component.js");
  const man = sap.files.get("manifest.json");
  sap.files.set("Component.js", {
    ...comp,
    bytes: Buffer.from("// sap component\r\n"),
    etag: "20261218000011",
  });
  sap.files.set("manifest.json", {
    ...man,
    bytes: Buffer.from('{"sap.app":{"id":"demo.app","title":"SAP"}}\r\n'),
    etag: "20261218000012",
  });
  await ed.run("fdm.preview", { label: "", root });
  const conflicts = ed.rows().find((r) => /^Remote changes/.test(r.label));
  a.equal(conflicts.children.length, 2);
  const compRow = conflicts.children.find((r) => r.label === "Component.js");

  seen.length = 0;
  ed.progress.length = 0;
  ed.answers.push("Continue");
  await ed.run("fdm.pullFile", compRow);

  a.equal(
    fs.readFileSync(path.join(root, "webapp", "Component.js"), "utf8"),
    "// sap component\r\n",
  );
  // Only the single file was read from SAP — no full inventory, no UI5 build!
  a.deepEqual(seen, [
    "GET /sap/bc/adt/filestore/ui5-bsp/objects/ZAPP%2FComponent.js/content",
  ]);
  a.ok(
    !ed.progress.some((p) => /Building|Reading ZAPP from SAP/.test(p)),
    "no automatic rebuild or full SAP read: " + JSON.stringify(ed.progress),
  );
  // The remaining conflict (manifest.json) is STILL visible on screen!
  const remaining = ed.rows().find((r) => /^Remote changes/.test(r.label));
  a.ok(remaining, "remaining conflicts group is still shown");
  a.deepEqual(
    remaining.children.map((c) => c.label),
    ["manifest.json"],
  );
  a.equal(ed.rows()[0].command, "fdm.preview", "top row offers Preview Again");
});

test("N2: Keep Local Version resolves a merged conflict so local changes deploy", async (t) => {
  const { root, ed, sap } = await deployed(t);
  const f = sap.files.get("Component.js");
  sap.files.set("Component.js", {
    ...f,
    bytes: Buffer.from("// older sap change\r\n"),
    etag: "20261218000021",
  });
  const merged = "// merged local + sap change\n";
  fs.writeFileSync(path.join(root, "webapp", "Component.js"), merged);
  await ed.run("fdm.preview", { label: "", root });
  const conflicts = ed.rows().find((r) => /^Conflicts/.test(r.label));
  const row = conflicts.children.find((r) => r.label === "Component.js");
  a.match(row.context, /^file.* conflict/);

  // Resolve in favour of local version — zero SAP requests!
  ed.answers.push("Continue");
  await ed.run("fdm.keepLocal", row);
  a.ok(
    !ed.rows().some((r) => /^Conflicts/.test(r.label)),
    "conflict cleared in place",
  );

  // Preview and deploy now uploads the merged local file to SAP.
  await ed.run("fdm.preview", { label: "", root });
  a.ok(
    !ed.rows().some((r) => /^Conflicts/.test(r.label)),
    "no conflicts after Keep Local",
  );
  const deployBtn = ed.rows().find((r) => r.command === "fdm.deploy");
  a.ok(deployBtn, "Deploy button is ready");
  ed.answers.push("Continue");
  await ed.run(deployBtn.command, ...deployBtn.args);
  a.equal(ed.ctx.workspaceState.get("history")[0].result, "Verified");
  a.equal(
    sap.files.get("Component.js").bytes.toString("utf8"),
    "// merged local + sap change\r\n",
  );
});

test("Override SAP: Keep All Local Versions resolves every conflict and uploads local changes", async (t) => {
  const { root, ed, sap } = await deployed(t);
  sap.files.set("Component.js", {
    ...sap.files.get("Component.js"),
    bytes: Buffer.from("// old sap comp\r\n"),
    etag: "20261218000031",
  });
  sap.files.set("manifest.json", {
    ...sap.files.get("manifest.json"),
    bytes: Buffer.from('{"sap.app":{"id":"demo.app","old":true}}\r\n'),
    etag: "20261218000032",
  });
  fs.writeFileSync(
    path.join(root, "webapp", "Component.js"),
    "// new local comp\n",
  );
  fs.writeFileSync(
    path.join(root, "webapp", "manifest.json"),
    '{"sap.app":{"id":"demo.app","local":true}}\n',
  );
  await ed.run("fdm.preview", { label: "", root });
  const conflicts = ed.rows().find((r) => /^Conflicts/.test(r.label));
  a.equal(conflicts.children.length, 2);

  ed.answers.push("Continue");
  await ed.run("fdm.keepAllLocal", conflicts);
  a.ok(
    !ed.rows().some((r) => /^Conflicts/.test(r.label)),
    "all conflicts cleared",
  );

  await ed.run("fdm.preview", { label: "", root });
  const deployBtn = ed.rows().find((r) => r.command === "fdm.deploy");
  ed.answers.push("Continue");
  await ed.run(deployBtn.command, ...deployBtn.args);
  a.equal(ed.ctx.workspaceState.get("history")[0].result, "Verified");
  a.equal(
    sap.files.get("Component.js").bytes.toString("utf8"),
    "// new local comp\r\n",
  );
  a.equal(
    sap.files.get("manifest.json").bytes.toString("utf8"),
    '{"sap.app":{"id":"demo.app","local":true}}\r\n',
  );
});

test("Local changes: Compare with SAP reads that one file from SAP, without a preview", async (t) => {
  const { root, ed, sap, seen, api } = await deployed(t);
  const web = path.join(root, "webapp", "Component.js");
  fs.appendFileSync(web, "\n// mine\n");
  ed.touch("change", web);
  await new Promise((r) => setTimeout(r, 450));
  await api.edits();
  const row = ed
    .rows()
    .flatMap((r) => [r, ...(r.children ?? [])])
    .find((r) => r.label === "Component.js");
  a.equal(row.description, "changed");
  a.equal(row.context, "file open", "Compare with SAP and Open File buttons");
  const f = sap.files.get("Component.js");
  sap.files.set("Component.js", {
    ...f,
    bytes: Buffer.from("// teammate\r\n"),
  });
  seen.length = 0;
  ed.executed.length = 0;
  await ed.run("fdm.diff", row);
  const [d] = ed.executed;
  a.equal(d.name, "vscode.diff");
  a.match(ed.text(d.args[0]), /^\/\/ teammate\r?\n$/);
  a.equal(d.args[1].fsPath, web);
  a.deepEqual(
    seen.filter((x) => !x.includes("/discovery") && !x.includes("csrf")),
    seen.filter((x) => x.startsWith("GET ")),
    "reads only",
  );
  a.ok(
    seen.every((x) => !/Component-preload|manifest/.test(x)),
    "only the compared file is read: " + seen.join(", "),
  );
});

// The sequence of an upgrade: 0.3.4 deployed to the root of the BSP, the app
// was then moved to WebContent/ in SE80, and work goes on from here.
test("upgrade: root baseline, app moved to WebContent/, deploy, teammate's change pulled, deploy", async (t) => {
  const { root, ed, sap } = await deployed(t);
  const web = (n) => path.join(root, "webapp", n);
  const status = () => ed.rows("fdm0")[0].description;
  asProject(sap, "WebContent");
  sap.log.length = 0;
  editCode(root);
  ed.answers.push("Continue");
  await ed.run("fdm.incremental", { label: "", root });
  a.equal(ed.answers.length, 0, "every scripted answer was asked");
  a.deepEqual(sap.log, [
    "PUT WebContent/Component.js",
    "PUT WebContent/Component-preload.js",
  ]);
  a.equal(status(), "up to date · ZAPP on DEV 100");

  // A teammate changes one file there, this project another.
  sap.files.set("WebContent/Component.js", {
    ...sap.files.get("WebContent/Component.js"),
    bytes: Buffer.from("// theirs\r\n"),
    etag: "20261218000041",
  });
  const manifest = JSON.parse(fs.readFileSync(web("manifest.json"), "utf8"));
  manifest["sap.app"].title = "Mine";
  fs.writeFileSync(web("manifest.json"), JSON.stringify(manifest, null, 2));
  await ed.run("fdm.preview", { label: "", root });
  a.match(status(), /^1 file changed on SAP, not here · ZAPP on DEV 100$/);
  const row = ed
    .rows()
    .flatMap((r) => r.children ?? [])
    .find((r) => r.label === "Component.js");
  ed.answers.push("Continue");
  await ed.run("fdm.pullFile", row);
  a.equal(fs.readFileSync(web("Component.js"), "utf8"), "// theirs\r\n");
  a.match(status(), /^2 files to deploy · ZAPP on DEV 100$/);
  sap.log.length = 0;
  ed.answers.push("Continue");
  await ed.run("fdm.incremental", { label: "", root });
  a.deepEqual(sap.log, [
    "PUT WebContent/manifest.json",
    "PUT WebContent/Component-preload.js",
  ]);
  a.ok(!sap.files.has("manifest.json"), "nothing beside WebContent/");
  a.equal(status(), "up to date · ZAPP on DEV 100");
});

test("a pull and Keep Local Version keep the unfinished deployment first", async (t) => {
  const { root, ed, sap } = await deployed(t);
  ed.cancel.after = 2;
  ed.answers.push("Continue");
  await ed.run("fdm.full", { label: "", root });
  ed.cancel.after = undefined;
  const { id, result } = ed.ctx.workspaceState.get("history")[0];
  a.equal(result, "Cancelled");
  for (const [n, body] of [
    ["Component.js", "// theirs\r\n"],
    ["manifest.json", '{"sap.app":{"id":"demo.app"}}\r\n'],
  ])
    sap.files.set(n, {
      ...sap.files.get(n),
      bytes: Buffer.from(body),
      etag: "2026121800005" + n.length,
    });
  await ed.run("fdm.preview", { label: "", root });
  const conflict = (n) =>
    ed
      .rows()
      .flatMap((r) => r.children ?? [])
      .find((r) => r.label === n);
  const first = () => {
    a.equal(ed.rows()[0].label, "Continue Deployment");
    a.equal(ed.rows()[0].args[0].journal, id);
    a.equal(ed.rows()[0].description, ed.rows("fdm0")[0].description);
  };
  first();
  ed.answers.push("Continue");
  await ed.run("fdm.pullFile", conflict("Component.js"));
  first();
  ed.answers.push("Continue");
  await ed.run("fdm.keepLocal", conflict("manifest.json"));
  first();
});

test("a BSP folder: files and folders beside the application count towards the limit", async (t) => {
  const { root, ed, sap } = await deployed(t);
  asProject(sap, "WebContent");
  const { FilestoreRepository } = require("../out/sap");
  const repo = new FilestoreRepository(sap, "ZAPP", { pkg: "$TMP" }, "", true);
  await repo.inventory();
  const all = [...sap.files.keys()].filter((n) => !n.startsWith("WebContent/"));
  a.equal(repo.folder, "WebContent/");
  a.ok(all.length, "the project has files beside WebContent/");
  a.ok(repo.layout().beyond > all.length, "those files, WebContent itself");
  a.ok(Object.keys(repo.layout().sizes).includes("Component.js"));
  await ed.run("fdm.preview", { label: "", root });
  a.ok(!ed.messages.some((m) => /Cannot deploy/.test(m.text)));
});

test("Open in New Window after an import: the first edit, its comparison and its deployment use the import's baseline and folder", async (t) => {
  const one = await deployed(t);
  asProject(one.sap, "WebContent");
  const parent = path.join(one.ws, "imports");
  fs.mkdirSync(parent);
  one.ed.answers.push("DEV 100", "ZAPP", [Uri.file(parent)], "Continue");
  const done = one.ed.run("fdm.import");
  await answer(one.ed, /^Imported ZAPP/);
  await done;
  // The new window: its own workspace state, the same global state.
  const root = path.join(parent, "zapp");
  const ed = editor(root, one.ed.ctx.globalState);
  ed.ctx.extensionMode = ed.vscode.ExtensionMode.Test;
  ed.ctx.secrets = one.ed.ctx.secrets;
  const { api } = load(ed);
  await api.refresh;
  one.seen.length = 0;
  editCode(root);
  ed.touch("change", path.join(root, "webapp", "Component.js"));
  await new Promise((r) => setTimeout(r, 450));
  await api.edits();
  a.deepEqual(one.seen, [], "nothing is sent to SAP");
  a.deepEqual(
    ed.rows().map((r) => r.label),
    ["1 file changed since the baseline", "Local changes (1)"],
  );
  a.equal(
    ed.rows("fdm0")[0].description,
    "1 local file changed · not checked with SAP · ZAPP on DEV 100",
  );
  // Compare with SAP finds the file in WebContent/.
  ed.executed.length = 0;
  await ed.run("fdm.diff", ed.rows()[1].children[0]);
  a.equal(ed.executed[0]?.name, "vscode.diff", JSON.stringify(ed.messages));
  a.ok(one.seen.some((x) => x.includes("WebContent%2FComponent.js")));
  // And the deployment from here: only what changed, where the app is.
  fs.symlinkSync(
    path.resolve("node_modules"),
    path.join(root, "node_modules"),
    process.platform === "win32" ? "junction" : "dir",
  );
  one.sap.log.length = ed.asked.length = ed.messages.length = 0;
  ed.answers.push("DEV 100", 0, "Existing BSP application", "ZAPP", "Continue");
  await ed.run("fdm.incremental", { label: "", root });
  a.equal(
    ed.answers.length,
    0,
    JSON.stringify([ed.asked, ed.messages.map((m) => m.text)]),
  );
  a.equal(ed.ctx.workspaceState.get("history")?.[0].result, "Verified");
  a.deepEqual(one.sap.log, [
    "PUT WebContent/Component.js",
    "PUT WebContent/Component-preload.js",
  ]);
  a.ok(!ed.ctx.globalState.keys().some((k) => k.startsWith("handoff")));
});

/** The rows, and the names listed in the group whose label matches. */
const inGroup = (ed, re) =>
  (ed.rows().find((r) => re.test(r.label))?.children ?? []).map((r) => r.label);
/** The watcher saw `files`; waits until the edit is shown. */
async function saved(ed, api, ...files) {
  for (const f of files) ed.touch("change", f);
  await new Promise((r) => setTimeout(r, 650));
  await api.edits();
  await ed.idle();
}
/** The app moved to WebContent/ with other content, and the project has it. */
async function movedAndAligned(t) {
  const x = await deployed(t);
  const { root, sap } = x;
  asProject(sap, "WebContent");
  const web = (n) => path.join(root, "webapp", n);
  for (const n of ["Component.js", "manifest.json"]) {
    const text = fs.readFileSync(web(n), "utf8");
    const b = Buffer.from(
      n === "Component.js" ? "// theirs\n" + text : text + "\n\n",
    );
    fs.writeFileSync(web(n), b);
    const at = "WebContent/" + n;
    sap.files.set(at, {
      ...sap.files.get(at),
      bytes: Buffer.from(b.toString().replace(/\n/g, "\r\n")),
      etag: "20261218000050",
    });
  }
  // On SAP only: neither uploaded nor deleted here.
  sap.external("WebContent/old/legacy.js", Buffer.from("// legacy\r\n"));
  return { ...x, web };
}
test("a baseline of another SAP folder is not counted: after a preview one edit is one change", async (t) => {
  const { root, ed, api, seen, web } = await movedAndAligned(t);
  const before = JSON.stringify(
    ed.ctx.workspaceState.get(
      key({ ...ed.ctx.workspaceState.get("history")[0].target }, root),
    ),
  );
  await ed.run("fdm.preview", { label: "", root });
  seen.length = 0;
  fs.appendFileSync(web("Component.js"), "\n// mine\n");
  await saved(ed, api, web("Component.js"));
  a.match(ed.rows()[0].label, /^1 file /, JSON.stringify(ed.rows()));
  a.match(ed.rows("fdm0")[0].description, /^1 local file changed/);
  a.ok(!JSON.stringify(ed.rows()).includes("deleted here"));
  a.deepEqual(seen, [], "SAP is not asked");
  a.equal(
    JSON.stringify(
      ed.ctx.workspaceState.get(
        key({ ...ed.ctx.workspaceState.get("history")[0].target }, root),
      ),
    ),
    before,
    "the verified baseline is not replaced by an observation",
  );
  await ed.run("fdm.preview", { label: "", root });
  a.deepEqual(
    inGroup(ed, /^Upload/).filter((n) => n !== "Component-preload.js"),
    ["Component.js"],
    "the preview agrees with the count",
  );
});
test("a baseline of another SAP folder says nothing after a reload", async (t) => {
  const { root, ed, web } = await movedAndAligned(t);
  await ed.run("fdm.preview", { label: "", root });
  // A new window: the preview is gone, the workspace state is not.
  const { api } = load(ed);
  await api.refresh;
  fs.appendFileSync(web("Component.js"), "\n// mine\n");
  await saved(ed, api, web("Component.js"));
  a.equal(ed.rows()[0].label, "Local files changed", JSON.stringify(ed.rows()));
  a.match(ed.rows()[0].description, /preview to compare with SAP/);
  a.ok(!/\d local file/.test(ed.rows("fdm0")[0].description));
});

/** Component.js and manifest.json changed on SAP since the deployment. */
function theirs(sap) {
  for (const [n, text] of [
    ["Component.js", "// their revision\r\n"],
    ["manifest.json", '{"sap.app":{"id":"demo.app","title":"SAP"}}\r\n'],
  ])
    sap.files.set(n, {
      ...sap.files.get(n),
      bytes: Buffer.from(text),
      etag: "20261218000061",
    });
}
const leaves = (ed) => ed.rows().flatMap((r) => r.children ?? []);
const rowOf = (ed, n) => leaves(ed).find((r) => r.file === n);

test("a saved merge keeps every conflict actionable: one row each, Pull and Keep Local work on", async (t) => {
  const { root, ed, api, sap, seen } = await deployed(t);
  const web = (n) => path.join(root, "webapp", n);
  theirs(sap);
  await ed.run("fdm.preview", { label: "", root });
  seen.length = ed.progress.length = 0;
  fs.appendFileSync(web("Component.js"), "\n// manual merge\n");
  await saved(ed, api, web("Component.js"));
  const listed = leaves(ed).filter((r) => r.file === "Component.js");
  a.equal(listed.length, 1, JSON.stringify(ed.rows()));
  a.match(listed[0].context, / conflict pull$/);
  a.match(rowOf(ed, "manifest.json").context, / pull$/);
  a.match(ed.rows()[0].description, /out of date/);
  a.ok(!ed.rows().some((r) => r.command === "fdm.deploy"));
  a.deepEqual(seen, []);
  a.ok(!ed.progress.some((x) => /^Building /.test(x)));
  // The other file is pulled without a new preview: one read.
  ed.answers.push("Continue");
  await ed.run("fdm.pullFile", rowOf(ed, "manifest.json"));
  await saved(ed, api, web("manifest.json"));
  a.equal(seen.length, 1, seen.join("\n"));
  a.match(fs.readFileSync(web("Component.js"), "utf8"), /manual merge/);
  a.deepEqual(
    leaves(ed)
      .filter((r) => r.file === "Component.js")
      .map((r) => / conflict/.test(r.context)),
    [true],
  );
  a.ok(!/ pull$/.test(rowOf(ed, "manifest.json")?.context ?? ""));
  // Edited once more, not yet seen by the watcher: the bytes on disk count.
  fs.appendFileSync(web("Component.js"), "// last touch\n");
  ed.answers.push("Continue");
  await ed.run("fdm.keepLocal", rowOf(ed, "Component.js"));
  a.deepEqual(inGroup(ed, /^Conflicts/), []);
  await saved(ed, api, web("Component.js"));
  a.deepEqual(inGroup(ed, /^Conflicts/), [], "the watcher keeps it settled");
  await ed.run("fdm.preview", { label: "", root });
  const go = ed.rows().find((r) => r.command === "fdm.deploy");
  a.ok(go, JSON.stringify(ed.rows()));
  sap.log.length = 0;
  ed.answers.push("Continue");
  await ed.run(go.command, ...go.args);
  a.deepEqual(sap.log, ["PUT Component.js", "PUT Component-preload.js"]);
  a.match(sap.files.get("Component.js").bytes.toString(), /last touch/);
});

test("Pull clears the last local edit while preserving remote work", async (t) => {
  const { root, ed, api, sap, seen } = await deployed(t);
  const file = path.join(root, "webapp", "Component.js");
  theirs(sap);
  await ed.run("fdm.preview", { label: "", root });
  fs.appendFileSync(file, "\n// mine\n");
  await saved(ed, api, file);
  a.match(ed.rows("fdm0")[0].description, /^1 local file changed|conflict/);
  seen.length = ed.progress.length = 0;
  ed.answers.push("Continue");
  await ed.run("fdm.pullFile", rowOf(ed, "Component.js"));
  const at = () => ed.rows("fdm0")[0].description;
  a.match(at(), /^1 file changed on SAP, not here/);
  await saved(ed, api, file);
  a.deepEqual(fs.readFileSync(file), sap.files.get("Component.js").bytes);
  a.equal(seen.length, 1);
  a.match(seen[0], /^GET .*Component\.js\/content$/);
  a.ok(!ed.progress.some((x) => /^Building /.test(x)));
  a.match(rowOf(ed, "manifest.json").context, / pull$/);
  a.match(at(), /^1 file changed on SAP, not here/);
});

/** An edit of `i18n.txt`, which SAP did not change, beside theirs(). */
async function editedBeside(t) {
  const x = await deployed(t);
  const web = (n) => path.join(x.root, "webapp", n);
  theirs(x.sap);
  await x.ed.run("fdm.preview", { label: "", root: x.root });
  fs.writeFileSync(web("i18n.txt"), "mine");
  await saved(x.ed, x.api, web("i18n.txt"));
  return { ...x, web, status: () => x.ed.rows("fdm0")[0].description };
}
const pullRow = async (ed, n) => {
  ed.answers.push("Continue");
  await ed.run("fdm.pullFile", rowOf(ed, n));
};
test("Pull of a file only SAP changed leaves the count of local edits alone", async (t) => {
  const { ed, api, web, status } = await editedBeside(t);
  a.match(status(), /^1 local file changed/);
  await pullRow(ed, "Component.js");
  a.match(status(), /^1 local file changed/);
  await saved(ed, api, web("Component.js"));
  a.match(status(), /^1 local file changed/);
});

test("two local edits and one Pull leave one; undoing the other leaves none", async (t) => {
  const { ed, api, web, status } = await editedBeside(t);
  fs.appendFileSync(web("Component.js"), "\n// mine\n");
  await saved(ed, api, web("Component.js"));
  // A conflict comes first in Applications: settle it by pulling.
  await pullRow(ed, "Component.js");
  a.match(status(), /^1 local file changed/);
  fs.unlinkSync(web("i18n.txt"));
  await saved(ed, api, web("i18n.txt"));
  a.match(status(), /^1 file changed on SAP, not here/);
});

test("a Pull that is not confirmed leaves the count alone", async (t) => {
  const { ed, web, api, status } = await editedBeside(t);
  fs.appendFileSync(web("Component.js"), "\n// mine\n");
  await saved(ed, api, web("Component.js"));
  const before = status();
  ed.answers.push(undefined);
  await ed.run("fdm.pullFile", rowOf(ed, "Component.js"));
  a.equal(status(), before);
});

test("an edit during the Pull's question is kept, and still counted", async (t) => {
  const { root, ed, api, sap } = await deployed(t);
  const file = path.join(root, "webapp", "Component.js");
  theirs(sap);
  await ed.run("fdm.preview", { label: "", root });
  fs.appendFileSync(file, "\n// mine\n");
  await saved(ed, api, file);
  const before = ed.rows("fdm0")[0].description;
  ed.answers.push(() => {
    fs.appendFileSync(file, "// during\n");
    return "Continue";
  });
  await ed.run("fdm.pullFile", rowOf(ed, "Component.js"));
  a.match(fs.readFileSync(file, "utf8"), /during/);
  a.equal(ed.rows("fdm0")[0].description, before);
});

test("a merge that equals SAP's version is no conflict any more; its undo brings the preview back", async (t) => {
  const { root, ed, api, sap } = await deployed(t);
  const file = path.join(root, "webapp", "Component.js");
  theirs(sap);
  await ed.run("fdm.preview", { label: "", root });
  const before = JSON.stringify(ed.rows()),
    was = fs.readFileSync(file);
  fs.writeFileSync(file, "// their revision\n");
  await saved(ed, api, file);
  a.ok(!inGroup(ed, /^Conflicts/).includes("Component.js"));
  a.ok(inGroup(ed, /^Unchanged/).includes("Component.js"));
  a.match(rowOf(ed, "manifest.json").context, / pull$/);
  fs.writeFileSync(file, was);
  await saved(ed, api, file);
  a.equal(JSON.stringify(ed.rows()), before);
});

test("Keep Local Version refuses unsaved editors and a save during the question", async (t) => {
  const { root, ed, sap } = await deployed(t);
  const file = path.join(root, "webapp", "Component.js");
  theirs(sap);
  fs.appendFileSync(file, "\n// mine\n");
  fs.appendFileSync(path.join(root, "webapp", "manifest.json"), "\n\n");
  await ed.run("fdm.preview", { label: "", root });
  const st = ed.ctx.workspaceState;
  const k = key(st.get("history")[0].target, root),
    base = JSON.stringify(st.get(k));
  const group = ed.rows().find((r) => /^Conflicts/.test(r.label));
  const doc = { uri: Uri.file(file), isDirty: true, version: 1 };
  ed.vscode.workspace.textDocuments.push(doc);
  await ed.run("fdm.keepAllLocal", group);
  a.ok(ed.messages.some((m) => /^Save or revert your changes/.test(m.text)));
  doc.isDirty = false;
  ed.answers.push(() => {
    fs.appendFileSync(file, "// during\n");
    return "Continue";
  });
  await ed.run("fdm.keepAllLocal", group);
  a.ok(
    ed.messages.some((m) =>
      /^Local files changed since the confirmation: webapp\/Component\.js/.test(
        m.text,
      ),
    ),
    JSON.stringify(ed.messages.map((m) => m.text)),
  );
  a.equal(JSON.stringify(st.get(k)), base, "nothing was settled");
  a.ok(inGroup(ed, /^Conflicts/).includes("Component.js"));
});

test("a manifest that cannot be read keeps the comparison, without its actions", async (t) => {
  const { root, ed, api, sap } = await deployed(t);
  const file = path.join(root, "webapp", "manifest.json");
  theirs(sap);
  await ed.run("fdm.preview", { label: "", root });
  fs.writeFileSync(file, "{ half a merge");
  await saved(ed, api, file);
  a.match(ed.rows()[0].description, /^preview to see what can be deployed/);
  a.ok(rowOf(ed, "Component.js"), "still listed");
  a.ok(!JSON.stringify(ed.rows()).match(/"context":"[^"]*(pull|conflict)/));
});

test("the Deploy button of an earlier preview's message leaves the comparison on screen", async (t) => {
  const { root, ed, sap } = await deployed(t);
  fs.appendFileSync(path.join(root, "webapp", "Component.js"), "\n// v2\n");
  await ed.run("fdm.preview", { label: "", root });
  const old = ed.messages.find((m) => /^Ready to deploy/.test(m.text));
  theirs(sap);
  await ed.run("fdm.preview", { label: "", root });
  const rows = JSON.stringify(ed.rows());
  sap.log.length = 0;
  await ed.click(old, old.buttons[0]);
  a.ok(ed.messages.some((m) => /^The deployment plan changed/.test(m.text)));
  a.equal(JSON.stringify(ed.rows()), rows);
  a.ok(!sap.log.some((l) => /^(PUT|POST)/.test(l)));
});

/** What is read below webapp/ from now on: files, and folders as "dir/". */
function reads(t, root) {
  const web = path.join(root, "webapp"),
    seen = [];
  for (const name of ["readFile", "readdir"]) {
    const real = fs.promises[name];
    fs.promises[name] = function (p, ...rest) {
      const rel = path.relative(web, String(p)).split(path.sep).join("/");
      if (!rel.startsWith("..") && !path.isAbsolute(rel))
        seen.push(name === "readdir" ? rel + "/" : rel);
      return real.call(this, p, ...rest);
    };
    t.after(() => (fs.promises[name] = real));
  }
  return seen;
}

test("a pull reads only the pulled file here, and its echo from the watcher reads no other", async (t) => {
  const { root, ed, api, sap } = await deployed(t);
  const web = (n) => path.join(root, "webapp", n);
  fs.appendFileSync(web("manifest.json"), "\n");
  theirs(sap);
  await ed.run("fdm.preview", { label: "", root });
  const seen = reads(t, root);
  sap.log.length = 0;
  ed.answers.push("Continue");
  await ed.run("fdm.pullFile", rowOf(ed, "Component.js"));
  await saved(ed, api, web("Component.js"));
  a.ok(seen.includes("Component.js"), "the spy sees the reads there are");
  // The folder is listed once: a name that differs only in case is refused.
  a.deepEqual([...new Set(seen)].sort(), ["/", "Component.js"]);
  a.match(ed.rows()[0].label, /^Pulled 1 file/, "the echo is no edit");
  a.ok(!sap.log.some((l) => /^(PUT|POST|DELETE)/.test(l)));
  // A real save right after the pull is one, also of line ends only.
  const pulled = fs.readFileSync(web("Component.js"), "utf8");
  fs.writeFileSync(web("Component.js"), pulled + "// mine\n");
  await saved(ed, api, web("Component.js"));
  a.match(ed.rows()[0].description, /out of date/);
  a.deepEqual(inGroup(ed, /^Local changes/).includes("Component.js"), true);
  // Back to the pulled bytes: that is an edit too, and the view follows it.
  fs.writeFileSync(web("Component.js"), pulled);
  await saved(ed, api, web("Component.js"));
  a.match(ed.rows()[0].label, /^Pulled 1 file/);
});

test("a pull while manifest.json is being edited still moves the baseline of the file", async (t) => {
  const { root, ed, sap } = await deployed(t);
  const st = ed.ctx.workspaceState;
  const [k] = st.keys().filter((x) => st.get(x)?.index && st.get(x)?.build);
  sap.files.set("fresh.js", {
    ...sap.files.get("Component.js"),
    bytes: Buffer.from("sap.ui.define([], () => 1);\n"),
    etag: "20261218000077",
  });
  await ed.run("fdm.preview", { label: "", root });
  fs.writeFileSync(path.join(root, "webapp", "manifest.json"), "{ half");
  ed.answers.push("Continue");
  await ed.run("fdm.pullFile", rowOf(ed, "fresh.js"));
  a.ok(fs.existsSync(path.join(root, "webapp", "fresh.js")));
  a.ok(st.get(k).index["fresh.js"], "a new module of the project is recorded");
});

test("a second preview of unchanged files uses the build of the first and still reads SAP", async (t) => {
  const { root, ed, api, sap } = await deployed(t);
  const file = path.join(root, "webapp", "Component.js"),
    config = path.join(root, "fdm.config.json"),
    original = fs.readFileSync(file);
  const builds = () => {
    const n = ed.progress.filter((x) => /^Building /.test(x)).length;
    ed.progress.length = 0;
    return n;
  };
  const again = async () => {
    sap.log.length = 0;
    await ed.run("fdm.preview", { label: "", root });
    a.ok(
      ed.progress.some((x) => /^Reading ZAPP from SAP/.test(x)),
      "SAP is read each time",
    );
    a.ok(!sap.log.some((l) => /^(PUT|POST|DELETE)/.test(l)));
    return builds();
  };
  // The rows without the id of their preview.
  const plan = () =>
    JSON.stringify(ed.rows().slice(1)).replace(/"preview":"[^"]+"/g, "");
  fs.appendFileSync(file, "\n// mine\n");
  builds();
  a.equal(await again(), 1);
  const rows = plan();
  a.equal(await again(), 0, "nothing changed: no second build");
  a.equal(plan(), rows, "the same plan");
  // A teammate's change is seen although the build is not repeated.
  theirs(sap);
  a.equal(await again(), 0);
  a.ok(inGroup(ed, /^Conflicts/).includes("Component.js"));
  // Pulled, then undone on disk: the build holds the files of before, and
  // the pull did not change it.
  ed.answers.push("Continue");
  const mine = fs.readFileSync(file);
  await ed.run("fdm.pullFile", rowOf(ed, "Component.js"));
  fs.writeFileSync(file, mine);
  await saved(ed, api, file);
  a.equal(await again(), 0);
  a.ok(inGroup(ed, /^Upload/).includes("Component.js"), "still differs");
  // Every other input builds again, line ends included.
  fs.writeFileSync(file, original.toString().replace(/\r?\n/g, "\r\n"));
  a.equal(await again(), 1, "raw bytes");
  fs.writeFileSync(config, JSON.stringify({ preloadExclude: ["x/"] }));
  a.equal(await again(), 1, "settings");
  fs.appendFileSync(path.join(root, "ui5.yaml"), "\n# note\n");
  a.equal(await again(), 1, "ui5.yaml");
  a.equal(await again(), 0);
  // A deployment without a preview's Deploy button always builds.
  fs.appendFileSync(file, "// more\r\n");
  a.equal(await again(), 1);
  await ed.run("fdm.incremental", { label: "", root });
  a.equal(builds(), 1);
  a.ok(!sap.log.some((l) => /^PUT/.test(l)), "blocked by the conflict");
  // Start Fresh forgets the build too.
  a.equal(await again(), 0, "the files are still those of the last preview");
  ed.answers.push(0, "Continue");
  await ed.run("fdm.fresh");
  ed.answers.push("DEV 100", 0, "Existing BSP application", "ZAPP", "$TMP");
  a.equal(await again(), 1);
});

test("an edit of a file only SAP changed turns it into a conflict; undone, it is a remote change again", async (t) => {
  const { root, ed, api, sap } = await deployed(t);
  const file = path.join(root, "webapp", "Component.js"),
    original = fs.readFileSync(file);
  theirs(sap);
  await ed.run("fdm.preview", { label: "", root });
  const group = () =>
    ed.rows().find((r) => r.children?.some((x) => x.label === "Component.js"))
      ?.label;
  const before = JSON.stringify(ed.rows());
  a.match(group(), /^Remote changes/);
  fs.appendFileSync(file, "\n// mine\n");
  await saved(ed, api, file);
  a.match(group(), /^Conflicts/);
  a.match(rowOf(ed, "Component.js").description, /changed here and on SAP/);
  a.equal(leaves(ed).filter((r) => r.file === "Component.js").length, 1);
  fs.writeFileSync(file, original);
  await saved(ed, api, file);
  a.equal(JSON.stringify(ed.rows()), before);
});

test("a preview of selected files follows edits of those files only", async (t) => {
  const { root, ed, api, sap } = await deployed(t);
  const web = (n) => path.join(root, "webapp", n);
  // A second file to leave out, deployed first.
  fs.writeFileSync(web("other.js"), "sap.ui.define([], () => 1);\n");
  ed.answers.push("Continue");
  await ed.run("fdm.incremental", { label: "", root });
  fs.appendFileSync(web("Component.js"), "\n// one\n");
  const kept = fs.readFileSync(web("other.js"));
  await ed.run("fdm.preview", {
    label: "",
    root,
    selection: ["Component.js"],
  });
  const before = JSON.stringify(ed.rows());
  fs.appendFileSync(web("other.js"), "// two\n");
  await saved(ed, api, web("other.js"));
  a.equal(JSON.stringify(ed.rows()), before, "it is not part of this preview");
  fs.writeFileSync(web("other.js"), kept);
  fs.appendFileSync(web("Component.js"), "// more\n");
  await saved(ed, api, web("Component.js"));
  a.match(ed.rows()[0].description, /out of date/);
  a.equal(leaves(ed).filter((r) => r.file === "Component.js").length, 1);
  a.ok(!sap.log.some((l) => /^DELETE/.test(l)));
});

/** SAP's preload changed and nothing else did. */
const theirPreload = (sap, text = "// their bundle\n") =>
  sap.files.set("Component-preload.js", {
    ...sap.files.get("Component-preload.js"),
    bytes: Buffer.from(text),
    etag: "2026121800007" + text.length,
  });
const writes = (sap) => sap.log.filter((l) => /^(PUT|POST|DELETE)/.test(l));

test("only SAP's preload differs: the row command writes that file and no other", async (t) => {
  const { root, ed, sap } = await deployed(t);
  const row = () => rowOf(ed, "Component-preload.js");
  const built = Buffer.from(sap.files.get("Component-preload.js").bytes);
  const state = ed.ctx.workspaceState;
  const record = () =>
    state
      .keys()
      .map((k) => state.get(k))
      .find((v) => v?.index?.["Component-preload.js"]);
  const before = record();
  theirPreload(sap);
  sap.log.length = 0;
  await ed.run("fdm.incremental", { label: "", root });
  a.equal(writes(sap).length, 0, "Incremental still stops at the conflict");
  a.match(ed.messages.at(-1).text, /can regenerate and replace it/);
  a.match(ed.rows()[0].description, /only the generated file/);
  await ed.run("fdm.preview", { label: "", root });
  a.equal(row().context, "file preload");
  // Dismissed: nothing is written.
  ed.answers.push(undefined);
  await ed.run("fdm.replacePreload", row());
  a.equal(writes(sap).length, 0);
  await ed.run("fdm.preview", { label: "", root });
  ed.messages.length = 0;
  ed.answers.push("Continue");
  await ed.run("fdm.replacePreload", row());
  a.equal(ed.answers.length, 0, "it asked once");
  const asked = JSON.stringify(ed.messages.find((m) => m.detail));
  for (const part of [
    /Replace Component-preload\.js on SAP\?/,
    /System: DEV · client 100/,
    /BSP application: ZAPP/,
    /Package: \$TMP/,
    /File: Component-preload\.js/,
  ])
    a.match(asked, part);
  a.equal(writes(sap).length, 1, writes(sap).join());
  a.match(writes(sap)[0], /^PUT .*Component-preload\.js/);
  a.deepEqual(sap.files.get("Component-preload.js").bytes, built);
  const [run] = state.get("history");
  a.equal(run.result, "Verified");
  a.deepEqual(run.planned, ["Component-preload.js"]);
  a.deepEqual(record().index, before.index);
  sap.log.length = 0;
  await ed.run("fdm.preview", { label: "", root });
  a.equal(ed.rows()[0].label, "Up to date");
});

test("the preload alone is not replaced when the proof is gone since the preview", async (t) => {
  const { root, ed, api, sap } = await deployed(t);
  const file = path.join(root, "webapp", "Component.js"),
    original = fs.readFileSync(file);
  const row = () => rowOf(ed, "Component-preload.js");
  const preview = () => ed.run("fdm.preview", { label: "", root });
  const ours = { ...sap.files.get("Component-preload.js") };
  const refused = async (why) => {
    ed.messages.length = 0;
    await ed.run("fdm.replacePreload", row());
    a.match(JSON.stringify(ed.messages), why);
    a.equal(writes(sap).length, 0, String(why));
  };
  theirPreload(sap);
  sap.log.length = 0;
  await preview();
  // Another revision than the one compared.
  theirPreload(sap, "// their second bundle\n");
  await refused(/changed on SAP since that comparison/);
  // A module only SAP has, added after the preview.
  await preview();
  const extra = { ...sap.files.get("Component.js") };
  sap.files.set("theirs.js", extra);
  await refused(/modules your project does not have.*theirs\.js/);
  await preview();
  a.notEqual(row().context, "file preload", "not offered");
  sap.files.delete("theirs.js");
  // A local edit takes it away until undone.
  await preview();
  a.equal(row().context, "file preload");
  fs.appendFileSync(file, "\n// mine\n");
  await saved(ed, api, file);
  a.notEqual(row()?.context, "file preload");
  fs.writeFileSync(file, original);
  await saved(ed, api, file);
  a.equal(row().context, "file preload");
  // An edit the editor has not reported yet.
  fs.appendFileSync(file, "\n// mine\n");
  await refused(/not the same: Component\.js/);
  fs.writeFileSync(file, original);
  // SAP holds the built file again: nothing to write, nothing asked.
  await preview();
  const last = row();
  a.equal(last.context, "file preload");
  sap.files.set("Component-preload.js", ours);
  ed.messages.length = 0;
  await ed.run("fdm.replacePreload", last);
  a.match(ed.messages[0].text, /up to date/);
  a.equal(writes(sap).length, 0);
});

test("Readiness stays in view after a local change, every check marked for a recheck", async (t) => {
  const { root, ed, api, sap } = await deployed(t);
  const file = path.join(root, "webapp", "Component.js"),
    original = fs.readFileSync(file);
  theirs(sap);
  await ed.run("fdm.preview", { label: "", root });
  const ready = () => ed.rows().filter((r) => r.label === "Readiness");
  const before = JSON.stringify(ready());
  const labels = ready()[0].children.map((c) => c.label);
  a.ok(labels.includes("Write access") && labels.includes("Application index"));
  a.doesNotMatch(before, /Recheck required/);
  const marked = () => {
    a.equal(ready().length, 1);
    a.match(ready()[0].description, /^Recheck required/);
    a.deepEqual(
      ready()[0].children.map((c) => c.label),
      labels,
    );
    for (const c of ready()[0].children)
      a.match(c.description, /^Recheck required · was: (?!Recheck)/);
  };
  fs.appendFileSync(file, "\n// mine\n");
  await saved(ed, api, file);
  marked();
  fs.appendFileSync(file, "// more\n");
  await saved(ed, api, file);
  marked();
  fs.writeFileSync(file, original);
  await saved(ed, api, file);
  a.equal(JSON.stringify(ready()), before, "undone: as the preview said");
  ed.answers.push("Continue");
  await ed.run("fdm.pullFile", rowOf(ed, "manifest.json"));
  marked();
});

test("the preload alone: a change while its confirmation is open stops the run", async (t) => {
  const { root, ed, sap } = await deployed(t);
  const file = path.join(root, "webapp", "Component.js"),
    original = fs.readFileSync(file);
  for (const [during, why] of [
    [
      () => theirPreload(sap, "// their second bundle\n"),
      /Remote changed.*Preview again/,
    ],
    [() => sap.files.delete("Component.js"), /Remote changed.*Preview again/],
    [() => fs.appendFileSync(file, "\n// mine\n"), /changed/i],
  ]) {
    const kept = { ...sap.files.get("Component.js") };
    theirPreload(sap);
    await ed.run("fdm.preview", { label: "", root });
    sap.log.length = ed.messages.length = 0;
    ed.answers.push(() => {
      during();
      return "Continue";
    });
    await ed.run("fdm.replacePreload", rowOf(ed, "Component-preload.js"));
    a.equal(ed.answers.length, 0, "it asked");
    a.deepEqual(writes(sap), []);
    a.match(ed.messages.at(-1).text, why);
    // Nothing of that run is left to continue before the next round.
    sap.files.set("Component.js", kept);
    fs.writeFileSync(file, original);
    await ed.ctx.workspaceState.update(
      "history",
      ed.ctx.workspaceState
        .get("history")
        .filter((h) => h.result === "Verified"),
    );
  }
});

test("a local deletion after a direct-comparison preview is not forgotten on a second save", async (t) => {
  const { root, ed, api, sap } = await deployed(t);
  const st = ed.ctx.workspaceState;
  for (const k of st.keys())
    if (st.get(k)?.index && st.get(k)?.build) await st.update(k, undefined);
  const body = "sap.ui.define([], () => 1);\n";
  const app = path.join(root, "webapp", "extra.js");
  fs.writeFileSync(app, body);
  sap.files.set("extra.js", {
    ...sap.files.get("Component.js"),
    bytes: Buffer.from(body),
    etag: "20261218000089",
  });
  await ed.run("fdm.preview", { label: "", root });
  fs.unlinkSync(app);
  await saved(ed, api, app);
  const comp = path.join(root, "webapp", "Component.js");
  fs.writeFileSync(comp, fs.readFileSync(comp));
  await saved(ed, api, comp);
  a.match(ed.rows()[0].label, /^1 file differ/);
  a.ok(
    inGroup(ed, /^Kept on SAP/).includes("extra.js"),
    JSON.stringify(ed.rows()),
  );
  a.notEqual(ed.rows()[0].icon, "pass");
});

test("pulling an excluded file from Kept on SAP keeps the comparison reversible", async (t) => {
  const { root, ed, api, sap } = await deployed(t);
  const web = (n) => path.join(root, "webapp", n);
  sap.files.set("App-dbg.js", {
    ...sap.files.get("Component.js"),
    bytes: Buffer.from("// debug\n"),
    etag: "20261218000088",
  });
  await ed.run("fdm.preview", { label: "", root });
  ed.answers.push("Continue");
  await ed.run("fdm.pullFile", rowOf(ed, "App-dbg.js"));
  a.ok(fs.existsSync(web("App-dbg.js")));
  a.ok(inGroup(ed, /^(Kept on SAP|Remote changes)/).includes("App-dbg.js"));
  const before = fs.readFileSync(web("Component.js"), "utf8");
  fs.writeFileSync(web("Component.js"), before + "// tmp\n");
  await saved(ed, api, web("Component.js"));
  a.match(ed.rows()[0].description, /out of date/);
  fs.writeFileSync(web("Component.js"), before);
  await saved(ed, api, web("Component.js"));
  a.match(ed.rows()[0].label, /^Pulled 1 file/);
});
