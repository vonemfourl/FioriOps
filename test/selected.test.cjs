// Preview Selected Files and its deployment, through the registered commands
// against Simulation, with the project's real UI5 build.
const test = require("node:test"),
  a = require("node:assert/strict"),
  fs = require("node:fs");
const { setup: app, remoteKey } = require("./app.cjs");
const { digest, preload } = require("../out/build");

const js = (s) =>
  'sap.ui.define([], function () {\n  return "' + s + '";\n});\n';
const A = "controller/A.controller.js",
  B = "controller/B.controller.js",
  NEW = "controller/New.controller.js";
/** A and B deployed, then both changed and a new file; previewed. */
async function setup(t, o = {}) {
  const x = await app(t, {
    keep: true,
    files: { [A]: js("A_OLD"), [B]: js("B_OLD") },
    ...o,
  });
  fs.writeFileSync(x.at(A), js("A_NEW"));
  fs.writeFileSync(x.at(B), js("B_NEW"));
  fs.writeFileSync(x.at(NEW), js("C_NEW"));
  await x.preview();
  x.ed.messages.length = x.ed.log.length = 0;
  x.uploads = () => x.ed.rows().find((r) => /^Upload/.test(r.label));
  /** Ticks `names` in Preview Selected Files. */
  x.select = async (names, row = x.uploads()) => {
    x.ed.answers.push(names);
    await x.ed.run("fdm.previewSelected", row);
    x.ed.answers.length = 0;
  };
  x.button = () => x.ed.rows().find((r) => r.command === "fdm.deploy");
  x.deploy = async (row = x.button()) => {
    x.ed.answers.push("Continue");
    await x.ed.run(row.command, ...row.args);
    x.ed.answers.length = 0;
  };
  /** No body on SAP and no preload holds what was not selected. */
  x.clean = () => {
    for (const n of [A, B, NEW, preload])
      a.doesNotMatch(x.body(n) ?? "", /B_NEW|C_NEW/, n);
  };
  return x;
}
const app0 = (x) => x.ed.rows("fdm0")[0].description;
const names = (g) => (g?.children ?? []).map((r) => r.label);

test("selected files: only they and the rebuilt preload are written; the rest stays a local change", async (t) => {
  const x = await setup(t);
  a.equal(x.uploads().context, "uploads");
  const base = structuredClone(x.base());
  const row = x.uploads();
  await x.select([A]);
  a.deepEqual(names(x.uploads()), [A, preload]);
  a.equal(
    x.row(preload).description,
    "generated · rebuilt from your selection",
  );
  const rest = x.ed.rows().find((r) => /^Not selected \(2\)/.test(r.label));
  // Applications, the view and the log count the same two files.
  a.match(app0(x), /^2 files to deploy/);
  a.equal(x.button().label, "Deploy 2 files to Simulation");
  a.ok(x.ed.log.some((l) => l.includes("2 changed files not selected")));
  a.deepEqual(names(rest), [B, NEW]);
  a.ok(!names(x.ed.rows().find((r) => /^Unchanged/.test(r.label))).includes(B));
  // The row of the earlier preview is void.
  x.ed.answers.push([B]);
  await x.ed.run("fdm.previewSelected", row);
  a.ok(x.said(/earlier comparison/));
  x.ed.answers.length = 0;
  await x.deploy();
  a.equal(x.st.get("history")[0].result, "Verified");
  a.deepEqual(x.st.get("history")[0].completed, [A, preload]);
  a.deepEqual(x.st.get("history")[0].selection, [A]);
  a.match(x.body(A), /A_NEW/);
  a.match(x.body(preload), /A_NEW/);
  a.match(x.body(preload), /B_OLD/);
  x.clean();
  a.equal(x.base().index[B], base.index[B]);
  a.equal(x.base().index[A], digest(Buffer.from(js("A_NEW"))));
  a.ok(!(NEW in x.base().index));
  a.match(x.ed.rows()[0].description, / · 2 local changes not deployed$/);
  // As the next preview: the two left out and the preload built with them.
  a.match(app0(x), /^3 files to deploy/);
  a.equal(fs.readFileSync(x.at(B), "utf8"), js("B_NEW"), "nothing local moved");
  // The rest is an ordinary deployment.
  await x.preview();
  a.deepEqual(names(x.uploads()), [B, NEW, preload]);
  await x.deploy();
  a.match(x.body(preload), /B_NEW/);
  a.match(x.body(preload), /C_NEW/);
});
test("selected files: an edit of another file keeps the Deploy row; one of a selected file voids it", async (t) => {
  const x = await setup(t);
  await x.select([A]);
  const old = x.button();
  await x.touch(B, js("B_NEW2"));
  a.ok(x.button(), "still deployable");
  await x.touch(A, js("A_NEW2"));
  a.ok(!x.button());
  const before = structuredClone(x.st.get(remoteKey));
  await x.deploy(old);
  a.ok(x.said(/^The deployment plan changed/), JSON.stringify(x.ed.messages));
  a.deepEqual(x.st.get(remoteKey), before);
});
test("selected files: another edit of what is left out does not stop the deployment nor enter it", async (t) => {
  const x = await setup(t);
  await x.select([A]);
  fs.writeFileSync(x.at(B), js("B_NEW2"));
  const row = x.button();
  // A selection put into the button by hand is not used.
  row.args[0].selection = [B];
  await x.deploy(row);
  a.deepEqual(x.st.get("history")[0].completed, [A, preload]);
  x.clean();
});
test("selected files: refusals send nothing and keep the reason", async (t) => {
  await t.test("the deployed version is not held here", async (t) => {
    const x = await setup(t, { keep: false });
    const before = structuredClone(x.st.get(remoteKey));
    await x.select([A]);
    a.ok(
      x.said(/the deployed version of controller\/B\.controller\.js is not/),
      JSON.stringify(x.ed.messages),
    );
    a.deepEqual(x.st.get(remoteKey), before);
  });
  await t.test("SAP changed an unselected module", async (t) => {
    const x = await setup(t);
    await x.sap("// theirs", "Component.js");
    await x.select([A]);
    a.ok(x.said(/SAP changed Component\.js since your last deployment/));
  });
  await t.test("nothing ticked", async (t) => {
    const x = await setup(t);
    const rows = x.ed.rows();
    await x.select([]);
    a.equal(x.ed.rows(), rows);
  });
  await t.test("no comparison, or build files", async (t) => {
    const x = await setup(t);
    await x.ed.run("fdm.previewSelected");
    x.ed.messages.length = 0;
    fs.writeFileSync(x.root + "/fdm.config.json", '{"source":"dist"}');
    await x.preview();
    a.equal(x.uploads()?.context, undefined);
    await x.ed.run("fdm.previewSelected");
    a.ok(
      x.said(/^Selected files can only be deployed from source files/),
      JSON.stringify(x.ed.messages),
    );
  });
});
test("selected files: Continue Deployment after a cancel builds the same selection", async (t) => {
  const x = await setup(t);
  await x.select([A]);
  x.ed.cancel.after = 1;
  await x.deploy();
  x.ed.cancel.after = undefined;
  const h = x.st.get("history")[0];
  a.equal(h.result, "Cancelled");
  a.deepEqual(h.selection, [A]);
  fs.writeFileSync(x.at(B), js("B_NEW2"));
  x.ed.messages.length = 0;
  x.ed.answers.push("Continue");
  await x.ed.run("fdm.retry", {
    label: "",
    root: x.root,
    journal: h.id,
    selection: [B],
  });
  a.equal(x.ed.answers.length, 0, JSON.stringify(x.ed.messages));
  const done = x.st.get("history")[0];
  a.equal(done.result, "Verified");
  a.deepEqual(done.selection, [A]);
  a.match(x.body(preload), /A_NEW/);
  x.clean();
  // A file only on SAP is left alone.
  a.equal(x.base().index[B], digest(Buffer.from(js("B_OLD"))));
});
test("selected files: a file only on SAP survives", async (t) => {
  const x = await app(t, { keep: true, files: { [A]: js("A_OLD") } });
  await x.sap("only there", "notes.txt");
  fs.writeFileSync(x.at(A), js("A_NEW"));
  fs.writeFileSync(x.at("more.js"), js("C_NEW"));
  await x.preview();
  x.ed.answers.push([A]);
  await x.ed.run("fdm.previewSelected");
  x.ed.answers.push("Continue");
  await x.ed.run(
    "fdm.deploy",
    ...x.ed.rows().find((r) => r.command === "fdm.deploy").args,
  );
  a.equal(x.st.get("history")[0].result, "Verified");
  a.equal(x.body("notes.txt"), "only there");
  a.equal(x.body("more.js"), undefined);
});
