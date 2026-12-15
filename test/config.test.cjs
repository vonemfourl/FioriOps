const { test } = require("node:test"),
  a = require("node:assert/strict"),
  fs = require("node:fs/promises"),
  path = require("node:path");
const { globToRegExp, matcher, loadConfig } = require("../out/config");
const { prepare, bundled, preload } = require("../out/build");

test("glob semantics: folder, any depth, single segment", () => {
  const m = matcher(["test/", "*.md", "libs/*.js", "a/**/b.js", "x?.json"]);
  for (const yes of [
    "test/x.js",
    "test/a/b.js",
    "README.md",
    "docs/a.md",
    "libs/x.js",
    "a/b.js",
    "a/c/d/b.js",
    "x1.json",
  ])
    a.ok(m(yes), yes);
  for (const no of ["libs/sub/x.js", "mytest/x.js", "x12.json", "b.js", "md"])
    a.ok(!m(no), no);
  a.equal(globToRegExp("a.b").test("aXb"), false);
  for (const bad of ["../x", "/abs", "a/./b", "a\\b", ""])
    a.throws(() => globToRegExp(bad), /Invalid pattern/);
});
test("config validation", async (t) => {
  const dir = await fs.mkdtemp(path.resolve("test/tmp-cfg-"));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  a.deepEqual(await loadConfig(dir), { exclude: [], preloadExclude: [] });
  const write = (x) => fs.writeFile(path.join(dir, "fdm.config.json"), x);
  await write("{");
  await a.rejects(loadConfig(dir), /Invalid JSON/);
  await write('{"exclude":"test/"}');
  await a.rejects(loadConfig(dir), /Invalid exclude/);
  await write('{"include":[]}');
  await a.rejects(loadConfig(dir), /Unknown keys/);
  await write('{"preloadExclude":["../x"]}');
  await a.rejects(loadConfig(dir), /Invalid pattern/);
});
test("real UI5 build: deploy exclusion and preload-only exclusion", async (t) => {
  const dir = await fs.mkdtemp(path.resolve("test/tmp-x-"));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  await fs.cp("test/freestyle", dir, { recursive: true });
  const web = path.join(dir, "webapp");
  await fs.mkdir(path.join(web, "docs"));
  await fs.mkdir(path.join(web, "libs"));
  await fs.writeFile(
    path.join(web, "docs/helper.js"),
    "sap.ui.define([],function(){return 1;});",
  );
  await fs.writeFile(path.join(web, "notes.md"), "# notes");
  await fs.writeFile(
    path.join(web, "libs/big.js"),
    "sap.ui.define([],function(){return 2;});",
  );
  await fs.writeFile(path.join(web, "libs/data.json"), '{"a":1}');
  await fs.writeFile(
    path.join(web, "keep.js"),
    "sap.ui.define([],function(){return 3;});",
  );
  const yaml = await fs.readFile(path.join(dir, "ui5.yaml"));
  const base = await prepare(dir);
  a.ok(base.files.has("docs/helper.js"));
  a.ok(bundled(base.files.get(preload), "demo/freestyle/libs/big.js"));
  await fs.writeFile(
    path.join(dir, "fdm.config.json"),
    JSON.stringify({ exclude: ["docs/", "*.md"], preloadExclude: ["libs/"] }),
  );
  const { files } = await prepare(dir);
  const pre = files.get(preload);
  a.ok(!files.has("docs/helper.js") && !files.has("notes.md"));
  a.ok(files.has("libs/big.js") && files.has("libs/data.json"));
  for (const r of ["docs/helper.js", "libs/big.js", "libs/data.json"])
    a.ok(!bundled(pre, "demo/freestyle/" + r), r);
  a.ok(bundled(pre, "demo/freestyle/keep.js"));
  a.ok(bundled(pre, "demo/freestyle/Component.js"));
  a.deepEqual(await fs.readFile(path.join(dir, "ui5.yaml")), yaml);
  a.notEqual(base.build, (await prepare(dir)).build, "config is fingerprinted");
});
