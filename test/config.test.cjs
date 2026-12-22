const { test } = require("node:test"),
  a = require("node:assert/strict"),
  fs = require("node:fs/promises"),
  path = require("node:path");
const {
  glob,
  matcher,
  loadConfig,
  FORBIDDEN,
  NO_CREDENTIALS,
  shared,
  settle,
  hint,
  stale,
  deviations,
  reuses,
  seenAfter,
  byClient,
  leading,
} = require("../out/config");
const { Simulator } = require("../out/core");
const {
  prepare,
  snapshot,
  includedSource,
  bundled,
  preload,
} = require("../out/build");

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
  a.equal(glob("a.b")("aXb"), false);
  for (const bad of ["../x", "/abs", "a/./b", "a\\b", ""])
    a.throws(() => glob(bad), /Invalid pattern/);
});
test("globs match in bounded time and exactly as the expression they replace (SA-11)", () => {
  // The translation used before, as the reference for the semantics.
  const reference = (pattern) => {
    let p = pattern.endsWith("/") ? pattern + "**" : pattern;
    if (!p.includes("/")) p = "**/" + p;
    let out = "";
    for (let i = 0; i < p.length; i++) {
      const c = p[i];
      if (c === "*" && p[i + 1] === "*") {
        const slash = p[i + 2] === "/";
        out += slash ? "(?:[^/]*/)*" : ".*";
        i += slash ? 2 : 1;
      } else if (c === "*") out += "[^/]*";
      else if (c === "?") out += "[^/]";
      else out += c.replace(/[.+^${}()|[\]\\]/g, "\\$&");
    }
    return new RegExp("^" + out + "$");
  };
  // A fixed pseudo-random sequence: the same cases on every run.
  let seed = 12345;
  const rnd = (n) => (seed = (seed * 1103515245 + 12345) % 2147483648) % n;
  const word = (alphabet, max) =>
    Array.from(
      { length: 1 + rnd(max) },
      () => alphabet[rnd(alphabet.length)],
    ).join("");
  const parts = ["*", "**", "**/", "?", "a", "b", "/", ".", "a/", "*.js", "+"];
  let compared = 0;
  for (let i = 0; i < 3000; i++) {
    const pattern = word(parts, 6);
    let re, g;
    try {
      g = glob(pattern);
      re = reference(pattern);
    } catch {
      continue;
    }
    for (let k = 0; k < 20; k++) {
      const name = word(["a", "b", "/", ".", "js", "+"], 8);
      a.equal(g(name), re.test(name), pattern + " on " + name);
      compared++;
    }
  }
  a.ok(compared > 20000, "compared " + compared);
  // The patterns of the audit note took 13 and 32 seconds as expressions.
  const start = process.hrtime.bigint();
  a.equal(glob("*a*a*a*a*b")("a".repeat(200)), false);
  a.equal(glob("x/*a*a*a*b")("x/" + "a".repeat(1000)), false);
  a.equal(glob("**/a/**/a/**/a/**/b")("a/".repeat(500) + "c"), false);
  a.equal(glob("*".repeat(100) + "b")("a".repeat(5000)), false);
  a.equal(glob("*".repeat(100) + "b")("a".repeat(5000) + "b"), true);
  const ms = Number(process.hrtime.bigint() - start) / 1e6;
  a.ok(ms < 3000, "took " + ms + " ms");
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
const inDir = async (t) => {
  const dir = await fs.mkdtemp(path.resolve("test/tmp-cfg-"));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  return {
    dir,
    load: async (o) => {
      await fs.writeFile(
        path.join(dir, "fdm.config.json"),
        typeof o === "string" ? o : JSON.stringify(o),
      );
      return loadConfig(dir);
    },
  };
};
test("shared target keys: valid values, upper case for names", async (t) => {
  const { load } = await inDir(t);
  const old = {
    exclude: ["test/"],
    preloadExclude: ["libs/"],
    source: "dist",
    includeDebugSources: false,
    includeSourceMaps: true,
    flpIntent: "Travel-approve",
  };
  // A file with only the earlier keys gives the object it always gave.
  a.deepEqual(await load(old), old);
  a.deepEqual(await load({ exclude: ["a/"] }), {
    exclude: ["a/"],
    preloadExclude: [],
  });
  a.equal(shared(await load(old)), undefined);
  const full = {
    ...old,
    bsp: "ZFIORI_TRAVEL",
    package: "ZFIORI_PKG",
    description: "Travel Expense Approval",
    client: "100",
    language: "EN",
  };
  a.deepEqual(await load(full), full);
  a.deepEqual(shared(await load(full)), {
    bsp: "ZFIORI_TRAVEL",
    package: "ZFIORI_PKG",
    description: "Travel Expense Approval",
    client: "100",
  });
  a.deepEqual(
    await load({ bsp: "/ns/zapp", package: "$tmp", language: "de" }),
    {
      exclude: [],
      preloadExclude: [],
      bsp: "/NS/ZAPP",
      package: "$TMP",
      language: "DE",
    },
  );
  for (const [k, v] of [
    ["bsp", "Z1"],
    ["bsp", "ZABCDEFGHIJKLMN"],
    ["package", "/NS/PKG"],
    ["package", "Z" + "A".repeat(29)],
    ["description", "x"],
    ["description", "d".repeat(60)],
    ["client", "000"],
    ["language", "fr"],
  ])
    a.ok(await load({ [k]: v }), k + " " + v);
});
test("shared target keys: an invalid value names the key, never the value", async (t) => {
  const { load } = await inDir(t);
  const bad = {
    bsp: [
      "",
      "ZABCDEFGHIJKLMNO",
      "Z APP",
      "Z-APP",
      "../x",
      "/NS/",
      1,
      null,
      ["ZAPP"],
    ],
    package: ["", "$", "Z PKG", "Z" + "A".repeat(30), "/NS/", true, {}],
    description: [
      "",
      "   ",
      "d".repeat(61),
      5,
      null,
      ["x"],
      "two\nlines",
      "tab\there",
      "txt.\u202Egnp",
      "del\u007f",
    ],
    client: [100, "1", "1000", "1 0", "abc", "", null],
    language: ["", "E", "ENG", "E1", 1, null],
  };
  for (const [k, values] of Object.entries(bad))
    for (const v of values) {
      const e = await load({ [k]: v }).then(
        () => undefined,
        (x) => x,
      );
      a.ok(e, k + " " + JSON.stringify(v));
      a.ok(
        e.message.startsWith("Invalid " + k + " in fdm.config.json. Use "),
        e.message,
      );
      a.equal(e.cause, undefined);
      if (typeof v === "string" && v.trim().length > 3)
        a.ok(!e.message.includes(v), e.message);
    }
  // Still rejected: a key that is neither a setting nor a forbidden one.
  await a.rejects(load({ appIndexes: true }), /^Error: Unknown keys in/);
  await a.rejects(load({ sid: "D01" }), /^Error: Unknown keys in/);
});
test("credential keys are rejected first, by name, in any letter case", async (t) => {
  const { dir, load } = await inDir(t);
  a.equal(
    NO_CREDENTIALS,
    "Credentials must not be placed in fdm.config.json; use Add SAP Connection (SecretStorage)",
  );
  a.deepEqual(FORBIDDEN, [
    "password",
    "passphrase",
    "secret",
    "token",
    "user",
    "username",
    "auth",
    "credentials",
  ]);
  const sentinel = "S3ntinel-" + "hunter2-do-not-leak";
  const lines = [];
  const real = { log: console.log, error: console.error, warn: console.warn };
  for (const k of Object.keys(real))
    console[k] = (...x) => lines.push(x.join(" "));
  t.after(() => Object.assign(console, real));
  const cases = (k) => [
    k,
    k.toUpperCase(),
    k[0].toUpperCase() + k.slice(1),
    [...k].map((c, i) => (i % 2 ? c.toUpperCase() : c)).join(""),
  ];
  for (const key of FORBIDDEN)
    for (const k of cases(key))
      for (const file of [
        { [k]: sentinel },
        { [k]: { nested: sentinel } },
        // Before any other processing: the other faults are not reported.
        { exclude: "bad", zzz: 1, bsp: "not valid", [k]: sentinel },
        { bsp: "ZAPP", package: "$TMP", [k]: sentinel },
      ]) {
        const e = await load(file).then(
          () => undefined,
          (x) => x,
        );
        a.ok(e, k);
        a.equal(e.message, NO_CREDENTIALS, k);
        a.equal(e.cause, undefined);
        a.ok(
          !(e.stack + JSON.stringify(e) + Object.values(e).join()).includes(
            sentinel,
          ),
        );
      }
  // Through the build, the way Preview and Deploy read the file.
  await fs.writeFile(
    path.join(dir, "fdm.config.json"),
    JSON.stringify({ PassWord: sentinel }),
  );
  for (const run of [() => prepare(dir), () => snapshot(dir)]) {
    const e = await run().then(
      () => undefined,
      (x) => x,
    );
    a.equal(e.message, NO_CREDENTIALS);
    a.ok(!String(e.stack).includes(sentinel));
  }
  a.ok(!lines.join("\n").includes(sentinel));
  // Only the top level counts, and only whole names.
  await a.rejects(load({ passwords: 1 }), /^Error: Unknown keys in/);
  a.ok(await load({ description: "token user password" }));
  // A broken file names no content either.
  const e = await load('{"password":"' + sentinel + '",').catch((x) => x);
  a.equal(e.message, "Invalid JSON in fdm.config.json");
  a.ok(!String(e.stack).includes(sentinel) && e.cause === undefined);
});
test("precedence: typed, remembered, file, default", () => {
  const all = {
    typed: "ZTYPED",
    remembered: "ZMINE",
    file: "ZFILE",
    seen: "ZFILE",
    fallback: "ZDEF",
  };
  a.deepEqual(settle(all), { value: "ZTYPED", from: "typed" });
  a.deepEqual(settle({ ...all, typed: undefined }), {
    value: "ZMINE",
    from: "remembered",
    other: "ZFILE",
  });
  a.deepEqual(settle({ remembered: "ZMINE", fallback: "ZDEF" }), {
    value: "ZMINE",
    from: "remembered",
  });
  a.deepEqual(settle({ remembered: "ZSAME", file: "ZSAME" }), {
    value: "ZSAME",
    from: "remembered",
  });
  a.deepEqual(settle({ file: "ZFILE", fallback: "ZDEF" }), {
    value: "ZFILE",
    from: "file",
  });
  a.deepEqual(settle({ fallback: "ZDEF" }), { value: "ZDEF", from: "default" });
  a.deepEqual(settle({}), { value: "", from: "default" });
  a.deepEqual(settle({ typed: "", remembered: "", file: "" }), {
    value: "",
    from: "default",
  });
  // The file was changed after the choice was made, or the choice is older
  // than the file: its value comes first and the remembered one is named.
  for (const seen of ["ZOLDFILE", undefined])
    a.deepEqual(settle({ remembered: "ZMINE", file: "ZFILE", seen }), {
      value: "ZFILE",
      from: "file",
      other: "ZMINE",
    });
  // What the user types wins over a disagreement too.
  a.deepEqual(
    settle({ typed: "ZT", remembered: "ZMINE", file: "ZFILE", seen: "ZOLD" }),
    { value: "ZT", from: "typed" },
  );
  a.equal(hint(settle({ file: "ZFILE" })), ". Proposed by fdm.config.json");
  a.equal(
    hint(settle({ remembered: "ZMINE", file: "ZFILE" })),
    ". fdm.config.json now names ZFILE; last used here: ZMINE",
  );
  a.equal(
    hint(settle({ remembered: "ZMINE", file: "ZFILE", seen: "ZFILE" })),
    ". Used last time; fdm.config.json names ZFILE",
  );
  for (const c of [{}, { remembered: "ZMINE" }, { typed: "ZT", file: "ZF" }])
    a.equal(hint(settle(c)), "");
});
test("a remembered selection is not reused once the file names another target", () => {
  const config = {
    exclude: [],
    preloadExclude: [],
    bsp: "ZNEW",
    package: "ZPKG",
    description: "New",
    client: "100",
  };
  const mine = { bsp: "ZOLD", package: "$TMP", description: "Old" };
  a.deepEqual(stale(config, mine), ["bsp", "package", "description"]);
  a.deepEqual(stale(config, { ...mine, client: "200" }), [
    "bsp",
    "package",
    "description",
    "client",
  ]);
  // Shown once: the same file values next to the same choices stay quiet.
  a.deepEqual(stale(config, { ...mine, client: "200" }, shared(config)), []);
  a.deepEqual(stale(config, mine, { ...shared(config), bsp: "ZBEFORE" }), [
    "bsp",
  ]);
  a.deepEqual(stale(config, shared(config)), []);
  // Nothing remembered (Simulation has no client), or a file without targets.
  a.deepEqual(stale(config, { bsp: "ZNEW", package: "ZPKG" }), []);
  a.deepEqual(stale({ exclude: [], preloadExclude: [] }, mine), []);
});
test("a retry keeps the target of the interrupted run when the file changed", () => {
  const config = { exclude: [], preloadExclude: [], bsp: "ZNEW" };
  const changed = stale(config, { bsp: "ZOLD", package: "$TMP" });
  a.deepEqual(changed, ["bsp"]);
  a.equal(reuses(false, changed), false, "row buttons ask again");
  a.equal(reuses(true, changed), true, "retry continues on ZOLD");
  a.equal(reuses(false, []), true);
  a.equal(reuses(true, []), true);
  // The difference is still named in the summary and the confirmation.
  a.deepEqual(deviations(config, { bsp: "ZOLD", package: "$TMP" }), [
    "bsp ZNEW",
  ]);
});
test("a retry on the kept target does not count the changed file as seen", () => {
  const cfg = (bsp) => ({ exclude: [], preloadExclude: [], bsp });
  const mine = { bsp: "ZOLD", package: "$TMP" };
  // ZOLD was chosen while the file said ZOLD; then the file is changed.
  let seen = seenAfter(cfg("ZOLD"), [], false);
  a.deepEqual(seen, { bsp: "ZOLD" });
  const file = cfg("ZNEW");
  const changed = stale(file, mine, seen);
  a.deepEqual(changed, ["bsp"]);
  // Continue Deployment keeps ZOLD and what was seen.
  a.ok(reuses(true, changed));
  seen = seenAfter(file, changed, true, seen);
  a.deepEqual(seen, { bsp: "ZOLD" });
  // So the next row button still reports the change and asks.
  a.deepEqual(stale(file, mine, seen), ["bsp"]);
  a.equal(reuses(false, stale(file, mine, seen)), false);
  // Asked and answered (here: ZOLD kept on purpose): now it is seen.
  seen = seenAfter(file, stale(file, mine, seen), false, seen);
  a.deepEqual(seen, { bsp: "ZNEW" });
  a.deepEqual(stale(file, mine, seen), []);
  // A selection from before the feature has no seen values: it stays stale.
  a.equal(seenAfter(file, ["bsp"], true, undefined), undefined);
  a.deepEqual(stale(file, mine, undefined), ["bsp"]);
  // A reused selection with an unchanged file is stamped as before.
  a.deepEqual(seenAfter(file, [], true, { bsp: "ZX" }), { bsp: "ZNEW" });
  a.equal(seenAfter({ exclude: [], preloadExclude: [] }, [], true), undefined);
});
test("the summary names file values the target differs from", () => {
  const config = {
    exclude: [],
    preloadExclude: [],
    bsp: "ZFILE",
    package: "ZPKG",
    client: "100",
    description: "x",
  };
  a.deepEqual(
    deviations(config, { bsp: "ZFILE", package: "ZPKG", client: "100" }),
    [],
  );
  a.deepEqual(
    deviations(config, { bsp: "ZMINE", package: "$TMP", client: "200" }),
    ["bsp ZFILE", "package ZPKG", "client 100"],
  );
  // Simulation has no client to compare.
  a.deepEqual(deviations(config, { bsp: "ZFILE", package: "$TMP" }), [
    "package ZPKG",
  ]);
  a.deepEqual(
    deviations({ exclude: [], preloadExclude: [] }, { bsp: "Z", package: "P" }),
    [],
  );
});
test("proposals in the pickers: matching client and file value first", () => {
  const list = [
    { id: 1, client: "200" },
    { id: 2, client: "100" },
    { id: 3, client: "300" },
    { id: 4, client: "100" },
  ];
  a.deepEqual(
    byClient(list, "100").map((x) => x.id),
    [2, 4, 1, 3],
  );
  for (const none of ["999", undefined])
    a.deepEqual(byClient(list, none), list);
  const items = [
    { label: "ZFIORI", description: "Gateway applications" },
    { label: "$TMP", description: "Local objects" },
  ];
  a.deepEqual(leading(items, "$TMP"), [
    {
      label: "$TMP",
      description: "Local objects",
      detail: "from fdm.config.json",
    },
    items[0],
  ]);
  const add = (label) => ({ label, description: "" });
  a.deepEqual(leading(items, "ZFIORI_PKG", add), [
    { label: "ZFIORI_PKG", description: "", detail: "from fdm.config.json" },
    ...items,
  ]);
  a.deepEqual(leading(items, "ZFIORI_PKG"), items);
  a.deepEqual(leading(items, undefined, add), items);
  a.equal(items[1].detail, undefined, "the listed items are not changed");
});
test("Simulation accepts the package a project file names", async () => {
  const target = (pkg) => ({
    system: "SIM",
    client: "000",
    user: "Developer",
    bsp: "ZFIORI_TRAVEL",
    pkg,
    request: "SIMK1",
  });
  const request = {
    label: "SIMK1",
    status: "Modifiable",
    type: "Workbench",
    task: "Developer",
    pkg: "ZFIORI_PKG",
  };
  await new Simulator("ZFIORI_PKG", "Travel", [request]).validate(
    target("ZFIORI_PKG"),
  );
  await a.rejects(
    new Simulator("ZFIORI_PKG", "Travel", [request]).validate(target("ZFIORI")),
    /Package mismatch/,
  );
  await a.rejects(
    new Simulator("bad name", "Travel", [request]).validate(target("bad name")),
    /Package mismatch/,
  );
  // A transportable package still needs one of its own modifiable requests.
  await a.rejects(
    new Simulator("ZFIORI_PKG", "Travel", []).validate(target("ZFIORI_PKG")),
    /Released or unsuitable transport/,
  );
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
  // The project's js-yaml ran in a child process, never in this one.
  a.deepEqual(
    Object.keys(require.cache).filter((k) => k.includes("js-yaml")),
    [],
  );
  const text = yaml.toString();
  await fs.writeFile(
    path.join(dir, "ui5.yaml"),
    text.replace(/specVersion: .*/, 'specVersion: "2.0"'),
  );
  await a.rejects(
    prepare(dir),
    /^Error: Preload exclusion requires ui5\.yaml specVersion 2\.3/,
  );
  await fs.writeFile(
    path.join(dir, "ui5.yaml"),
    text.replace(/type: application/, "type: library"),
  );
  await a.rejects(
    prepare(dir),
    /^Error: Preload exclusion requires an application/,
  );
});

test("includedSource decides by name alone what snapshot takes", async (t) => {
  const root = await fs.mkdtemp(
    path.join(require("node:os").tmpdir(), "fdm-included-"),
  );
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const exclude = ["localTesting/**", "**/*.md", "draft", "view/old/*.xml"];
  await fs.writeFile(
    path.join(root, "fdm.config.json"),
    JSON.stringify({ exclude }),
  );
  const names = [
    "Component.js",
    "manifest.json",
    "Component-dbg.js",
    "Component-preload.js",
    "sub/Component-preload.js",
    "a.js.map",
    ".env",
    ".hidden/a.js",
    "x.env.js",
    "key.pem",
    "certs.PEM/a.js",
    "package.json",
    "sub/package.json",
    "ui5.yaml",
    "sub/ui5.yaml",
    "app.config.js",
    "reuse/webapp/manifest.json",
    "test/a.js",
    "sub/test/a.js",
    "testing/a.js",
    "localService/metadata.xml",
    "dist/a.js",
    "node_modules/x/a.js",
    "localTesting/a.js",
    "README.md",
    "sub/deep/NOTES.md",
    "draft",
    "sub/draft/a.js",
    "view/old/A.view.xml",
    "view/old/keep/A.view.xml",
    "view/A.view.xml",
    "i18n/i18n_de.properties",
    "with space/a b.js",
  ];
  for (const n of names) {
    const f = path.join(root, "webapp", ...n.split("/"));
    await fs.mkdir(path.dirname(f), { recursive: true });
    await fs.writeFile(
      f,
      n === "manifest.json" ? '{"sap.app":{"id":"x"}}' : "1",
    );
  }
  const { files, config } = await snapshot(root);
  const taken = names.filter((n) => includedSource(n, config.exclude));
  a.deepEqual(taken.sort(), [...files.keys()].sort());
  a.ok(taken.length > 5 && taken.length < names.length - 10);
});
