// Regression tests for 1.0.0 forensic audit findings.
const test = require("node:test"),
  a = require("node:assert/strict"),
  fs = require("node:fs"),
  os = require("node:os"),
  path = require("node:path");
const { evaluate, firstBlocking } = require("../out/preflight");
const { resolvePin } = require("../out/retry");
const { layout } = require("../out/ui5project");
const { editor, load } = require("./vscode-fake.cjs");

test("preflight: custom local package (localPkg: true) is not blocked in execute phase", () => {
  const checks = evaluate(
    {
      live: true,
      pkg: "$ZLOCAL",
      localPkg: true,
      unfit: [],
      appId: "demo.app",
      manifestSame: true,
      excluded: 0,
      base: true,
      fresh: false,
      plan: { needsFull: false, conflicts: [], full: false, deleted: [] },
      index: "requested",
    },
    "execute",
    new Date(),
  );
  a.equal(firstBlocking(checks), undefined);
  const req = checks.find((c) => c.id === "request");
  a.equal(req.status, "Not applicable");
});

test("retry: resolvePin refuses an unsent history entry cleanly without crashing", () => {
  const entry = {
    id: "run-unsent",
    root: "/ws/app",
    canon: "/ws/app",
    target: {
      system: "SIM",
      client: "000",
      bsp: "ZA",
      pkg: "$TMP",
      request: "",
      user: "DEV",
    },
    start: "2026-12-22T00:00:00Z",
    mode: "Incremental",
    git: "-",
    planned: ["Component.js"],
    completed: [],
    failed: [],
    uncertain: [],
    result: "Cancelled",
    unsent: true,
  };
  const pin = resolvePin([entry], entry.id, "/ws/app", "/ws/app", []);
  a.ok("refused" in pin, "unsent entry must be refused, not crash");
  a.match(pin.refused, /Nothing was sent/);
});

test("ui5project: secondary tsconfig*.json with extends disables build reuse", async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "fdm-tsconfig-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  fs.writeFileSync(
    path.join(dir, "ui5.yaml"),
    'specVersion: "4.0"\nmetadata:\n  name: demo\ntype: application\n',
  );
  fs.writeFileSync(
    path.join(dir, "tsconfig.app.json"),
    JSON.stringify({ extends: "../shared/tsconfig.base.json" }),
  );
  const res = await layout(dir);
  a.ok(res.rebuild, "extends in secondary tsconfig must require rebuild");
});

test("rowcommands: spoofed Row path traversal in fdm.diff is refused before reading disk", async (t) => {
  const ws = fs.mkdtempSync(path.join(os.tmpdir(), "fdm-spoof-"));
  t.after(() => fs.rmSync(ws, { recursive: true, force: true }));
  const root = path.join(ws, "app");
  fs.cpSync(path.resolve("test/freestyle"), root, { recursive: true });
  fs.writeFileSync(path.join(ws, "secret.txt"), "TOP_SECRET_VALUE");
  const ed = editor(ws);
  const { api } = load(ed);
  await api.refresh;
  // Spoofed row with out-of-workspace root and path traversal file
  await ed.run("fdm.diff", {
    label: "../secret.txt",
    root: "/nonexistent/outside",
    file: "../secret.txt",
  });
  a.ok(
    !ed.log.join("\n").includes("TOP_SECRET_VALUE"),
    "outside file must never be read or leaked",
  );
  // Spoofed traversal inside workspace root
  await ed.run("fdm.diff", {
    label: "../../secret.txt",
    root,
    file: "../../secret.txt",
  });
  a.ok(
    !ed.log.join("\n").includes("TOP_SECRET_VALUE"),
    "traversal path must be refused",
  );
});
