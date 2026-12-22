const { test } = require("node:test"),
  a = require("node:assert/strict"),
  fs = require("node:fs/promises"),
  path = require("node:path");
const {
  prepare,
  stage,
  preload,
  bundled,
  Shown,
  buildFailure,
  Cancelled,
} = require("../out/build");
const { loadConfig, sourceSwitched } = require("../out/config");
const { Simulator, deploy, plan } = require("../out/core");
const target = {
  system: "SIM",
  client: "000",
  user: "me",
  pkg: "$TMP",
  request: "",
  bsp: "ZDIST",
};
const journal = () => ({
  completed: [],
  failed: [],
  uncertain: [],
  result: "Running",
});
async function fixture(t) {
  const dir = await fs.mkdtemp(path.resolve("test/tmp-dist-"));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  await fs.cp("test/dist-app", dir, { recursive: true });
  return dir;
}
/** A Simulator that records every write. */
function recorder() {
  const r = new Simulator("$TMP", "Test", []),
    sent = [];
  r.put = async (n, b, h) => {
    sent.push(n);
    await Simulator.prototype.put.call(r, n, b, h);
  };
  return { r, sent };
}
const config = (dir, c) =>
  fs.writeFile(path.join(dir, "fdm.config.json"), JSON.stringify(c));
const BUILT = [
  "Component-dbg.js",
  "Component-preload.js",
  "Component.js",
  "controller/Main-dbg.controller.js",
  "controller/Main.controller.js",
  "i18n/i18n.properties",
  "manifest.json",
  "view/Main.view.xml",
];
const SOURCES = [
  "Component.js",
  "controller/Main.controller.js",
  "i18n/i18n.properties",
  "manifest.json",
  "view/Main.view.xml",
  "Component-preload.js",
];

test("config validation of source, includeDebugSources, includeSourceMaps", async (t) => {
  const dir = await fs.mkdtemp(path.resolve("test/tmp-cfg-"));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const write = (x) => fs.writeFile(path.join(dir, "fdm.config.json"), x);
  await write("{}");
  a.deepEqual(await loadConfig(dir), { exclude: [], preloadExclude: [] });
  await write(
    '{"source":"dist","includeDebugSources":false,"includeSourceMaps":true}',
  );
  a.deepEqual(await loadConfig(dir), {
    exclude: [],
    preloadExclude: [],
    source: "dist",
    includeDebugSources: false,
    includeSourceMaps: true,
  });
  await write('{"source":"webapp"}');
  a.equal((await loadConfig(dir)).source, "webapp");
  for (const bad of ['"build"', '"DIST"', '""', "null", "1", '["dist"]']) {
    await write('{"source":' + bad + "}");
    await a.rejects(loadConfig(dir), /Invalid source in fdm\.config\.json/);
  }
  for (const k of ["includeDebugSources", "includeSourceMaps"])
    for (const bad of ['"true"', "1", "null", "[]"]) {
      await write('{"' + k + '":' + bad + "}");
      await a.rejects(loadConfig(dir), new RegExp("Invalid " + k + " in"));
    }
  await write('{"source":"dist","allowTypeScript":true}');
  await a.rejects(loadConfig(dir), /Unknown keys/);
});
test("an invalid source stops before any build", async (t) => {
  const dir = await fixture(t);
  await config(dir, { source: "output" });
  // No UI5 configuration: reaching the build would fail with another message.
  await fs.rm(path.join(dir, "ui5.yaml"));
  await a.rejects(prepare(dir), /Invalid source in/);
  await a.rejects(prepare(dir, "dist"), /Invalid source in/);
  await fs.rm(path.join(dir, "fdm.config.json"));
  await a.rejects(prepare(dir, "output"), /Invalid deployment source/);
});
test("webapp mode is unchanged: default, explicit argument and explicit config agree", async (t) => {
  const dir = await fixture(t);
  await fs.writeFile(path.join(dir, "tsconfig.json"), "{}");
  const plain = await prepare(dir);
  a.equal(plain.source, "webapp");
  a.deepEqual([...plain.files.keys()], SOURCES);
  for (const n of SOURCES.slice(0, -1))
    a.deepEqual(
      plain.files.get(n),
      await fs.readFile(path.join(dir, "webapp", n)),
      n,
    );
  const explicit = await prepare(dir, "webapp");
  a.deepEqual(explicit.files, plain.files);
  a.equal(explicit.build, plain.build);
  // tsconfig.json is a build input in dist mode only.
  await fs.writeFile(path.join(dir, "tsconfig.json"), '{"a":1}');
  a.equal((await prepare(dir)).build, plain.build);
  await config(dir, { source: "webapp" });
  const set = await prepare(dir, "dist");
  a.equal(set.source, "webapp", "the configuration wins over the argument");
  a.deepEqual(set.files, plain.files);
});
test("dist mode stages the UI5 build output, with debug copies, without maps", async (t) => {
  const dir = await fixture(t);
  const web = await prepare(dir);
  const { files, source, build } = await prepare(dir, "dist");
  a.equal(source, "dist");
  a.deepEqual([...files.keys()].sort(), BUILT);
  a.notEqual(build, web.build, "the source is part of the fingerprint");
  // Built files, not the sources: minified, and the debug copy is the source.
  const src = await fs.readFile(path.join(dir, "webapp/Component.js"));
  a.notDeepEqual(files.get("Component.js"), src);
  a.ok(files.get("Component.js").length < src.length);
  a.ok(!files.get("Component.js").includes("readable copy"));
  a.deepEqual(files.get("Component-dbg.js"), src);
  a.deepEqual(
    files.get("controller/Main-dbg.controller.js"),
    await fs.readFile(path.join(dir, "webapp/controller/Main.controller.js")),
  );
  a.ok(!files.get("controller/Main.controller.js").includes("A comment"));
  a.ok(bundled(files.get(preload), "demo/distapp/controller/Main.controller"));
  a.deepEqual(files.get(preload), web.files.get(preload));
  await config(dir, { source: "dist" });
  a.deepEqual((await prepare(dir)).files, files, "set in the configuration");
});
test("dist mode: includeDebugSources and includeSourceMaps", async (t) => {
  const dir = await fixture(t);
  const names = async (c) => {
    await config(dir, { source: "dist", ...c });
    return [...(await prepare(dir)).files.keys()].sort();
  };
  const dbg = (n) => /-dbg(\.controller)?\.js$/.test(n),
    map = (n) => n.endsWith(".map");
  a.deepEqual(await names({}), BUILT);
  a.deepEqual(
    await names({ includeDebugSources: true, includeSourceMaps: false }),
    BUILT,
  );
  a.deepEqual(
    await names({ includeDebugSources: false }),
    BUILT.filter((n) => !dbg(n)),
  );
  const maps = await names({ includeSourceMaps: true });
  a.deepEqual(maps.filter(map), [
    "Component-preload.js.map",
    "Component.js.map",
    "controller/Main.controller.js.map",
  ]);
  a.deepEqual(
    maps.filter((n) => !map(n)),
    BUILT,
  );
  const both = await names({
    includeDebugSources: false,
    includeSourceMaps: true,
  });
  a.ok(both.some(map) && !both.some(dbg));
});
test("dist mode never stages secrets, dot files or declaration files; exclude applies to the output", async (t) => {
  const dir = await fixture(t),
    write = async (n, b) => {
      await fs.mkdir(path.dirname(path.join(dir, "webapp", n)), {
        recursive: true,
      });
      await fs.writeFile(path.join(dir, "webapp", n), b);
    };
  for (const n of [
    "server.pem",
    "private.key",
    "store.p12",
    "store.pfx",
    "prod.env",
    "prod.env.local",
    ".env",
    ".hidden/x.js",
    "keys/deep.KEY",
  ])
    await write(n, "secret");
  await write("types.d.ts", "declare const q: number;");
  await write("docs/helper.js", "sap.ui.define([],function(){return 1;});");
  await write("notes.md", "# notes");
  await write("libs/big.js", "sap.ui.define([],function(){return 2;});");
  await write("test/unit.js", "sap.ui.define([],function(){return 4;});");
  await write("localService/mock.js", "sap.ui.define([],function(){});");
  await write(
    "vendor/dist/inner.js",
    "sap.ui.define([],function(){return 5;});",
  );
  const all = await prepare(dir, "dist");
  a.deepEqual(
    [...all.files.keys()].sort(),
    [
      ...BUILT,
      "docs/helper-dbg.js",
      "docs/helper.js",
      "libs/big-dbg.js",
      "libs/big.js",
      "vendor/dist/inner-dbg.js",
      "vendor/dist/inner.js",
      "notes.md",
    ].sort(),
    "top-level test/ and localService/ are skipped, vendor/dist/ is deployed",
  );
  a.ok(
    ![...(await prepare(dir)).files.keys()].some((n) =>
      /^(test|localService)\//.test(n),
    ),
  );
  a.ok(bundled(all.files.get(preload), "demo/distapp/docs/helper.js"));
  await config(dir, {
    source: "dist",
    exclude: ["docs/", "*.md"],
    preloadExclude: ["libs/"],
  });
  const { files } = await prepare(dir);
  a.deepEqual(
    [...files.keys()].sort(),
    [
      ...BUILT,
      "libs/big-dbg.js",
      "libs/big.js",
      "vendor/dist/inner-dbg.js",
      "vendor/dist/inner.js",
    ].sort(),
  );
  for (const r of ["docs/helper.js", "libs/big.js"])
    a.ok(!bundled(files.get(preload), "demo/distapp/" + r), r);
  a.ok(![...files.keys()].some((n) => /\.(pem|key|p12|pfx|ts)$|env/i.test(n)));
});
test("a *.config.js module and a nested webapp/manifest.json are deployed from both sources", async (t) => {
  const dir = await fixture(t),
    write = async (n, b) => {
      await fs.mkdir(path.dirname(path.join(dir, "webapp", n)), {
        recursive: true,
      });
      await fs.writeFile(path.join(dir, "webapp", n), b);
    };
  const APP = ["model/app.config.js", "x/webapp/manifest.json"];
  await write(APP[0], "sap.ui.define([],function(){return {a:1};});");
  await write(APP[1], '{"sap.app":{"id":"demo.distapp.x","type":"component"}}');
  await write("package.json", "{}");
  await write("ui5.yaml", "specVersion: '3.0'\n");
  // The module is kept out of the preload, so the single file is the only
  // copy the application can load.
  await config(dir, { preloadExclude: [APP[0]] });
  for (const source of ["webapp", "dist"]) {
    const built = await prepare(dir, source);
    for (const n of APP) a.ok(built.files.has(n), source + " " + n);
    a.equal(built.files.has("model/app.config-dbg.js"), source === "dist");
    a.ok(!bundled(built.files.get(preload), "demo/distapp/" + APP[0]), source);
    a.deepEqual(built.left, ["package.json", "ui5.yaml"], source);
    const { r, sent } = recorder();
    const p = plan(built.files, built.build, {}, undefined, true);
    await deploy(r, target, built.files, p, journal(), async () => {});
    for (const n of APP) a.ok(sent.includes(n), source + " uploads " + n);
    a.ok(!sent.some((n) => /package\.json$|ui5\.yaml$/.test(n)), source);
  }
});
test("dist mode leaves TypeScript files in the build output out and reports them", async (t) => {
  // The standard build copies .ts files through unchanged, as a default
  // ui5-tooling-transpile project does next to its compiled .js files.
  const dir = await fixture(t);
  for (const n of ["controller/Raw.ts", "types.d.ts", "view/X.tsx", "a.mts"])
    await fs.writeFile(
      path.join(dir, "webapp", n),
      "export const a: number = 1;",
    );
  const built = await prepare(dir, "dist");
  a.deepEqual([...built.files.keys()].sort(), BUILT);
  a.deepEqual(built.omitted, [
    "a.mts",
    "controller/Raw.ts",
    "types.d.ts",
    "view/X.tsx",
  ]);
  // Nothing of it reaches the plan or the repository.
  const { r, sent } = recorder();
  const p = plan(built.files, built.build, {}, undefined, true);
  await deploy(r, target, built.files, p, journal(), async () => {});
  a.ok(!sent.some((n) => /\.(ts|tsx|mts)$/.test(n)));
  a.deepEqual(sent.slice().sort(), BUILT);
  const web = await prepare(dir);
  a.deepEqual(web.omitted, []);
  a.ok(web.files.has("controller/Raw.ts"), "webapp mode is unchanged");
});
test("dist mode stops when the build output is incomplete", async (t) => {
  const dir = await fixture(t);
  await fs.rm(path.join(dir, "webapp/Component.js"));
  await a.rejects(prepare(dir, "dist"), /Build output is missing/);
  await fs.cp(
    "test/dist-app/webapp/Component.js",
    path.join(dir, "webapp/Component.js"),
  );
  await config(dir, { source: "dist", exclude: ["manifest.json"] });
  await a.rejects(prepare(dir), /Build output is missing/);
  await config(dir, { source: "dist" });
  await fs.writeFile(path.join(dir, "ui5.yaml"), "broken: [");
  await a.rejects(prepare(dir), /Preload build or source validation failed/);
});
test("a build failure says what failed, and the generic one keeps its cause", () => {
  const known = new Shown("Invalid preload: x");
  a.equal(buildFailure(known), known);
  a.ok(buildFailure(known, true) instanceof Cancelled);
  const raw = Error("spawn ui5 ENOENT /home/someone/project");
  const g = buildFailure(raw);
  a.ok(g instanceof Shown);
  a.match(g.message, /^Preload build or source validation failed/);
  a.equal(g.cause, raw);
});
test("a deployment source the user was shown is pinned against a changed configuration", async (t) => {
  const dir = await fixture(t);
  await config(dir, { source: "dist" });
  await fs.rm(path.join(dir, "ui5.yaml"));
  // Stops before the build: with no ui5.yaml a build would fail differently.
  await a.rejects(
    prepare(dir, "webapp", true),
    /Deployment source changed in fdm\.config\.json/,
  );
  await config(dir, { source: "webapp" });
  await a.rejects(prepare(dir, "dist", true), /Deployment source changed/);
  await fs.cp("test/dist-app/ui5.yaml", path.join(dir, "ui5.yaml"));
  a.equal((await prepare(dir, "webapp", true)).source, "webapp");
  await fs.rm(path.join(dir, "fdm.config.json"));
  a.equal((await prepare(dir, "dist", true)).source, "dist");
});
test("sourceSwitched: preview first only for a recorded target planned from the other source", () => {
  a.equal(sourceSwitched("dist", undefined, true), true, "old record");
  a.equal(sourceSwitched("dist", "webapp", true), true);
  a.equal(sourceSwitched("webapp", "dist", true), true);
  a.equal(sourceSwitched("dist", "dist", true), false);
  a.equal(sourceSwitched("webapp", undefined, true), false);
  a.equal(sourceSwitched("dist", undefined, false), false, "new target");
  // Retry of an interrupted first build-files deployment: the reference is
  // the interrupted run's source, so it stays a retry.
  a.equal(sourceSwitched("dist", "dist", true), false);
});
test("stage(): links, unsafe names and missing files in a build output folder", async (t) => {
  const dir = await fs.mkdtemp(path.resolve("test/tmp-out-"));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const out = path.join(dir, "output"),
    cfg = { exclude: [], preloadExclude: [] };
  await fs.mkdir(path.join(out, "sub"), { recursive: true });
  const write = (n, b = "x") => fs.writeFile(path.join(out, n), b);
  await write("manifest.json", "{}");
  await write("Component.js");
  await a.rejects(stage(out, cfg), /Build output is missing/);
  await write(preload);
  await write("sub/a-dbg.js");
  await write("sub/a.js.map");
  await write("sub/a.d.ts");
  await write("sub/.npmrc");
  await write("sub/id.pem");
  // test, localService, dist and coverage are skipped at the top level only:
  // a bundled dependency below another folder is deployed. node_modules is
  // left out at every level, as in webapp/: an import would refuse it.
  for (const d of ["test", "localService", "node_modules", "dist", "coverage"])
    for (const at of [d, "thirdparty/pkg/" + d]) {
      await fs.mkdir(path.join(out, at), { recursive: true });
      await write(at + "/x.js");
    }
  await write("coverage.js");
  a.deepEqual(
    [...(await stage(out, cfg)).files.keys()],
    [
      preload,
      "Component.js",
      "coverage.js",
      "manifest.json",
      "sub/a-dbg.js",
      "thirdparty/pkg/coverage/x.js",
      "thirdparty/pkg/dist/x.js",
      "thirdparty/pkg/localService/x.js",
      "thirdparty/pkg/test/x.js",
    ],
  );
  await fs.rm(path.join(out, "thirdparty"), { recursive: true });
  await fs.rm(path.join(out, "coverage.js"));
  await write("sub/b.ts");
  const ts = await stage(out, cfg);
  a.deepEqual(ts.omitted, ["sub/a.d.ts", "sub/b.ts"]);
  a.ok(!ts.files.has("sub/b.ts"));
  await fs.rm(path.join(out, "sub/b.ts"));
  const excluded = await stage(out, { ...cfg, exclude: ["sub/"] });
  a.deepEqual(excluded.skipped, ["sub/a-dbg.js"]);
  a.ok(!excluded.files.has("sub/a-dbg.js"));
  if (process.platform !== "win32") {
    await write("a%2e.js");
    await a.rejects(stage(out, cfg), /Unsafe file path/);
    await fs.rm(path.join(out, "a%2e.js"));
  }
  // Windows file symlinks need elevation; a directory junction exercises the
  // same link rejection everywhere.
  await fs.mkdir(path.join(dir, "linked"));
  await fs.symlink(
    path.join(dir, "linked"),
    path.join(out, "sub/link"),
    "junction",
  );
  await a.rejects(stage(out, cfg), /Linked build output file/);
  await fs.rm(path.join(out, "sub/link"));
  await fs.symlink(
    path.join(dir, "linked"),
    path.join(dir, "out2"),
    "junction",
  );
  await a.rejects(stage(path.join(dir, "out2"), cfg), /Linked build output/);
});
test("dist mode: a link under webapp/ stops the run before the build", async (t) => {
  const dir = await fixture(t);
  await fs.mkdir(path.join(dir, "linked"));
  await fs.symlink(
    path.join(dir, "linked"),
    path.join(dir, "webapp/link"),
    "junction",
  );
  await a.rejects(
    prepare(dir, "dist"),
    (e) => e instanceof Shown && /^Linked source file/.test(e.message),
  );
});
test("dist mode: inputs are verified again after the build", async (t) => {
  const dir = await fixture(t);
  await fs.writeFile(path.join(dir, "tsconfig.json"), "{}");
  const edits = {
    "webapp/view/Main.view.xml": "<View/>",
    "webapp/test/unit.js": "late",
    "tsconfig.json": '{"compilerOptions":{}}',
    "ui5.yaml": (await fs.readFile(path.join(dir, "ui5.yaml"))) + "\n",
    "package.json": '{"name":"demo.distapp","version":"1.0.1"}',
    "package-lock.json": "{}",
  };
  for (const [n, b] of Object.entries(edits)) {
    const p = path.join(dir, n);
    const before = await fs.readFile(p).catch(() => undefined);
    const preview = await prepare(dir, "dist");
    await preview.verify();
    await fs.mkdir(path.dirname(p), { recursive: true });
    await fs.writeFile(p, b);
    await a.rejects(
      preview.verify(),
      (e) =>
        e instanceof Shown && /^Sources or tooling changed/.test(e.message),
      n,
    );
    if (before) await fs.writeFile(p, before);
    else await fs.rm(p);
    if (n.includes("test/")) await fs.rmdir(path.dirname(p));
    await preview.verify();
  }
  const one = await prepare(dir, "dist");
  await fs.writeFile(path.join(dir, "tsconfig.json"), '{"a":1}');
  a.notEqual((await prepare(dir, "dist")).build, one.build);
});
test("dist mode: first deployment, unchanged second run plans zero uploads, one edit uploads its files", async (t) => {
  const dir = await fixture(t),
    { r, sent } = recorder();
  let base;
  async function cycle() {
    sent.length = 0;
    const { files, build } = await prepare(dir, "dist");
    const p = plan(files, build, await r.inventory(), base, !base);
    if (p.upload.length)
      base = await deploy(r, target, files, p, journal(), async () => {});
    return p;
  }
  await cycle();
  a.deepEqual([...sent].sort(), BUILT);
  a.equal(sent.at(-1), preload);
  const again = await cycle();
  a.deepEqual(again.upload, []);
  a.deepEqual(again.conflicts, []);
  a.equal(sent.length, 0);
  a.equal(again.unchanged.length, BUILT.length - 1);
  await fs.appendFile(
    path.join(dir, "webapp/controller/Main.controller.js"),
    "\n// edited\n",
  );
  const edit = await cycle();
  // A comment changes the debug copy; unrelated files are not sent again.
  a.ok(sent.includes("controller/Main-dbg.controller.js"));
  a.ok(!sent.includes("Component.js") && !sent.includes("manifest.json"));
  a.ok(!sent.includes(preload), "a comment leaves the bundle as it is");
  a.deepEqual(edit.deleted, []);
  a.equal((await cycle()).upload.length, 0);
});
test("switching the source for one target shows the differences and deletes nothing", async (t) => {
  const dir = await fixture(t),
    { r, sent } = recorder();
  const run = async (source, base, write) => {
    sent.length = 0;
    const { files, build } = await prepare(dir, source);
    const p = plan(files, build, await r.inventory(), base);
    return write ? deploy(r, target, files, p, journal(), async () => {}) : p;
  };
  // Deployed from source files first.
  const web = await prepare(dir);
  const first = plan(web.files, web.build, {}, undefined, true);
  let base = await deploy(
    r,
    target,
    web.files,
    first,
    journal(),
    async () => {},
  );
  // Preview of build files against the baseline left by the source files.
  const toDist = await run("dist", base, false);
  a.equal(sent.length, 0, "a preview writes nothing");
  a.deepEqual(
    [...toDist.upload].sort(),
    [
      "Component-dbg.js",
      "Component.js",
      "controller/Main-dbg.controller.js",
      "controller/Main.controller.js",
      "manifest.json",
    ],
    "every file whose content differs on SAP is listed",
  );
  a.deepEqual(toDist.conflicts, []);
  a.deepEqual(toDist.deleted, []);
  a.deepEqual(toDist.unchanged.sort(), [
    "i18n/i18n.properties",
    "view/Main.view.xml",
  ]);
  const before = Object.keys(await r.inventory());
  base = await run("dist", base, true);
  a.ok(before.every((n) => Object.hasOwn(r.index, n)));
  a.equal((await run("dist", base, false)).upload.length, 0);
  // And back: the debug copies stay on SAP, listed as kept, never deleted.
  const toWeb = await run("webapp", base, false);
  a.deepEqual([...toWeb.upload].sort(), [
    "Component.js",
    "controller/Main.controller.js",
    "manifest.json",
  ]);
  a.deepEqual(toWeb.conflicts, []);
  a.deepEqual(toWeb.deleted.sort(), [
    "Component-dbg.js",
    "controller/Main-dbg.controller.js",
  ]);
  const size = Object.keys(r.index).length;
  base = await run("webapp", base, true);
  a.equal(Object.keys(r.index).length, size, "nothing was removed");
  a.ok(r.index["Component-dbg.js"]);
  a.equal((await run("webapp", base, false)).upload.length, 0);
});
test("source files of a TypeScript application: the message names the right choice", async (t) => {
  const dir = await fixture(t);
  await fs.rename(
    path.join(dir, "webapp/Component.js"),
    path.join(dir, "webapp/Component.ts"),
  );
  await a.rejects(
    prepare(dir),
    /^Error: This is a TypeScript application\. Choose Build files \(output of ui5 build\) instead of source files\.$/,
  );
});

// Spec 027: a build is reused only when FioriOps knows its inputs.
const { execFileSync } = require("node:child_process");
const os = require("node:os");
const UI = "resources:\n  configuration:\n    paths:\n      webapp: ui\n";
const yamlOf = (dir) => path.join(dir, "ui5.yaml");
/** The sources also in ui/, and ui5.yaml naming that folder. */
async function inUi(dir) {
  await fs.cp(path.join(dir, "webapp"), path.join(dir, "ui"), {
    recursive: true,
  });
  await fs.appendFile(yamlOf(dir), "\n" + UI);
}
const { STAMP_TASK, STAMP_YAML, STAMP_EXTENSION } = require("./stamp.cjs");
async function stamped(dir, text = STAMP_YAML) {
  await fs.mkdir(path.join(dir, "lib"), { recursive: true });
  await fs.writeFile(path.join(dir, "stamp.txt"), "one\n");
  await fs.writeFile(path.join(dir, "lib", "stamp.js"), STAMP_TASK);
  await fs.writeFile(yamlOf(dir), text);
}
const CHANGED = { name: "Error", message: /^Sources or tooling changed/ };
const OUTSIDE =
  "ui5.yaml: resources.configuration.paths.webapp must name an existing folder inside the project, spelled as on disk and reached without links.";

test("dist mode: the source folder named in ui5.yaml is the build input", async (t) => {
  const dir = await fixture(t);
  await inUi(dir);
  const p = await prepare(dir, "dist");
  a.equal(p.rebuild, undefined);
  await p.verify();
  await fs.appendFile(path.join(dir, "ui/i18n/i18n.properties"), "\nx=1\n");
  await a.rejects(p.verify(), CHANGED);
});

test("dist mode: an unsafe source folder is refused before the build", async (t) => {
  const dir = await fixture(t);
  await inUi(dir);
  const text = await fs.readFile(yamlOf(dir), "utf8");
  await fs.symlink(path.join(dir, "ui"), path.join(dir, "ui-link"), "junction");
  const before = await fs.readdir(path.dirname(dir));
  for (const value of [
    "../outside",
    JSON.stringify(os.tmpdir()),
    "nope",
    "ui-link",
    "a//b",
    "ui5.yaml",
    "[ui]",
    ...(process.platform === "linux" ? [] : ["UI"]),
  ]) {
    await fs.writeFile(
      yamlOf(dir),
      text.replace("webapp: ui", "webapp: " + value),
    );
    for (const source of ["dist", "webapp"])
      await a.rejects(
        prepare(dir, source),
        (e) => e instanceof Shown && e.message === OUTSIDE,
        value,
      );
  }
  a.ok(!(await fs.readdir(path.dirname(dir))).includes("outside"));
  a.ok(before.length);
});

test("source files: another source folder is refused with a pointer to build files", async (t) => {
  const dir = await fixture(t);
  await inUi(dir);
  await a.rejects(
    prepare(dir, "webapp"),
    (e) =>
      e instanceof Shown &&
      e.message ===
        "The UI5 sources of this project are not in webapp/ (see resources.configuration.paths.webapp in ui5.yaml). Choose Build files (output of ui5 build) instead of source files.",
  );
});

test("layout: inputs FioriOps cannot list make the build not reusable", async (t) => {
  const { layout, REBUILD } = require("../out/ui5project");
  const plainYaml = await fs.readFile("test/dist-app/ui5.yaml", "utf8");
  const text = (x) => (d) => fs.writeFile(yamlOf(d), x);
  const web = "webapp";
  const folder = (x) =>
    text(plainYaml + UI.replace("webapp: ui", "webapp: " + x));
  const rows = [
    [async () => {}, { web }],
    [stamped, { web, rebuild: REBUILD.tasks }],
    [
      async (d) => {
        await inUi(d);
        await stamped(d, STAMP_YAML.replace("---\n", UI + "---\n"));
      },
      { web: "ui", rebuild: REBUILD.tasks },
    ],
    [
      text(plainYaml + "---\n" + STAMP_EXTENSION),
      { web, rebuild: REBUILD.documents },
    ],
    [text("metadata:\n  name: &a demo\n"), { rebuild: REBUILD.yaml }],
    [text("%YAML 1.1\n---\n" + plainYaml), { rebuild: REBUILD.yaml }],
    [text("--- {}\n"), { rebuild: REBUILD.yaml }],
    [(d) => fs.rm(yamlOf(d)), { rebuild: REBUILD.yaml }],
    [text("# nothing\n"), { rebuild: REBUILD.project }],
    [
      text(plainYaml + "---\nkind: project\ntype: application\n"),
      { rebuild: REBUILD.project },
    ],
    [
      text(plainYaml + "---\nkind: extension\ntype: project-shim\n"),
      { rebuild: REBUILD.project },
    ],
    [
      text(plainYaml.replace("application", "library")),
      { rebuild: REBUILD.project },
    ],
    [
      (d) => fs.writeFile(path.join(d, "ui5-workspace.yaml"), ""),
      { web, rebuild: REBUILD.workspace },
    ],
    [
      (d) =>
        fs.writeFile(
          path.join(d, "tsconfig.json"),
          '{"extends":"./tsconfig.base.json"}',
        ),
      { web, rebuild: REBUILD.extends },
    ],
    [
      (d) =>
        fs.writeFile(
          path.join(d, "tsconfig.json"),
          '{"\\u0065xtends":"./x.json"}',
        ),
      { web, rebuild: REBUILD.extends },
    ],
    [
      (d) =>
        fs.writeFile(path.join(d, "tsconfig.json"), '{"compilerOptions":{}}'),
      { web },
    ],
    [
      (d) => fs.mkdir(path.join(d, "tsconfig.x.json")),
      { web, rebuild: REBUILD.tsconfig },
    ],
    [folder('""'), { web }],
    [folder("./webapp/"), { web }],
    [text(plainYaml + "builder:\n  customTasks: []\n"), { web }],
  ];
  for (const [i, [change, want]] of rows.entries()) {
    const dir = await fixture(t);
    await change(dir);
    a.deepEqual(await layout(dir), want, "row " + i);
  }
});

test("layout() reads paths.webapp as the UI5 CLI's js-yaml does", async (t) => {
  const { layout } = require("../out/ui5project");
  const dir = await fixture(t);
  await inUi(dir);
  const plainYaml = await fs.readFile("test/dist-app/ui5.yaml", "utf8");
  // A child process: js-yaml is a module of the project.
  const script = `
    const [file, cli] = process.argv.slice(1);
    const yaml = require("node:module").createRequire(cli)("js-yaml");
    const docs = yaml.loadAll(require("node:fs").readFileSync(file, "utf8"));
    const app = docs.find((d) => d && (d.kind ?? "project") === "project");
    const raw = app.resources?.configuration?.paths?.webapp || "webapp";
    process.stdout.write(raw.replace(/^\\.\\//, "").replace(/\\/+$/, ""));`;
  const cli = require.resolve("@ui5/cli/package.json", { paths: [dir] });
  const first = STAMP_YAML.replace("---\n", UI + "---\n");
  for (const text of [
    ...["ui", '"ui"', "'ui'", "ui # c", "./ui/", '""'].map(
      (x) => plainYaml + UI.replace("webapp: ui", "webapp: " + x),
    ),
    first,
    first.split("---\n").reverse().join("---\n"),
    (plainYaml + UI).replaceAll("\n", "\r\n"),
  ]) {
    await fs.writeFile(yamlOf(dir), text);
    const want = execFileSync(process.execPath, [
      "-e",
      script,
      yamlOf(dir),
      cli,
    ]);
    a.equal((await layout(dir)).web, want.toString(), text);
  }
});

for (const source of ["dist", "webapp"])
  test(
    source + ": verify() sees an edit that changes line ends only",
    async (t) => {
      const dir = await fixture(t);
      const p = await prepare(dir, source);
      const file = path.join(dir, "webapp/view/Main.view.xml");
      const text = await fs.readFile(file, "utf8");
      a.ok(text.includes("\n") && !text.includes("\r"));
      await fs.writeFile(file, text.replaceAll("\n", "\r\n"));
      await a.rejects(p.verify(), CHANGED);
      await fs.writeFile(file, text);
      await p.verify();
      await fs.writeFile(file, text.replace("<", " "));
      await a.rejects(p.verify(), CHANGED);
    },
  );

test("dist mode: root tsconfig files are fingerprinted, the standard fingerprint is unchanged", async (t) => {
  const { hash } = require("../out/build");
  const one = await fixture(t);
  const base = path.join(one, "tsconfig.base.json");
  await fs.writeFile(base, "{}");
  const p = await prepare(one, "dist");
  await fs.writeFile(base, '{"compilerOptions":{}}');
  await a.rejects(p.verify(), CHANGED);

  const two = await fixture(t);
  const q = await prepare(two, "dist");
  await q.verify();
  const extra = path.join(two, "tsconfig.x.json");
  await fs.writeFile(extra, "{}");
  await a.rejects(q.verify(), CHANGED);
  await fs.rm(extra);
  await q.verify();
  await fs.symlink(
    path.join(two, "webapp"),
    path.join(two, "ui5-workspace.yaml"),
    "junction",
  );
  await a.rejects(q.verify(), CHANGED);

  // The rule of 0.3.4, written out: the value of a standard project is kept,
  // so its next Incremental deployment uploads no preload for this reason.
  const pkg = require.resolve("@ui5/cli/package.json", { paths: [two] });
  const values = [process.version, "dist"];
  for (const f of [
    pkg,
    path.join(path.dirname(pkg), require(pkg).bin.ui5),
    ...[
      "ui5.yaml",
      "ui5-local.yaml",
      "tsconfig.json",
      "fdm.config.json",
      "package.json",
      "package-lock.json",
      "npm-shrinkwrap.json",
      "yarn.lock",
      "pnpm-lock.yaml",
    ].map((n) => path.join(two, n)),
  ]) {
    const bytes = await fs.readFile(f).catch(() => undefined);
    if (bytes) values.push(f, hash(bytes));
  }
  a.equal(q.build, hash(JSON.stringify(values)));
});

test("the layout and the build load no project module into this process", async (t) => {
  const { layout } = require("../out/ui5project");
  const dir = await fixture(t);
  await inUi(dir);
  const before = new Set(Object.keys(require.cache));
  await layout(dir);
  await prepare(dir, "dist");
  a.deepEqual(
    Object.keys(require.cache).filter(
      (f) => !before.has(f) && /[\\/]node_modules[\\/]|js-yaml|@ui5/.test(f),
    ),
    [],
  );
});

test("the modules on the build path each load first", () => {
  for (const m of "config build names ui5project yaml ui5deploy cts core deployment".split(
    " ",
  ))
    execFileSync(process.execPath, ["-e", 'require("./out/' + m + '")'], {
      cwd: path.resolve("."),
    });
});
