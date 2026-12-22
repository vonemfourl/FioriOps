// The registered commands against a loopback HTTPS SAP (test/fake-sap.cjs):
// the live paths of run(), through the real session, filestore and CTS code.
// Each scenario's trace (questions, messages, log, tree, SAP requests) must
// equal its file in test/traces; UPDATE_TRACES=1 writes them instead.
const test = require("node:test"),
  a = require("node:assert/strict"),
  fs = require("node:fs"),
  os = require("node:os"),
  path = require("node:path");
const { editor, load } = require("./vscode-fake.cjs");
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

async function setup(t, pkg = "$TMP") {
  const { ws, root } = workspace();
  t.after(() => fs.rmSync(ws, { recursive: true, force: true }));
  const srv = await serve(t, undefined, { password: "secret" });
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
    ["PUT Component.js", "PUT Component-preload.js"],
  );
  golden("live-tmp-incremental", trace(ed, root, seen, profile));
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
  // From the Command Palette: every choice is asked.
  await ed.run("fdm.preview");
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
  fs.appendFileSync(path.join(root, "webapp", "Component.js"), "\n// edit\n");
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
  sap.external("extra.js", Buffer.from("// only on SAP\n"));
  await ed.run("fdm.preview", { label: "", root });
  const row = ed
    .rows()
    .flatMap((r) => r.children ?? [])
    .find((r) => r.label === "extra.js");
  ed.answers.push("Continue");
  await ed.run("fdm.pullFile", row);
  a.ok(fs.existsSync(webapp(root, "extra.js")));
  ed.messages.length = 0;
  sap.log.length = 0;
  await ed.run("fdm.incremental", { label: "", root });
  a.deepEqual(sap.log, []);
  a.ok(ed.messages.some((m) => /1 file changed on SAP/.test(m.text)));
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

test("live transport: a pinned retry whose request was released asks for a request", async (t) => {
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
  ed.answers.push(undefined);
  await ed.click(note, "Continue Deployment");
  a.deepEqual(
    ed.asked.map((x) => x.title),
    ["Transport request for ZAPP in ZDEMO"],
  );
  a.ok(!seen.some((x) => x.startsWith("PUT")));
});

// Spec 026.
const app = (ed) => ed.rows("fdm0")[0].description;

test("live: a save after a cancelled deployment sends nothing and shows the incomplete deployment", async (t) => {
  const { ed, root, seen } = await setup(t);
  const file = webapp(root, "Component.js");
  await first(ed, root);
  const original = fs.readFileSync(file);
  fs.appendFileSync(file, "\n// edited\n");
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
  await ed.run("fdm.preview");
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
