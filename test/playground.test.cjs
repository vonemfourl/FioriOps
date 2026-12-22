// The demo: its fixtures, its rules, and the whole tutorial with every way
// out of the process watched (test/tripwire.cjs).
const test = require("node:test"),
  a = require("node:assert/strict"),
  fs = require("node:fs"),
  os = require("node:os"),
  path = require("node:path");
const Module = require("node:module");
const { snapshot, digest } = require("../out/build");
const { SIM_BODY_CHARS } = require("../out/core");
const d = require("../out/demo");
const { tripwire } = require("./tripwire.cjs");
const { editor, load } = require("./vscode-fake.cjs");
const { project, sample, states } = require("./playground-fixtures.cjs");
const {
  CONTROLLER,
  STEP3,
  STEP5,
  clean,
  demo,
  demoWindow,
  openDemo,
} = require("./demo.cjs");

const P = "Component-preload.js";
const walk = (dir) =>
  fs
    .readdirSync(dir, { withFileTypes: true })
    .flatMap((e) =>
      e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)],
    );
const last = (x) => x.st.get("history")[0];
const uploads = (x) => last(x).completed.toSorted();
/** Runs a command and answers its confirmation. */
async function confirmed(x, button, command, ...args) {
  x.ed.answers.push(button);
  await x.ed.run(command, ...args);
  a.deepEqual(x.ed.answers, [], JSON.stringify(x.ed.asked.slice(-3)));
}
const deployAll = (x) =>
  confirmed(x, "Continue", "fdm.full", { label: "", root: x.root });

test("every state of the tutorial has its bundle", async (t) => {
  const builds = new Set();
  for (const name of Object.keys(states())) {
    const root = project(name);
    t.after(() => fs.rmSync(root, { recursive: true, force: true }));
    const { files } = await snapshot(root);
    const f = path.join(sample, "builds", d.fingerprint(files) + ".js");
    a.ok(fs.existsSync(f), name + ": run test/playground-fixtures.cjs");
    builds.add(path.basename(f));
    if (name === "teammate") {
      const remote = (n) => fs.readFileSync(path.join(sample, "remote", n));
      a.ok(remote(CONTROLLER).equals(files.get(CONTROLLER)));
      a.ok(remote(P).equals(fs.readFileSync(f)));
    }
  }
  a.deepEqual(new Set(fs.readdirSync(path.join(sample, "builds"))), builds);
});

test("the tutorial gives exactly the edits that have bundles", () => {
  const text = fs.readFileSync(path.join(sample, "TUTORIAL.md"), "utf8");
  for (const line of [...STEP3(), ...STEP5()]) a.ok(text.includes(line), line);
  const { commands } = require("../package.json").contributes;
  for (const [, name] of text.matchAll(/\*\*(Demo: [^*]+)\*\*/g))
    a.ok(
      commands.some((c) => c.title === name.replace(/\.$/, "")),
      name,
    );
  const file = JSON.parse(
    fs.readFileSync(path.join(sample, "fdm.config.json"), "utf8"),
  );
  a.deepEqual(file, {
    bsp: d.DEMO.bsp,
    package: d.DEMO.pkg,
    description: d.DEMO.description,
    source: d.DEMO.source,
  });
});

test("the sample is small, has stable bytes and fits the Simulator", () => {
  const files = walk(sample);
  let sum = 0;
  for (const f of files) {
    const b = fs.readFileSync(f);
    sum += b.length;
    a.ok(b.toString("base64").length < SIM_BODY_CHARS, f);
    a.ok(!b.includes("\r\n"), f + " has CRLF");
  }
  a.ok(sum <= 256 * 1024, String(sum));
  a.match(
    fs.readFileSync(path.join(__dirname, "..", ".gitattributes"), "utf8"),
    /^samples\/playground\/\*\* -text$/m,
  );
});

test("a demo is known by its real path alone", (t) => {
  const storage = fs.realpathSync.native(
    fs.mkdtempSync(path.join(os.tmpdir(), "fdm-place-")),
  );
  t.after(() => fs.rmSync(storage, { recursive: true, force: true }));
  const inside = path.join(storage, "playground", "1", "zpurchase");
  a.equal(d.inDemo({ storage }, inside), false, "nothing there yet");
  fs.mkdirSync(inside, { recursive: true });
  a.equal(d.inDemo({ storage }, inside), true);
  a.equal(d.inDemo({ storage }, path.join(storage, "playground")), false);
  a.equal(d.inDemo({ storage }, path.join(storage, "playgroundX/1")), false);
  // The sample copied elsewhere is an ordinary project.
  a.equal(d.inDemo({ storage }, sample), false);
});

test("the sample build starts nothing and refuses every other edit", async (t) => {
  const wire = tripwire(t);
  const asked = [];
  const real = Module._resolveFilename;
  Module._resolveFilename = (name, ...r) => (
    asked.push(name),
    real(name, ...r)
  );
  t.after(() => (Module._resolveFilename = real));
  const root = project("start");
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const built = await d.sampleBuild(root, sample);
  a.match(built.build, /^sample:[0-9a-f]{64}$/);
  a.ok(built.files.has(P));
  await built.verify();
  a.deepEqual(wire.seen, wire.quiet);
  a.deepEqual(
    asked.filter((n) => n.includes("@ui5")),
    [],
  );
  const f = path.join(root, "webapp", CONTROLLER);
  fs.appendFileSync(f, "\n");
  await a.rejects(built.verify(), /Local files changed/);
  await a.rejects(d.sampleBuild(root, sample), { message: d.OUTSIDE });
});

test("Try the Interactive Demo copies the sample into a new folder each time", async (t) => {
  const ed = await clean(t);
  const one = await openDemo(ed);
  a.deepEqual(one.options, { forceNewWindow: true });
  const base = path.join(ed.ctx.globalStorageUri.fsPath, "playground");
  a.equal(one.root, path.join(base, "1", "zpurchase"));
  const names = walk(one.root).map((f) => path.relative(one.root, f));
  a.deepEqual(names.map((n) => n.replaceAll("\\", "/")).sort(), [
    "TUTORIAL.md",
    "fdm.config.json",
    "webapp/Component.js",
    "webapp/controller/Main.controller.js",
    "webapp/i18n/i18n.properties",
    "webapp/index.html",
    "webapp/manifest.json",
    "webapp/view/Main.view.xml",
  ]);
  for (const n of names)
    a.ok(
      fs
        .readFileSync(path.join(one.root, n))
        .equals(fs.readFileSync(path.join(sample, n))),
      n,
    );
  fs.writeFileSync(path.join(one.root, "webapp", "mine.txt"), "mine");
  a.equal((await openDemo(ed)).root, path.join(base, "2", "zpurchase"));
  a.ok(fs.existsSync(path.join(one.root, "webapp", "mine.txt")));
});

test("no demo folder when the storage cannot be written", async (t) => {
  const ed = await clean(t);
  const dir = ed.ctx.globalStorageUri.fsPath;
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "playground"), "a file in the way");
  const { root } = await openDemo(ed);
  a.equal(root, undefined);
  a.match(ed.messages.at(-1).text, /The demo folder could not be created\./);
});

test("the whole tutorial, offline: deploy, edit, conflict, merge, look back", async (t) => {
  const wire = tripwire(t);
  const x = await demo(t, { wire });
  const { ed, root, edit } = x;
  // Step 1: the tutorial opens once, the row names its target.
  const opened = () =>
    ed.executed.filter(
      (e) =>
        e.name === "vscode.open" && e.args[0].fsPath.endsWith("TUTORIAL.md"),
    ).length;
  a.equal(opened(), 1);
  const [app] = ed.trees.fdm0.getChildren();
  a.match(app.label + " " + app.description, /zpurchase.*Simulation · sample/);

  // Step 2: the row's click previews and asks nothing.
  await ed.run("fdm.preview", { label: "", root });
  a.deepEqual(ed.asked, []);
  a.ok(ed.progress.includes("Simulation · sample build"));
  const rows = JSON.stringify(ed.rows());
  // The demo has no system to choose.
  a.doesNotMatch(rows, /Preview on SAP/);
  a.match(rows, /Main\.controller\.js/);
  await deployAll(x);
  a.equal(last(x).result, "Verified");
  a.equal(last(x).target.bsp, "ZPURCHASE");
  a.equal(last(x).target.system, "SIM");
  a.equal(last(x).snapshot?.state, "off");

  // Steps 3 and 4: the two files, then nothing.
  edit(...STEP3());
  await confirmed(x, "Deploy", "fdm.incremental");
  a.deepEqual(uploads(x), [P, CONTROLLER].toSorted());
  a.equal(last(x).result, "Verified");
  const runs = x.st.get("history").length;
  await ed.run("fdm.incremental");
  a.equal(x.st.get("history").length, runs, "nothing to upload");

  // Step 5: the teammate's change meets another one here.
  await ed.run("fdm.playgroundTeammate");
  edit(...STEP5());
  await ed.run("fdm.preview", { label: "", root });
  const conflict = ed
    .rows()
    .flatMap((r) => r.children ?? [])
    .find((r) => r.label === CONTROLLER);
  a.match(JSON.stringify(conflict), /conflict/i);

  // Step 6: pull, make the change again, deploy.
  ed.answers.push("Continue");
  await ed.run("fdm.pullFile", conflict);
  a.deepEqual(ed.answers, [], JSON.stringify(ed.asked.slice(-2)));
  a.match(fs.readFileSync(x.file, "utf8"), /List refreshed/);
  edit(...STEP5());
  const { files } = await snapshot(root);
  a.ok(
    fs.existsSync(path.join(sample, "builds", d.fingerprint(files) + ".js")),
  );
  await confirmed(x, "Deploy", "fdm.incremental");
  a.equal(last(x).result, "Verified");
  a.deepEqual(uploads(x), [P, CONTROLLER].toSorted());

  // Step 7: metadata only.
  a.equal(last(x).snapshot?.state, "off");
  a.deepEqual(wire.seen, wire.quiet);
});

test("an edit outside the tutorial stops before anything is planned", async (t) => {
  const x = await demo(t);
  fs.appendFileSync(x.file, "// mine\n");
  await x.ed.run("fdm.preview", { label: "", root: x.root });
  a.ok(x.ed.messages.at(-1).text.includes(d.OUTSIDE));
  a.equal(x.st.get("history"), undefined);
});

test("saved connections, settings and snapshots do not reach the demo", async (t) => {
  const wire = tripwire(t);
  const first = await clean(t, wire);
  const { root } = await openDemo(first);
  const p = {
    id: "p1",
    name: "DEV",
    url: "https://sap.example.com",
    client: "100",
    user: "DEVELOPER",
    timeout: 5000,
  };
  const x = await demoWindow(t, first, root, { wire, connections: [p] });
  const g = x.ed.ctx.globalState;
  await g.update("active", p.id);
  await g.update("snapshotPolicy", {
    mode: "content",
    quotaMiB: 256,
    days: 30,
  });
  x.ed.settings["fdm.keepCommonVersions"] = true;
  // Even a project file that names another target.
  fs.writeFileSync(
    path.join(root, "fdm.config.json"),
    JSON.stringify({ bsp: "ZOTHER", client: "100", source: "dist" }),
  );
  await deployAll(x);
  a.equal(last(x).target.system, "SIM");
  a.equal(last(x).target.bsp, "ZPURCHASE");
  a.deepEqual(
    x.st.keys().filter((k) => k.includes("p1") || k.includes("example.com")),
    [],
  );
  for (const [command, arg] of [
    ["fdm.health", { label: "", root }],
    ["fdm.health"],
    ["fdm.checkLock"],
  ]) {
    await x.ed.run(command, arg);
    a.ok(x.ed.messages.at(-1).text.includes(d.NO_SYSTEM), command);
  }
  x.ed.answers.push(0);
  await x.ed.run("fdm.import");
  a.ok(x.ed.messages.at(-1).text.includes(d.NO_SYSTEM), "import");
  const rows = await x.ed.trees.fdm4.getChildren();
  a.match(rows[0].label, /Simulation only/);
  await x.ed.run("fdm.transports");
  a.deepEqual(wire.seen, wire.quiet);
});

test("Reset restores the sample's files and forgets the demo's runs only", async (t) => {
  const x = await demo(t);
  await deployAll(x);
  const own = path.join(x.root, "webapp", "mine.txt");
  fs.writeFileSync(own, "mine");
  const other = {
    id: "z",
    root: "/other",
    canon: "/other",
    target: { bsp: "ZX" },
  };
  await x.st.update("history", [
    ...x.st.get("history"),
    { ...last(x), ...other },
  ]);
  x.edit(...STEP3());
  const edited = fs.readFileSync(x.file, "utf8");
  x.ed.answers.push(undefined);
  await x.ed.run("fdm.playgroundReset");
  a.match(x.ed.messages.at(-1).detail, /1 file changed.*Main\.controller/);
  a.equal(fs.readFileSync(x.file, "utf8"), edited);
  a.equal(x.st.get("history").length, 2);
  await confirmed(x, "Continue", "fdm.playgroundReset");
  a.ok(
    fs
      .readFileSync(x.file)
      .equals(fs.readFileSync(path.join(sample, "webapp", CONTROLLER))),
  );
  a.equal(fs.readFileSync(own, "utf8"), "mine");
  a.deepEqual(
    x.st.get("history").map((e) => e.id),
    ["z"],
  );
  fs.rmSync(own);
  // It starts again: every file is new.
  await deployAll(x);
  a.equal(last(x).completed.length, 7);
});

test("the demo's commands refuse any other project", async (t) => {
  const ws = fs.mkdtempSync(path.join(os.tmpdir(), "fdm-other-"));
  t.after(() => fs.rmSync(ws, { recursive: true, force: true }));
  // Even the very same files, somewhere else.
  fs.cpSync(sample, path.join(ws, "zpurchase"), { recursive: true });
  const ed = editor(ws);
  await load(ed).api.refresh;
  for (const c of ["fdm.playgroundTeammate", "fdm.playgroundReset"]) {
    await ed.run(c);
    a.ok(ed.messages.at(-1).text.includes(d.ONLY_DEMO), c);
  }
  a.deepEqual(ed.ctx.workspaceState.keys(), []);
  a.equal(
    ed.executed.some((e) => e.name === "vscode.open"),
    false,
  );
});

test("the teammate waits for the first deployment", async (t) => {
  const x = await demo(t);
  await x.ed.run("fdm.playgroundTeammate");
  a.match(x.ed.messages.at(-1).text, /Deploy the demo application first/);
  a.equal(
    x.st.keys().some((k) => k.startsWith("remote")),
    false,
  );
  a.ok(digest(fs.readFileSync(x.file)));
});
