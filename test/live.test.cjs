// The registered commands against a loopback HTTPS SAP (test/fake-sap.cjs):
// the live paths of run(), through the real session, filestore and CTS code.
// Each scenario's trace (questions, messages, log, tree, SAP requests) must
// equal its file in test/traces; UPDATE_TRACES=1 writes them instead.
const test = require("node:test"),
  a = require("node:assert/strict"),
  fs = require("node:fs"),
  os = require("node:os"),
  path = require("node:path");
const { editor, load, Memento } = require("./vscode-fake.cjs");
const { serve } = require("./fake-sap.cjs");
const { trace, golden } = require("./trace.cjs");

function workspace() {
  const ws = fs.mkdtempSync(path.join(os.tmpdir(), "fdm-live-"));
  const root = path.join(ws, "freestyle");
  fs.cpSync(path.resolve("test/freestyle"), root, { recursive: true });
  fs.symlinkSync(
    path.resolve("node_modules"),
    path.join(root, "node_modules"),
    process.platform === "win32" ? "junction" : "dir",
  );
  return { ws, root };
}

async function setup(t, pkg = "$TMP", { timeout = 5000, ...opts } = {}) {
  const { ws, root } = workspace();
  t.after(() => fs.rmSync(ws, { recursive: true, force: true }));
  const srv = await serve(t, undefined, { password: "secret", ...opts });
  srv.profile.timeout = timeout;
  srv.sap.pkg = pkg;
  const ed = editor(ws);
  await ed.ctx.globalState.update("connections", [srv.profile]);
  await ed.ctx.globalState.update("active", srv.profile.id);
  await ed.ctx.secrets.store(srv.profile.id, "secret");
  ed.ctx.extensionMode = ed.vscode.ExtensionMode.Test; // for api.edits
  const { api } = load(ed);
  await api.refresh;
  ed.edits = api.edits;
  return { ed, root, ...srv };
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
const history = (ed) => ed.ctx.workspaceState.get("history", []);

test("live $TMP: Full creates ZAPP, then an edit deploys one file", async (t) => {
  const { ed, root, sap, seen, created, profile } = await setup(t);
  // System, source, BSP name, package, description; no request for $TMP.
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
  a.equal(ed.answers.length, 0, "every scripted answer was asked");
  a.equal(history(ed)[0].result, "Verified");
  a.ok(sap.files.has("Component.js"));
  a.deepEqual(created, []);
  a.ok(sap.params.every((p) => p.corrNr === null));
  golden("live-tmp-full", trace(ed, root, seen, profile));

  fs.appendFileSync(path.join(root, "webapp", "Component.js"), "\n// edit\n");
  ed.asked.length = ed.messages.length = ed.log.length = seen.length = 0;
  sap.log.length = 0;
  ed.answers.push("Continue");
  // The row button: the remembered target, Incremental.
  await ed.run("fdm.deploy", { label: "", root });
  a.equal(ed.answers.length, 0, "every scripted answer was asked");
  a.equal(history(ed)[0].result, "Verified");
  a.deepEqual(
    sap.log.filter((x) => x.startsWith("PUT")),
    ["PUT Component.js"],
    "a comment does not change the bundle",
  );
  golden("live-tmp-incremental", trace(ed, root, seen, profile));

  // A change that reaches the bundle: the preload goes up too, last.
  editCode(root);
  sap.log.length = 0;
  ed.answers.push("Continue");
  await ed.run("fdm.deploy", { label: "", root });
  a.equal(history(ed)[0].result, "Verified");
  a.deepEqual(
    sap.log.filter((x) => x.startsWith("PUT")),
    ["PUT Component.js", "PUT Component-preload.js"],
  );
});

test("after a Simulation preview, the row Deploy asks for the system and deploys to SAP only what changed", async (t) => {
  const { ed, root, sap } = await setup(t);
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
  a.equal(history(ed)[0].result, "Verified");
  // A practice run: the simulated ZAPP is empty, so every file is new there.
  ed.answers.push(0, "Simulation", 0, "$TMP", "New BSP", "ZAPP", "Sim app");
  // Deploy…: every choice is asked.
  ed.answers.push("Preview");
  await ed.run("fdm.deploy");
  a.equal(
    ed.answers.length,
    0,
    JSON.stringify([ed.asked, ed.messages.map((m) => m.text)]),
  );
  const rows = ed.rows();
  a.match(rows[0].label, /^Deploy \d+ files to Simulation$/);
  a.match(rows[0].description, /^nothing is sent to SAP · /);
  a.equal(rows[1].label, "Preview on SAP");
  // The application row's Deploy: the system is asked again, Simulation is
  // only marked as the last one, and SAP gets only the edited file.
  editCode(root);
  sap.log.length = 0;
  ed.asked.length = 0;
  ed.answers.push(
    "DEV 100",
    0,
    "Existing BSP application",
    "ZAPP",
    "Incremental",
    "Continue",
  );
  await ed.run("fdm.deploy", { label: "", root });
  a.equal(ed.answers.length, 0, JSON.stringify(ed.asked));
  a.ok(
    ed.asked.some((q) => q.title === "Deploy to which system?"),
    "the system is asked again",
  );
  a.equal(history(ed)[0].result, "Verified");
  a.notEqual(history(ed)[0].target.system, "SIM", "deployed to SAP");
  a.deepEqual(
    sap.log.filter((x) => x.startsWith("PUT") || x.startsWith("POST")),
    ["PUT Component.js", "PUT Component-preload.js"],
  );
});

test("live transport: Preview creates nothing; Full creates a request after the plan and records every file in it", async (t) => {
  const { ed, root, sap, seen, created, profile } = await setup(t, "ZDEMO");
  ed.answers.push(
    "DEV 100",
    0,
    "New BSP application",
    "ZAPP",
    "$(edit) Enter package name…",
    "ZDEMO",
    "Test app",
  );
  await ed.run("fdm.preview", { label: "", root });
  a.equal(ed.answers.length, 0, "every scripted answer was asked");
  a.deepEqual(created, []);
  a.ok(
    seen.every((x) => x.startsWith("GET ") || x.endsWith("/transportchecks")),
    "a preview only reads",
  );
  golden("live-transport-preview", trace(ed, root, seen, profile));

  ed.asked.length = ed.messages.length = ed.log.length = seen.length = 0;
  ed.answers.push(
    "$(add) Create new transport request…",
    "ZAPP: test",
    "Continue",
    "Continue",
  );
  await ed.run("fdm.full", { label: "", root });
  a.equal(ed.answers.length, 0, "every scripted answer was asked");
  a.deepEqual(created, ["D01K900100"]);
  a.equal(history(ed)[0].result, "Verified");
  a.equal(history(ed)[0].target.request, "D01K900100");
  a.ok(sap.params.length > 0);
  a.ok(sap.params.every((p) => p.corrNr === "D01K900100"));
  // The request comes after the plan's read of ZAPP and before any write.
  const req = seen.indexOf("POST /sap/bc/adt/cts/transports");
  a.ok(
    req >
      seen.indexOf("GET /sap/bc/adt/filestore/ui5-bsp/objects/ZAPP/content"),
  );
  a.ok(
    req <
      seen.findIndex((x) => /^(POST|PUT) \/sap\/bc\/adt\/filestore\//.test(x)),
  );
  golden("live-transport-full", trace(ed, root, seen, profile));
});

test("live transport: a request created and then not used is reported", async (t) => {
  const { ed, root, sap, seen, created, profile } = await setup(t, "ZDEMO");
  ed.answers.push(
    "DEV 100",
    0,
    "New BSP application",
    "ZAPP",
    "$(edit) Enter package name…",
    "ZDEMO",
    "Test app",
    "$(add) Create new transport request…",
    "ZAPP: test",
    "Continue",
    undefined, // the deployment is not confirmed
  );
  await ed.run("fdm.full", { label: "", root });
  a.equal(ed.answers.length, 0, "every scripted answer was asked");
  a.deepEqual(created, ["D01K900100"]);
  a.equal(sap.files.size, 0);
  a.ok(
    ed.messages.some(
      (m) =>
        m.text ===
        "Transport request D01K900100 was created for this deployment, but no file was uploaded into it.",
    ),
  );
  golden("live-transport-unused", trace(ed, root, seen, profile));
});

test("a notification of the deploy flow reaches the user as one plain line", async (t) => {
  const { ed, root, profile } = await setup(t);
  const { hash } = require("../out/build");
  // An import's record for this folder from another client: the flow names
  // that client in a notification, through the editor's adapter.
  await ed.ctx.globalState.update(
    "handoff" + hash(fs.realpathSync.native(root)),
    {
      system: profile.url,
      client: "[see](https://example.invalid/x)",
      bsp: "ZOTHER",
      index: {},
      ts: Date.now(),
    },
  );
  ed.answers.push(
    "DEV 100",
    0,
    "New BSP application",
    "ZAPP",
    "$TMP",
    "Test app",
  );
  await ed.run("fdm.preview", { label: "", root });
  a.equal(ed.answers.length, 0, "every scripted answer was asked");
  const m = ed.messages.find((x) => / was imported from ZOTHER/.test(x.text));
  a.ok(m, JSON.stringify(ed.messages.map((x) => x.text)));
  a.match(m.text, /client see\(https: \/\/example\.invalid\/x\)/);
  a.doesNotMatch(m.text, /[[\]]|:\/\//);
});

test("live transport: a lock taken after the request was chosen stops the run before the confirmation", async (t) => {
  const { ed, root, sap, seen, created } = await setup(t, "ZDEMO");
  ed.answers.push(
    "DEV 100",
    0,
    "New BSP application",
    "ZAPP",
    "$(edit) Enter package name…",
    "ZDEMO",
    "Test app",
    "$(add) Create new transport request…",
    "ZAPP: test",
    "Continue",
    "Continue",
  );
  await ed.run("fdm.full", { label: "", root });
  a.equal(history(ed)[0].result, "Verified");
  a.deepEqual(created, ["D01K900100"]);
  // A colleague's request takes ZAPP after this run chose D01K900100: the
  // second transport check of the run (the writer's) is the first to see it.
  let checks = 0;
  const check = sap.transportCheck.bind(sap);
  sap.transportCheck = async (body) => {
    if (++checks === 2) sap.lockedIn = "D01K900002";
    return check(body);
  };
  fs.appendFileSync(path.join(root, "webapp", "Component.js"), "\n// edit\n");
  ed.asked.length = ed.messages.length = ed.log.length = seen.length = 0;
  await ed.run("fdm.full", { label: "", root });
  a.equal(checks, 2, "planning's check answers the request choice");
  a.ok(
    ed.messages.some(
      (m) =>
        m.text ===
        "BSP ZAPP is locked in transport request D01K900002. Use that request.",
    ),
    JSON.stringify(ed.messages.map((m) => m.text)),
  );
  a.ok(!ed.asked.some((q) => q.kind === "modal"), "no confirmation");
  a.ok(
    seen.every((x) => x.startsWith("GET ") || x.endsWith("/transportchecks")),
    "nothing written or created",
  );
  a.equal(history(ed).length, 1);
});

/** Full to ZAPP in $TMP, so that a baseline exists. */
async function first(ed, root) {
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
  a.equal(history(ed)[0].result, "Verified");
  ed.messages.length = ed.log.length = 0;
}
const webapp = (root, ...f) => path.join(root, "webapp", ...f);
const puts = (sap) => sap.log.filter((x) => x.startsWith("PUT"));

test("live: a text file with mixed line ends is uploaded, the local file is kept", async (t) => {
  const { ed, root, sap } = await setup(t);
  const f = webapp(root, "Component.js");
  const mixed =
    fs.readFileSync(f, "utf8").replace(/\r?\n/g, "\r\n") + "// lf\n";
  fs.writeFileSync(f, mixed);
  await first(ed, root); // create
  fs.writeFileSync(f, mixed + "// again\n");
  ed.answers.push("Continue");
  await ed.run("fdm.deploy", { label: "", root }); // update
  a.equal(history(ed)[0].result, "Verified");
  a.match(sap.files.get("Component.js").bytes.toString(), /\/\/ again\r\n$/);
  a.equal(fs.readFileSync(f, "utf8"), mixed + "// again\n");
});

test("live: an interrupted upload names the file and SAP's reason in the message", async (t) => {
  const { ed, root, sap } = await setup(t);
  await first(ed, root);
  fs.appendFileSync(webapp(root, "Component.js"), "\n// edit\n");
  const write = sap.write;
  sap.write = async () => ({
    status: 500,
    headers: {},
    body: Buffer.from("<message>Not today</message>"),
  });
  ed.answers.push("Continue");
  await ed.run("fdm.deploy", { label: "", root });
  sap.write = write;
  a.equal(history(ed)[0].result, "Interrupted");
  const m = ed.messages.find((m) => m.level === "error").text;
  a.match(m, /^Upload interrupted\. The run stopped at Component\.js\./);
  a.match(m, /HTTP 500 Not today/);
});

test("live: an interrupted first deployment keeps its BSP, package and request for the next run", async (t) => {
  const { ed, root, sap, profile } = await setup(t);
  const write = sap.write;
  sap.write = async () => ({ status: 500, headers: {}, body: Buffer.alloc(0) });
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
  sap.write = write;
  a.equal(ed.answers.length, 0, "every scripted answer was asked");
  a.equal(history(ed)[0].result, "Interrupted");
  const st = ed.ctx.workspaceState;
  a.equal(st.get("bsp" + profile.id + root), "ZAPP", "the BSP is proposed");
  a.deepEqual(ed.ctx.globalState.get("pkgs" + profile.id), ["$TMP"]);
  a.equal(st.get("sel" + root).bsp, "ZAPP", "row buttons reuse the target");
});

test("live: after pulling a teammate's change, Incremental goes on although their preload differs", async (t) => {
  const { ed, root, sap } = await setup(t);
  await first(ed, root);
  sap.external("Component.js", Buffer.from("// theirs\n"));
  sap.external("Component-preload.js", Buffer.from("// their preload\n"));
  await ed.run("fdm.preview", { label: "", root });
  const row = ed
    .rows()
    .flatMap((r) => r.children ?? [])
    .find((r) => r.label === "Component.js");
  ed.answers.push("Continue");
  await ed.run("fdm.pullFile", row);
  a.equal(fs.readFileSync(webapp(root, "Component.js"), "utf8"), "// theirs\n");
  sap.log.length = 0;
  ed.answers.push("Continue");
  await ed.run("fdm.incremental", { label: "", root });
  a.equal(ed.answers.length, 0, "every scripted answer was asked");
  a.equal(history(ed)[0].result, "Verified");
  a.deepEqual(puts(sap), ["PUT Component-preload.js"]);
  a.ok(ed.messages.some((m) => /^Overwrite 1 file that changed/.test(m.text)));
});

test("live: a preload changed on SAP alone still blocks Incremental, also after pulling an unrelated file", async (t) => {
  const { ed, root, sap } = await setup(t);
  await first(ed, root);
  sap.external("Component-preload.js", Buffer.from("// their preload\n"));
  sap.external("extra.png", Buffer.from("only on SAP"));
  await ed.run("fdm.preview", { label: "", root });
  const row = ed
    .rows()
    .flatMap((r) => r.children ?? [])
    .find((r) => r.label === "extra.png");
  ed.answers.push("Continue");
  await ed.run("fdm.pullFile", row);
  a.ok(fs.existsSync(webapp(root, "extra.png")));
  ed.messages.length = 0;
  sap.log.length = 0;
  await ed.run("fdm.incremental", { label: "", root });
  a.deepEqual(sap.log, []);
  a.ok(
    ed.messages.some((m) =>
      /^Component-preload\.js changed on SAP\. Compare it, then deploy Full/.test(
        m.text,
      ),
    ),
  );
});

test("live: a cancelled Full that overwrites conflicts can be continued; a newer change on SAP blocks", async (t) => {
  for (const again of [false, true]) {
    const { ed, root, sap } = await setup(t);
    await first(ed, root);
    sap.external("manifest.json", Buffer.from('{"theirs":1}'));
    sap.external("Component-preload.js", Buffer.from("// their preload\n"));
    ed.cancel.after = 2; // after the first file
    ed.answers.push("Continue");
    await ed.run("fdm.full", { label: "", root });
    ed.cancel.after = undefined;
    a.equal(history(ed)[0].result, "Cancelled");
    if (again) sap.external("manifest.json", Buffer.from('{"theirs":2}'));
    sap.log.length = ed.messages.length = 0;
    if (!again) ed.answers.push("Continue");
    await ed.run("fdm.retry", { label: "", root });
    a.equal(ed.answers.length, 0, "every scripted answer was asked");
    if (again) {
      a.deepEqual(sap.log, []);
      a.ok(
        ed.messages.some((m) =>
          /^1 file you confirmed to overwrite changed since/.test(m.text),
        ),
      );
      continue;
    }
    a.equal(history(ed)[0].result, "Verified");
    a.equal(puts(sap).at(-1), "PUT Component-preload.js");
    a.ok(
      ed.messages.some((m) => /^Overwrite 2 files that changed/.test(m.text)),
      "the confirmation still says that files are overwritten",
    );
  }
});

test("live: a teammate's source arrived through Git: their preload is replaced only after a question that says so", async (t) => {
  const { ed, root, sap } = await setup(t);
  await first(ed, root);
  sap.external("Component.js", Buffer.from("// theirs\n"));
  sap.external("Component-preload.js", Buffer.from("// their preload\n"));
  fs.writeFileSync(webapp(root, "Component.js"), "// theirs\n");
  sap.log.length = 0;
  ed.answers.push("Continue");
  await ed.run("fdm.incremental", { label: "", root });
  a.equal(history(ed)[0].result, "Verified");
  a.deepEqual(puts(sap), ["PUT Component-preload.js"]);
  a.ok(ed.messages.some((m) => /^Overwrite 1 file that changed/.test(m.text)));
});

// Spec 024: a pinned retry against SAP.
const { randomUUID } = require("node:crypto");
/** A verified first deployment, then a Full cancelled after one file. */
async function cancelledLive(t) {
  const x = await setup(t);
  const { ed, root, seen } = x;
  await first(ed, root);
  ed.cancel.after = 2;
  ed.answers.push("Continue");
  await ed.run("fdm.full", { label: "", root });
  ed.cancel.after = undefined;
  a.equal(history(ed)[0].result, "Cancelled");
  const note = ed.messages.findLast((m) => m.text.startsWith("Cancelled"));
  seen.length = ed.asked.length = 0;
  return { ...x, note, g: ed.ctx.globalState };
}
const lastText = (ed) => ed.messages.at(-1).text;
const GONE =
  "The connection used by this deployment was removed or now points to another system, client or user. Nothing was sent.";
const ADOPT = "Use the files on ZAPP as the baseline?";

test("live: a pinned retry whose connection was removed or edited is refused before sign-in", async (t) => {
  await t.test("removed", async (t) => {
    const { ed, seen, note, g } = await cancelledLive(t);
    await g.update("connections", []);
    await ed.click(note, "Continue Deployment");
    a.equal(lastText(ed), GONE);
    a.deepEqual([seen, ed.asked], [[], []]);
  });
  await t.test("another client", async (t) => {
    const { ed, seen, note, g, profile } = await cancelledLive(t);
    await g.update("connections", [
      { ...profile, id: randomUUID(), client: "200" },
    ]);
    await ed.click(note, "Continue Deployment");
    a.equal(lastText(ed), GONE);
    a.deepEqual([seen, ed.asked], [[], []]);
  });
  await t.test("completed later", async (t) => {
    const { ed, root, seen, note } = await cancelledLive(t);
    ed.answers.push("Continue");
    await ed.run("fdm.full", { label: "", root });
    a.equal(history(ed)[0].result, "Verified");
    seen.length = ed.asked.length = 0;
    await ed.click(note, "Continue Deployment");
    a.equal(
      lastText(ed),
      "A later deployment of ZAPP on client 100 was completed. Nothing was sent.",
    );
    a.deepEqual([seen, ed.asked], [[], []]);
  });
  await t.test("only renamed: it continues", async (t) => {
    const { ed, note, g, profile } = await cancelledLive(t);
    const id = randomUUID();
    await ed.ctx.secrets.store(id, "secret");
    await g.update("connections", [{ ...profile, id, name: "DEV renamed" }]);
    ed.answers.push(undefined);
    await ed.click(note, "Continue Deployment");
    a.deepEqual(
      ed.asked.map((x) => x.title),
      [ADOPT],
    );
  });
});

test("live: a pinned retry stops when SAP reports another package for the BSP", async (t) => {
  const { ed, sap, seen, note } = await cancelledLive(t);
  sap.pkg = "ZOTHER";
  await ed.click(note, "Continue Deployment");
  a.match(
    lastText(ed),
    /ZAPP is now in package ZOTHER, not in \$TMP as when the deployment started\. Nothing was uploaded\./,
  );
  a.ok(!seen.some((x) => /^PUT|^POST .*cts\/transports$/.test(x)));
});

test("live: a pinned retry keeps its target when fdm.config.json names another BSP", async (t) => {
  const { ed, root, note } = await cancelledLive(t);
  fs.writeFileSync(path.join(root, "fdm.config.json"), '{"bsp":"ZOTHER"}');
  ed.answers.push(undefined);
  await ed.click(note, "Continue Deployment");
  a.deepEqual(
    ed.asked.map((x) => x.title),
    [ADOPT],
  );
});

test("live transport: a pinned retry whose request was released stops before choosing another", async (t) => {
  const { ed, root, sap, seen } = await setup(t, "ZDEMO");
  ed.cancel.after = 2;
  ed.answers.push(
    "DEV 100",
    0,
    "New BSP application",
    "ZAPP",
    "$(edit) Enter package name…",
    "ZDEMO",
    "Test app",
    "$(add) Create new transport request…",
    "ZAPP: test",
    "Continue",
    "Continue",
  );
  await ed.run("fdm.full", { label: "", root });
  ed.cancel.after = undefined;
  a.equal(history(ed)[0].result, "Cancelled");
  const note = ed.messages.findLast((m) => m.text.startsWith("Cancelled"));
  sap.requests = [];
  sap.lockedIn = "";
  seen.length = ed.asked.length = 0;
  await ed.click(note, "Continue Deployment");
  a.deepEqual(ed.asked, []);
  a.ok(says(ed, /SAP no longer offers that request/));
  a.ok(!seen.some((x) => /^(PUT|POST .*cts\/transports$)/.test(x)));
});

// Spec 026.
const app = (ed) => ed.rows("fdm0")[0].description;

test("live: a save after a cancelled deployment sends nothing and shows the incomplete deployment", async (t) => {
  const { ed, root, seen } = await setup(t);
  const file = webapp(root, "Component.js");
  await first(ed, root);
  const original = fs.readFileSync(file);
  editCode(root);
  ed.cancel.after = 2;
  ed.answers.push("Continue");
  await ed.run("fdm.incremental", { label: "", root });
  ed.cancel.after = undefined;
  seen.length = 0;
  fs.writeFileSync(file, original);
  ed.touch("change", file);
  await new Promise((r) => setTimeout(r, 450));
  await ed.edits();
  a.deepEqual(seen, [], "a save sends nothing to SAP");
  a.equal(
    app(ed),
    "Deployment incomplete · 1 of 2 files uploaded · ZAPP on DEV 100",
  );
});

test("live: choices survive a plan that fails, for example by a timeout", async (t) => {
  const { ed, root, sap, profile } = await setup(t);
  const st = ed.ctx.workspaceState;
  await first(ed, root);
  // The last choice is Simulation; the next run switches back to SAP.
  ed.answers.push(0, "Simulation", 0, "$TMP", "New BSP", "ZSIM", "Sim app");
  ed.answers.push("Preview");
  await ed.run("fdm.deploy");
  a.equal(st.get("sel" + root).profile, "");
  const read = sap.read;
  let down = false;
  sap.read = async function (u) {
    return down && u.includes("/content")
      ? { status: 500, headers: {}, body: Buffer.alloc(0) }
      : read.call(this, u);
  };
  ed.answers.push(0, "DEV 100", 0, "Existing BSP application", "ZAPP");
  // SAP stops answering once every choice is made.
  ed.answers.push(() => ((down = true), "Full"));
  await ed.run("fdm.deploy");
  sap.read = read;
  a.equal(ed.answers.length, 0, JSON.stringify(ed.asked));
  const sel = st.get("sel" + root);
  a.equal(ed.messages.at(-1).level, "error", "the plan failed");
  a.deepEqual([sel.profile, sel.bsp], [profile.id, "ZAPP"], "not asked again");
  a.equal(app(ed), "up to date · ZAPP on DEV 100", "deployed from here before");
});

test("live: the first choices survive a dismissed mode question", async (t) => {
  const { ed, root, sap } = await setup(t);
  const st = ed.ctx.workspaceState;
  await first(ed, root);
  await st.update("sel" + root, undefined);
  ed.answers.push(
    "DEV 100",
    0,
    "Existing BSP application",
    "ZAPP",
    undefined, // the mode
  );
  sap.log.length = 0;
  await ed.run("fdm.deploy", { label: "", root });
  a.equal(ed.answers.length, 0, JSON.stringify(ed.asked));
  a.equal(st.get("sel" + root).bsp, "ZAPP");
  a.deepEqual(sap.log, []);
});

// Spec 025: a retry overwrites only what the user confirmed.
const CHANGED = (n) =>
  n +
  (n === 1 ? " file" : " files") +
  " you confirmed to overwrite changed since that confirmation, on SAP or in your project. Nothing was uploaded. Review Changes to Deploy, then choose Full to overwrite " +
  (n === 1 ? "it." : "them.");
const MANIFEST = fs.readFileSync("test/freestyle/webapp/manifest.json");
const mine = (n) =>
  JSON.stringify({ ...JSON.parse(MANIFEST), mine: n }, null, 2) + "\n";
const warned = (ed, n) => ed.messages.some((m) => m.text === CHANGED(n));
/** A Full that overwrites a colleague's manifest and preload, cancelled. */
async function confirmedThenCancelled(ed, root, sap) {
  fs.writeFileSync(webapp(root, "manifest.json"), mine(1));
  sap.external("manifest.json", Buffer.from('{"theirs":1}'));
  sap.external("Component-preload.js", Buffer.from("// their preload\n"));
  ed.cancel.after = 2;
  ed.answers.push("Continue");
  await ed.run("fdm.full", { label: "", root });
  ed.cancel.after = undefined;
  const h = history(ed)[0];
  a.equal(h.result, "Cancelled");
  a.deepEqual(h.completed, ["Component.js"]);
  a.deepEqual(Object.keys(h.approved).sort(), [
    "Component-preload.js",
    "manifest.json",
  ]);
  a.equal(h.overwrites, undefined);
  sap.log.length = ed.messages.length = ed.asked.length = 0;
}

test("live: a colleague's reversion after a confirmed overwrite blocks Continue Deployment", async (t) => {
  const { ed, root, sap } = await setup(t);
  await first(ed, root);
  await confirmedThenCancelled(ed, root, sap);
  sap.external("manifest.json", MANIFEST);
  await ed.run("fdm.retry", { label: "", root });
  a.deepEqual([puts(sap), ed.asked], [[], []]);
  a.ok(warned(ed, 1), JSON.stringify(ed.messages));
});

test("live: a local change of a confirmed file blocks Continue Deployment", async (t) => {
  const { ed, root, sap } = await setup(t);
  await first(ed, root);
  await confirmedThenCancelled(ed, root, sap);
  fs.writeFileSync(webapp(root, "manifest.json"), mine(2));
  await ed.run("fdm.retry", { label: "", root });
  a.deepEqual([puts(sap), ed.asked], [[], []]);
  a.ok(warned(ed, 2), "the manifest and the preload built from it");
});

test("live: Keep All Local Versions after a blocked Continue Deployment confirms anew", async (t) => {
  const { ed, root, sap } = await setup(t);
  await first(ed, root);
  await confirmedThenCancelled(ed, root, sap);
  fs.writeFileSync(webapp(root, "manifest.json"), mine(2));
  await ed.run("fdm.retry", { label: "", root });
  a.ok(warned(ed, 2));
  ed.answers.push("Continue");
  await ed.run("fdm.keepAllLocal");
  ed.answers.push("Continue");
  await ed.run("fdm.retry", { label: "", root });
  a.equal(ed.answers.length, 0, JSON.stringify(ed.messages.at(-1)));
  a.ok(ed.messages.some((m) => /^Overwrite 2 files that/.test(m.text)));
  a.equal(history(ed)[0].result, "Verified");
  a.deepEqual(puts(sap), ["PUT manifest.json", "PUT Component-preload.js"]);
  a.match(sap.files.get("manifest.json").bytes.toString(), /"mine": 2/);
});

test("live transport: a blocked Continue Deployment creates and asks no transport request", async (t) => {
  const { ed, root, sap, seen, created } = await setup(t, "ZDEMO");
  ed.answers.push(
    "DEV 100",
    0,
    "New BSP application",
    "ZAPP",
    "$(edit) Enter package name…",
    "ZDEMO",
    "Test app",
    "$(add) Create new transport request…",
    "ZAPP: test",
    "Continue",
    "Continue",
  );
  await ed.run("fdm.full", { label: "", root });
  a.equal(history(ed)[0].result, "Verified");
  const { key } = require("../out/core");
  const k = key(history(ed)[0].target, root);
  await ed.ctx.workspaceState.update(k, undefined);
  await confirmedThenCancelled(ed, root, sap);
  sap.external("manifest.json", Buffer.from('{"theirs":2}'));
  seen.length = 0;
  await ed.run("fdm.retry", { label: "", root });
  a.deepEqual(ed.asked, []);
  a.deepEqual(
    seen.filter((x) => !x.startsWith("GET ")),
    ["POST /sap/bc/adt/cts/transportchecks"],
    "only the read-only check of planning",
  );
  a.deepEqual(created, ["D01K900100"]);
  a.ok(warned(ed, 1));
});

// Spec 028: a creation without a clear answer is remembered, never repeated.
const CREATE = "$(add) Create new transport request…";
const UNCLEAR =
  "SAP did not confirm whether the transport request was created in package ZDEMO. Nothing was uploaded. Check SE09 or SE10 for a new request, then deploy again and choose it from the list.";
const EARLIER =
  /^An earlier transport request "ZAPP: test" \(\d{4}-\d\d-\d\d \d\d:\d\d UTC\) got no clear answer from SAP/;
const pendingKeys = (ed) =>
  [...ed.ctx.workspaceState.keys()].filter(
    (k) =>
      k.startsWith("ctsPending") && ed.ctx.workspaceState.get(k) !== undefined,
  );
const TARGET = [
  "DEV 100",
  0,
  "New BSP application",
  "ZAPP",
  "$(edit) Enter package name…",
  "ZDEMO",
  "Test app",
];
const creations = (seen) =>
  seen.filter((x) => x === "POST /sap/bc/adt/cts/transports").length;
const writes = (seen) =>
  seen.filter((x) => /^(POST|PUT|DELETE) \/sap\/bc\/adt\/filestore/.test(x));
/** A Full to a new BSP in ZDEMO whose request creation SAP answers with `create`. */
async function creating(t, create, opts) {
  const x = await setup(t, "ZDEMO", { create, ...opts });
  x.ed.answers.push(...TARGET, CREATE, "ZAPP: test", "Continue");
  await x.ed.run("fdm.full", { label: "", root: x.root });
  a.equal(x.ed.answers.length, 0, JSON.stringify(x.ed.messages));
  return x;
}
/** Another editor window that shares only what VS Code stores. */
async function restarted({ ed, root, profile }) {
  const again = editor(path.dirname(root), ed.ctx.globalState);
  again.ctx.workspaceState = new Memento(
    new Map(structuredClone(ed.ctx.workspaceState.data)),
  );
  await again.ctx.workspaceState.update("sel" + root, undefined);
  await again.ctx.secrets.store(profile.id, "secret");
  const { api } = load(again);
  await api.refresh;
  return again;
}

for (const [what, answer, line, opts] of [
  [
    "an unreadable 201",
    { status: 201, body: "<created trkorr='X'/>" },
    "HTTP 201",
  ],
  ["an oversized 200", { status: 200, body: "x".repeat(5000) }, "HTTP 200"],
  ["a 500", { status: 500, body: "<h1>dump</h1>" }, "HTTP 500"],
  ["a dropped connection", "hangup", "Check SAP host and connectivity"],
  ["no answer in time", "stall", "Network timeout", { timeout: 1500 }],
])
  test(
    "live transport: " +
      what +
      " to a creation stops before any upload and is remembered",
    async (t) => {
      const { ed, seen, created } = await creating(t, () => answer, opts);
      a.equal(created.length, 1);
      a.equal(creations(seen), 1, "never repeated");
      a.deepEqual(writes(seen), []);
      const texts = ed.messages.map((m) => m.text);
      a.ok(
        texts.includes(
          UNCLEAR + (line.startsWith("HTTP") ? "" : " Cause: " + line),
        ),
        JSON.stringify(texts),
      );
      a.ok(!texts.some((x) => /was not created|for this deployment/.test(x)));
      a.equal(history(ed).length, 0);
      const [k, ...more] = pendingKeys(ed);
      a.equal(more.length, 0);
      const { ts, ...kept } = ed.ctx.workspaceState.get(k);
      a.ok(Number.isFinite(ts));
      a.deepEqual(kept, { user: "DEVELOPER", text: "ZAPP: test" });
      const lines = ed.log.filter((x) => x.includes("got no clear answer"));
      a.equal(lines.length, 1);
      a.ok(lines[0].includes("(" + line), lines[0]);
      a.ok(!ed.log.some((x) => /trkorr|dump|xxxx/.test(x)));
    },
  );

test("live transport: after a restart the attempt is named and the created request can be chosen", async (t) => {
  const x = await creating(t, () => ({ status: 201, body: "?" }));
  const ed = await restarted(x);
  ed.answers.push(...TARGET, "D01K900100", "Continue");
  await ed.run("fdm.full", { label: "", root: x.root });
  a.equal(ed.answers.length, 0, JSON.stringify(ed.messages));
  a.ok(ed.placeHolders.some((x) => EARLIER.test(x)));
  a.ok(ed.log.some((l) => l.includes("got no clear answer from SAP.")));
  a.equal(history(ed)[0].result, "Verified");
  a.equal(history(ed)[0].target.request, "D01K900100");
  a.equal(x.created.length, 1);
  a.deepEqual(pendingKeys(ed), []);
});

test("live transport: creating another request after the warning says so", async (t) => {
  let first = true;
  const x = await creating(t, () => {
    if (!first) return undefined;
    first = false;
    return { status: 201, body: "?" };
  });
  const ed = await restarted(x);
  ed.answers.push(...TARGET, CREATE, "ZAPP: again", "Continue", "Continue");
  await ed.run("fdm.full", { label: "", root: x.root });
  a.equal(ed.answers.length, 0, JSON.stringify(ed.messages));
  const m = ed.messages.find(
    (m) => m.text === "Create another transport request on DEV 100?",
  );
  a.match(m.detail, EARLIER);
  a.equal(x.created.length, 2);
  a.equal(history(ed)[0].result, "Verified");
  a.equal(history(ed)[0].target.request, x.created[1]);
  a.deepEqual(pendingKeys(ed), []);
});

test("live transport: an unfinished run's remembered request is not reused silently past an unclear creation", async (t) => {
  const x = await setup(t, "ZDEMO");
  const { ed, root, sap } = x;
  ed.answers.push(...TARGET, CREATE, "ZAPP: test", "Continue", "Continue");
  await ed.run("fdm.full", { label: "", root });
  a.equal(history(ed)[0].result, "Verified");
  const { pendingKey } = require("../out/cts");
  const k = pendingKey(x.profile.url, "100", "ZDEMO", "ZAPP");
  await ed.ctx.workspaceState.update(k, { ts: 1, user: "U", text: "other" });
  // SAP holds the application in no request, and the entry is still open.
  sap.takeOut();
  ed.asked.length = 0;
  fs.appendFileSync(webapp(root, "Component.js"), "\n// edit\n");
  ed.answers.push("D01K900100", "Continue");
  await ed.run("fdm.incremental", { label: "", root });
  a.equal(ed.answers.length, 0, JSON.stringify(ed.asked));
  a.equal(history(ed)[0].result, "Verified");
  a.deepEqual(pendingKeys(ed), []);
  a.ok(sap.files.size);
});

test("live transport: a refused creation is not created and leaves the entry as it was", async (t) => {
  let n = 0;
  const x = await creating(t, () =>
    n++ ? { status: 403, body: "" } : { status: 201, body: "?" },
  );
  const { ed, root, seen } = x;
  const [k] = pendingKeys(ed),
    before = ed.ctx.workspaceState.get(k);
  const again = await restarted(x);
  again.answers.push(...TARGET, CREATE, "ZAPP: two", "Continue");
  await again.run("fdm.full", { label: "", root });
  a.ok(
    again.messages.some(
      (m) => m.text === "Transport request was not created: HTTP 403",
    ),
    JSON.stringify(again.messages),
  );
  a.deepEqual(again.ctx.workspaceState.get(k), before);
  a.deepEqual(writes(seen), []);

  const y = await creating(t, () => ({ status: 403, body: "" }));
  a.deepEqual(pendingKeys(y.ed), []);
  a.deepEqual(writes(y.seen), []);
});

test("live transport: a cancelled creation sends nothing and remembers nothing", async (t) => {
  const { ed, root, seen } = await setup(t, "ZDEMO");
  ed.answers.push(...TARGET, CREATE, "ZAPP: test", undefined);
  await ed.run("fdm.full", { label: "", root });
  a.equal(ed.answers.length, 0);
  a.equal(creations(seen), 0);
  a.deepEqual(pendingKeys(ed), []);
});

// Spec 029: a teammate's preload may hold a module the project lacks.
const NEW = "New.controller.js";
/** A deployed application; then theirs on SAP: Component.js, `more`, preload. */
async function teammate(t, more, mine) {
  const x = await setup(t);
  await first(x.ed, x.root);
  x.sap.external("Component.js", Buffer.from("// theirs\n"));
  for (const [n, b] of Object.entries(more)) x.sap.external(n, Buffer.from(b));
  x.sap.external("Component-preload.js", Buffer.from("// their preload\n"));
  if (mine) fs.writeFileSync(webapp(x.root, "Component.js"), mine);
  x.sap.log.length = x.ed.messages.length = 0;
  return x;
}
const MODULE = "sap.ui.define([], function () { return {}; });\n";
/** A file listed as changed on SAP: by others only, or on both sides. */
const conflictRow = (ed, n) =>
  ed
    .rows()
    .filter((r) => /^(Conflicts|Remote changes)/.test(r.label))
    .flatMap((r) => r.children)
    .find((r) => r.label === n);
const says = (ed, re) => ed.messages.some((m) => re.test(m.text));

test("live: a module only on SAP keeps their preload a conflict until it is pulled; then the preload holds it", async (t) => {
  const { bundled } = require("../out/build");
  const { ed, root, sap } = await teammate(t, { [NEW]: MODULE }, "// theirs\n");
  await ed.run("fdm.incremental", { label: "", root });
  a.deepEqual(puts(sap), []);
  a.ok(
    says(
      ed,
      /^2 files changed on SAP.* SAP has modules your project does not have: New\.controller\.js\./,
    ),
    JSON.stringify(ed.messages),
  );
  ed.messages.length = 0;
  await ed.run("fdm.preview", { label: "", root });
  a.ok(!says(ed, /up to date/i));
  const row = conflictRow(ed, NEW);
  a.equal(
    row.description,
    "new on SAP, not in your project; SAP's Component-preload.js may contain it",
  );
  a.equal(row.command, "fdm.diff");
  a.match(row.context, /pull/i);
  a.doesNotMatch(row.context, /conflict/, "there is no local version to keep");
  // Keep All Local Versions does not wave the missing module through.
  await ed.run("fdm.keepAllLocal");
  a.ok(conflictRow(ed, NEW));
  ed.answers.push("Continue");
  await ed.run("fdm.pullFile", row);
  a.equal(fs.readFileSync(webapp(root, NEW), "utf8"), MODULE);
  ed.answers.push("Continue");
  await ed.run("fdm.incremental", { label: "", root });
  a.equal(ed.answers.length, 0, "every scripted answer was asked");
  a.equal(history(ed)[0].result, "Verified");
  a.deepEqual(puts(sap), ["PUT Component-preload.js"]);
  a.ok(says(ed, /^Overwrite 1 file that changed/));
  a.ok(
    bundled(
      sap.files.get("Component-preload.js").bytes,
      "demo/freestyle/" + NEW,
    ),
  );
});

test("live: a file that is never bundled still lets their preload be replaced, after the question", async (t) => {
  const { ed, root, sap } = await teammate(
    t,
    { "img/logo.png": [0x89, 0x50, 0x4e, 0x47] },
    "// theirs\n",
  );
  ed.answers.push("Continue");
  await ed.run("fdm.incremental", { label: "", root });
  a.equal(ed.answers.length, 0, "every scripted answer was asked");
  a.equal(history(ed)[0].result, "Verified");
  a.deepEqual(puts(sap), ["PUT Component-preload.js"]);
  a.ok(says(ed, /^Overwrite 1 file that changed/));
  a.ok(!says(ed, /SAP has modules/));
});

test("live: pulling one of their files does not unlock their preload while a module is missing", async (t) => {
  const { ed, root, sap } = await teammate(t, { [NEW]: MODULE });
  await ed.run("fdm.preview", { label: "", root });
  ed.answers.push("Continue");
  await ed.run("fdm.pullFile", conflictRow(ed, "Component.js"));
  ed.messages.length = 0;
  await ed.run("fdm.incremental", { label: "", root });
  a.deepEqual(puts(sap), []);
  a.ok(says(ed, /^2 files changed on SAP/), JSON.stringify(ed.messages));
});

test("live: a module SAP already had at the last deployment does not hold their preload back", async (t) => {
  const { ed, root, sap } = await setup(t);
  await first(ed, root);
  sap.external("Old.js", Buffer.from(MODULE));
  fs.appendFileSync(webapp(root, "Component.js"), "\n// edit\n");
  ed.answers.push("Continue");
  await ed.run("fdm.incremental", { label: "", root });
  a.equal(history(ed)[0].result, "Verified");
  sap.external("Component.js", Buffer.from("// theirs\n"));
  sap.external("Component-preload.js", Buffer.from("// their preload\n"));
  fs.writeFileSync(webapp(root, "Component.js"), "// theirs\n");
  sap.log.length = 0;
  ed.answers.push("Continue");
  await ed.run("fdm.incremental", { label: "", root });
  a.equal(ed.answers.length, 0, JSON.stringify(ed.messages));
  a.deepEqual(puts(sap), ["PUT Component-preload.js"]);
});

test("live: pulling their file lets the preload be replaced on an application with an old file only on SAP", async (t) => {
  const { ed, root, sap } = await setup(t);
  await first(ed, root);
  sap.external("Old.js", Buffer.from(MODULE));
  fs.appendFileSync(webapp(root, "Component.js"), "\n// edit\n");
  ed.answers.push("Continue");
  await ed.run("fdm.incremental", { label: "", root });
  a.equal(history(ed)[0].result, "Verified");
  sap.external("Component.js", Buffer.from("// theirs\n"));
  sap.external("Component-preload.js", Buffer.from("// their preload\n"));
  await ed.run("fdm.preview", { label: "", root });
  a.equal(conflictRow(ed, "Old.js"), undefined);
  ed.answers.push("Continue");
  await ed.run("fdm.pullFile", conflictRow(ed, "Component.js"));
  sap.log.length = 0;
  ed.answers.push("Continue");
  await ed.run("fdm.incremental", { label: "", root });
  a.equal(ed.answers.length, 0, JSON.stringify(ed.messages));
  a.equal(history(ed)[0].result, "Verified");
  a.deepEqual(puts(sap), ["PUT Component-preload.js"]);
});

test("live: a missing module can be compared; keeping another file leaves their preload only under Conflicts", async (t) => {
  const { ed, root } = await teammate(t, { [NEW]: MODULE });
  await ed.run("fdm.preview", { label: "", root });
  ed.executed.length = 0;
  await ed.run("fdm.diff", conflictRow(ed, NEW));
  const [d] = ed.executed;
  a.equal(d?.name, "vscode.diff", JSON.stringify(ed.messages));
  a.match(d.args[2], /New\.controller\.js \(SAP ↔ Not in project\)$/);
  ed.answers.push("Continue");
  await ed.run("fdm.keepLocal", conflictRow(ed, "Component.js"));
  a.ok(conflictRow(ed, "Component-preload.js"));
  a.ok(conflictRow(ed, NEW));
  const upload = ed.rows().find((r) => /^Upload/.test(r.label));
  a.deepEqual(
    upload?.children.map((r) => r.label),
    ["Component.js"],
  );
});

test("live: with build files a missing module is listed without Pull and nothing is sent", async (t) => {
  const { prepare } = require("../out/build");
  const { ed, root, sap } = await setup(t);
  for (const [n, b] of (await prepare(root, "webapp")).files) {
    const f = path.join(root, "dist", n);
    fs.mkdirSync(path.dirname(f), { recursive: true });
    fs.writeFileSync(f, b);
  }
  fs.writeFileSync(path.join(root, "fdm.config.json"), '{"source":"dist"}');
  ed.answers.push(
    "DEV 100",
    "New BSP application",
    "ZAPP",
    "$TMP",
    "Test app",
    "Continue",
  );
  await ed.run("fdm.full", { label: "", root });
  a.equal(history(ed)[0]?.result, "Verified", JSON.stringify(ed.messages));
  sap.external("Component.js", Buffer.from("// theirs\n"));
  sap.external(NEW, Buffer.from(MODULE));
  sap.external("Component-preload.js", Buffer.from("// their preload\n"));
  sap.log.length = ed.messages.length = 0;
  await ed.run("fdm.incremental", { label: "", root });
  a.deepEqual(puts(sap), []);
  a.ok(
    says(ed, /choose Full to overwrite them.* SAP has modules/),
    JSON.stringify(ed.messages),
  );
  const row = conflictRow(ed, NEW);
  a.ok(row);
  a.doesNotMatch(row.context ?? "", /pull|conflict/);
});

test("live: Pull All brings a missing module in one go; the next deployment is not blocked again", async (t) => {
  const { ed, root, sap } = await teammate(t, { [NEW]: MODULE });
  await ed.run("fdm.preview", { label: "", root });
  a.ok(says(ed, /^3 files changed on SAP/), JSON.stringify(ed.messages));
  ed.answers.push("Continue");
  await ed.run(
    "fdm.pullConflicts",
    ed.rows().find((r) => /^Remote changes/.test(r.label)),
  );
  a.equal(fs.readFileSync(webapp(root, NEW), "utf8"), MODULE);
  ed.answers.push("Continue");
  await ed.run("fdm.incremental", { label: "", root });
  a.equal(ed.answers.length, 0, JSON.stringify(ed.messages));
  a.equal(history(ed)[0].result, "Verified");
  a.deepEqual(puts(sap), ["PUT Component-preload.js"]);
});

test("live: keeping the last conflicting file does not wave a missing module through", async (t) => {
  const { ed, root, sap } = await teammate(t, { [NEW]: MODULE });
  await ed.run("fdm.preview", { label: "", root });
  ed.answers.push("Continue");
  await ed.run("fdm.keepLocal", conflictRow(ed, "Component.js"));
  sap.log.length = ed.messages.length = 0;
  await ed.run("fdm.incremental", { label: "", root });
  a.deepEqual(puts(sap), []);
  a.ok(says(ed, /SAP has modules/), JSON.stringify(ed.messages));
  ed.answers.push("Continue");
  await ed.run("fdm.pullFile", conflictRow(ed, NEW));
  ed.answers.push("Continue");
  await ed.run("fdm.incremental", { label: "", root });
  a.equal(ed.answers.length, 0, JSON.stringify(ed.messages));
  a.equal(history(ed)[0].result, "Verified");
  a.deepEqual(puts(sap), ["PUT Component.js", "PUT Component-preload.js"]);
});

// Spec 030: nothing to upload means nothing written.
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47]);
/** A deployment that finds SAP up to date: no question, no write. */
async function upToDate(x, text = /is up to date with your local files/) {
  const { ed, root, sap, seen, created } = x;
  const runs = history(ed).length;
  ed.asked.length = ed.messages.length = 0;
  ed.log.length = seen.length = sap.log.length = 0;
  await ed.run("fdm.incremental", { label: "", root });
  a.deepEqual(ed.asked, []);
  a.deepEqual(sap.log, []);
  a.deepEqual(writes(seen), []);
  a.equal(created.length, 1);
  a.equal(creations(seen), 0);
  a.ok(!seen.some((l) => /APP_INDEX_CALCULATE|appindex/i.test(l)));
  a.ok(says(ed, text), JSON.stringify(ed.messages));
  a.equal(history(ed).length, runs);
}
const stored = (ed) => {
  const state = ed.ctx.workspaceState;
  const k = [...state.data.keys()].find((k) => state.get(k)?.index?.[P]);
  return { k, base: state.get(k) };
};
const P = "Component-preload.js";

test("live transport: what SAP already holds is not written again: no write, no request, no index", async (t) => {
  const { digest } = require("../out/build");
  const x = await setup(t, "ZDEMO");
  const { ed, root, sap } = x;
  ed.answers.push(...TARGET, CREATE, "ZAPP: test", "Continue", "Continue");
  await ed.run("fdm.full", { label: "", root });
  a.equal(history(ed)[0].result, "Verified");
  const web = webapp(root, "Component.js");

  // The same change on both sides moves the baseline.
  fs.appendFileSync(web, "\n// same on both sides\n");
  sap.external("Component.js", fs.readFileSync(web));
  await upToDate(x);
  const local = digest(fs.readFileSync(web));
  a.equal(stored(ed).base.index["Component.js"], local);
  a.ok(ed.log.some((l) => l.includes("baseline updated")));

  // Only the build's fingerprint changed.
  const { build } = stored(ed).base;
  const pkg = path.join(root, "package.json");
  const json = JSON.parse(fs.readFileSync(pkg, "utf8"));
  fs.writeFileSync(pkg, JSON.stringify({ ...json, description: "x" }));
  await upToDate(x);
  a.notEqual(stored(ed).base.build, build);

  // A module only on SAP is recorded, so it cannot block later (spec 029).
  sap.external("Old.js", Buffer.from(MODULE));
  await upToDate(x, /^Nothing to upload to ZAPP\. 1 file changed on SAP/);
  a.ok(stored(ed).base.kept["Old.js"]);
  await upToDate(x);
  a.ok(!ed.log.some((l) => l.includes("baseline updated")), "nothing new");
});

test("live: an up-to-date run keeps where the application is in the BSP", async (t) => {
  const { ed, root } = await setup(t);
  await first(ed, root);
  const { k, base } = stored(ed);
  await ed.ctx.workspaceState.update(k, { ...base, build: "older" });
  await ed.run("fdm.incremental", { label: "", root });
  a.ok(says(ed, /is up to date/));
  a.deepEqual(stored(ed).base, base);
});

test("live: a preview after an import with a file kept on SAP is Up to date", async (t) => {
  const { digest } = require("../out/build");
  const { ed, root, sap, seen } = await setup(t);
  await first(ed, root);
  sap.external("kept.png", PNG);
  const { k, base } = stored(ed);
  await ed.ctx.workspaceState.update(k, {
    index: { ...base.index, "kept.png": digest(PNG) },
    build: "",
    folder: base.folder,
  });
  seen.length = 0;
  await ed.run("fdm.preview", { label: "", root });
  const labels = ed.rows().map((r) => r.label);
  a.match(labels[0], /^Up to date/);
  a.ok(labels.some((l) => /^Kept on SAP/.test(l)));
  a.ok(!labels.some((l) => /^Upload/.test(l)));
  a.deepEqual(writes(seen), []);
  a.equal(stored(ed).base.build, "", "a preview records nothing");
});

// Spec 032: a folder imported in another window has its baseline at once.
const { prepare, digests, hash } = require("../out/build");
const { key } = require("../out/core");
/**
 * A folder imported from ZAPP in another window: global state has the
 * connections and the import's record, this window's workspace state only
 * what `state` gives. Returns after one local edit of Component.js.
 */
async function secondWindow(t, { connections = (p) => [p], record, state }) {
  const { ws, root } = workspace();
  t.after(() => fs.rmSync(ws, { recursive: true, force: true }));
  const pass = randomUUID();
  const srv = await serve(t, undefined, { password: pass });
  const p = srv.profile,
    g = new Memento();
  await g.update("connections", connections(p));
  const ed = editor(ws, g),
    st = ed.ctx.workspaceState;
  ed.ctx.extensionMode = ed.vscode.ExtensionMode.Test;
  const index = digests((await prepare(root, "webapp")).files);
  for (const [k, v] of Object.entries(state?.(p, root, index) ?? {}))
    await st.update(k, v);
  await ed.ctx.secrets.store(p.id, pass);
  const { api } = load(ed);
  await api.refresh;
  // Written after activation, so that its cleanup leaves an old one alone.
  const hk = "handoff" + hash(fs.realpathSync.native(root));
  await g.update(hk, {
    system: p.url,
    client: p.client,
    bsp: "ZAPP",
    index,
    folder: "webapp/",
    ts: Date.now(),
    ...record,
  });
  srv.seen.length = 0;
  const file = webapp(root, "Component.js");
  fs.appendFileSync(file, "\n// edited\n");
  ed.touch("change", file);
  await new Promise((r) => setTimeout(r, 450));
  await api.edits();
  a.deepEqual(srv.seen, [], "nothing is sent to SAP");
  const at = (bsp) => key({ system: p.url, client: p.client, bsp }, root);
  return { ed, root, st, g, hk, p, index, at, pointer: "bsp" + p.id + root };
}
const shown = (ed) =>
  ed
    .rows()
    .flatMap((r) => [
      r.label,
      ...(r.children ?? []).map((c) => c.label + " · " + c.description),
    ]);
const SINCE = [
  "1 file changed since the baseline",
  "Local changes (1)",
  "Component.js · changed",
];
const chosen = (bsp, more) => (p, root) => ({
  ["sel" + root]: {
    profile: p.id,
    pkg: "$TMP",
    bsp,
    description: "",
    source: "webapp",
  },
  ...more?.(p, root),
});
const twins = (p) => [p, { ...p, id: "c2", name: "DEV2" }];

test("a folder imported in another window: the first edit is compared with the import, without SAP", async (t) => {
  const x = await secondWindow(t, {});
  a.deepEqual(shown(x.ed), SINCE);
  a.deepEqual(x.st.get(x.at("ZAPP")), {
    index: x.index,
    build: "",
    folder: "webapp/",
  });
  a.equal(x.st.get(x.pointer), "ZAPP");
  a.ok(x.g.get(x.hk), "the record stays for the deployment");
  a.ok(x.ed.log.some((l) => /Baseline from the import of ZAPP used/.test(l)));
  a.equal(
    app(x.ed),
    "1 local file changed · not checked with SAP · ZAPP on DEV 100",
  );
  a.ok(!x.st.keys().some((k) => k.startsWith("sel")), "no choice is made");
});

test("an import's baseline is not guessed between two equal connections; the chosen one takes it", async (t) => {
  const x = await secondWindow(t, { connections: twins });
  a.equal(shown(x.ed)[0], "Local files changed");
  a.ok(!x.st.keys().some((k) => /^(sel|bsp)/.test(k)));
  a.equal(x.st.get(x.at("ZAPP")), undefined);
  const y = await secondWindow(t, {
    connections: twins,
    state: chosen("ZAPP"),
  });
  a.deepEqual(shown(y.ed), SINCE);
});

test("an expired, future or malformed import record is not used", async (t) => {
  for (const record of [
    { ts: Date.now() - 31 * 864e5 },
    { ts: Date.now() + 864e5 },
    { index: { "Component.js": "teammate" } },
    { bsp: "../ZAPP" },
    { folder: "../" },
  ]) {
    const x = await secondWindow(t, { record });
    a.equal(shown(x.ed)[0], "Local files changed", JSON.stringify(record));
    a.equal(x.st.get(x.at("ZAPP")), undefined);
    a.equal(x.st.get(x.pointer), undefined);
  }
});

test("another target of the folder keeps the import's baseline out", async (t) => {
  const x = await secondWindow(t, { state: chosen("ZOTHER") });
  a.equal(x.st.get(x.at("ZAPP")), undefined);
  a.equal(x.st.get(x.pointer), undefined);
  const y = await secondWindow(t, {
    state: (p, root, index) => ({
      ["bsp" + p.id + root]: "ZOTHER",
      [key({ system: p.url, client: p.client, bsp: "ZOTHER" }, root)]: {
        index,
        build: "",
      },
    }),
  });
  a.deepEqual(shown(y.ed), SINCE, "compared with ZOTHER's baseline");
  a.equal(y.st.get(y.at("ZAPP")), undefined);
  a.equal(y.st.get(y.pointer), "ZOTHER");
});

test("a cancelled deployment stays first; the import's baseline is not taken", async (t) => {
  const x = await secondWindow(t, {
    state: (p, root) => ({
      history: [
        {
          target: {
            system: p.url,
            client: p.client,
            user: p.user,
            pkg: "$TMP",
            bsp: "ZAPP",
            request: "",
          },
          root,
          id: "j1",
          start: new Date().toISOString(),
          mode: "Full",
          git: "-",
          planned: ["Component.js", "Component-preload.js"],
          completed: ["Component.js"],
          failed: [],
          uncertain: [],
          result: "Cancelled",
        },
      ],
    }),
  });
  a.equal(shown(x.ed)[0], "Continue Deployment");
  a.equal(x.ed.rows()[0].args[0].journal, "j1");
  a.equal(x.st.get(x.at("ZAPP")), undefined);
  a.equal(x.st.get(x.pointer), undefined);
});

test("a baseline already stored for the import's target is kept", async (t) => {
  const own = { index: { "x.js": "1".repeat(64) }, build: "b" };
  const x = await secondWindow(t, {
    state: (p, root) => ({
      [key({ system: p.url, client: p.client, bsp: "ZAPP" }, root)]: own,
    }),
  });
  a.deepEqual(x.st.get(x.at("ZAPP")), own);
  a.equal(x.st.get(x.pointer), "ZAPP");
  a.match(shown(x.ed)[0], /since the baseline$/);
});

test("live: Use SAP Version as Baseline remembers the BSP of the folder", async (t) => {
  const { ed, root, seen, profile } = await setup(t);
  await first(ed, root);
  const k = "bsp" + profile.id + root;
  await ed.ctx.workspaceState.update(k, undefined);
  seen.length = 0;
  ed.answers.push("Continue");
  await ed.run("fdm.reconcile", { label: "", root });
  a.equal(ed.answers.length, 0, JSON.stringify(ed.messages));
  a.equal(ed.ctx.workspaceState.get(k), "ZAPP");
  a.deepEqual(writes(seen), []);
});

/** A teammate deployed `added` and their preload; previewed. */
async function theyAdded(t, added) {
  const x = await setup(t);
  const { ed, root, sap } = x;
  await first(ed, root);
  for (const n of added) sap.external(n, Buffer.from(MODULE));
  sap.external("Component-preload.js", Buffer.from("// their preload\n"));
  await ed.run("fdm.preview", { label: "", root });
  x.pull = async (n) => {
    const row = ed
      .rows()
      .find((r) => /^Remote changes/.test(r.label))
      ?.children.find((r) => r.label === n);
    a.ok(row, n + " is listed under Remote changes");
    ed.answers.push("Continue");
    await ed.run("fdm.pullFile", row);
    a.equal(ed.answers.length, 0, JSON.stringify(ed.messages));
  };
  x.blocked = async (re) => {
    sap.log.length = ed.messages.length = 0;
    await ed.run("fdm.incremental", { label: "", root });
    a.deepEqual(puts(sap), []);
    a.ok(says(ed, re), JSON.stringify(ed.messages));
  };
  return x;
}
const PRELOAD = "Component-preload.js";
test("live: a teammate added only a module: after pulling it, Deploy Changed Files uploads your change and the preload built with both", async (t) => {
  const { ed, root, sap, pull, blocked } = await theyAdded(t, [NEW]);
  a.ok(conflictRow(ed, PRELOAD));
  await blocked(
    /lacks: New\.controller\.js\. Pull it or use Git, then preview again/,
  );
  await ed.run("fdm.preview", { label: "", root });
  await pull(NEW);
  a.ok(!conflictRow(ed, PRELOAD), "settled in the view as well");
  fs.appendFileSync(webapp(root, "Component.js"), "// mine\n");
  sap.log.length = ed.messages.length = 0;
  ed.answers.push("Continue");
  await ed.run("fdm.incremental", { label: "", root });
  a.equal(ed.answers.length, 0, JSON.stringify(ed.messages));
  a.match(
    ed.messages[0].text + ed.messages[0].detail,
    /Component-preload\.js/,
    "the replaced preload is named",
  );
  a.deepEqual(puts(sap).sort(), ["PUT " + PRELOAD, "PUT Component.js"]);
  a.equal(ed.ctx.workspaceState.get("history")[0].result, "Verified");
  a.equal(sap.files.get(NEW).bytes.toString(), MODULE);
  // The preload that replaced theirs holds the module they added.
  a.match(sap.files.get(PRELOAD).bytes.toString(), /New\.controller/);
});
test("live: two added modules pulled one after the other, without a preview between", async (t) => {
  const other = "Two.controller.js";
  const { ed, root, sap, pull } = await theyAdded(t, [NEW, other]);
  await pull(NEW);
  a.ok(conflictRow(ed, PRELOAD), "one is missing");
  await pull(other);
  a.ok(!conflictRow(ed, PRELOAD));
  ed.answers.push("Continue");
  await ed.run("fdm.incremental", { label: "", root });
  a.equal(ed.answers.length, 0, JSON.stringify(ed.messages));
  const bundle = sap.files.get(PRELOAD).bytes.toString();
  a.match(bundle, /New\.controller/);
  a.match(bundle, /Two\.controller/);
});
test("live: without the record of files kept on SAP an added module is under Kept on SAP; pulling it is enough as well", async (t) => {
  const { ed, root, sap } = await theyAdded(t, []);
  const state = ed.ctx.workspaceState;
  for (const k of state.keys()) {
    const v = state.get(k);
    if (v?.index && v.kept) {
      const { kept: _, ...old } = v;
      await state.update(k, old);
    }
  }
  sap.external(NEW, Buffer.from(MODULE));
  await ed.run("fdm.preview", { label: "", root });
  const top = ed.rows().find((r) => /^Component-preload/.test(r.label));
  a.equal(top.command, "fdm.full", "Full stays one click away");
  const row = ed
    .rows()
    .find((r) => /^Kept on SAP/.test(r.label))
    ?.children.find((r) => r.label === NEW);
  a.ok(row, "listed under Kept on SAP");
  ed.answers.push("Continue");
  await ed.run("fdm.pullFile", row);
  a.ok(!conflictRow(ed, PRELOAD));
  ed.answers.push("Continue");
  await ed.run("fdm.incremental", { label: "", root });
  a.equal(ed.answers.length, 0, JSON.stringify(ed.messages));
  a.match(sap.files.get(PRELOAD).bytes.toString(), /New\.controller/);
});
test("live: of two added modules, one that is not pulled keeps the preload a conflict", async (t) => {
  const other = NEW.replace(/(\.controller)?\.js$/, "Two$1.js");
  const { ed, root, pull, blocked } = await theyAdded(t, [NEW, other]);
  await pull(NEW);
  a.ok(conflictRow(ed, PRELOAD), "one is missing");
  await blocked(/./);
  await ed.run("fdm.preview", { label: "", root });
  const row = ed
    .rows()
    .flatMap((r) => r.children ?? [])
    .find((r) => r.label === other);
  ed.answers.push("Continue");
  await ed.run("fdm.pullFile", row);
  a.ok(!conflictRow(ed, PRELOAD));
});
test("live: a pulled image does not unlock a teammate's preload; nor does a preload that changed again", async (t) => {
  const x = await theyAdded(t, ["logo.png"]);
  await x.pull("logo.png");
  a.ok(conflictRow(x.ed, PRELOAD));
  await x.blocked(/deploy Full to replace it/);
  const y = await theyAdded(t, [NEW]);
  await y.pull(NEW);
  y.sap.external(PRELOAD, Buffer.from("// their next preload\n"));
  await y.blocked(/deploy Full to replace it/);
});

test("live: a teammate's file that arrives during the upload is reported; the run stays Verified", async (t) => {
  const { ed, root, sap } = await setup(t);
  await first(ed, root);
  const write = sap.write.bind(sap);
  sap.write = async (...x) => {
    sap.external("theirs.txt", Buffer.from("theirs"));
    return write(...x);
  };
  fs.appendFileSync(webapp(root, "Component.js"), "// mine\n");
  ed.answers.push("Continue");
  await ed.run("fdm.incremental", { label: "", root });
  const [h] = ed.ctx.workspaceState.get("history");
  a.equal(h.result, "Verified");
  a.deepEqual(h.drift, ["theirs.txt"]);
  const text =
    "SAP changed during the deployment: 1 file not part of it (theirs.txt).";
  a.ok(ed.log.some((l) => l.includes(text)));
  a.ok(
    says(
      ed,
      /^Deployed and verified .*theirs\.txt\)\. Preview to review it\.$/,
    ),
  );
  // The next preview shows the file; it is not taken for an old one.
  await ed.run("fdm.preview", { label: "", root });
  a.ok(
    shown(ed).some((l) => l.startsWith("theirs.txt")),
    shown(ed).join("\n"),
  );
});

/** A first Full whose final check was cancelled. */
async function unverified(t, more = {}) {
  const x = await setup(t, "$TMP", { delay: 15 });
  const { ed, root } = x;
  for (const [n, text] of Object.entries(more))
    fs.writeFileSync(webapp(root, n), text);
  ed.answers.push(
    "DEV 100",
    0,
    "New BSP application",
    "ZAPP",
    "$TMP",
    "Test app",
    "Continue",
  );
  ed.cancel.title = /^Verifying/;
  await ed.run("fdm.full", { label: "", root });
  ed.cancel.title = undefined;
  a.equal(ed.answers.length, 0, JSON.stringify(ed.messages));
  return x;
}
const UNVERIFIED =
  "Uploaded, not verified: every file was read back after its upload, but the final check of ZAPP was cancelled. Run Continue Deployment to verify.";
test("live: Cancel during the final check gives Unverified; Continue Deployment verifies without uploading", async (t) => {
  const { ed, root, sap, profile } = await unverified(t);
  const st = ed.ctx.workspaceState,
    base = key(
      { system: profile.url, client: profile.client, bsp: "ZAPP" },
      root,
    );
  const [h] = history(ed);
  a.equal(h.result, "Unverified");
  a.deepEqual(h.completed, h.planned);
  a.equal(st.get(base), undefined, "the baseline does not move");
  const m = ed.messages.find((x) => x.text === UNVERIFIED);
  a.equal(m.level, "warning");
  a.deepEqual(m.buttons, ["Continue Deployment", "Show Changes"]);
  a.ok(!says(ed, /^Deployed and verified/));
  const [row] = ed.rows();
  a.equal(row.label, "Uploaded, not verified");
  a.equal(row.command, "fdm.retry");
  a.deepEqual(row.args, [{ label: "", root, journal: h.id }]);
  a.match(app(ed), /^Uploaded, not verified · continue to verify · ZAPP/);
  a.equal(ed.rows("fdm3")[0].icon.id ?? ed.rows("fdm3")[0].icon, "warning");
  sap.log.length = ed.messages.length = 0;
  ed.answers.push("Continue");
  await ed.run("fdm.retry", row.args[0]);
  a.equal(ed.answers.length, 0, JSON.stringify(ed.messages));
  a.deepEqual(sap.log, [], "nothing is written");
  a.equal(history(ed).length, 1);
  a.equal(history(ed)[0].result, "Verified");
  a.ok(st.get(base));
  a.match(app(ed), /^up to date/);
  // The old action does nothing any more.
  ed.messages.length = ed.asked.length = 0;
  await ed.run("fdm.retry", row.args[0]);
  a.ok(says(ed, /already completed/));
  a.deepEqual([ed.asked.length, sap.log.length], [0, 0]);
});
test("live: after an unverified run, a file changed on SAP since is not overwritten without an answer, and nothing is called verified", async (t) => {
  const { ed, root, sap } = await unverified(t);
  sap.external("Component.js", Buffer.from("// theirs\n"));
  sap.log.length = ed.messages.length = 0;
  await ed.run("fdm.retry", ed.rows()[0].args[0]);
  a.deepEqual(sap.log, []);
  a.equal(history(ed)[0].result, "Unverified");
});

test("live: a row of client 100 does nothing after a preview of client 200; deleting the connection voids the rows", async (t) => {
  const { ed, root, sap, seen, profile } = await setup(t);
  await first(ed, root);
  const other = { ...profile, id: "c200", name: "QAS", client: "200" };
  await ed.ctx.globalState.update("connections", [profile, other]);
  await ed.ctx.secrets.store("c200", "secret");
  sap.external("Component.js", Buffer.from("// theirs\n"));
  await ed.run("fdm.preview", { label: "", root });
  const row = conflictRow(ed, "Component.js");
  ed.answers.push(0, "QAS 200", 0, "Existing BSP application", "ZAPP");
  ed.answers.push("Preview");
  await ed.run("fdm.deploy");
  a.equal(ed.answers.length, 0, JSON.stringify(ed.asked));
  a.match(ed.treeViews.fdm2.description, /^QAS · client 200 · ZAPP/);
  const before = fs.readFileSync(webapp(root, "Component.js"), "utf8");
  const current = ed.rows().flatMap((r) => r.children ?? [])[0];
  const refused = async (r) => {
    for (const id of ["fdm.diff", "fdm.pullFile", "fdm.open"]) {
      seen.length = ed.messages.length = 0;
      await ed.run(id, r);
      a.ok(says(ed, /earlier comparison/), id);
      a.deepEqual(seen, [], id);
    }
    a.equal(fs.readFileSync(webapp(root, "Component.js"), "utf8"), before);
  };
  await refused(row);
  ed.answers.push("QAS 200", "Delete", "Continue");
  await ed.run("fdm.manage");
  a.equal(ed.answers.length, 0, JSON.stringify(ed.asked));
  a.equal(ed.rows()[0].label, "Comparison out of date");
  await refused(current);
});

test("live: a connection deleted or edited in another window during the question stops the run", async (t) => {
  const { ed, root, sap, profile } = await setup(t);
  await first(ed, root);
  const g = ed.ctx.globalState;
  for (const list of [
    [],
    [{ ...profile, client: "200" }],
    [{ ...profile, url: "https://other.example.com" }],
    [{ ...profile, id: "new" }],
  ]) {
    await g.update("connections", [profile]);
    editCode(root);
    sap.log.length = ed.messages.length = 0;
    // The other window writes the editor's store, not this window's copy.
    ed.answers.push(async () => {
      await g.update("connections", list);
      return "Continue";
    });
    await ed.run("fdm.incremental", { label: "", root });
    a.equal(ed.answers.length, 0, JSON.stringify(ed.asked));
    a.ok(says(ed, /was changed or deleted after this run started/));
    a.deepEqual(puts(sap), []);
    a.equal(history(ed)[0].result, "Verified", "no run was recorded");
  }
});

test("live: another default connection does not redirect a confirmed deployment", async (t) => {
  const { ed, root, sap, profile } = await setup(t);
  await first(ed, root);
  const g = ed.ctx.globalState;
  const other = { ...profile, id: "c200", name: "QAS", client: "200" };
  await g.update("connections", [other, profile]);
  editCode(root);
  sap.log.length = 0;
  ed.answers.push(async () => {
    await g.update("active", "c200");
    return "Continue";
  });
  await ed.run("fdm.incremental", { label: "", root });
  a.equal(ed.answers.length, 0, JSON.stringify(ed.asked));
  a.deepEqual(puts(sap), ["PUT Component.js", "PUT Component-preload.js"]);
  const [h] = history(ed);
  a.equal(h.result, "Verified");
  a.equal(h.target.client, profile.client);
  a.equal(h.profile, profile.id);
});

test("live: a merge reads one file and sends no change; an edited connection stops it", async (t) => {
  const { ed, root, sap, seen, profile } = await setup(t);
  ed.settings["fdm.keepCommonVersions"] = true;
  const f = webapp(root, "Component.js");
  const was = fs.readFileSync(f, "utf8");
  await first(ed, root);
  const mine = "// mine\n" + was;
  const theirs = was.trimEnd() + "\n// theirs\n";
  fs.writeFileSync(f, mine);
  sap.external("Component.js", Buffer.from(theirs));
  await ed.run("fdm.preview", { label: "", root });
  seen.length = sap.log.length = 0;
  await ed.run("fdm.merge", conflictRow(ed, "Component.js"));
  const stored = ed.ctx.globalState.get("connections");
  await ed.ctx.globalState.update("connections", [
    { ...profile, client: "200" },
  ]);
  await ed.run("fdm.acceptMerge");
  a.ok(says(ed, /^The connection of this merge changed/));
  a.equal(fs.readFileSync(f, "utf8"), mine);
  await ed.ctx.globalState.update("connections", stored);
  await ed.run("fdm.acceptMerge");
  a.equal(fs.readFileSync(f, "utf8"), "// mine\n" + theirs);
  a.deepEqual(puts(sap), []);
  a.ok(
    seen.length && seen.every((x) => !/^(PUT|POST|DELETE)/.test(x)),
    seen.join(),
  );
  // The next deployment sends the merged file.
  ed.answers.push("Continue");
  await ed.run("fdm.incremental", { label: "", root });
  a.equal(history(ed)[0].result, "Verified");
  a.equal(String(sap.files.get("Component.js").bytes), "// mine\n" + theirs);
});

// The short way to deploy again (src/repeat.ts; test/repeat.test.cjs).
test("live repeat: the request is reused silently, asked again once released, and drift writes nothing (mock)", async (t) => {
  const { ed, root, sap, seen } = await setup(t, "ZDEMO");
  const [one, two] = sap.requests;
  ed.answers.push(
    "DEV 100",
    0,
    "New BSP application",
    "ZAPP",
    "$(edit) Enter package name…",
    "ZDEMO",
    "Test app",
    one,
    "Continue",
  );
  await ed.run("fdm.full", { label: "", root });
  a.equal(ed.answers.length, 0, "every scripted answer was asked");
  editCode(root);
  ed.asked.length = ed.messages.length = sap.params.length = 0;
  ed.answers.push("Deploy");
  await ed.run("fdm.incremental");
  a.deepEqual(
    ed.asked.map((q) => q.title),
    ["Deploy to DEV 100?"],
  );
  a.match(ed.messages[0].detail, new RegExp("^ZAPP · ZDEMO · " + one + " · "));
  a.ok(sap.params.length > 0);
  a.ok(sap.params.every((p) => p.corrNr === one));
  a.deepEqual(
    history(ed).map((h) => h.result),
    ["Verified", "Verified"],
  );

  // Somebody saves the file on SAP while the question is open.
  const f = path.join(root, "webapp", "Component.js");
  fs.writeFileSync(
    f,
    fs.readFileSync(f, "utf8").replace("edited: true", "edited: 2"),
  );
  sap.log.length = seen.length = 0;
  ed.answers.push(() => {
    sap.files.set("Component.js", {
      ...sap.files.get("Component.js"),
      bytes: Buffer.from("// teammate"),
      etag: "20261217999999",
    });
    return "Deploy";
  });
  await ed.run("fdm.incremental").catch(() => {});
  a.ok(!sap.log.some((x) => /^(PUT|POST|DELETE)/.test(x)), sap.log.join());
  a.ok(!seen.some((x) => /^(PUT|POST) .*filestore/.test(x)));
  a.ok(ed.messages.some((m) => /Remote changed/.test(m.text)));
});
test("live: Deploy… asks for the request again while the old one is still open (mock)", async (t) => {
  const { ed, root, sap } = await setup(t, "ZDEMO");
  const [one, two] = sap.requests;
  ed.answers.push(
    "DEV 100",
    0,
    "New BSP application",
    "ZAPP",
    "$(edit) Enter package name…",
    "ZDEMO",
    "Test app",
    one,
    "Continue",
  );
  await ed.run("fdm.full", { label: "", root });
  ed.asked.length = sap.params.length = 0;
  // Taken out in SE09, and the request is still in the list. Nothing changed
  // locally, so only Full writes.
  sap.takeOut();
  ed.answers.push(
    0,
    "DEV 100",
    0,
    "Existing BSP application",
    "ZAPP",
    "Full",
    two,
    "Continue",
  );
  await ed.run("fdm.deploy");
  a.equal(ed.answers.length, 0, "every scripted answer was asked");
  a.ok(ed.asked.some((q) => q.title === "Transport request for ZAPP in ZDEMO"));
  a.equal(sap.params.length, 3);
  a.ok(sap.params.every((p) => p.corrNr === two));
  a.deepEqual(
    history(ed).map((h) => h.target.request),
    [two, one],
  );
});
test("live: an application taken out of its request is asked about once, on every way (mock)", async (t) => {
  const PICK = "Transport request for ZAPP in ZDEMO";
  const ways = {
    "the row's Deploy": (ed, root) => ed.run("fdm.deploy", { label: "", root }),
    "the row's Full": (ed, root) => ed.run("fdm.full", { label: "", root }),
    "Full from the Command Palette": (ed) => ed.run("fdm.full"),
    "the shortcut": (ed) => ed.run("fdm.incremental"),
    "Deploy after a preview": async (ed, root) => {
      await ed.run("fdm.preview", { label: "", root });
      const row = ed.rows().find((r) => r.command === "fdm.deploy");
      await ed.run("fdm.deploy", ...row.args);
    },
  };
  await Promise.all(
    Object.entries(ways).map(([name, run]) =>
      t.test(name, async (t) => {
        const { ed, root, sap } = await setup(t, "ZDEMO");
        const [one, two] = sap.requests;
        const go = name === "the shortcut" ? "Deploy" : "Continue";
        const deploy = async (...answers) => {
          editCode(root);
          ed.asked.length = sap.params.length = 0;
          ed.answers.push(...answers);
          await run(ed, root).catch(() => {});
          a.equal(ed.answers.length, 0, JSON.stringify(ed.asked));
          return ed.asked.filter((q) => q.title === PICK).length;
        };
        const sent = () => [...new Set(sap.params.map((p) => p.corrNr))];
        ed.answers.push(
          "DEV 100",
          0,
          "New BSP application",
          "ZAPP",
          "$(edit) Enter package name…",
          "ZDEMO",
          "Test app",
          one,
          "Continue",
        );
        await ed.run("fdm.full", { label: "", root });
        a.equal(await deploy(go), 0, "SAP holds it there: no question");
        a.deepEqual(sent(), [one]);

        sap.takeOut(); // in SE09; the request is still open
        a.equal(await deploy(undefined), 1, "closed: nothing is sent");
        a.deepEqual(sent(), []);
        a.equal(await deploy(two, go), 1);
        a.deepEqual(sent(), [two]);
        a.equal(history(ed)[0].target.request, two);
        a.match(ed.rows("fdm0")[0].description, / · last sent to D01K900002$/);
        a.equal(await deploy(go), 0, "recorded in the new one: no question");
        a.deepEqual(sent(), [two]);

        // A system that never reports it: the same answer is asked for once.
        sap.records = false;
        sap.takeOut();
        a.equal(await deploy(two, go), 1);
        a.equal(await deploy(go), 0);
        a.equal(await deploy(go), 0);
        a.deepEqual(sent(), [two]);
        // Recorded and taken out once more: asked again.
        sap.records = true;
        a.equal(await deploy(go), 0);
        a.equal(await deploy(go), 0);
        sap.takeOut();
        a.equal(await deploy(one, go), 1);
        a.deepEqual(sent(), [one]);
      }),
    ),
  );
});
test("live repeat: a released request is asked for again, before the question (mock)", async (t) => {
  const { ed, root, sap } = await setup(t, "ZDEMO");
  const [one, two] = sap.requests;
  ed.answers.push(
    "DEV 100",
    0,
    "New BSP application",
    "ZAPP",
    "$(edit) Enter package name…",
    "ZDEMO",
    "Test app",
    one,
    "Continue",
  );
  await ed.run("fdm.full", { label: "", root });
  editCode(root);
  sap.requests = [two];
  ed.asked.length = 0;
  ed.answers.push(two, "Deploy");
  await ed.run("fdm.incremental");
  a.equal(ed.answers.length, 0, "every scripted answer was asked");
  a.equal(ed.asked.length, 2, JSON.stringify(ed.asked));
  a.equal(ed.asked[1].title, "Deploy to DEV 100?");
  a.equal(history(ed)[0].result, "Verified");
  a.equal(history(ed)[0].target.request, two);
});
test("live repeat: an edited or deleted connection asks for the system (mock)", async (t) => {
  const { ed, root, profile } = await setup(t);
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
  editCode(root);
  for (const list of [[{ ...profile, client: "200" }], []]) {
    await ed.ctx.globalState.update("connections", list);
    ed.asked.length = 0;
    ed.answers.push(undefined);
    await ed.run("fdm.incremental");
    a.match(ed.asked[0].title, /^Deploy to which system/);
    a.equal(history(ed).length, 1);
  }
});

// Recovery snapshots (src/snapshots.ts; test/snapshotflow.test.cjs).
async function snapshots(t, folder = "") {
  const x = await setup(t);
  const { ed, root, sap } = x;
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
  a.equal(ed.answers.length, 0, "every scripted answer was asked");
  if (folder) {
    // The application is in a folder of its BSP.
    const all = [...sap.files];
    sap.files.clear();
    sap.folders.add(folder.slice(0, -1));
    for (const [n, f] of all) sap.files.set(folder + n, f);
  }
  await ed.ctx.globalState.update("snapshotPolicy", {
    mode: "content",
    quotaMiB: 256,
    days: 30,
  });
  editCode(root);
  x.seen.length = sap.log.length = ed.messages.length = 0;
  x.runs = () => {
    const d = path.join(ed.ctx.globalStorageUri.fsPath, "snapshots", "v1");
    return fs.existsSync(d) ? fs.readdirSync(d) : [];
  };
  return x;
}
const isWrite = (x) => /^(PUT|POST) .*\/filestore\//.test(x);
test("live snapshot: SAP's versions are read after Continue and before the first write (mock)", async (t) => {
  const { ed, root, seen, sap, runs } = await snapshots(t);
  const old = sap.files.get("Component.js").bytes;
  let asked;
  ed.answers.push(() => {
    asked = seen.length;
    a.deepEqual(runs(), []);
    return "Continue";
  });
  await ed.run("fdm.deploy", { label: "", root });
  a.equal(history(ed)[0].result, "Verified");
  a.ok(!seen.slice(0, asked).some(isWrite));
  const first = seen.findIndex(isWrite);
  const reads = seen
    .slice(asked, first)
    .filter((s) => /^GET .*Component\.js\/content/.test(decodeURIComponent(s)));
  a.ok(reads.length > 0, seen.slice(asked, first).join("\n"));
  a.equal(runs().length, 1);
  const { SnapshotStore } = require("../out/snapshots");
  const { store } = await SnapshotStore.open(
    ed.ctx.globalStorageUri.fsPath,
    ed.ctx.secrets,
    false,
  );
  const h = history(ed)[0];
  const run = await store.read(h.id, {
    target: h.target,
    root: h.canon,
    files: Object.keys(h.files),
  });
  a.ok((await run.body("Component.js")).equals(old), "SAP's exact bytes");
});
test("live snapshot: a change on SAP after the question writes nothing (mock)", async (t) => {
  const { ed, root, seen, sap, runs } = await snapshots(t);
  ed.answers.push(() => {
    sap.files.set("Component.js", {
      ...sap.files.get("Component.js"),
      bytes: Buffer.from("// teammate"),
      etag: "20261217999999",
    });
    return "Continue";
  });
  await ed.run("fdm.deploy", { label: "", root });
  a.ok(
    ed.messages.some((m) =>
      /^SAP changed since the preview \(Component\.js\)\. Nothing was uploaded/.test(
        m.text,
      ),
    ),
  );
  a.ok(!seen.some(isWrite));
  a.deepEqual(runs(), []);
  a.equal(history(ed).length, 1);
});
test("live snapshot: an application in webapp/ of its BSP is copied from there (mock)", async (t) => {
  const { ed, root, sap, runs } = await snapshots(t, "webapp/");
  ed.answers.push("Continue");
  await ed.run("fdm.full", { label: "", root });
  const h = history(ed)[0];
  a.deepEqual([h.result, h.snapshot.state], ["Verified", "complete"]);
  a.equal(runs().length, 1);
  a.ok(sap.files.has("webapp/Component.js"));
  a.ok(!sap.files.has("Component.js"));
});
/** A second run of ZAPP with copies of what it overwrote. */
async function restorable(t, folder) {
  const x = await snapshots(t, folder);
  const { ed, root, sap } = x;
  const at = (n) => (folder ?? "") + n;
  const now = () =>
    ["Component.js", "Component-preload.js"].map((n) =>
      sap.files.get(at(n)).bytes.toString(),
    );
  const old = now();
  ed.answers.push("Continue");
  await ed.run("fdm.full", { label: "", root });
  a.equal(history(ed)[0].result, "Verified");
  a.notDeepEqual(now(), old);
  x.seen.length = sap.log.length = sap.requests.length = 0;
  ed.messages.length = 0;
  const id = history(ed)[0].id;
  const restore = () => ed.run("fdm.restore", { label: "", root, journal: id });
  return { ...x, now, old, id, restore, at };
}
for (const folder of ["", "webapp/"])
  test(`live restore: each write carries the ETag of SAP's version now, preload last${folder && ", in " + folder} (mock)`, async (t) => {
    const x = await restorable(t, folder);
    const { ed, sap, seen, now, old, at } = x;
    const etag = (n) => sap.files.get(at(n)).etag;
    const etags = ["Component.js", "Component-preload.js"].map(etag);
    const files = sap.files.size;
    const writes = [];
    const write = sap.write;
    sap.write = (method, url, body, ifMatch) => {
      writes.push([
        method,
        decodeURIComponent(url).match(/ZAPP\/([^/?]*\/?[^/?]*)/)[1],
        ifMatch,
      ]);
      return write.call(sap, method, url, body, ifMatch);
    };
    let asked;
    ed.answers.push(() => {
      asked = seen.length;
      return "Continue";
    });
    await x.restore();
    a.ok(!seen.slice(0, asked).some(isWrite));
    a.deepEqual(now(), old);
    a.equal(sap.files.size, files);
    a.equal(writes.length, 2);
    writes.forEach(([method, name, ifMatch], i) => {
      a.equal(method, "PUT");
      a.ok(
        name.startsWith(at(i ? "Component-preload.js" : "Component.js")),
        name,
      );
      a.equal(ifMatch, etags[i]);
    });
    a.ok(!seen.some((s) => /^DELETE /.test(s)));
    const [r] = history(ed);
    a.deepEqual(
      [r.mode, r.parent, r.result, r.snapshot.state],
      ["Restore", x.id, "Verified", "complete"],
    );
  });
test("live restore: a damaged copy is refused before SAP is asked (mock)", async (t) => {
  const x = await restorable(t);
  const f = path.join(
    x.ed.ctx.globalStorageUri.fsPath,
    "snapshots",
    "v1",
    x.id,
    "0.bin",
  );
  fs.writeFileSync(f, Buffer.alloc(64, 1));
  await x.restore();
  a.match(
    x.ed.messages.at(-1).text,
    /^The recovery content of this run is damaged\./,
  );
  a.deepEqual(x.seen, []);
});
test("live restore: a colleague's change while the question is open is kept (mock)", async (t) => {
  const x = await restorable(t);
  x.ed.answers.push(() => {
    x.sap.files.set("Component.js", {
      ...x.sap.files.get("Component.js"),
      bytes: Buffer.from("// teammate"),
      etag: "20261217999999",
    });
    return "Continue";
  });
  await x.restore();
  a.ok(!x.seen.some(isWrite), x.seen.join("\n"));
  a.equal(x.now()[0], "// teammate");
  a.ok(
    x.ed.messages.some((m) => /Nothing was (uploaded|restored)/.test(m.text)),
  );
});
test("live restore: every write goes into the chosen request; the one of that run is listed first (mock)", async (t) => {
  const { ed, root, sap, seen } = await setup(t, "ZDEMO");
  const [, two] = sap.requests;
  ed.answers.push(
    "DEV 100",
    0,
    "New BSP application",
    "ZAPP",
    "$(edit) Enter package name…",
    "ZDEMO",
    "Test app",
    two,
    "Continue",
  );
  await ed.run("fdm.full", { label: "", root });
  await ed.ctx.globalState.update("snapshotPolicy", {
    mode: "content",
    quotaMiB: 256,
    days: 30,
  });
  const old = sap.files.get("Component.js").bytes.toString();
  editCode(root);
  ed.answers.push("Deploy");
  await ed.run("fdm.incremental");
  const run = history(ed)[0];
  a.equal(run.target.request, two);
  ed.messages.length = sap.params.length = seen.length = 0;
  sap.takeOut(); // so that the request is asked for
  let offered;
  ed.answers.push((items) => {
    offered = items.map((i) => i.label ?? i);
    return two;
  }, "Continue");
  await ed.run("fdm.restore", { label: "", root, journal: run.id });
  a.equal(ed.answers.length, 0, JSON.stringify(ed.asked.slice(-3)));
  a.equal(offered[0], two);
  a.equal(sap.files.get("Component.js").bytes.toString(), old);
  a.ok(sap.params.length > 0);
  a.ok(sap.params.every((p) => p.corrNr === two));
  a.equal(history(ed)[0].target.request, two);
  a.equal(history(ed)[1].target.request, two);
  a.ok(!seen.some((s) => /^DELETE /.test(s) || /newreleasejobs/.test(s)));
});

// Check Application Health and the outcome of the index request.
async function deployedApp(t, prepare) {
  const x = await setup(t);
  const { ed, root, sap } = x;
  prepare?.(x);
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
  a.equal(history(ed)[0].result, "Verified");
  return x;
}
test("live health: findings against the verified state, with GET requests only (mock)", async (t) => {
  const x = await deployedApp(t);
  const { ed, root, sap, seen, profile } = x;
  a.equal(history(ed)[0].index.state, "not offered");
  sap.served = (p) => {
    const f = sap.files.get(p.replace("/sap/bc/ui5_ui5/sap/zapp/", ""));
    return f && { status: 200, body: f.bytes };
  };
  const report = async (...answers) => {
    seen.length = ed.messages.length = ed.asked.length = 0;
    ed.answers.push(...answers);
    const n = ed.opened?.length ?? 0;
    await ed.run("fdm.health", { label: "", root });
    a.equal(ed.answers.length, 0, JSON.stringify(ed.asked));
    a.ok(
      seen.length > 0 && seen.every((s) => s.startsWith("GET ")),
      seen.join(),
    );
    a.ok(!seen.some((s) => /\/cts\/|appindex/i.test(s)));
    const dir = path.join(ed.ctx.globalStorageUri.fsPath, "diagnostics");
    const f = fs.readdirSync(dir).filter((f) => /^fdm-health-zapp-/.test(f));
    const text = fs.readFileSync(path.join(dir, f.sort().at(-1)), "utf8");
    a.ok(!text.includes("127.0.0.1") && !text.includes(profile.user), text);
    return text;
  };
  const LAST = "Last verified state from this workspace";
  let text = await report(LAST);
  a.match(text, /^# ZAPP · DEV 100 · /);
  a.match(
    text,
    /## 1\. Repository content: Pass\n\n3 files match the deployment verified on /,
  );
  a.match(text, /## 2\. Served content: Pass/);
  a.match(text, /## 5\. Transport recording: Not applicable/);
  a.match(
    ed.messages.at(-1).text,
    /^Health of ZAPP: 2 pass · 2 unknown · 1 not applicable\. See/,
  );

  // A teammate's change, and an old preload in front of it.
  const served = sap.files.get("Component-preload.js").bytes;
  sap.external("Component.js", Buffer.from("// teammate"));
  sap.external("Component-preload.js", Buffer.from("// new"));
  const own = sap.served;
  sap.served = (p) =>
    p.endsWith("preload.js") ? { status: 200, body: served } : own(p);
  text = await report(LAST);
  a.match(text, /Repository content: Warning\n\n2 different · 1 file matches/);
  a.match(text, /- `differs: Component\.js`/);
  a.match(text, /Component-preload\.js served differs from the repository/);
  a.deepEqual(ed.messages.at(-1).buttons, ["Preview Deployment"]);

  text = await report("SAP only");
  a.match(text, /Repository content: Unknown\n\npresence only: 3 files/);
});
test("live index: a refusal is recorded, shown and part of the run (mock)", async (t) => {
  const x = await deployedApp(t, ({ sap }) => {
    const read = sap.read;
    sap.read = async (url) => {
      const r = await read.call(sap, url);
      return /objects\/ZAPP\/content/.test(url)
        ? {
            ...r,
            body: String(r.body).replace(
              "</feed>",
              '<link rel="appindex" href="/sap/bc/adt/filestore/ui5-bsp/appindex/ZAPP"/></feed>',
            ),
          }
        : r;
    };
    sap.other = (m, p) => /appindex/.test(p) && { status: 403 };
  });
  const { ed } = x;
  const h = history(ed)[0];
  a.equal(h.index.state, "warning");
  a.match(h.index.text, /was not permitted/);
  a.ok(h.end);
  a.match(
    ed.messages.at(-1).text,
    /^Application index for ZAPP: Deployed & verified, but .* was not permitted/,
  );
  const rows = ed.rows();
  a.deepEqual(
    [rows[0].label, rows[1].label],
    ["Deployed 3 files", "Application index"],
  );
  a.match(
    ed.trees.fdm3.getChildren()[0].tooltip,
    /\nApplication index: warning · /,
  );
});

// The Transports view (src/transports.ts; test/transports.test.cjs).
const xmlList = (...requests) =>
  "<root><workbench><modifiable>" +
  requests
    .map(
      ([n, task, ...apps]) =>
        `<request number="${n}" desc="My work" owner="DEVELOPER" status="D"><task number="${task}" owner="DEVELOPER" status="D">${apps
          .map((x) => `<abap_object pgmid="R3TR" type="WAPA" name="${x}"/>`)
          .join("")}</task></request>`,
    )
    .join("") +
  "</modifiable></workbench></root>";
const flat = (rows) => rows.flatMap((r) => [r, ...flat(r.children ?? [])]);
test("live transports: nothing is asked before the view is looked at; then one list (mock)", async (t) => {
  const { ed, root, sap, seen } = await setup(t, "ZDEMO");
  const [one] = sap.requests;
  const task = "D01K900077";
  const lists = [];
  sap.list = (q) => {
    lists.push([q.get("user"), q.get("targets")]);
    return { status: 200, body: xmlList([one, task, "ZAPP"]) };
  };
  ed.answers.push(
    "DEV 100",
    0,
    "New BSP application",
    "ZAPP",
    "$(edit) Enter package name…",
    "ZDEMO",
    "Test app",
    one,
    "Continue",
  );
  await ed.run("fdm.full", { label: "", root });
  a.equal(history(ed)[0].result, "Verified");
  a.deepEqual(lists, [], "the view was never opened");

  const view = () => ed.trees.fdm4.getChildren();
  let rows = await view();
  a.deepEqual(lists, [["DEVELOPER", "true"]]);
  a.deepEqual(
    rows.map((r) => [r.label, r.description]),
    [
      [
        "Your modifiable requests on DEV 100",
        "candidate SAP service, not live-tested",
      ],
      [one, "My work · modifiable"],
      ["FioriOps deployments", "from History, not from SAP"],
    ],
  );
  a.match(rows[1].tooltip, /SAP transport list$/);
  await view();
  a.equal(lists.length, 1, "looked at again: not read again");
  const app = async () =>
    flat(await view()).find(
      (r) =>
        r.label === "ZAPP" &&
        /run|·/.test(r.description) &&
        !/^R3TR/.test(r.description),
    );
  a.equal((await app()).description, "1 run · not checked on SAP");

  // Inspect uses the list that was read.
  seen.length = ed.messages.length = 0;
  const row = flat([rows[2]]).find((r) => r.label === one);
  a.equal(row.context, "request");
  ed.answers.push(undefined);
  await ed.run("fdm.inspectRequest", row);
  a.deepEqual(seen, []);
  a.equal(
    (await app()).description,
    "confirmed · R3TR WAPA ZAPP in task " + task,
  );
  a.match(
    ed.messages.at(-1).detail,
    /^ZAPP: confirmed · .*\n\nPassing the request number proves only/s,
  );

  await ed.run("fdm.copyRequest", row);
  a.equal(ed.clipboard, one);
  ed.answers.push(0);
  await ed.run("fdm.requestHistory", row);
  a.ok(ed.executed.some((e) => e.name === "fdm3.focus"));
  a.deepEqual(seen, []);

  // Released on SAP: no longer in the list after Refresh.
  sap.list = () => ({ status: 200, body: xmlList() });
  await ed.run("fdm.transports");
  rows = await view();
  a.equal(rows[1].label, "No modifiable requests");
  ed.answers.push(undefined);
  await ed.run("fdm.inspectRequest", row);
  a.match(
    (await app()).description,
    /^unknown · not in your list of modifiable requests/,
  );
  a.match(
    ed.messages.at(-1).detail,
    /Check request D01K9\d{5} in SE09 or SE10/,
  );

  // A later deployment marks the list; nothing is sent for that.
  editCode(root);
  await new Promise((r) => setTimeout(r, 5));
  ed.answers.push("Deploy");
  await ed.run("fdm.incremental");
  seen.length = 0;
  a.ok(
    (await view()).some((r) => r.label === "Deployed since loading · Refresh"),
  );
  a.deepEqual(seen, []);
});
test("live transports: a refused, missing or broken list is never an empty one (mock)", async (t) => {
  const { ed, sap, seen } = await setup(t, "ZDEMO");
  const view = async () =>
    (await ed.trees.fdm4.getChildren()).map((r) => [r.label, r.description]);
  for (const [reply, text] of [
    [{ status: 403 }, /[Aa]uthori[sz]ation/],
    [{ status: 404 }, /^This SAP system does not list transport requests\.$/],
    [{ status: 406 }, /./],
    [{ status: 200, body: "<root><request" }, /could not be read safely/],
    [
      { status: 200, body: "<root>" + " ".repeat(1024 * 1024) + "</root>" },
      /could not be read safely/,
    ],
  ]) {
    sap.list = () => reply;
    await ed.run("fdm.transports");
    const rows = await view();
    a.equal(rows.length, 2, JSON.stringify(rows));
    a.equal(rows[1][0], "The requests could not be listed");
    a.match(rows[1][1], text);
  }
  a.ok(seen.every((s) => s.startsWith("GET ")));
});
test("live transports: the lock check sends one check and nothing that writes (mock)", async (t) => {
  const { ed, sap, seen } = await setup(t, "ZDEMO");
  const [one] = sap.requests;
  sap.exists();
  const check = async (name) => {
    seen.length = ed.messages.length = 0;
    ed.answers.push(name, undefined);
    await ed.run("fdm.checkLock");
    a.equal(ed.answers.length, 0);
    a.deepEqual(
      seen.filter((s) => !s.startsWith("GET ")),
      ed.messages.at(-1).detail.startsWith("Package")
        ? ["POST /sap/bc/adt/cts/transportchecks"]
        : [],
    );
    return ed.messages.at(-1).detail;
  };
  a.match(await check("zapp"), /^Package: ZDEMO\nNo transport lock\./);
  sap.lockedIn = one;
  a.match(await check("ZAPP"), new RegExp("\nLocked in " + one));
  a.match(await check("ZNONE"), /^ZNONE was not found on DEV 100\./);
});

// Findings of the 1.0 reviews (docs/reviews/1.0-ux.md, 1.0-security.md).
test("review U1, S2: the one question names what it overwrites, and Enter does not", async (t) => {
  const { ed, root, sap } = await setup(t);
  await first(ed, root);
  sap.external("Component.js", Buffer.from("// theirs\n"));
  sap.external(P, Buffer.from("// their preload\n"));
  editCode(root);
  await ed.run("fdm.preview", { label: "", root });
  // One file is asked for too.
  ed.answers.push(undefined);
  await ed.run("fdm.keepLocal", conflictRow(ed, "Component.js"));
  a.ok(conflictRow(ed, "Component.js"), "not confirmed: still a conflict");
  ed.answers.push("Continue");
  await ed.run("fdm.keepLocal", conflictRow(ed, "Component.js"));
  ed.messages.length = sap.log.length = 0;
  ed.answers.push(undefined);
  await ed.run("fdm.incremental");
  const q = ed.messages.find((m) => /^Deploy to DEV 100\?/.test(m.text));
  a.match(
    q.detail,
    /Overwrites 2 files changed on SAP: .*Component-preload\.js/,
  );
  a.match(q.detail, /Component\.js/);
  a.doesNotMatch(q.detail, /0 conflicts/);
  a.deepEqual(q.buttons, ["Compare", "Deploy"]);
  a.deepEqual(puts(sap), []);
  // The Deploy button of the plan counts them the same way.
  ed.messages.length = 0;
  ed.answers.push("Continue");
  const deploy = ed.rows().find((r) => r.command === "fdm.deploy");
  await ed.run(deploy.command, ...deploy.args);
  a.ok(says(ed, /^Overwrite 2 files that changed on SAP\?/));
  a.equal(history(ed)[0].result, "Verified");
  // Deployed: the next one overwrites nothing of others.
  editAgain(root);
  ed.messages.length = 0;
  ed.answers.push("Deploy");
  await ed.run("fdm.incremental");
  a.match(ed.messages[0].detail, /0 conflicts/);
  a.equal(history(ed)[0].result, "Verified");
});
/** A clicked button runs its command on its own: waits for what it does. */
async function until(done) {
  for (let i = 0; i < 400 && !done(); i++)
    await new Promise((r) => setTimeout(r, 25));
  a.ok(done(), String(done));
}
const editAgain = (root) =>
  fs.appendFileSync(webapp(root, "Component.js"), "// again\n");
test("review U2: an interrupted run shows what is left and the button to continue", async (t) => {
  const { ed, root, sap } = await setup(t);
  await first(ed, root);
  editCode(root);
  const write = sap.write;
  let n = 0;
  sap.write = async function (...x) {
    return n++
      ? { status: 500, headers: {}, body: Buffer.alloc(0) }
      : write.apply(this, x);
  };
  ed.messages.length = 0;
  ed.answers.push("Deploy");
  await ed.run("fdm.incremental");
  sap.write = write;
  const [h] = history(ed);
  a.equal(h.result, "Interrupted");
  const rows = ed.rows();
  a.equal(rows[0].label, "Continue Deployment");
  a.deepEqual(rows[0].args[0].journal, h.id);
  a.ok(rows.some((r) => r.label === "Uploaded (1)"));
  a.deepEqual(
    rows.find((r) => r.label === "Not uploaded (1)").children[0].description,
    "not uploaded",
  );
  const m = ed.messages.at(-1);
  a.match(m.text, /^Upload interrupted\. .*Run Continue Deployment/);
  a.deepEqual(m.buttons, ["Continue Deployment"]);
  ed.answers.push("Continue");
  await ed.click(m, "Continue Deployment");
  await until(() => says(ed, /^Deployed and verified/));
  a.equal(ed.answers.length, 0, JSON.stringify(ed.messages));
  a.equal(history(ed)[0].result, "Verified");
});
test("review U3, U5: conflict buttons lead to the changes; leaving Full keeps the conflicts", async (t) => {
  const { ed, root, sap } = await teammate(t, {}, "// mine\n");
  ed.messages.length = 0;
  await ed.run("fdm.preview", { label: "", root });
  const m = ed.messages.at(-1);
  a.deepEqual(m.buttons, ["Show Changes", "Deploy All Files (Full)…"]);
  const status = app(ed);
  a.match(status, /conflicts? to review/);
  ed.asked.length = 0;
  ed.answers.push("Review Conflicts");
  // What the button runs, awaited.
  await ed.run("fdm.full", { label: "", root });
  a.equal(ed.answers.length, 0);
  a.equal(ed.asked.length, 1, JSON.stringify(ed.asked));
  a.equal(app(ed), status);
  a.deepEqual(puts(sap), []);
});
test("review U6: a conflict only in the preload says that Full is the way", async (t) => {
  const { ed, root, sap } = await setup(t);
  await first(ed, root);
  sap.external(P, Buffer.from("// their preload\n"));
  ed.messages.length = 0;
  await ed.run("fdm.preview", { label: "", root });
  a.match(ed.messages.at(-1).text, /Component-preload\.js.*deploy Full/);
  const [row] = ed.rows();
  a.match(row.label, /^Component-preload\.js changed on SAP/);
  a.equal(row.command, "fdm.full");
  ed.answers.push("Continue");
  await ed.run(row.command, ...row.args);
  a.equal(ed.answers.length, 0);
  a.equal(history(ed)[0].result, "Verified");
});
test("review U12: a run stopped before its first write leaves nothing to continue", async (t) => {
  const { ed, root, sap } = await setup(t);
  await first(ed, root);
  editCode(root);
  ed.messages.length = sap.log.length = 0;
  ed.answers.push(() => {
    sap.external("Component.js", Buffer.from("// theirs\n"));
    return "Deploy";
  });
  await ed.run("fdm.incremental");
  const m = ed.messages.at(-1);
  a.match(m.text, /^Remote changed: Component\.js\. Nothing was uploaded\./);
  a.deepEqual(m.buttons, ["Preview Again"]);
  a.deepEqual(puts(sap), []);
  a.doesNotMatch(app(ed), /incomplete/);
  await ed.click(m, "Preview Again");
  await until(() => /changed on SAP|conflict/.test(app(ed)));
});
test("review U9: Preview in the title asks nothing when the target is known", async (t) => {
  const { ed, root } = await setup(t);
  await first(ed, root);
  editCode(root);
  ed.asked.length = 0;
  await ed.run("fdm.preview");
  a.deepEqual(ed.asked, []);
  a.match(ed.rows()[0].label, /^Deploy 2 files/);
});
test("review U10, U11: a connection test and a refused sign-in say what to do", async (t) => {
  const { ed, root, profile } = await setup(t);
  await ed.ctx.secrets.store(profile.id, "wrong");
  ed.answers.push("DEV 100");
  await ed.run("fdm.test");
  a.match(ed.messages.at(-1).text, /^Not connected to DEV 100: Authentication/);
  a.ok(ed.messages.at(-1).buttons.includes("Manage SAP Connections"));
  ed.answers.push("DEV 100", 0, "Existing BSP application", "ZAPP");
  await ed.run("fdm.preview", { label: "", root });
  a.match(ed.messages.at(-1).text, /^Authentication failed.*Reauthenticate/);
  a.deepEqual(ed.messages.at(-1).buttons, ["Manage SAP Connections"]);
  await ed.ctx.secrets.delete(profile.id);
  ed.answers.length = 0;
  ed.answers.push("DEV 100");
  await ed.run("fdm.test");
  a.match(ed.messages.at(-1).text, /^No password is stored/);
});
test("review S4: a run is not called verified when SAP no longer holds one of its files", async (t) => {
  const name = "notes.txt";
  const { ed, root, sap } = await unverified(t, { [name]: "mine\n" });
  const [h] = history(ed);
  a.equal(h.result, "Unverified");
  sap.external(name, Buffer.from("theirs = 1\n"));
  fs.rmSync(webapp(root, name));
  const arg = { label: "", root, journal: h.id };
  ed.answers.push("Continue");
  await ed.run("fdm.retry", arg);
  a.equal(ed.answers.length, 0);
  const was = history(ed).find((x) => x.id === h.id);
  a.equal(was.result, "Unverified");
  a.ok(was.settled, "over, but not verified");
});
test("review S8: continuing a run says when a file changed on SAP since", async (t) => {
  const { ed, root, sap } = await unverified(t);
  sap.external("Component.js", Buffer.from("// theirs\n"));
  ed.messages.length = sap.log.length = 0;
  ed.answers.push(undefined);
  await ed.run("fdm.retry", ed.rows()[0].args[0]);
  a.ok(
    says(ed, /^Overwrite 1 file that changed on SAP\?/),
    JSON.stringify(ed.messages),
  );
  a.deepEqual(puts(sap), []);
});
test("review U15: History names the system, the kind of run and a run that sent nothing", async (t) => {
  const x = await restorable(t);
  x.ed.answers.push("Continue");
  await x.restore();
  const said = () => x.ed.rows("fdm3").map((r) => r.description);
  a.match(said()[0], /^Restore · Verified · \d files? · DEV 100 · /);
  a.match(said()[1], /^Verified · \d files? · DEV 100 · /);
  const { ed, root, sap } = await setup(t);
  await first(ed, root);
  editCode(root);
  ed.answers.push(() => {
    sap.external("Component.js", Buffer.from("// theirs\n"));
    return "Deploy";
  });
  await ed.run("fdm.incremental");
  a.match(
    ed.rows("fdm3")[0].description,
    /^Stopped before the upload · 0 of 2 files · DEV 100 · /,
  );
});
test("review U23: without a connection the error offers to add one", async (t) => {
  const { ed, profile } = await setup(t);
  await ed.ctx.globalState.update("connections", []);
  await ed.run("fdm.test");
  a.deepEqual(ed.messages.at(-1).buttons, ["Add SAP Connection"], profile.name);
});
test("review S7: looking up a BSP, checking a baseline and the diagnostics can be cancelled", async (t) => {
  const { ed, root } = await setup(t, "$TMP", { delay: 15 });
  await first(ed, root);
  const stopped = async (title, run) => {
    ed.cancel.title = title;
    ed.log.length = ed.messages.length = 0;
    await run();
    ed.cancel.title = undefined;
    a.ok(
      ed.progress.some((p) => title.test(p)),
      String(title),
    );
    a.ok(
      ed.log.some((l) => /^Cancelled\./.test(l)),
      JSON.stringify(ed.log),
    );
    a.deepEqual(
      ed.messages.filter((m) => m.level === "error"),
      [],
    );
  };
  await stopped(/^Looking for ZAPP/, async () => {
    ed.answers.push(0, "DEV 100", 0, "Existing BSP application", "ZAPP");
    await ed.run("fdm.deploy");
  });
  await stopped(/^Reading ZAPP again/, () =>
    ed.run("fdm.reconcile", { label: "", root }),
  );
  await stopped(/^Read-only SAP diagnostics/, async () => {
    ed.answers.push("DEV 100", "ZAPP", "No local comparison");
    await ed.run("fdm.diagnostics");
  });
});
test("live: Preview Selected Files writes the chosen file and leaves the other out (mock)", async (t) => {
  const { ed, root, sap } = await setup(t);
  ed.settings["fdm.keepCommonVersions"] = true;
  fs.writeFileSync(webapp(root, "a.json"), "{}\n");
  fs.writeFileSync(webapp(root, "b.json"), "{}\n");
  await first(ed, root);
  fs.writeFileSync(webapp(root, "a.json"), '{"a":1}\n');
  fs.writeFileSync(webapp(root, "b.json"), '{"b":1}\n');
  await ed.run("fdm.preview", { label: "", root });
  ed.answers.push(["a.json"]);
  await ed.run(
    "fdm.previewSelected",
    ed.rows().find((r) => /^Upload/.test(r.label)),
  );
  sap.log.length = 0;
  ed.answers.push("Continue");
  const row = ed.rows().find((r) => r.command === "fdm.deploy");
  await ed.run(row.command, ...row.args);
  a.equal(ed.answers.length, 0, JSON.stringify(ed.messages));
  a.equal(history(ed)[0].result, "Verified");
  a.ok(puts(sap).includes("PUT a.json"), sap.log.join());
  a.ok(!puts(sap).includes("PUT b.json"));
  a.match(sap.files.get("b.json").bytes.toString(), /^\{\}/);
});
test("review U1: a kept file that is pulled later, or left out of a selection, is counted rightly", async (t) => {
  const { ed, root, sap } = await setup(t);
  ed.settings["fdm.keepCommonVersions"] = true;
  fs.writeFileSync(webapp(root, "a.json"), "{}\n");
  fs.writeFileSync(webapp(root, "b.json"), "{}\n");
  await first(ed, root);
  const keep = async () => {
    sap.external("a.json", Buffer.from('{"theirs":1}\n'));
    fs.writeFileSync(webapp(root, "a.json"), '{"a":1}\n');
    await ed.run("fdm.preview", { label: "", root });
    ed.answers.push("Continue");
    await ed.run("fdm.keepLocal", conflictRow(ed, "a.json"));
    await ed.run("fdm.preview", { label: "", root });
  };
  const question = async () => {
    ed.messages.length = 0;
    ed.answers.push(undefined);
    await ed.run("fdm.incremental", { label: "", root });
    return ed.messages[0].text;
  };
  await keep();
  a.match(await question(), /^Overwrite 1 file that changed on SAP\?/);
  // SAP changed once more and is pulled: a new edit replaces nothing of others.
  sap.external("a.json", Buffer.from('{"theirs":3}\n'));
  await ed.run("fdm.preview", { label: "", root });
  const row = ed
    .rows()
    .flatMap((r) => r.children ?? [])
    .find((r) => r.label === "a.json");
  ed.answers.push("Continue");
  await ed.run("fdm.pullFile", row);
  a.match(fs.readFileSync(webapp(root, "a.json"), "utf8"), /theirs/);
  fs.writeFileSync(webapp(root, "a.json"), '{"a":2}\n');
  a.match(await question(), /^Deploy \d files? to ZAPP\?/);
  // Kept again, but only the other file is deployed: still told next time.
  sap.external("a.json", Buffer.from('{"theirs":2}\n'));
  await keep();
  fs.writeFileSync(webapp(root, "b.json"), '{"b":1}\n');
  await ed.run("fdm.preview", { label: "", root });
  ed.answers.push(["b.json"]);
  await ed.run(
    "fdm.previewSelected",
    ed.rows().find((r) => /^Upload/.test(r.label)),
  );
  ed.answers.push("Continue");
  const deploy = ed.rows().find((r) => r.command === "fdm.deploy");
  await ed.run(deploy.command, ...deploy.args);
  a.equal(history(ed)[0].result, "Verified", JSON.stringify(ed.messages));
  a.match(await question(), /^Overwrite 1 file that changed on SAP\?/);
});
test("live: Use SAP Version as Baseline on a new BSP warns and reads nothing twice", async (t) => {
  const { ed } = await setup(t);
  ed.answers.push(0, "DEV 100", 0, "New BSP application");
  ed.answers.push("ZAPP", "$TMP", "Test app");
  await ed.run("fdm.reconcile");
  a.equal(ed.answers.length, 0, JSON.stringify(ed.asked));
  a.match(ed.messages.at(-1).text, /^SAP's files differ from yours/);
  a.ok(!ed.progress.some((p) => /^Reading ZAPP again/.test(p)));
});

test("live transport: the preload alone goes into the request; interrupted, Continue Deployment writes that file only", async (t) => {
  const { ed, root, sap, created } = await setup(t, "ZDEMO");
  ed.answers.push(
    "DEV 100",
    0,
    "New BSP application",
    "ZAPP",
    "$(edit) Enter package name…",
    "ZDEMO",
    "Test app",
    "$(add) Create new transport request…",
    "ZAPP: test",
    "Continue",
    "Continue",
  );
  await ed.run("fdm.full", { label: "", root });
  a.equal(history(ed)[0].result, "Verified", JSON.stringify(ed.messages));
  sap.external("Component-preload.js", Buffer.from("// their preload\n"));
  await ed.run("fdm.preview", { label: "", root });
  sap.log.length = sap.params.length = ed.messages.length = 0;
  const { write } = sap;
  sap.write = async () => ({
    status: 500,
    headers: {},
    body: Buffer.from("<message>Not today</message>"),
  });
  ed.answers.push("Continue");
  await ed.run("fdm.replacePreload", conflictRow(ed, "Component-preload.js"));
  sap.write = write;
  a.equal(history(ed)[0].result, "Interrupted");
  a.deepEqual(history(ed)[0].planned, ["Component-preload.js"]);
  a.ok(ed.messages.some((m) => /D01K900100/.test(m.detail)));
  // The command is not offered while the run is open; continuing it is.
  ed.answers.push("Continue");
  await ed.run("fdm.retry", { label: "", root });
  a.equal(ed.answers.length, 0, "every scripted answer was asked");
  a.equal(history(ed)[0].result, "Verified");
  a.deepEqual(sap.log, ["PUT Component-preload.js"]);
  a.deepEqual(
    sap.params.map((p) => p.corrNr),
    ["D01K900100"],
  );
  a.deepEqual(created, ["D01K900100"], "no second request");
});

test("live transport: another application's request in the same package is never used without asking", async (t) => {
  const { ed, root, sap, profile } = await setup(t, "ZDEMO");
  // Another window deployed another application into this request.
  sap.requests.push("D01K900055", "D01K900056");
  await ed.ctx.globalState.update("req" + profile.id + "ZDEMO", "D01K900055");
  ed.answers.push(
    "DEV 100",
    0,
    "New BSP application",
    "ZAPP",
    "$(edit) Enter package name…",
    "ZDEMO",
    "Test app",
  );
  await ed.run("fdm.preview", { label: "", root });
  a.equal(ed.answers.length, 0, "every scripted answer was asked");
  // The target is known now; its request was never chosen. Dismissed: stop.
  sap.log.length = 0;
  ed.asked.length = 0;
  ed.answers.push(undefined);
  await ed.run("fdm.full", { label: "", root });
  a.equal(ed.asked.length, 1, JSON.stringify(ed.asked));
  a.match(JSON.stringify(ed.asked[0]), /Transport request for ZAPP in ZDEMO/);
  a.deepEqual(sap.log, []);
  ed.answers.push("D01K900056", "Continue");
  await ed.run("fdm.full", { label: "", root });
  a.equal(ed.answers.length, 0, JSON.stringify(ed.messages));
  a.equal(history(ed)[0].target.request, "D01K900056");
  a.ok(sap.params.every((p) => p.corrNr === "D01K900056"));
  // The same application again: its own request, named in the confirmation.
  await ed.ctx.globalState.update("req" + profile.id + "ZDEMO", "D01K900055");
  fs.appendFileSync(path.join(root, "webapp", "Component.js"), "\n// edit\n");
  ed.asked.length = 0;
  ed.answers.push("Continue");
  await ed.run("fdm.full", { label: "", root });
  a.equal(ed.answers.length, 0, JSON.stringify(ed.messages));
  a.equal(ed.asked.length, 1);
  a.match(ed.asked[0].title, / to ZAPP in transport request D01K900056\?$/);
  a.equal(history(ed)[0].target.request, "D01K900056");
  // Where it went stays in view, for each run and for the application.
  for (const r of ed.rows("fdm3")) a.match(r.description, / · D01K900056 · /);
  a.match(ed.rows("fdm3")[0].tooltip, /Transport request: D01K900056/);
  a.match(ed.rows("fdm0")[0].description, / · last sent to D01K900056$/);
  a.match(ed.rows("fdm0")[0].tooltip, /Last transport request: D01K900056/);
});

const transportAnswers = [
  "DEV 100",
  0,
  "New BSP application",
  "ZAPP",
  "$(edit) Enter package name…",
  "ZDEMO",
  "Test app",
];

test("retry refuses a different transport lock after the first file", async (t) => {
  const { ed, root, sap, created } = await setup(t, "ZDEMO"),
    [one, two] = sap.requests;
  ed.answers.push(...transportAnswers, one, "Continue");
  await ed.run("fdm.full", { label: "", root });
  editCode(root);
  const write = sap.write;
  let n = 0;
  sap.write = async function (...args) {
    return n++
      ? { status: 500, headers: {}, body: Buffer.alloc(0) }
      : write.apply(this, args);
  };
  ed.answers.push("Deploy");
  await ed.run("fdm.incremental");
  sap.write = write;
  const h = history(ed)[0];
  a.equal(h.result, "Interrupted");
  a.deepEqual(h.completed, ["Component.js"]);
  a.equal(h.target.request, one);
  sap.params.length = 0;
  ed.messages.length = 0;
  sap.lockedIn = two;
  ed.answers.push("Continue");
  await ed.run("fdm.retry", { label: "", root });
  a.deepEqual(sap.params, []);
  a.deepEqual(created, []);
  a.equal(history(ed)[0].id, h.id);
  a.ok(
    ed.messages.some(
      (m) =>
        m.text.includes(one) && m.text.includes(two) && m.text.includes("SE09"),
    ),
  );
  sap.lockedIn = "";
  await ed.run("fdm.retry", { label: "", root });
  a.deepEqual(
    sap.params.map((p) => p.corrNr),
    [one],
  );
  a.equal(history(ed)[0].result, "Verified");
});

test("a connection removed during creation confirmation blocks the transport itself", async (t) => {
  const { ed, root, sap, created } = await setup(t, "ZDEMO");
  ed.answers.push(
    ...transportAnswers,
    "$(add) Create new transport request…",
    "ZAPP test",
    async () => {
      await ed.ctx.globalState.update("connections", []);
      return "Continue";
    },
    "Continue",
  );
  await ed.run("fdm.full", { label: "", root });
  a.deepEqual(created, []);
  a.deepEqual(sap.params, []);
  a.ok(says(ed, /changed or deleted/));
});

test("removing the saved connection between writes stops the preload", async (t) => {
  const { ed, root, sap } = await setup(t);
  await first(ed, root);
  editCode(root);
  sap.log.length = 0;
  const write = sap.write;
  sap.write = async function (...args) {
    const reply = await write.apply(this, args);
    await ed.ctx.globalState.update("connections", []);
    return reply;
  };
  ed.answers.push("Deploy");
  await ed.run("fdm.incremental");
  a.ok(says(ed, /changed or deleted/));
  a.deepEqual(puts(sap), ["PUT Component.js"]);
  a.equal(history(ed)[0].result, "Interrupted");
  a.deepEqual(history(ed)[0].completed, ["Component.js"]);
});

function readinessChild(ed, label) {
  return ed
    .rows()
    .find((r) => r.label === "Readiness")
    .children.find((r) => r.label === label);
}

test("readiness reuses the transport response and updates recovery without a second preview", async (t) => {
  const { root, ed, sap, seen } = await setup(t, "ZDEMO");
  ed.answers.push(...transportAnswers, sap.requests[0], "Continue");
  await ed.run("fdm.full", { label: "", root });
  editCode(root);
  seen.length = 0;
  await ed.run("fdm.preview", { label: "", root });
  const child = (label) => readinessChild(ed, label);
  a.match(child("Request and lock").description, /D01K900001/);
  a.match(child("Write access").description, /Previously verified/);
  a.equal(child("Recovery").command, "fdm.snapshots");
  a.match(child("Recovery").description, /Disabled/);
  a.equal(seen.filter((p) => p.includes("cts/transportchecks")).length, 1);
  a.ok(!seen.some((l) => /^(PUT|POST .*filestore)/.test(l)));
  seen.length = 0;
  ed.answers.push(
    "Keep encrypted copies of overwritten SAP files",
    "64 MiB",
    "7 days",
    "Continue",
  );
  await ed.run(child("Recovery").command, child("Recovery"));
  a.match(child("Recovery").description, /Enabled · 2 files/);
  a.deepEqual(seen, []);
});

test("readiness replaces previous write success with a later SAP refusal", async (t) => {
  const { root, ed, sap } = await setup(t);
  await first(ed, root);
  editCode(root);
  sap.write = async () => ({ status: 403, headers: {}, body: Buffer.alloc(0) });
  ed.answers.push("Deploy");
  await ed.run("fdm.incremental");
  a.equal(history(ed)[0].writeRefused, true);
  await ed.run("fdm.preview", { label: "", root });
  a.match(readinessChild(ed, "Write access").description, /Last write refused/);
  a.equal(readinessChild(ed, "Request and lock"), undefined);
});
