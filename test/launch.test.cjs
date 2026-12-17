const { test } = require("node:test"),
  a = require("node:assert/strict"),
  fs = require("node:fs/promises"),
  path = require("node:path");
const { prepare, Shown } = require("../out/build");
const { loadConfig } = require("../out/config");
const { launchOptions } = require("../out/launch");
const conn = { url: "https://sap.example:44300", client: "123", bsp: "ZAPP" };
const STANDALONE = "Open Standalone (index.html)",
  LAUNCHPAD = "Open in Fiori Launchpad",
  DEBUG = "Open in FLP (Debug Sources)";
const FLP =
  "https://sap.example:44300/sap/bc/ui5_ui5/ui2/ushell/shells/abap/FioriLaunchpad.html";
const manifest = (inbounds) =>
  Buffer.from(
    JSON.stringify({
      "sap.app": { id: "demo.app", crossNavigation: { inbounds } },
    }),
  );
const inbounds = {
  first: { semanticObject: "SalesOrder", action: "display" },
  second: { semanticObject: "Other", action: "manage" },
};
const files = (m, ...names) =>
  new Map([
    ...(m ? [["manifest.json", m]] : []),
    ...names.map((n) => [n, Buffer.from("x")]),
  ]);
const labels = (o) => o.map((x) => x.label);

test("launch options for the four combinations of index.html and inbound", () => {
  const both = launchOptions(files(manifest(inbounds), "index.html"), {}, conn);
  a.deepEqual(both, [
    {
      label: STANDALONE,
      url: "https://sap.example:44300/sap/bc/ui5_ui5/sap/zapp/index.html?sap-client=123",
    },
    { label: LAUNCHPAD, url: FLP + "?sap-client=123#SalesOrder-display" },
    {
      label: DEBUG,
      url: FLP + "?sap-client=123&sap-ui-debug=true#SalesOrder-display",
    },
  ]);
  a.deepEqual(
    labels(launchOptions(files(manifest({}), "index.html"), {}, conn)),
    [STANDALONE],
  );
  a.deepEqual(labels(launchOptions(files(manifest(inbounds)), {}, conn)), [
    LAUNCHPAD,
    DEBUG,
  ]);
  a.deepEqual(launchOptions(files(manifest({})), {}, conn), []);
  a.deepEqual(launchOptions(files(), {}, conn), []);
  // Only the application's own start page counts.
  a.deepEqual(
    launchOptions(
      files(manifest({}), "test/index.html", "Index.html"),
      {},
      conn,
    ),
    [],
  );
});
test("flpIntent replaces the manifest's inbound and is enough on its own", () => {
  const config = { flpIntent: "Product-manage" };
  for (const m of [manifest(inbounds), manifest({}), Buffer.from("{")]) {
    const o = launchOptions(files(m), config, conn);
    a.deepEqual(labels(o), [LAUNCHPAD, DEBUG]);
    a.equal(o[0].url, FLP + "?sap-client=123#Product-manage");
    a.equal(o[1].url, FLP + "?sap-client=123&sap-ui-debug=true#Product-manage");
  }
  // loadConfig rejects such a value; here it is still never interpolated.
  for (const flpIntent of ["", "a", "a-b-c", "a-b?x=1", "a b-c", "#a-b"])
    a.deepEqual(
      launchOptions(files(manifest(inbounds)), { flpIntent }, conn),
      [],
    );
});
test("an inbound that is not a plain identifier is ignored", () => {
  const bad = [
    { semanticObject: "Sales Order", action: "display" },
    { semanticObject: "Obj", action: "a-b" },
    { semanticObject: "Obj", action: "x?sap-client=000" },
    { semanticObject: "Obj/../x", action: "display" },
    { semanticObject: "Obj#", action: "display" },
    { semanticObject: "", action: "display" },
    { semanticObject: "Obj" },
    { semanticObject: 1, action: 2 },
    { semanticObject: "O".repeat(31), action: "display" },
    null,
    "Obj-display",
    ["Obj", "display"],
  ];
  for (const x of bad)
    a.deepEqual(launchOptions(files(manifest({ x })), {}, conn), []);
  // The first usable inbound is taken; nothing of a skipped one is used.
  const o = launchOptions(
    files(manifest({ evil: bad[2], ok: inbounds.second })),
    {},
    conn,
  );
  a.equal(o[0].url, FLP + "?sap-client=123#Other-manage");
  for (const m of [[], "x", 1, null, [inbounds.first]])
    a.deepEqual(launchOptions(files(manifest(m)), {}, conn), []);
});
test("a manifest that is not valid JSON or has another shape gives no option", () => {
  for (const text of ["{", "", "null", "[]", '"x"', '{"sap.app":null}'])
    a.deepEqual(launchOptions(files(Buffer.from(text)), {}, conn), [], text);
  a.deepEqual(
    labels(launchOptions(files(Buffer.from("{"), "index.html"), {}, conn)),
    [STANDALONE],
  );
});
test("system, client and BSP are carried into every address", () => {
  const all = files(manifest(inbounds), "index.html");
  const o = launchOptions(
    all,
    {},
    {
      url: "https://other.example",
      client: "001",
      bsp: "Z_OTHER",
    },
  );
  a.deepEqual(
    o.map((x) => x.url),
    [
      "https://other.example/sap/bc/ui5_ui5/sap/z_other/index.html?sap-client=001",
      "https://other.example/sap/bc/ui5_ui5/ui2/ushell/shells/abap/FioriLaunchpad.html?sap-client=001#SalesOrder-display",
      "https://other.example/sap/bc/ui5_ui5/ui2/ushell/shells/abap/FioriLaunchpad.html?sap-client=001&sap-ui-debug=true#SalesOrder-display",
    ],
  );
  a.equal(
    launchOptions(all, {}, { ...conn, bsp: "/NS/APP" })[0].url,
    "https://sap.example:44300/sap/bc/ui5_ui5/ns/app/index.html?sap-client=123",
  );
  // Anything but a validated connection gives no address at all.
  for (const bad of [
    { url: "http://sap.example" },
    { url: "https://sap.example/" },
    { url: "https://sap.example/path" },
    { url: "https://user:pw@sap.example" },
    { url: "not a url" },
    { client: "1" },
    { client: "100&x=1" },
    { bsp: "zapp" },
    { bsp: "Z/../X" },
    { bsp: "Z?X" },
    { bsp: "" },
  ])
    a.deepEqual(
      launchOptions(all, {}, { ...conn, ...bad }),
      [],
      JSON.stringify(bad),
    );
});
test("flpIntent in fdm.config.json: accepted in its form, rejected otherwise", async (t) => {
  const dir = await fs.mkdtemp(path.resolve("test/tmp-launch-"));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const write = (c) =>
    fs.writeFile(path.join(dir, "fdm.config.json"), JSON.stringify(c));
  await write({ flpIntent: "SalesOrder-display" });
  a.deepEqual(await loadConfig(dir), {
    exclude: [],
    preloadExclude: [],
    flpIntent: "SalesOrder-display",
  });
  for (const flpIntent of [
    "",
    "SalesOrder",
    "SalesOrder-",
    "-display",
    "Sales-Order-display",
    "#SalesOrder-display",
    "SalesOrder-display?x=1",
    "Sales Order-display",
    "SalesOrder-display\n",
    "O".repeat(31) + "-display",
    1,
    null,
    ["SalesOrder-display"],
  ]) {
    await write({ flpIntent });
    await a.rejects(
      loadConfig(dir),
      {
        message:
          "Invalid flpIntent in fdm.config.json. Use SemanticObject-action.",
      },
      JSON.stringify(flpIntent),
    );
  }
});
test("real staging: index.html and the manifest are found in source and build-files mode", async (t) => {
  const dir = await fs.mkdtemp(path.resolve("test/tmp-launch-"));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  await fs.cp("test/dist-app", dir, { recursive: true });
  const web = path.join(dir, "webapp");
  for (const source of ["webapp", "dist"]) {
    const { files } = await prepare(dir, source);
    a.ok(!files.has("index.html"));
    a.deepEqual(launchOptions(files, {}, conn), [], source);
    a.deepEqual(
      labels(launchOptions(files, { flpIntent: "Product-manage" }, conn)),
      [LAUNCHPAD, DEBUG],
      source,
    );
  }
  await fs.writeFile(
    path.join(web, "index.html"),
    "<!DOCTYPE html><html></html>",
  );
  const m = JSON.parse(
    await fs.readFile(path.join(web, "manifest.json"), "utf8"),
  );
  m["sap.app"].crossNavigation = { inbounds };
  await fs.writeFile(path.join(web, "manifest.json"), JSON.stringify(m));
  for (const source of ["webapp", "dist"]) {
    const { files } = await prepare(dir, source);
    const o = launchOptions(files, {}, conn);
    a.deepEqual(labels(o), [STANDALONE, LAUNCHPAD, DEBUG], source);
    a.equal(o[1].url, FLP + "?sap-client=123#SalesOrder-display", source);
  }
});
test("the editor shows the flpIntent message and offers the options by label", async (t) => {
  const src = await fs.readFile("src/extension.ts", "utf8"),
    flow = await fs.readFile("src/deployment.ts", "utf8");
  const dir = await fs.mkdtemp(path.resolve("test/tmp-launch-"));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  await fs.writeFile(
    path.join(dir, "fdm.config.json"),
    JSON.stringify({ flpIntent: "a b-c" }),
  );
  // Shown: a message written for the user, shown as it is.
  await a.rejects(
    loadConfig(dir),
    (e) =>
      e instanceof Shown &&
      e.message ===
        "Invalid flpIntent in fdm.config.json. Use SemanticObject-action.",
  );
  a.match(flow, /launchOptions\(bundle\.files, config, \{/);
  for (const s of [src, flow]) a.doesNotMatch(s, /Open in Browser/);
});
