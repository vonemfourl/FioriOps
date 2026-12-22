// The short way to deploy again: Deploy Changed Files without a row, from the
// keyboard or the Command Palette. The rules, then the command against
// Simulation (test/live.test.cjs has the runs against the SAP mock).
const test = require("node:test"),
  a = require("node:assert/strict"),
  fs = require("node:fs"),
  path = require("node:path");
const { repeatable, repeatQuestion, repeatRoot } = require("../out/repeat");
const { setup, target } = require("./app.cjs");
const { trace, golden } = require("./trace.cjs");

test("the application: the only one, else the one of the active editor", () => {
  const p = (...x) => path.join(path.sep, ...x);
  const one = { root: "A", real: p("w", "a") },
    two = { root: "B", real: p("w", "b") },
    inner = { root: "C", real: p("w", "b", "c") };
  a.equal(repeatRoot([one], undefined), "A");
  a.equal(repeatRoot([one, two], p("w", "b", "x.js")), "B");
  a.equal(repeatRoot([one, two, inner], p("w", "b", "c", "x.js")), "C");
  a.equal(repeatRoot([one, two], p("w", "bb", "x.js")), undefined);
  a.equal(repeatRoot([one, two], undefined), undefined);
});
test("only an unchanged verified target is used without asking", () => {
  const verified = {
    profile: "1",
    url: "https://sap.example.com",
    client: "001",
    pkg: "ZPKG",
    bsp: "ZAPP",
    description: "",
    source: "webapp",
    config: "c",
  };
  const profiles = [{ id: "1", url: verified.url, client: "001" }];
  const ok = { verified, profiles, changed: [], config: "c", open: false };
  const is = (o) => repeatable({ ...ok, ...o });
  a.equal(is({}), "ok");
  a.equal(is({ open: true, verified: undefined }), "unfinished");
  a.equal(is({ verified: undefined }), "target");
  a.equal(is({ profiles: [] }), "target");
  a.equal(is({ profiles: [{ ...profiles[0], client: "002" }] }), "target");
  a.equal(is({ profiles: [{ ...profiles[0], url: "https://b" }] }), "target");
  a.equal(is({ changed: ["bsp"] }), "target");
  a.equal(is({ source: "dist" }), "target");
  a.equal(is({ source: "webapp" }), "ok");
  a.equal(is({ config: "" }), "settings");
  const sim = { ...verified, profile: "", url: "", client: "000" };
  a.equal(is({ verified: sim, profiles: [] }), "ok");
});
test("the question names the target, the files and what follows", () => {
  const o = {
    system: "DEV 001",
    bsp: "ZAPP",
    pkg: "ZPKG",
    request: "D01K9" + "00123",
    source: "webapp",
    upload: ["controller/Main.controller.js", "Component-preload.js"],
    preload: "Component-preload.js",
    bytes: 3174,
    index: "requested",
  };
  const q = repeatQuestion(o);
  a.equal(q.title, "Deploy to DEV 001?");
  a.deepEqual(q.detail.split("\n"), [
    "ZAPP · ZPKG · D01K9" + "00123 · source files",
    "2 files (1 changed + Component-preload.js) · 3.1 KB · 0 conflicts",
    "Application index refresh after verification · Recovery snapshots off",
  ]);
  const one = repeatQuestion({
    ...o,
    upload: ["a.js"],
    index: "off",
    copies: 1,
  });
  a.match(
    one.detail,
    /\n1 file · .*\nApplication index refresh switched off · Recovery snapshots on \(1 file\)$/,
  );
});

const JS = "webapp/Component.js";
/** Deployed to Simulation, then changed so that the bundle changes too. */
async function changed(t, o) {
  const x = await setup(t, o);
  x.ed.asked.length = x.ed.messages.length = x.ed.log.length = 0;
  x.runs = () => x.st.get("history").length;
  x.edit = (s = "edited") => {
    const f = path.join(x.root, JS);
    const js = fs.readFileSync(f, "utf8");
    a.ok(js.includes('manifest: "json"'));
    fs.writeFileSync(f, js.replace('manifest: "json"', `$&, ${s}: true`));
  };
  x.edit();
  x.again = () => x.ed.run("fdm.incremental");
  x.modals = () => x.ed.asked.filter((q) => /^modal/.test(JSON.stringify(q)));
  return x;
}
const unanswered = (x) => a.equal(x.ed.answers.length, 0);

test("a healthy repeat asks one question", async (t) => {
  const x = await changed(t);
  x.ed.answers.push("Deploy");
  await x.again();
  unanswered(x);
  a.equal(x.ed.asked.length, 1, JSON.stringify(x.ed.asked));
  a.deepEqual(
    x.st.get("history").map((h) => h.result),
    ["Verified", "Verified"],
  );
  a.match(x.body("Component.js"), /edited: true/);
  a.ok(x.said(/^Deployed and verified 2 files on .* in \d+\.\d s\.$/));
  golden("sim-repeat", trace(x.ed, x.root));
  // Nothing left: a message, no question.
  x.ed.asked.length = 0;
  await x.again();
  a.deepEqual([x.ed.asked.length, x.runs()], [0, 2]);
  a.ok(x.said(/up to date/));
});
test("Compare and Escape write nothing; the plan's Deploy button then works", async (t) => {
  for (const answer of ["Compare", undefined]) {
    const x = await changed(t);
    x.ed.answers.push(answer);
    await x.again();
    unanswered(x);
    a.equal(x.runs(), 1);
    a.doesNotMatch(x.body("Component.js"), /edited/);
    a.deepEqual(x.ed.messages.filter((m) => !m.modal && m.text).slice(1), []);
    const button = x.ed.rows()[0];
    a.match(button.label, /^Deploy 2 files/);
    x.ed.answers.push("Continue");
    await x.ed.run(button.command, ...button.args);
    unanswered(x);
    a.equal(x.runs(), 2);
    a.match(x.body("Component.js"), /edited: true/);
  }
});
test("Compare, then a local edit: the kept review is void", async (t) => {
  const x = await changed(t);
  x.ed.answers.push("Compare");
  await x.again();
  const button = x.ed.rows()[0];
  x.edit("again");
  await x.ed.run(button.command, ...button.args);
  a.equal(x.runs(), 1);
  a.doesNotMatch(x.body("Component.js"), /edited/);
  a.ok(x.said(/^The deployment plan changed/));
});
test("a change on SAP ends as a preview that says why", async (t) => {
  const x = await changed(t);
  await x.sap("teammate", "Component.js");
  await x.again();
  a.deepEqual([x.ed.asked.length, x.runs()], [0, 1]);
  a.equal(x.body("Component.js"), "teammate");
  a.ok(x.said(/^Repeat deployment needs a review: Concurrency: 1 file /));
  a.match(x.group("Component.js"), /^Conflicts/);
});
test("fdm.config.json: another target asks, other settings only preview", async (t) => {
  const x = await changed(t);
  const config = (o) =>
    fs.writeFileSync(path.join(x.root, "fdm.config.json"), JSON.stringify(o));
  config({ exclude: ["*.md"] });
  await x.again();
  a.deepEqual([x.ed.asked.length, x.runs()], [0, 1]);
  a.ok(
    x.said(
      /^Repeat deployment needs a review: fdm\.config\.json changed since the last verified deployment\. Ready to deploy 2 files/,
    ),
  );
  a.match(x.ed.rows()[0].label, /^Deploy 2 files/);
  config({ bsp: "ZOTHER" });
  x.ed.answers.push(undefined);
  await x.again();
  unanswered(x);
  a.match(JSON.stringify(x.ed.asked), /Deploy to which system/);
  a.equal(x.runs(), 1);
});
test("an unfinished run is offered to continue; nothing is planned", async (t) => {
  const x = await changed(t);
  const [h] = x.st.get("history");
  await x.st.update("history", [{ ...h, id: "x", result: "Cancelled" }, h]);
  await x.again();
  a.equal(x.ed.asked.length, 0);
  a.ok(x.said(/^ZAPP has an unfinished deployment\. Continue it or preview/));
  a.equal(x.runs(), 2);
});
test("the question names the application's folder in the BSP and what it overwrites", () => {
  const o = {
    system: "DEV 001",
    bsp: "ZAPP",
    pkg: "ZPKG",
    source: "webapp",
    upload: ["a.js"],
    preload: "Component-preload.js",
    bytes: 10,
    index: "off",
    folder: "WebContent/",
  };
  a.match(repeatQuestion(o).detail, /^ZAPP\/WebContent · ZPKG/);
  const over = ["a.js", "b.js", "c.js", "d.js", "e.js", "f.js"];
  const { detail } = repeatQuestion({ ...o, over });
  a.match(
    detail,
    /\nOverwrites 6 files changed on SAP: a\.js, .*e\.js and 1 more\n/,
  );
  a.doesNotMatch(detail, /0 conflicts/);
});
test("a wizard that was dismissed does not redirect the repeat", async (t) => {
  const x = await changed(t);
  // Another BSP is chosen and planned, but its deployment never confirmed.
  x.ed.answers.push(x.root);
  x.ed.answers.push("Simulation", 0, "$TMP", "New BSP", "ZOTHER", "B");
  x.ed.answers.push("Full", undefined);
  await x.ed.run("fdm.deploy");
  unanswered(x);
  a.equal(x.st.get("sel" + x.root).bsp, "ZOTHER");
  fs.writeFileSync(
    path.join(x.root, "ui5-deploy.yaml"),
    "specVersion: '3.0'\nmetadata:\n  name: b\ntype: application\nbuilder:\n  customTasks:\n    - name: deploy-to-abap\n      afterTask: generateCachebusterInfo\n      configuration:\n        target:\n          url: https://sap.example.com\n        app:\n          name: ZYAML\n          package: $TMP\n",
  );
  x.ed.answers.push("Deploy");
  await x.again();
  unanswered(x);
  a.deepEqual(
    x.st.get("history").map((h) => [h.target.bsp, h.result]),
    [
      [target.bsp, "Verified"],
      [target.bsp, "Verified"],
    ],
  );
});
test("two applications: the active editor decides", async (t) => {
  const x = await changed(t);
  const other = path.join(path.dirname(x.root), "zz");
  fs.cpSync(x.root, other, { recursive: true, verbatimSymlinks: true });
  const at = (root) => ({
    document: { uri: x.ed.vscode.Uri.file(path.join(root, JS)) },
  });
  x.ed.vscode.window.activeTextEditor = at(x.root);
  x.ed.answers.push("Deploy");
  await x.again();
  unanswered(x);
  a.equal(x.runs(), 2);
  // The other one was never deployed: the full way, for that application.
  x.ed.asked.length = 0;
  x.ed.vscode.window.activeTextEditor = at(other);
  x.ed.answers.push(undefined);
  await x.again();
  a.match(JSON.stringify(x.ed.asked), /Deploy to which system/);
  a.doesNotMatch(JSON.stringify(x.ed.asked), /Choose the application/);
  // No editor: the application is asked for first, then the short way.
  x.ed.vscode.window.activeTextEditor = undefined;
  x.edit("third");
  x.ed.asked.length = 0;
  x.ed.answers.push(x.root, "Deploy");
  await x.again();
  unanswered(x);
  a.equal(x.runs(), 3);
});
test("warnings come apart from the success", async (t) => {
  const x = await changed(t);
  // A file only SAP has, known to the last deployment.
  await x.sap("old", "old.js");
  const b = x.base();
  await x.st.update(x.baseKey, {
    ...b,
    index: { ...b.index, "old.js": x.st.get("remote" + keyOf())["old.js"] },
  });
  x.ed.answers.push("Deploy");
  await x.again();
  unanswered(x);
  a.equal(x.runs(), 2);
  a.ok(x.said(/^Deployed and verified/));
  // Files kept on SAP are the rule, not a warning.
  a.ok(!x.said(/^Deployed with warnings/));
});
const keyOf = () => require("../out/core").key(target);
