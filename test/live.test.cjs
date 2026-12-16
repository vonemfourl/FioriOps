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
  const srv = await serve(t);
  srv.sap.pkg = pkg;
  const ed = editor(ws);
  await ed.ctx.globalState.update("connections", [srv.profile]);
  await ed.ctx.globalState.update("active", srv.profile.id);
  await ed.ctx.secrets.store(srv.profile.id, "secret");
  const { api } = load(ed);
  await api.refresh;
  return { ed, root, ...srv };
}

const history = (ed) => ed.ctx.workspaceState.get("history", []);

test("live $TMP: Full creates ZAPP, then an edit deploys one file", async (t) => {
  const { ed, root, sap, seen, created, profile } = await setup(t);
  // System, source, BSP name, package, description; no request for $TMP.
  ed.answers.push("DEV 100", 0, "ZAPP", "$TMP", "Test app", "Continue");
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

test("live transport: Preview creates nothing; Full creates a request after the plan and records every file in it", async (t) => {
  const { ed, root, sap, seen, created, profile } = await setup(t, "ZDEMO");
  ed.answers.push(
    "DEV 100",
    0,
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
  ed.answers.push("DEV 100", 0, "ZAPP", "$TMP", "Test app");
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
