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
    ed.answers.push("Simulation"); // a row button asks again after Simulation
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
  a.match(
    confirm.detail,
    /No common baseline\. Concurrent edits cannot be identified\./,
  );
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
  ed.answers.push(
    "Simulation", // a row button asks again after Simulation
    "Create simulated request",
    "Demo",
    "Continue",
    "Continue",
  );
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
  // Real digests, as an import records them: any other index is refused.
  const at = (text) => ({
    ...st.get(remoteKey),
    "Component.js": digest(Buffer.from(text)),
  });
  const before = at("// teammate one\n"),
    after = at("// teammate two\n");
  for (const d of Object.values(before)) a.match(d, /^[0-9a-f]{64}$/);
  // As an import in another window records it: SAP's files at the import.
  await ed.ctx.globalState.update(
    "handoff" + hash(fs.realpathSync.native(root)),
    { ...target, index: before, ts: Date.now() },
  );
  await st.update(remoteKey, after);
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

test("only a well-formed import record of the last 30 days is valid", () => {
  const { validHandoff } = require("../out/deployment");
  const now = Date.now(),
    good = {
      ...target,
      index: { "Component.js": digest(Buffer.from("x")) },
      ts: now - 1000,
    };
  a.ok(validHandoff(good, now));
  a.ok(validHandoff({ ...good, folder: "WebContent/" }, now));
  for (const [what, bad] of Object.entries({
    placeholder: { index: { "Component.js": "teammate-1" } },
    "short digest": { index: { "Component.js": "ab12" } },
    "one bad entry": { index: { ...good.index, "a.js": 1 } },
    "no index": { index: undefined },
    "a list": { index: [] },
    expired: { ts: now - 31 * 864e5 },
    future: { ts: now + 60000 },
    "no time": { ts: undefined },
    folder: { folder: "../" },
    "another folder": { folder: "dist/" },
    bsp: { bsp: "z app" },
    client: { client: 100 },
  }))
    a.equal(validHandoff({ ...good, ...bad }, now), false, what);
  for (const none of [undefined, null, "x", []])
    a.equal(validHandoff(none, now), false);
});

test("a malformed import record, or one of another target, gives no baseline", async () => {
  const { hash } = require("../out/build");
  for (const bad of [
    { index: { "Component.js": "teammate-1" } },
    { bsp: "ZOTHER" },
  ]) {
    const { ed, root, st } = await setup();
    const hk = "handoff" + hash(fs.realpathSync.native(root)),
      index = { "Component.js": digest(Buffer.from("x")) },
      sap = JSON.stringify(st.get(remoteKey));
    await ed.ctx.globalState.update(hk, {
      ...target,
      index,
      ts: Date.now(),
      ...bad,
    });
    await preview(ed, root);
    a.equal(st.get(key(target, root)), undefined);
    a.ok(!ed.log.some((l) => /^Baseline from the import/.test(l)));
    a.equal(JSON.stringify(st.get(remoteKey)), sap);
    a.ok(ed.ctx.globalState.get(hk), "not consumed by this target");
  }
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
  ed.answers.push("Simulation", "Continue");
  await ed.run("fdm.reconcile", { label: "", root });
  a.equal(ed.answers.length, 0, "every scripted answer was asked");
  a.deepEqual(st.get(key(target, root)).index, st.get(remoteKey));
  a.equal(st.get("history", []).length, 0, "nothing was deployed");
  golden("sim-reconcile", trace(ed, root));
});

test("Continue Deployment with nothing to continue says so and sends nothing", async () => {
  const { ed, root, st } = await setup();
  const before = st.get(remoteKey);
  await ed.run("fdm.retry", { label: "", root });
  a.equal(ed.asked.length, 0, "nothing is asked");
  a.ok(
    ed.messages.some(
      (m) => m.text === "No interrupted or cancelled deployment for freestyle.",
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
  a.deepEqual(rows[0].args, [{ label: "", root, journal: h.id }]);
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

test("Compare with SAP after a Simulation preview: a file not in the simulated BSP points to a preview on SAP", async () => {
  const { ed, root } = await setup();
  fs.writeFileSync(path.join(root, "webapp", "extra.js"), "// new here\n");
  await preview(ed, root);
  const r = ed
    .rows()
    .flatMap((x) => [x, ...(x.children ?? [])])
    .find((x) => x.label === "extra.js");
  a.ok(r, "the new file is listed");
  ed.executed.length = 0;
  await ed.run("fdm.diff", r);
  a.deepEqual(ed.executed, [], "no empty comparison is opened");
  const m = ed.messages.at(-1);
  a.equal(
    m.text,
    "This preview was a simulation: extra.js is not in the simulated " +
      BSP +
      ". Preview on SAP to compare with the files on SAP.",
  );
  a.deepEqual(m.buttons, ["Preview on SAP"]);
});

test("Start Fresh forgets the remembered choices, and with Simulation its BSPs, requests and history", async (t) => {
  for (const all of [false, true])
    await t.test(all ? "with Simulation" : "choices only", async () => {
      const { ed, root, st } = await setup();
      ed.answers.push("Simulation", 0, "$TMP", BSP, "Full", "Continue");
      await ed.run("fdm.deploy", { label: "", root });
      a.equal(st.get("history")[0].result, "Verified");
      a.ok(st.get("sel" + root), "the target is remembered");
      ed.answers.push(
        all ? "Remembered choices and Simulation" : "Remembered choices",
        "Continue",
      );
      await ed.run("fdm.fresh");
      a.equal(ed.answers.length, 0, "every scripted answer was asked");
      a.equal(st.get("sel" + root), undefined);
      a.equal(
        st.keys().filter((k) => /^(sel|src|last|bsp|ver)/.test(k)).length,
        0,
      );
      if (all) {
        a.equal(st.get("catalog"), undefined);
        a.equal(st.get(remoteKey), undefined);
        a.equal(st.get("sizes" + key(target)), undefined);
        a.equal(st.get(key(target, root)), undefined, "simulated baseline");
        a.deepEqual(st.get("history"), []);
      } else {
        a.ok(st.get("catalog").length, "the simulated BSPs stay");
        a.ok(st.get(remoteKey), "the simulated files stay");
        a.equal(st.get("history").length, 1);
      }
      // The row's Preview asks everything again, like a first run.
      ed.asked.length = 0;
      ed.answers.push("Simulation", 0, "$TMP", all ? "New BSP" : BSP);
      if (all) ed.answers.push("ZFRESH", "Fresh app");
      await ed.run("fdm.preview", { label: "", root });
      a.equal(ed.answers.length, 0, JSON.stringify(ed.asked));
      a.equal(ed.asked[0].title, "Deploy to which system?");
    });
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
    "Local changes (2)",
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
    "Local changes (3)",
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
    "Local changes (1)",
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
  const { id } = ed.ctx.workspaceState.get("history")[0];
  a.deepEqual(rows[0].args, [{ label: "", root, journal: id }]);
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
    status: new Map(),
    profiles: () => [],
    canonical: async (r) => r,
    preview: {
      root,
      source: "dist",
      base: "none",
      index: {},
      files: new Map(),
      conflicts: [],
    },
    planned: { root, rows },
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
  const BUSY =
    /^Preview Deployment did not start\. Preview Deployment · Waiting for your choice \(\d+s\)\. Answer or close the open question\.$/;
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
    ed.messages.filter((m) => BUSY.test(m.text)).length,
    1,
    "only the second preview was refused",
  );
  a.ok(ed.log.slice(lines).includes("[]"), "History wrote the history");
  // The lock was not released by them: the preview ran to its end.
  a.equal(ed.answers.length, 0);
});

test("activity: the status shows before the first await and names what blocks a second command", async () => {
  const { ed, root } = await setup();
  const [item] = ed.statusBar;
  a.equal(ed.statusBar.length, 1, "one item for the extension");
  a.equal(item.command, "fdm.logs");
  a.equal(item.shown.at(-1) ?? "", "", "hidden while nothing runs");
  // Looking for the applications does not come back.
  const { findFiles } = ed.vscode.workspace;
  let found;
  ed.vscode.workspace.findFiles = () => new Promise((r) => (found = r));
  const exec = ed.vscode.commands.executeCommand;
  const first = exec("fdm.preview");
  a.match(
    item.shown.at(-1),
    /^\$\(sync~spin\) .*Preview Deployment · Preparing$/,
  );
  const said = ed.messages.length,
    asked = ed.asked.length;
  await exec("fdm.full", { label: "", root });
  await exec("fdm.pullConflicts");
  a.deepEqual(
    ed.messages.slice(said).map((m) => m.text.replace(/\d+s/, "Ns")),
    ["Deploy All Files (Full)", "Pull All Conflicting Files from SAP"].map(
      (n) =>
        n +
        " did not start. Preview Deployment · Preparing (Ns). Wait for this step to finish.",
    ),
  );
  a.equal(ed.progress.length, 0);
  // Reading local state neither shows nor releases anything.
  await exec("fdm.history");
  a.match(item.shown.at(-1), /Preparing$/);
  a.equal(ed.asked.length, asked);
  ed.vscode.workspace.findFiles = findFiles;
  found([]);
  await first;
  a.equal(item.shown.at(-1), "", "hidden at the end");
});

test("activity: phases follow the run, an error releases it, and input never shows", async () => {
  const { ed, root } = await setup();
  const [item] = ed.statusBar;
  const texts = () => item.shown.map((s) => s.replace(/^.*?FioriOps: /, ""));
  await preview(ed, root);
  const seen = texts();
  a.ok(seen.includes("Preview Deployment · Waiting for your choice"));
  a.ok(
    seen.includes(
      "Preview Deployment · Building Component-preload.js with UI5 tooling",
    ),
  );
  a.equal(seen.at(-1), "");
  // A second command while the confirmation is open.
  const row = deployRow(ed);
  ed.answers.push(async () => {
    a.match(texts().at(-1), /· Waiting for your confirmation$/);
    await ed.vscode.commands.executeCommand("fdm.keepAllLocal");
    a.match(
      ed.messages.at(-1).text,
      /^Keep All Local Versions .* did not start\. .*Waiting for your confirmation \(\d+s\)\. Answer or close/,
    );
    return "Continue";
  });
  await ed.run(row.command, ...row.args);
  a.ok(texts().some((s) => /· Simulating deployment \d+\/\d+$/.test(s)));
  a.equal(texts().at(-1), "");
  // A command that fails lets the next one start.
  ed.answers.push(() => {
    throw Error("broken");
  });
  await ed.run("fdm.preview", { label: "", root });
  a.equal(texts().at(-1), "");
  const n = ed.messages.length;
  ed.answers.push(undefined);
  await ed.run("fdm.preview", { label: "", root });
  a.ok(!ed.messages.slice(n).some((m) => /did not start/.test(m.text)));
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
  ed.answers.push("Simulation", ...Array(4).fill("Continue"));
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

/**
 * A preview of ZREVIEW whose baseline is the local build and where SAP holds
 * `sap` (name → text) instead: those files are conflicts that can be pulled.
 */
async function conflicts(sap, local = {}) {
  const { ws, root } = workspace();
  for (const [n, text] of Object.entries(local)) {
    const f = path.join(root, "webapp", ...n.split("/"));
    fs.mkdirSync(path.dirname(f), { recursive: true });
    fs.writeFileSync(f, text);
  }
  const ed = editor(ws);
  const st = ed.ctx.workspaceState;
  const { files } = await prepare(root, "webapp");
  const index = {};
  for (const [n, b] of files) index[n] = digest(b);
  const remote = { ...index },
    bodies = {};
  for (const [n, text] of Object.entries(sap)) {
    remote[n] = digest(Buffer.from(text));
    bodies[n] = Buffer.from(text).toString("base64");
  }
  await st.update("catalog", [
    { label: BSP, description: "Review app", pkg: "$TMP" },
  ]);
  await st.update(key(target, root), { index, build: "" });
  await st.update(remoteKey, remote);
  await st.update("bodies" + key(target), bodies);
  ed.ctx.extensionMode = ed.vscode.ExtensionMode.Test; // for api.edits
  const { api } = load(ed);
  await api.refresh;
  /** A file changed on disk, reported to the extension and handled. */
  ed.touch = async (f) => {
    for (const w of ed.watchers)
      for (const h of w.change) h(ed.vscode.Uri.file(f));
    await new Promise((r) => setTimeout(r, 450));
    await api.edits();
  };
  await preview(ed, root);
  const group = ed
    .rows()
    .find((r) => /^(Conflicts|Remote changes)/.test(r.label));
  a.ok(group, "the files on SAP are to be reviewed");
  const row = (n) => group.children.find((r) => r.label === n);
  return { ed, root, st, index, group, row };
}
const refusedPull = (ed) => {
  const m = ed.messages.find((x) =>
    /^Pulled 0 of 1 file\. Local files changed since the confirmation: webapp\/Component\.js/.test(
      x.text,
    ),
  );
  a.ok(m, "the refusal names the file");
  a.deepEqual(m.buttons, ["Preview Again"]);
  return m;
};

test("pull: a save during the confirmation is kept, also one of the same length or of line ends only", async () => {
  for (const [old, saved] of [
    ["/*11111111*/\n", "/*22222222*/\n"],
    ["// one\n// two\n", "// one\r\n// two\r\n"],
  ]) {
    const file = (r) => path.join(r, "webapp", "Component.js");
    const c = await conflicts({ "Component.js": "/*SAP_VER_*/\n" });
    fs.writeFileSync(file(c.root), old);
    const base = c.st.get(key(target, c.root));
    c.ed.messages.length = 0;
    c.ed.answers.push(
      () => (fs.writeFileSync(file(c.root), saved), "Continue"),
    );
    await c.ed.run("fdm.pullFile", c.row("Component.js"));
    a.equal(c.ed.answers.length, 0, "every scripted answer was asked");
    a.equal(fs.readFileSync(file(c.root), "utf8"), saved, "the save is kept");
    a.deepEqual(c.st.get(key(target, c.root)), base, "the baseline stays");
    refusedPull(c.ed);
  }
});

test("pull: an editor with unsaved changes during the confirmation stops the pull", async () => {
  const { Uri } = require("./vscode-fake.cjs");
  const c = await conflicts({ "Component.js": "// SAP\n" });
  const file = path.join(c.root, "webapp", "Component.js");
  const before = fs.readFileSync(file, "utf8");
  const base = c.st.get(key(target, c.root));
  c.ed.answers.push(
    () => (
      c.ed.vscode.workspace.textDocuments.push({
        uri: Uri.file(file),
        isDirty: true,
        version: 2,
      }),
      "Continue"
    ),
  );
  await c.ed.run("fdm.pullFile", c.row("Component.js"));
  a.equal(fs.readFileSync(file, "utf8"), before, "nothing is written");
  a.deepEqual(c.st.get(key(target, c.root)), base, "the baseline stays");
  const m = c.ed.messages.find((x) =>
    /^Pulled 0 of 1 file\. Save or revert your changes first: webapp\/Component\.js/.test(
      x.text,
    ),
  );
  a.ok(m, "the refusal names the file");
  a.deepEqual(m.buttons, ["Preview Again"]);
});

test("pull of all conflicts: a file saved during the confirmation stops there; the file before it is pulled", async () => {
  const sapManifest = '{"sap.app":{"id":"demo.app","title":"SAP"}}\n';
  const c = await conflicts({
    "Component.js": "// sap component\n",
    "manifest.json": sapManifest,
  });
  const web = path.join(c.root, "webapp");
  const newer = '{"sap.app":{"id":"demo.app","title":"Newer here"}}\n';
  c.ed.messages.length = 0;
  c.ed.answers.push(
    () => (
      fs.writeFileSync(path.join(web, "manifest.json"), newer),
      "Continue"
    ),
  );
  await c.ed.run("fdm.pullConflicts", c.group);
  a.equal(c.ed.answers.length, 0, "every scripted answer was asked");
  a.equal(
    fs.readFileSync(path.join(web, "Component.js"), "utf8"),
    "// sap component\n",
  );
  a.equal(fs.readFileSync(path.join(web, "manifest.json"), "utf8"), newer);
  const base = c.st.get(key(target, c.root));
  a.equal(
    base.index["Component.js"],
    digest(Buffer.from("// sap component\n")),
  );
  a.equal(base.index["manifest.json"], c.index["manifest.json"]);
  a.ok(
    c.ed.messages.some((m) =>
      /^Pulled 1 of 2 files\. Local files changed since the confirmation: webapp\/manifest\.json/.test(
        m.text,
      ),
    ),
  );
});

test("pull: an editor that changed the file during the confirmation, saved or not, stops the pull", async () => {
  const { Uri } = require("./vscode-fake.cjs");
  const c = await conflicts({ "Component.js": "// SAP\n" });
  const file = path.join(c.root, "webapp", "Component.js");
  const before = fs.readFileSync(file, "utf8");
  // Open and clean at the question; edited and undone while it is open.
  const base = c.st.get(key(target, c.root));
  const doc = { uri: Uri.file(file), isDirty: false, version: 1 };
  c.ed.vscode.workspace.textDocuments.push(doc);
  c.ed.answers.push(() => ((doc.version = 3), "Continue"));
  await c.ed.run("fdm.pullFile", c.row("Component.js"));
  a.equal(fs.readFileSync(file, "utf8"), before);
  a.ok(
    c.ed.messages.some((m) =>
      /^Pulled 0 of 1 file\. Local files changed since the confirmation: webapp\/Component\.js\. It was not overwritten\.$/.test(
        m.text,
      ),
    ),
  );
  a.deepEqual(c.st.get(key(target, c.root)), base, "the baseline stays");
});

test("pull: a link put in place of the file during the confirmation is refused; nothing outside is written", async (t) => {
  if (process.platform === "win32") return t.skip("symbolic links");
  const c = await conflicts({ "Component.js": "// SAP\n" });
  const file = path.join(c.root, "webapp", "Component.js");
  const outside = path.join(path.dirname(c.root), "outside.js");
  fs.writeFileSync(outside, "// outside\n");
  const base = c.st.get(key(target, c.root));
  c.ed.answers.push(
    () => (fs.rmSync(file), fs.symlinkSync(outside, file), "Continue"),
  );
  await c.ed.run("fdm.pullFile", c.row("Component.js"));
  a.equal(fs.readFileSync(outside, "utf8"), "// outside\n");
  a.ok(fs.lstatSync(file).isSymbolicLink(), "the link is left as it is");
  a.deepEqual(c.st.get(key(target, c.root)), base);
  a.ok(c.ed.messages.some((m) => /Linked local path/.test(m.text)));
});

test("pull: SAP changed since the preview: the confirmation says so and the current SAP version is written", async () => {
  const c = await conflicts({ "Component.js": "// SAP 1\n" });
  const file = path.join(c.root, "webapp", "Component.js");
  const now = Buffer.from("// SAP 2\n");
  await c.st.update(remoteKey, {
    ...c.st.get(remoteKey),
    "Component.js": digest(now),
  });
  await c.st.update("bodies" + key(target), {
    "Component.js": now.toString("base64"),
  });
  c.ed.messages.length = 0;
  c.ed.answers.push("Continue");
  await c.ed.run("fdm.pullFile", c.row("Component.js"));
  const q = c.ed.messages.find((m) => /^Pull Component\.js/.test(m.text));
  a.match(q.detail, /SAP changed again since this preview: Component\.js/);
  a.equal(fs.readFileSync(file, "utf8"), "// SAP 2\n");
  a.equal(c.st.get(key(target, c.root)).index["Component.js"], digest(now));
});

test("pull of all conflicts: a save of the middle file keeps it and the file after it", async () => {
  const c = await conflicts(
    {
      "Component.js": "// sap component\n",
      "i18n/i18n.properties": "title=SAP\n",
      "manifest.json": '{"sap.app":{"id":"demo.app","title":"SAP"}}\n',
    },
    { "i18n/i18n.properties": "title=Here\n" },
  );
  const web = path.join(c.root, "webapp");
  const names = c.group.children.map((r) => r.label);
  a.equal(names.length, 3);
  const middle = path.join(web, ...names[1].split("/"));
  const last = path.join(web, ...names[2].split("/"));
  const lastBefore = fs.readFileSync(last, "utf8");
  c.ed.messages.length = 0;
  c.ed.answers.push(
    () => (fs.writeFileSync(middle, "newer here\n"), "Continue"),
  );
  await c.ed.run("fdm.pullConflicts", c.group);
  a.equal(fs.readFileSync(middle, "utf8"), "newer here\n");
  a.equal(fs.readFileSync(last, "utf8"), lastBefore);
  const base = c.st.get(key(target, c.root));
  a.equal(base.index[names[1]], c.index[names[1]]);
  a.equal(base.index[names[2]], c.index[names[2]]);
  a.notEqual(base.index[names[0]], c.index[names[0]]);
  a.ok(
    c.ed.messages.some(
      (m) =>
        m.text.startsWith("Pulled 1 of 3 files. Local files changed") &&
        m.text.endsWith("It was not overwritten, nor was the file after it."),
    ),
  );
});

// Spec 024: a Continue Deployment action continues the run it names.
const NOTHING = " Nothing was sent.";
/** An editor whose simulated BSPs `bsps` exist in $TMP and hold no file. */
async function empty(bsps, second = false) {
  const { ws, root } = workspace();
  if (second)
    fs.cpSync(root, path.join(ws, "second"), {
      recursive: true,
      verbatimSymlinks: true,
    });
  const ed = editor(ws);
  const st = ed.ctx.workspaceState;
  await st.update(
    "catalog",
    bsps.map((label) => ({ label, description: label, pkg: "$TMP" })),
  );
  for (const bsp of bsps)
    await st.update("remote" + key({ system: "SIM", client: "000", bsp }), {});
  ed.ctx.extensionMode = ed.vscode.ExtensionMode.Test; // for api.edits
  const { api } = load(ed);
  await api.refresh;
  ed.edits = api.edits;
  return { ed, ws, root, st };
}
/** A Full to `bsp` cancelled after its first file; its notification. */
async function cancelled(ed, bsp) {
  ed.cancel.after = 2;
  // Deploy… asks for the target; the icon of a known one does not.
  ed.answers.push(0, "Simulation", 0, "$TMP", bsp, "Full", "Continue");
  await ed.run("fdm.deploy");
  ed.cancel.after = undefined;
  a.equal(ed.answers.length, 0, "every scripted answer was asked");
  a.equal(ed.ctx.workspaceState.get("history")[0].result, "Cancelled");
  return ed.messages.findLast((m) => m.text.startsWith("Cancelled"));
}
const lastText = (ed) => ed.messages.at(-1).text;
const titles = (ed) => ed.asked.map((x) => x.title);
const SIM_CONFIRM = "Run the simulated deployment?";

test("Continue Deployment of a cancelled run on one BSP never continues another", async () => {
  const { ed } = await empty(["ZA", "ZB"]);
  const za = await cancelled(ed, "ZA");
  await cancelled(ed, "ZB");
  ed.asked.length = ed.messages.length = 0;
  ed.answers.push(undefined);
  await ed.click(za, "Continue Deployment");
  a.deepEqual(titles(ed), [SIM_CONFIRM]);
  const { detail } = ed.messages.find((m) => m.text === SIM_CONFIRM);
  a.match(detail, /ZA on simulation/);
  a.doesNotMatch(detail, /ZB/);
});

test("an old Continue Deployment of a run completed later asks nothing and sends nothing", async () => {
  const { ed, root, st } = await empty(["ZA"]);
  const m1 = await cancelled(ed, "ZA");
  ed.answers.push("Continue");
  await ed.run("fdm.retry", { label: "", root });
  a.equal(st.get("history")[0].result, "Verified");
  fs.appendFileSync(path.join(root, "webapp", "Component.js"), "\n// x\n");
  ed.answers.push("Simulation");
  await ed.run("fdm.preview", { label: "", root });
  const k = "remote" + key({ system: "SIM", client: "000", bsp: "ZA" });
  const before = JSON.stringify([st.get(k), st.get("history")]);
  ed.asked.length = 0;
  await ed.click(m1, "Continue Deployment");
  a.deepEqual(titles(ed), []);
  a.equal(
    lastText(ed),
    "A later deployment of ZA on simulation was completed." + NOTHING,
  );
  a.equal(JSON.stringify([st.get(k), st.get("history")]), before);
  // The refusal voids nothing: the preview on screen still deploys.
  ed.answers.push("Continue");
  const row = deployRow(ed);
  await ed.run(row.command, ...row.args);
  a.ok(!ed.messages.some((m) => m.text === STALE));
  a.equal(st.get("history").length, 3);
  a.equal(st.get("history")[0].result, "Verified");
});

test("an old Continue Deployment of a run replaced by a later cancel offers the latest", async () => {
  const { ed, root, st } = await empty(["ZA"]);
  const m1 = await cancelled(ed, "ZA");
  ed.cancel.after = 2;
  ed.answers.push("Continue");
  await ed.run("fdm.retry", { label: "", root });
  ed.cancel.after = undefined;
  a.equal(st.get("history").length, 2);
  a.equal(st.get("history")[0].result, "Cancelled");
  ed.asked.length = 0;
  await ed.click(m1, "Continue Deployment");
  a.deepEqual(titles(ed), []);
  const m = ed.messages.at(-1);
  a.equal(
    m.text,
    "A later deployment of ZA on simulation is the one to continue." + NOTHING,
  );
  ed.answers.push(undefined);
  await ed.click(m, "Continue Latest Deployment");
  a.deepEqual(titles(ed), [SIM_CONFIRM]);
});

test("Retry from the Command Palette asks which of two runs, and nothing else", async () => {
  const { ed } = await empty(["ZA", "ZB"]);
  await cancelled(ed, "ZA");
  await cancelled(ed, "ZB");
  ed.asked.length = 0;
  let offered;
  ed.answers.push(
    0,
    (items) => {
      offered = items.map((x) => x.label);
      return "ZA";
    },
    undefined,
  );
  await ed.run("fdm.retry");
  a.deepEqual(titles(ed), [
    "Choose the application",
    "Continue which deployment of freestyle?",
    SIM_CONFIRM,
  ]);
  a.deepEqual(offered, ["ZB", "ZA"], "newest first");
  a.match(
    ed.messages.findLast((m) => m.text === SIM_CONFIRM).detail,
    /ZA on simulation/,
  );
});

test("a Continue Deployment row of another application or of a closed folder is refused", async () => {
  const { ed, ws, root, st } = await empty(["ZA"], true);
  await cancelled(ed, "ZA");
  const { id, root: ran } = st.get("history")[0];
  const other = ran === root ? path.join(ws, "second") : root;
  ed.asked.length = 0;
  await ed.run("fdm.retry", { label: "", root: other, journal: id });
  a.equal(
    lastText(ed),
    "This deployment belongs to another application." + NOTHING,
  );
  const gone = path.join(ws, "gone");
  await ed.run("fdm.retry", { label: "", root: gone, journal: id });
  a.equal(
    lastText(ed),
    "This deployment belongs to a folder that is not open in this workspace." +
      NOTHING,
  );
  a.deepEqual(titles(ed), []);
});

test("a dismissed Continue Deployment keeps its pinned row first", async () => {
  const { ed, root, st } = await empty(["ZA"]);
  const m = await cancelled(ed, "ZA");
  ed.answers.push(undefined);
  await ed.click(m, "Continue Deployment");
  const [first, second] = ed.rows();
  a.equal(first.label, "Continue Deployment");
  a.equal(first.command, "fdm.retry");
  a.deepEqual(first.args, [
    { label: "", root, journal: st.get("history")[0].id },
  ]);
  a.equal(second.label, "Incremental");
});

test("a preview of a target with an unfinished deployment keeps Continue Deployment first", async () => {
  const { ed, root, st } = await empty(["ZA"]);
  await cancelled(ed, "ZA");
  ed.answers.push("Simulation");
  await ed.run("fdm.preview", { label: "", root });
  const [first, second] = ed.rows();
  a.equal(first.label, "Continue Deployment");
  a.equal(
    first.description,
    "Deployment incomplete · 1 of 3 files uploaded · ZA on simulation",
  );
  a.equal(first.args[0].journal, st.get("history")[0].id);
  a.equal(second.label, "Deploy 2 files to Simulation");
});

test("a journal without root is a palette Retry", async () => {
  const { ed, st } = await empty(["ZA"]);
  await cancelled(ed, "ZA");
  ed.asked.length = 0;
  ed.answers.push(0, undefined);
  await ed.run("fdm.retry", { label: "", journal: st.get("history")[0].id });
  a.deepEqual(titles(ed), ["Choose the application", SIM_CONFIRM]);
});

// Spec 026: Applications and Changes to Deploy tell the same status.
const AT = " · ZREVIEW on simulation";
const app = (ed, i = 0) => ed.rows("fdm0")[i];
const component = (root) => path.join(root, "webapp", "Component.js");
/** A verified Full to ZREVIEW. */
async function verified(ed, root) {
  ed.answers.push("Simulation", 0, "$TMP", BSP, "Full", "Continue");
  await ed.run("fdm.deploy", { label: "", root });
  a.equal(ed.answers.length, 0, "every scripted answer was asked");
  a.equal(app(ed).description, "up to date" + AT);
  a.equal(app(ed).icon, "pass");
}
async function cancelFull(ed, root) {
  ed.cancel.after = 2;
  ed.answers.push("Simulation", 0, "$TMP", BSP, "Full", "Continue");
  await ed.run("fdm.deploy", { label: "", root });
  ed.cancel.after = undefined;
}
async function edit(ed, api, file, text) {
  if (text === undefined) fs.appendFileSync(file, "\n// edited\n");
  else fs.writeFileSync(file, text);
  ed.touch("change", file);
  await settled(api);
}
/** An edit that changes the bundle too; a comment does not. */
const code = (file) => {
  const js = fs.readFileSync(file, "utf8");
  a.ok(js.includes('manifest: "json" }'));
  return js.replace('manifest: "json" }', 'manifest: "json" }, edited: true');
};
const all = (ed) =>
  JSON.stringify([ed.rows(), ed.rows("fdm0")].flat()).toLowerCase();

test("status: a cancelled partial upload stays incomplete after the edit is undone", async () => {
  const { ed, root, st, api } = await setup();
  await verified(ed, root);
  const file = component(root),
    original = fs.readFileSync(file);
  await edit(ed, api, file, code(file));
  ed.cancel.after = 2;
  ed.answers.push("Simulation", "Continue");
  await ed.run("fdm.incremental", { label: "", root });
  ed.cancel.after = undefined;
  const text = "Deployment incomplete · 1 of 2 files uploaded" + AT;
  a.equal(app(ed).description, text);
  a.equal(ed.rows()[0].description, text, "both views say the same");
  await edit(ed, api, file, original);
  a.equal(app(ed).description, text);
  a.equal(app(ed).icon, "circle-slash");
  const [first, second] = ed.rows();
  a.equal(first.label, "Continue Deployment");
  a.equal(first.description, text);
  a.equal(first.args[0].journal, st.get("history")[0].id);
  a.equal(second.label, "Preview Deployment");
  a.equal(second.command, "fdm.preview");
  a.doesNotMatch(all(ed), /no local changes|up to date/);
});

test("status: a target switch dismissed at the mode question keeps the previous target", async () => {
  const { ed, root, st } = await setup();
  await st.update("catalog", [
    ...st.get("catalog"),
    { label: "ZB", description: "ZB", pkg: "$TMP" },
  ]);
  await verified(ed, root);
  ed.answers.push(0, "Simulation", 0, "$TMP", "ZB", undefined);
  await ed.run("fdm.deploy");
  a.equal(ed.answers.length, 0);
  a.equal(app(ed).description, "up to date" + AT);
  a.equal(st.get("sel" + root).bsp, BSP);
  a.doesNotMatch(all(ed), /\bzb\b/);
  // The row button follows the target shown.
  fs.appendFileSync(component(root), "\n// edited\n");
  ed.answers.push("Simulation", undefined);
  await ed.run("fdm.incremental", { label: "", root });
  a.match(ed.messages.at(-1).detail, /ZREVIEW on simulation/);
});

test("status: a target switch dismissed at the confirmation shows the new target's own plan", async () => {
  const { ed, root, st } = await setup();
  await st.update("catalog", [
    ...st.get("catalog"),
    { label: "ZB", description: "ZB", pkg: "$TMP" },
  ]);
  await verified(ed, root);
  ed.answers.push(0, "Simulation", 0, "$TMP", "ZB", "Full", undefined);
  await ed.run("fdm.deploy");
  a.equal(ed.answers.length, 0);
  a.match(app(ed).description, /^\d+ files? to deploy · ZB on simulation$/);
  a.equal(st.get("sel" + root).bsp, "ZB");
});

test("status: after a reload an incomplete deployment stays and nothing is green", async (t) => {
  const reload = async (root, st, ed) => {
    const again = editor(path.dirname(root), ed.ctx.globalState);
    again.ctx.workspaceState = new Memento(st.data);
    again.ctx.extensionMode = again.vscode.ExtensionMode.Test;
    const { api } = load(again);
    await api.refresh;
    return { again, api };
  };
  await t.test("cancelled", async () => {
    const { ed, root, st } = await setup();
    await cancelFull(ed, root);
    const { again, api } = await reload(root, st, ed);
    const text = "Deployment incomplete · 1 of 3 files uploaded" + AT;
    a.equal(app(again).description, text);
    again.touch("change", component(root));
    await settled(api);
    a.equal(again.rows()[0].label, "Continue Deployment");
    a.equal(again.rows()[0].description, text);
    a.equal(again.rows()[0].args[0].journal, st.get("history")[0].id);
    a.doesNotMatch(all(again), /no local changes|up to date/);
  });
  await t.test("verified", async () => {
    const { ed, root, st } = await setup();
    await verified(ed, root);
    const { again } = await reload(root, st, ed);
    a.equal(app(again).icon, "package");
    a.equal(app(again).description, "click to preview" + AT);
  });
});

test("status: an edit in one application while another's preview is on screen updates its row", async () => {
  const { ed, ws, root, st } = await empty([BSP, "ZB"], true);
  const second = path.join(ws, "second");
  const i = ed.rows("fdm0").findIndex((r) => r.root === second);
  const { edits } = ed;
  a.ok(i >= 0 && edits);
  for (const [r, bsp] of [
    [root, BSP],
    [second, "ZB"],
  ]) {
    ed.answers.push("Simulation", 0, "$TMP", bsp, "Continue");
    await ed.run("fdm.full", { label: "", root: r });
    a.equal(st.get("history")[0].result, "Verified");
  }
  ed.answers.push("Simulation");
  await ed.run("fdm.preview", { label: "", root });
  const before = JSON.stringify(ed.rows());
  await edit(ed, { edits }, component(second));
  a.equal(
    app(ed, i).description,
    "1 local file changed · not checked with SAP · ZB on simulation",
  );
  a.equal(JSON.stringify(ed.rows()), before, "the preview stays");
});

test("status: Use SAP Version as Baseline resolves a cancelled deployment", async () => {
  const { ed, root, st } = await setup();
  await cancelFull(ed, root);
  const old = ed.rows()[0];
  const { files, build } = await prepare(root, "webapp");
  a.ok(build !== undefined);
  const remote = {};
  for (const [n, b] of files) remote[n] = digest(b);
  await st.update(remoteKey, remote);
  ed.answers.push("Simulation", "Continue");
  await ed.run("fdm.reconcile", { label: "", root });
  a.equal(ed.answers.length, 0, JSON.stringify(ed.asked));
  a.ok(st.get("history")[0].settled);
  a.equal(app(ed).description, "up to date" + AT);
  a.match(ed.rows("fdm3")[0].description, /^Cancelled · resolved · /);
  a.ok(!ed.rows().some((r) => r.command === "fdm.retry"));
  ed.asked.length = 0;
  await ed.run(old.command, ...old.args);
  a.equal(
    lastText(ed),
    "This deployment was resolved with Use SAP Version as Baseline." + NOTHING,
  );
  a.deepEqual(titles(ed), []);
});

test(
  "status: an unreadable webapp needs a comparison",
  { skip: process.platform === "win32" },
  async () => {
    const { ed, root, api } = await setup();
    await verified(ed, root);
    const link = path.join(root, "webapp", "link.js");
    fs.symlinkSync(path.resolve("package.json"), link);
    ed.touch("create", link);
    await settled(api);
    a.equal(
      app(ed).description,
      "local files unreadable · preview to see why" + AT,
    );
    a.equal(ed.rows()[0].command, "fdm.preview");
    a.doesNotMatch(all(ed), /no local changes|up to date/);
  },
);

test("status: an edit then a preview shows the files to deploy; a deployment shows up to date", async () => {
  const { ed, root, api } = await setup();
  await verified(ed, root);
  const original = fs.readFileSync(component(root));
  await edit(ed, api, component(root), code(component(root)));
  a.equal(
    app(ed).description,
    "1 local file changed · not checked with SAP" + AT,
  );
  ed.answers.push("Simulation");
  await ed.run("fdm.preview", { label: "", root });
  a.equal(app(ed).description, "2 files to deploy" + AT);
  // Undone after the preview: its number no longer holds.
  await edit(ed, api, component(root), original);
  a.equal(
    app(ed).description,
    "local files changed · preview to compare with SAP" + AT,
  );
  await edit(ed, api, component(root), code(component(root)));
  a.equal(app(ed).description, "2 files to deploy" + AT, "as previewed again");
  ed.answers.push("Continue");
  await ed.run(deployRow(ed).command, ...deployRow(ed).args);
  a.equal(app(ed).description, "up to date" + AT);
});

test("status: a build-files edit after a verified deployment needs a comparison, also after undo", async () => {
  const { ed, root, api } = await setup();
  ed.answers.push(
    "Simulation",
    "Build files (output of ui5 build)",
    "$TMP",
    BSP,
    "Full",
    "Continue",
  );
  await ed.run("fdm.deploy", { label: "", root });
  a.equal(app(ed).description, "up to date" + AT);
  const original = fs.readFileSync(component(root)),
    text = "local files changed · preview to build and compare" + AT;
  await edit(ed, api, component(root));
  a.equal(app(ed).description, text);
  a.equal(ed.rows()[0].command, "fdm.preview");
  await edit(ed, api, component(root), original);
  a.equal(app(ed).description, text);
});

test("status: another unfinished target is named beside the current one", async () => {
  const { ed, root, st } = await empty(["ZA", "ZB"]);
  await cancelled(ed, "ZA");
  ed.answers.push(0, "Simulation", 0, "$TMP", "ZB", "Full", "Continue");
  await ed.run("fdm.deploy");
  a.equal(st.get("history")[0].result, "Verified");
  a.equal(
    app(ed).description,
    "up to date · ZB on simulation · 1 other deployment incomplete",
  );
  a.match(app(ed).tooltip, /\nAlso incomplete: ZA on simulation · Cancelled/);
  a.equal(app(ed).journal, st.get("history")[1].id);
  a.equal(app(ed).root, root);
});

// Spec 025: a retry overwrites only what the user confirmed.
const CHANGED = (n) =>
  n +
  (n === 1 ? " file" : " files") +
  " you confirmed to overwrite changed since that confirmation, on SAP or in your project. Nothing was uploaded. Review Changes to Deploy, then choose Full to overwrite " +
  (n === 1 ? "it." : "them.");
const warned = (ed, n) => ed.messages.some((m) => m.text === CHANGED(n));
const onSap = (st, o, k = remoteKey) => st.update(k, { ...st.get(k), ...o });
/**
 * No baseline and no preload on SAP; a Full confirmed to overwrite two files,
 * cancelled after one.
 */
async function overwriting() {
  const x = await setup();
  const { "Component-preload.js": _, ...rest } = x.st.get(remoteKey);
  await x.st.update(remoteKey, { ...rest, "manifest.json": "teammate-m" });
  await cancelFull(x.ed, x.root);
  const h = x.st.get("history")[0];
  a.equal(h.result, "Cancelled");
  a.deepEqual(h.completed, ["Component.js"]);
  x.ed.messages.length = x.ed.asked.length = 0;
  return {
    ...x,
    h,
    retry: () => x.ed.run("fdm.retry", { label: "", root: x.root }),
  };
}
const OVER = "Overwrite 1 file that changed on simulated SAP?";

test("a Continue Deployment without a baseline is blocked when SAP changed a confirmed file again", async () => {
  const { ed, st, h, retry } = await overwriting();
  a.equal(h.approved["manifest.json"].before, "teammate-m");
  await onSap(st, { "manifest.json": "teammate-m2" });
  await retry();
  a.deepEqual(ed.asked, []);
  a.equal(st.get(remoteKey)["manifest.json"], "teammate-m2");
  a.ok(warned(ed, 1));
});

test("a Continue Deployment without a baseline asks again to overwrite a confirmed file SAP still holds", async () => {
  const { ed, st, retry } = await overwriting();
  ed.answers.push("Continue");
  await retry();
  a.equal(ed.answers.length, 0);
  a.ok(ed.messages.some((m) => m.text === OVER));
  const h = st.get("history")[0];
  a.equal(h.result, "Verified");
  a.deepEqual(h.completed, ["manifest.json", "Component-preload.js"]);
});

test("a blocked Continue Deployment in Simulation creates no simulated request", async () => {
  const { ed, root, st } = await setup();
  await st.update("catalog", [
    { label: "ZTR", description: "Transport app", pkg: "ZFIORI" },
  ]);
  const k = "remote" + key({ system: "SIM", client: "000", bsp: "ZTR" });
  const { files } = await prepare(root, "webapp");
  const remote = {};
  for (const [n, b] of files) remote[n] = digest(b);
  await st.update(k, { ...remote, "manifest.json": "teammate-m" });
  ed.cancel.after = 2;
  ed.answers.push("Simulation", 0, "ZFIORI", "ZTR", "Full");
  ed.answers.push("Create simulated request", "Demo", "Continue", "Continue");
  await ed.run("fdm.deploy", { label: "", root });
  ed.cancel.after = undefined;
  a.equal(st.get("history")[0].result, "Cancelled");
  a.equal(st.get("requests").length, 1);
  await onSap(st, { "manifest.json": "teammate-m2" }, k);
  ed.messages.length = ed.asked.length = 0;
  await ed.run("fdm.retry", { label: "", root });
  a.deepEqual(ed.asked, []);
  a.equal(st.get("requests").length, 1);
  a.ok(warned(ed, 1));
});

test("an entry from 0.3.4 with only overwrites blocks Continue Deployment", async () => {
  const { ed, st, retry } = await overwriting();
  const [{ approved, ...e }, ...rest] = st.get("history");
  a.ok(approved);
  await st.update("history", [
    { ...e, overwrites: { "manifest.json": "teammate-m" } },
    ...rest,
  ]);
  await retry();
  a.deepEqual(ed.asked, []);
  a.equal(st.get(remoteKey)["manifest.json"], "teammate-m");
  a.ok(warned(ed, 1));
});

for (const [name, now, blocked] of [
  [
    "a second retry keeps the approvals of the run it continues",
    "teammate-3",
    true,
  ],
  [
    "a second retry asks again for a file restored to the approved value",
    "teammate-1",
    false,
  ],
])
  test(name, async () => {
    const { ed, st, retry } = await overwriting();
    ed.cancel.after = 2;
    ed.answers.push("Continue");
    await retry();
    ed.cancel.after = undefined;
    const [second, one] = st.get("history");
    a.deepEqual(second.completed, ["manifest.json"]);
    a.deepEqual(second.approved, one.approved);
    await onSap(st, { "Component.js": now });
    ed.messages.length = ed.asked.length = 0;
    if (!blocked) ed.answers.push("Continue");
    await retry();
    a.equal(ed.answers.length, 0);
    if (blocked) {
      a.deepEqual(ed.asked, []);
      a.ok(warned(ed, 1));
    } else {
      a.ok(ed.messages.some((m) => m.text === OVER));
      a.equal(st.get("history")[0].result, "Verified");
    }
  });

// Spec 027: the preview's build is reused only when its inputs are known.
const { STAMP_TASK, STAMP_YAML } = require("./stamp.cjs");
/** test/dist-app with build files, changed by `change`, SAP one file behind. */
async function distWorkspace(change) {
  const ws = fs.mkdtempSync(path.join(os.tmpdir(), "fdm-dist-"));
  const root = path.join(ws, "dist-app");
  fs.cpSync(path.resolve("test/dist-app"), root, { recursive: true });
  fs.symlinkSync(
    path.resolve("node_modules"),
    path.join(root, "node_modules"),
    process.platform === "win32" ? "junction" : "dir",
  );
  fs.writeFileSync(path.join(root, "fdm.config.json"), '{"source":"dist"}');
  change(root);
  const ed = editor(ws),
    st = ed.ctx.workspaceState,
    remote = {};
  for (const [n, b] of (await prepare(root, "dist")).files)
    remote[n] = digest(b);
  await st.update("catalog", [
    { label: BSP, description: "Dist app", pkg: "$TMP" },
  ]);
  await st.update(remoteKey, { ...remote, "Component.js": "teammate-1" });
  ed.ctx.extensionMode = ed.vscode.ExtensionMode.Test;
  const { api } = load(ed);
  await api.refresh;
  return { ed, root, st, api };
}
async function distPreview(ed, root) {
  ed.answers.push("Simulation", "$TMP", BSP);
  await ed.run("fdm.preview", { label: "", root });
  a.equal(ed.answers.length, 0, "every scripted answer was asked");
  const row = deployRow(ed);
  a.ok(row, "the tree offers Deploy");
  return row;
}
const uiYaml = "\nresources:\n  configuration:\n    paths:\n      webapp: ui\n";
const copyUi = (root) =>
  fs.cpSync(path.join(root, "webapp"), path.join(root, "ui"), {
    recursive: true,
  });
const useUi = (root) => {
  copyUi(root);
  fs.appendFileSync(path.join(root, "ui5.yaml"), uiYaml);
};
const useStamp = (root) => {
  fs.mkdirSync(path.join(root, "lib"));
  fs.writeFileSync(path.join(root, "lib/stamp.js"), STAMP_TASK);
  fs.writeFileSync(path.join(root, "stamp.txt"), "one\n");
  fs.writeFileSync(path.join(root, "ui5.yaml"), STAMP_YAML);
};
const useExtends = (root) => {
  fs.writeFileSync(
    path.join(root, "tsconfig.json"),
    '{"extends":"./tsconfig.base.json"}',
  );
  fs.writeFileSync(
    path.join(root, "tsconfig.base.json"),
    '{"compilerOptions":{"target":"ES2022"}}',
  );
};
/** Clicks the preview's Deploy row; how many builds that took. */
async function clickDeploy(ed, row, answers = 0) {
  const count = () => ed.progress.filter((x) => /^Building /.test(x)).length;
  const before = count();
  ed.messages.length = 0;
  ed.answers.push(...Array(answers).fill("Continue"));
  await ed.run(row.command, ...row.args);
  return count() - before;
}
const stale = (ed) => ed.messages.some((m) => m.text === STALE);
const loaded = () =>
  Object.keys(require.cache).filter((f) =>
    /[\\/]node_modules[\\/]|js-yaml|@ui5/.test(f),
  );

test("build files from ui/: an edit after the preview builds again and is refused", async () => {
  const { ed, root, st } = await distWorkspace(useUi);
  const row = await distPreview(ed, root);
  const before = st.get(remoteKey);
  fs.appendFileSync(path.join(root, "ui/i18n/i18n.properties"), "\nx=1\n");
  a.equal(await clickDeploy(ed, row), 1);
  a.ok(stale(ed));
  a.equal(st.get("history", []).length, 0);
  a.deepEqual(st.get(remoteKey), before);
  a.equal(st.get(key({ ...target }, root)), undefined, "no baseline");
  // The preview is void: refused again without a build.
  a.equal(await clickDeploy(ed, row), 0);
  a.ok(stale(ed));
  a.equal(st.get("history", []).length, 0);
});

test("build files from ui/: without an edit the preview's build is deployed", async () => {
  const { ed, root, st } = await distWorkspace(useUi);
  a.equal(await clickDeploy(ed, await distPreview(ed, root), 1), 0);
  a.equal(st.get("history")[0].result, "Verified");
});

for (const [what, use, reason, edit] of [
  [
    "a custom task",
    useStamp,
    "ui5.yaml has custom build tasks",
    (root) => fs.writeFileSync(path.join(root, "stamp.txt"), "two\n"),
  ],
  [
    "an extended tsconfig",
    useExtends,
    "tsconfig.json extends another configuration",
    (root) =>
      fs.writeFileSync(
        path.join(root, "tsconfig.base.json"),
        '{"compilerOptions":{"target":"ES2020","strict":true}}',
      ),
  ],
]) {
  test("build files with " + what + ": Deploy builds again", async () => {
    const before = loaded();
    const { ed, root, st } = await distWorkspace(use);
    a.equal(await clickDeploy(ed, await distPreview(ed, root), 1), 1);
    a.equal(st.get("history")[0].result, "Verified");
    const line =
      "Deploy from this preview builds the application again: " + reason + ".";
    a.ok(ed.log.some((x) => x.includes(line)));
    a.deepEqual(loaded(), before, "no project module in this process");
  });
  test(
    "build files with " + what + ": its changed input is refused",
    async () => {
      const { ed, root, st } = await distWorkspace(use);
      const row = await distPreview(ed, root);
      const remote = st.get(remoteKey);
      edit(root);
      a.equal(await clickDeploy(ed, row), 1);
      a.ok(stale(ed));
      a.equal(st.get("history", []).length, 0);
      a.deepEqual(st.get(remoteKey), remote);
    },
  );
}

test("a stored bundle that is not reusable is never taken", () => {
  const { keptBuild } = require("../out/deployment");
  const c = (bundle) => ({ built: new Map([["c", { id: "r", bundle }]]) });
  a.equal(keptBuild(c({ rebuild: "x" }), "c"), undefined);
  a.equal(keptBuild(c({}), "c").id, "r");
  a.equal(keptBuild({}, "c"), undefined);
});

test("build files from ui/: an edit there updates Changes to Deploy", async () => {
  for (const [use, seen] of [
    [useUi, true],
    [copyUi, false],
  ]) {
    const { ed, root, api } = await distWorkspace(use);
    await distPreview(ed, root);
    const label = ed.rows()[0].label;
    const file = path.join(root, "ui/i18n/i18n.properties");
    fs.appendFileSync(file, "\nx=1\n");
    ed.touch("change", file);
    await settled(api);
    const now = ed.rows()[0].label;
    if (seen) a.match(now, /^Local files changed/);
    else a.equal(now, label);
  }
});

test("the source folder named by ui5.yaml is watched and follows ui5.yaml", async () => {
  const { ed, root } = await distWorkspace(useUi);
  const live = () =>
    ed.watchers.filter(
      (w) =>
        !w.disposed &&
        w.pattern.pattern === "**/*" &&
        w.pattern.baseUri.fsPath === path.join(root, "ui"),
    );
  const pause = (ms) => new Promise((r) => setTimeout(r, ms));
  const poll = async (ok) => {
    for (let i = 0; i < 100 && !ok(); i++) await pause(20);
    a.ok(ok());
  };
  await poll(() => live().length === 1);
  const [w] = live(),
    n = ed.watchers.length;
  for (const d of ["node_modules/x", ".git"])
    ed.touch("change", path.join(root, d, "ui5.yaml"));
  await pause(300);
  a.equal(ed.watchers.length, n);
  a.equal(live()[0], w);
  const yaml = path.join(root, "ui5.yaml");
  fs.copyFileSync("test/dist-app/ui5.yaml", yaml);
  ed.touch("change", yaml);
  await poll(() => !live().length);
});

// Spec 031: the size SAP would hold is checked before a request is chosen.
test("a simulated BSP that would be too large after the deployment stops before a request or a write", async () => {
  const { ed, root, st } = await setup();
  const big = key({ system: "SIM", client: "000", bsp: "ZBIG" });
  await st.update("catalog", [
    { label: "ZBIG", description: "Big app", pkg: "ZFIORI" },
  ]);
  const remote = { "kept/big.bin": "b".repeat(64) };
  for (const [n, b] of (await prepare(root, "webapp")).files)
    remote[n] = digest(b);
  await st.update("remote" + big, remote);
  await st.update("sizes" + big, { "kept/big.bin": 520 * 1048576 });
  ed.answers.push("Simulation", 0, "ZFIORI", "ZBIG");
  await ed.run("fdm.full", { label: "", root });
  a.equal(ed.answers.length, 0, "every scripted answer was asked");
  a.ok(!ed.asked.some((q) => /transport|simulated deployment/i.test(q.title)));
  a.deepEqual(st.get("requests", []), []);
  a.deepEqual(st.get("history", []), []);
  a.deepEqual(st.get("remote" + big), remote);
  a.equal(ed.rows()[0].label, "Cannot deploy");
  a.ok(
    ed.messages.some((m) =>
      /^Cannot deploy: freestyle \(application larger than FioriOps can read: 520\.0 MiB on SAP after this deployment/.test(
        m.text,
      ),
    ),
    JSON.stringify(ed.messages),
  );
});

test("a simulated deployment records the stored size of each upload", async () => {
  const { storedSize } = require("../out/core");
  const { ed, root, st } = await setup();
  await verified(ed, root);
  const js = fs.readFileSync(component(root));
  a.equal(
    st.get("sizes" + key(target))["Component.js"],
    storedSize("Component.js", js),
  );
});

test("a teammate's image does not block a deployment, is not touched and stays listed", async () => {
  const { ed, root, st } = await setup();
  const logo = path.join(root, "webapp", "img", "logo.png");
  fs.mkdirSync(path.dirname(logo), { recursive: true });
  fs.writeFileSync(logo, Buffer.from([0x89, 0x50, 0x4e, 0x47, 1, 2, 3]));
  ed.answers.push(0, "Simulation", 0, "$TMP", BSP, "Full", "Continue");
  await ed.run("fdm.deploy");
  a.equal(st.get("history")[0].result, "Verified");
  await st.update(remoteKey, {
    ...st.get(remoteKey),
    "img/logo.png": "teammate",
  });
  const again = async () => {
    ed.answers.push("Simulation");
    await ed.run("fdm.preview", { label: "", root });
  };
  // Alone it is nothing to deploy, and not "up to date" either.
  await again();
  a.match(ed.rows()[0].label, /1 file changed on SAP/);
  fs.appendFileSync(path.join(root, "webapp", "Component.js"), "\n// mine\n");
  await again();
  const row = deployRow(ed);
  ed.answers.push("Continue");
  await ed.run(row.command, ...row.args);
  const h = st.get("history")[0];
  a.equal(h.result, "Verified");
  a.deepEqual(h.completed, ["Component.js"]);
  a.equal(st.get(remoteKey)["img/logo.png"], "teammate");
  await again();
  const remote = ed.rows().find((r) => /^Remote changes/.test(r.label));
  a.equal(remote.children[0].label, "img/logo.png");
});

// Spec 038: a row acts only for the comparison it was made from.
const STALE_ROW = /^This row belongs to an earlier comparison/;
const SAP_JS = { "Component.js": "// SAP\n" };
/** Runs every row command with `row`: all refused, nothing read or written. */
async function refusedRow(c, row) {
  const file = path.join(c.root, "webapp", "Component.js");
  const before = fs.readFileSync(file, "utf8");
  const base = c.st.get(key(target, c.root));
  for (const id of ["diff", "open", "pullFile", "keepLocal"]) {
    c.ed.messages.length = c.ed.progress.length = c.ed.executed.length = 0;
    await c.ed.run("fdm." + id, row);
    a.ok(STALE_ROW.test(c.ed.messages[0]?.text), id);
    a.equal(c.ed.progress.length, 0, id + " reads nothing");
    a.ok(!c.ed.executed.some((x) => /^vscode\./.test(x.name)), id);
  }
  a.equal(fs.readFileSync(file, "utf8"), before);
  a.deepEqual(c.st.get(key(target, c.root)), base);
}
test("a row of an earlier preview cannot compare, open, pull or keep, also not for the same folder", async (t) => {
  await t.test("another BSP", async () => {
    const c = await conflicts(SAP_JS);
    const row = c.row("Component.js");
    await c.st.update("catalog", [
      ...c.st.get("catalog"),
      { label: "ZOTHER", description: "Other", pkg: "$TMP" },
    ]);
    await c.st.update("remote" + key({ ...target, bsp: "ZOTHER" }), {
      "Component.js": "x",
    });
    c.ed.answers.push(0, "Simulation", 0, "$TMP", "ZOTHER", "Preview");
    await c.ed.run("fdm.deploy");
    a.equal(c.ed.answers.length, 0);
    a.match(c.ed.treeViews.fdm2.description, /ZOTHER/);
    await refusedRow(c, row);
  });
  await t.test("the same target, compared again", async () => {
    const c = await conflicts(SAP_JS);
    const row = c.row("Component.js");
    c.ed.answers.push("Simulation");
    await c.ed.run("fdm.preview", { label: "", root: c.root });
    await refusedRow(c, row);
  });
  await t.test("fdm.config.json changed", async () => {
    const c = await conflicts(SAP_JS);
    const row = c.row("Component.js");
    const f = path.join(c.root, "fdm.config.json");
    fs.writeFileSync(f, '{"bsp":"ZOTHER"}');
    await c.ed.touch(f);
    a.equal(c.ed.rows()[0].label, "Comparison out of date");
    a.match(c.ed.rows()[0].description, /^project settings changed/);
    a.equal(c.ed.treeViews.fdm2.description, undefined);
    await refusedRow(c, row);
  });
  await t.test("the folder left the workspace", async () => {
    const c = await conflicts(SAP_JS);
    const row = c.row("Component.js");
    c.ed.vscode.workspace.workspaceFolders.length = 0;
    c.ed.foldersChanged();
    a.deepEqual(c.ed.rows(), []);
    await refusedRow(c, row);
  });
});
test("the view names target and time; an edit and a failed comparison are said there", async () => {
  const c = await conflicts(SAP_JS);
  const view = c.ed.treeViews.fdm2;
  a.equal(view.canSelectMany, true);
  a.equal(view.description, "Simulation · ZREVIEW · $TMP · source files");
  a.match(view.message, /^Compared with SAP at \d{1,2}:\d{2}[^·]*$/);
  const f = path.join(c.root, "webapp", "manifest.json");
  const was = fs.readFileSync(f);
  fs.appendFileSync(f, "\n");
  await c.ed.touch(f);
  a.match(view.message, / · local edits since$/);
  fs.writeFileSync(f, was);
  await c.ed.touch(f);
  a.doesNotMatch(view.message, /local edits/);
  // The row is a current one and the provider gives it an accessible label.
  const group = c.ed.rows().find((r) => /^Remote changes/.test(r.label));
  a.equal(
    c.ed.trees.fdm2.getTreeItem(group.children[0]).accessibilityInformation
      .label,
    "Component.js, Remote changes, changed on SAP, not here",
  );
  // Refresh asks for no application.
  c.ed.answers.push("Simulation");
  c.ed.asked.length = 0;
  await c.ed.run("fdm.refreshChanges");
  a.deepEqual(
    c.ed.asked.map((q) => q.title).filter((x) => /application/i.test(x)),
    [],
  );
  a.equal(c.ed.answers.length, 0);
  // Unbuildable now: the rows stay, the heading says so.
  fs.rmSync(path.join(c.root, "webapp", "Component.js"));
  c.ed.answers.push("Simulation");
  await c.ed.run("fdm.refreshChanges");
  a.equal(view.message, "Last comparison failed · preview again");
});
test("pull of selected rows: one confirmation, all files; a stale row among them refuses all", async () => {
  const sap = {
    "Component.js": "// SAP\n",
    "manifest.json": '{"sap.app":{"id":"demo.app","title":"SAP"}}\n',
    "extra.txt": "extra\n",
  };
  const c = await conflicts(sap, { "extra.txt": "old\n" });
  const rows = Object.keys(sap).map((n) =>
    c.ed
      .rows()
      .flatMap((r) => r.children ?? [])
      .find((r) => r.label === n),
  );
  await c.ed.run("fdm.pullFile", rows[0], [
    rows[0],
    { ...rows[1], preview: "old" },
  ]);
  a.ok(c.ed.messages.some((m) => STALE_ROW.test(m.text)));
  c.ed.answers.push("Continue");
  await c.ed.run("fdm.pullFile", rows[0], rows);
  a.equal(c.ed.answers.length, 0, "one question");
  for (const [n, text] of Object.entries(sap))
    a.equal(fs.readFileSync(path.join(c.root, "webapp", n), "utf8"), text);
});
test("pull of selected rows: a file saved during the confirmation stops there", async () => {
  const c = await conflicts(
    { "a.txt": "sap a\n", "b.txt": "sap b\n", "c.txt": "sap c\n" },
    { "a.txt": "a\n", "b.txt": "b\n", "c.txt": "c\n" },
  );
  const rows = ["a.txt", "b.txt", "c.txt"].map(c.row);
  const at = (n) => path.join(c.root, "webapp", n);
  c.ed.answers.push(() => (fs.writeFileSync(at("b.txt"), "new\n"), "Continue"));
  await c.ed.run("fdm.pullFile", rows[0], rows);
  a.deepEqual(
    ["a.txt", "b.txt", "c.txt"].map((n) => fs.readFileSync(at(n), "utf8")),
    ["sap a\n", "new\n", "c\n"],
  );
  const { index } = c.st.get(key(target, c.root));
  a.equal(index["a.txt"], digest(Buffer.from("sap a\n")));
  a.equal(index["c.txt"], digest(Buffer.from("c\n")));
});
test("pull of more than 20 selected rows is refused; nothing is written", async () => {
  const names = Array.from({ length: 21 }, (_, i) => "f" + i + ".txt");
  const all = (text) => Object.fromEntries(names.map((n) => [n, text]));
  const c = await conflicts(all("sap\n"), all("here\n"));
  const rows = names.map(c.row);
  await c.ed.run("fdm.pullFile", rows[0], rows);
  a.ok(c.ed.messages.some((m) => /^Too many files to pull/.test(m.text)));
  for (const n of names)
    a.equal(fs.readFileSync(path.join(c.root, "webapp", n), "utf8"), "here\n");
});

test("the preload alone is replaced in Simulation without choosing the system again", async () => {
  const { ed, root, st } = await setup();
  await st.update("catalog", [
    { label: "ZALONE", description: "Demo", pkg: "$TMP" },
  ]);
  const k = "remote" + key({ system: "SIM", client: "000", bsp: "ZALONE" });
  ed.answers.push("Simulation", 0, "$TMP", "ZALONE", "Full", "Continue");
  await ed.run("fdm.deploy", { label: "", root });
  a.equal(st.get("history")[0].result, "Verified");
  const index = { ...st.get(k) };
  await onSap(st, { "Component-preload.js": "teammate" }, k);
  ed.answers.push("Simulation");
  await ed.run("fdm.preview", { label: "", root });
  const row = ed
    .rows()
    .flatMap((r) => r.children ?? [])
    .find((r) => r.context === "file preload");
  ed.messages.length = ed.asked.length = 0;
  ed.answers.push("Continue");
  await ed.run("fdm.replacePreload", row);
  a.equal(ed.asked.length, 1);
  a.match(ed.asked[0].title, /Replace Component-preload\.js on simulated SAP/);
  a.deepEqual(st.get("history")[0].planned, ["Component-preload.js"]);
  a.deepEqual(st.get(k), index);
});
