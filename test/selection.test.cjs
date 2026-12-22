// Deploying some of the local changes (src/selection.ts), with real UI5
// builds of temporary copies of test/freestyle.
const test = require("node:test"),
  a = require("node:assert/strict"),
  fs = require("node:fs"),
  os = require("node:os"),
  path = require("node:path");
const { execFileSync } = require("node:child_process");
const {
  Cancelled,
  digest,
  digests,
  prepare,
  preload,
  snapshot,
} = require("../out/build");
const {
  CHANGED_ONLY,
  NO_RECORD,
  SOURCES_ONLY,
  isolate,
  prepareSelected,
  refersTo,
} = require("../out/selection");
const { bundleInput } = require("../out/build");

const js = (s) =>
  'sap.ui.define([], function () {\n  return "' + s + '";\n});\n';
const A = "controller/A.controller.js",
  B = "controller/B.controller.js";
/** A copy of test/freestyle with controllers A and B. */
function project(t, files = {}) {
  const ws = fs.realpathSync.native(
    fs.mkdtempSync(path.join(os.tmpdir(), "fdm-sel-")),
  );
  t.after(() => fs.rmSync(ws, { recursive: true, force: true }));
  const root = path.join(ws, "app");
  fs.cpSync(path.resolve("test/freestyle"), root, { recursive: true });
  fs.symlinkSync(
    path.resolve("node_modules"),
    path.join(root, "node_modules"),
    process.platform === "win32" ? "junction" : "dir",
  );
  const put = (n, text) => {
    const f = path.join(root, "webapp", ...n.split("/"));
    fs.mkdirSync(path.dirname(f), { recursive: true });
    fs.writeFileSync(f, text);
  };
  for (const [n, s] of Object.entries({
    [A]: js("MARKER_A_OLD"),
    [B]: js("MARKER_B_OLD"),
    ...files,
  }))
    put(n, s);
  return { root, put };
}
const baseOf = async (root) => {
  const index = digests((await snapshot(root)).files);
  return { index: { ...index, [preload]: "p" }, build: "", kept: {} };
};
const store = (map) => async (n) => map[n] && Buffer.from(map[n]);
// A folder of its own: other test runs on this machine use the shared one.
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "fdm-seltmp-"));
process.env.TMPDIR = process.env.TEMP = process.env.TMP = tmp;
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const leftovers = () =>
  fs.readdirSync(os.tmpdir()).filter((n) => n.startsWith("fiori-sel-"));

test("prepareSelected: only the selected change is built; the preload equals a clean build of that state", async (t) => {
  const { root, put } = project(t);
  const base = await baseOf(root);
  put(A, js("MARKER_A_NEW"));
  put(B, js("MARKER_B_NEW"));
  put("ExtraUnselected.js", js("MARKER_UNSELECTED"));
  const before = leftovers();
  const r = await prepareSelected(root, "webapp", [A], {
    base,
    remote: { ...base.index },
    stored: store({ [B]: js("MARKER_B_OLD") }),
  });
  const bundle = r.files.get(preload).toString();
  a.match(bundle, /MARKER_A_NEW/);
  a.match(bundle, /MARKER_B_OLD/);
  for (const [n, b] of r.files)
    a.doesNotMatch(String(b), /MARKER_(B_NEW|A_OLD|UNSELECTED)/, n);
  a.deepEqual(r.selected, { names: [A], rest: ["ExtraUnselected.js", B] });
  a.ok(!r.files.has("ExtraUnselected.js"));
  const clean = project(t, { [A]: js("MARKER_A_NEW") });
  const want = await prepare(clean.root, "webapp");
  a.ok(r.files.get(preload).equals(want.files.get(preload)));
  a.deepEqual([...r.files.keys()].sort(), [...want.files.keys()].sort());
  a.deepEqual(leftovers(), before, "the temporary copy is gone");
  a.ok(fs.existsSync(path.join(root, "node_modules", "@ui5")));
  // Another edit of what is left out changes nothing; one of A does.
  await r.verify();
  put(B, js("MARKER_B_NEWER"));
  await r.verify();
  // Same digest, other bytes.
  put(A, js("MARKER_A_NEW").replace(/\n/g, "\r\n"));
  await a.rejects(r.verify(), /Sources or tooling changed/);
});
test("prepareSelected: the committed version is taken only when it is the deployed one", async (t) => {
  const { root, put } = project(t);
  const git = (...x) =>
    execFileSync(
      "git",
      ["-c", "user.name=t", "-c", "user.email=t@example.com", ...x],
      { cwd: root, stdio: "ignore" },
    );
  git("init", "-q");
  git("add", "webapp");
  git("commit", "-qm", "deployed");
  const base = await baseOf(root);
  put(A, js("MARKER_A_NEW"));
  put(B, js("MARKER_B_NEW"));
  const run = () =>
    prepareSelected(root, "webapp", [A], { base, remote: { ...base.index } });
  a.equal(String((await run()).files.get(B)), js("MARKER_B_OLD"));
  git("commit", "-qam", "later");
  const before = leftovers();
  await a.rejects(run(), {
    message:
      "Cannot deploy a selection: the deployed version of controller/B.controller.js is not available here. Commit it in Git or deploy all changes.",
  });
  a.deepEqual(leftovers(), before);
});
test("prepareSelected: exclusions hold, and a cancelled or failed build leaves nothing behind", async (t) => {
  const { root, put } = project(t);
  fs.writeFileSync(
    path.join(root, "fdm.config.json"),
    JSON.stringify({ exclude: ["private/**"], preloadExclude: [B] }),
  );
  const base = await baseOf(root);
  put(A, js("MARKER_A_NEW"));
  put("private/x.js", js("MARKER_PRIVATE"));
  const o = { base, remote: { ...base.index } };
  const r = await prepareSelected(root, "webapp", [A], o);
  a.doesNotMatch(String(r.files.get(preload)), /MARKER_(B|PRIVATE)/);
  a.ok(!r.files.has("private/x.js"));
  await a.rejects(prepareSelected(root, "webapp", ["private/x.js"], o), {
    message: CHANGED_ONLY,
  });
  const before = leftovers();
  const stop = new AbortController();
  setTimeout(() => stop.abort(), 100);
  await a.rejects(
    prepareSelected(root, "webapp", [A], { ...o, signal: stop.signal }),
    Cancelled,
  );
  put(A, "sap.ui.define([], function () { return (; });");
  await prepareSelected(root, "webapp", [A], o).catch(() => {});
  a.deepEqual(leftovers(), before);
});
test("prepareSelected: other project kinds are refused before a build", async (t) => {
  const { root, put } = project(t);
  const base = await baseOf(root);
  put(A, js("MARKER_A_NEW"));
  const go = (source = "webapp") =>
    prepareSelected(root, source, [A], { base, remote: { ...base.index } });
  await a.rejects(go("dist"), { message: SOURCES_ONLY });
  await a.rejects(
    prepareSelected(root, "webapp", [A], { base: undefined, remote: {} }),
    { message: NO_RECORD },
  );
  const yaml = path.join(root, "ui5.yaml"),
    was = fs.readFileSync(yaml, "utf8");
  const task =
    "builder:\n  customTasks:\n    - name: x\n      afterTask: minify\n";
  fs.writeFileSync(yaml, was.trimEnd() + "\n" + task);
  await a.rejects(go(), { message: SOURCES_ONLY });
  fs.writeFileSync(yaml, was);
  fs.writeFileSync(path.join(root, "tsconfig.json"), "{}");
  await a.rejects(go(), { message: SOURCES_ONLY });
  fs.rmSync(path.join(root, "tsconfig.json"));
  put("model/x.ts", "export {}");
  await a.rejects(go(), { message: SOURCES_ONLY });
});

const files = (o) =>
  new Map(Object.entries(o).map(([n, s]) => [n, Buffer.from(s)]));
const NS = "demo/app";
/** isolate() of a project whose deployed state is `was`. */
const run = (was, now, selected, o = {}) => {
  const index = digests(files(was));
  return isolate({
    local: files(now),
    base: { index, build: "", kept: o.kept ?? {} },
    remote: { ...index, ...o.remote },
    selected,
    ns: NS,
    inBundle: bundleInput(),
    excluded: () => false,
    reference: o.reference ?? store(was),
  });
};
test("isolate: what is staged and what is left out", async () => {
  const was = { "a.js": "a", "b.js": "b", "gone.js": "g", "same.js": "s" };
  const now = {
    "a.js": "A",
    "b.js": "B",
    "same.js": "s",
    "n.js": "n",
    "m.js": "m",
  };
  const { tree, rest } = await run(was, now, ["a.js", "n.js"]);
  a.deepEqual(Object.fromEntries([...tree].map(([n, b]) => [n, String(b)])), {
    "a.js": "A",
    "b.js": "b",
    "gone.js": "g",
    "n.js": "n",
    "same.js": "s",
  });
  a.deepEqual(rest, ["b.js", "gone.js", "m.js"]);
  for (const bad of [
    [],
    ["same.js"],
    ["gone.js"],
    [preload],
    ["x.js"],
    ["../a.js"],
  ])
    await a.rejects(run(was, now, bad), { message: CHANGED_ONLY });
  await a.rejects(
    run(was, now, ["a.js"], { reference: async () => Buffer.from("other") }),
    /the deployed version of b\.js is not available here/,
  );
});
test("isolate: a change on SAP to a file of the bundle refuses, one to an image does not", async () => {
  const was = { "a.js": "a", "b.js": "b", "i.png": "i" };
  const now = { ...was, "a.js": "A" };
  await a.rejects(run(was, now, ["a.js"], { remote: { "b.js": "x" } }), {
    message:
      "Cannot deploy a selection: SAP changed b.js since your last deployment. Preview all changes first.",
  });
  await a.rejects(
    run(was, now, ["a.js"], { remote: { "new.js": "x" } }),
    /SAP changed new\.js/,
  );
  await run(was, now, ["a.js"], { remote: { "i.png": "x" } });
  // On SAP then as now, never here.
  await run(was, now, ["a.js"], {
    remote: { "sap.js": "x" },
    kept: { "sap.js": "x" },
  });
});
test("refersTo: names of new files in the forms UI5 uses", () => {
  const added = [
    "controller/C.controller.js",
    "model/f.js",
    "view/V.view.xml",
    "fragment/D.fragment.xml",
    "i18n/x.properties",
  ];
  const hit = (name, text) => refersTo(name, text, NS, added);
  for (const [name, text, want] of [
    ["Component.js", 'sap.ui.define(["demo/app/model/f"])', 1],
    ["controller/A.controller.js", "sap.ui.define(['../model/f'])", 1],
    ["model/g.js", 'sap.ui.require(["./f"])', 1],
    ["controller/A.controller.js", '["demo/app/controller/C.controller"]', 0],
    ["view/A.view.xml", '<mvc:View controllerName="demo.app.controller.C">', 0],
    ["view/A.view.xml", "core:require=\"{f: 'demo/app/model/f'}\"", 1],
    ["view/A.view.xml", 'fragmentName="demo.app.fragment.D"', 3],
    ["controller/A.controller.js", '{ name: "demo.app.fragment.D" }', 3],
    ["manifest.json", '"viewName": "demo.app.view.V"', 2],
    ["manifest.json", '"uri": "./i18n/x.properties"', 4],
  ])
    a.equal(hit(name, text), added[want], text);
  for (const text of [
    'sap.ui.define(["sap/m/Button", "other/app/model/f"])',
    '["demo/app/model/ff", "demo/app/model"]',
    "demo.application.model.f",
    "",
  ])
    a.equal(hit("Component.js", text), undefined, text);
});
test("isolate: a selected file that needs a new, unselected one refuses", async () => {
  const was = { "a.js": "a" };
  const now = { "a.js": 'define(["demo/app/n"])', "n.js": "n" };
  await a.rejects(run(was, now, ["a.js"]), {
    message:
      "Cannot deploy a selection: a.js needs n.js, which is new and not selected.",
  });
  await run(was, now, ["a.js", "n.js"]);
});
