// Status is never an icon or a colour alone: every row with a status icon
// says its status in words, or belongs to a group that says it for all.
const test = require("node:test"),
  a = require("node:assert/strict"),
  fs = require("node:fs"),
  path = require("node:path");
const flow = require("../out/flow");
const { readinessRow } = require("../out/preflight");
const { incompleteText } = require("../out/status");
const { STEP3, STEP5, demo } = require("./demo.cjs");

const STATUS = new Set([
  "pass",
  "pass-filled",
  "error",
  "warning",
  "debug-continue",
  "circle-outline",
  "circle-slash",
  "question",
]);
const WORDS =
  /ready to deploy|review required|deployment blocked|nothing to upload|up to date|changed|cannot deploy|problem|nothing was sent|first deployment|verified|cancelled|interrupted|in progress|conflict|pass|fail|warning|unknown|not applicable|stopped|restored|confirmed|missing|partial|default|stays on|not undone|uploaded|incomplete|could not|not compared|not checked|out of date|new|unchanged|no modifiable|reviewed|kept/i;
const text = (r) => r.label + " " + (r.description ?? "");
/** Rows with a status icon that say nothing about it. */
function silent(rows, parent) {
  return rows.flatMap((r) => {
    // One icon for the whole group: the group's own words cover it.
    const one =
      parent &&
      WORDS.test(text(parent)) &&
      rows.every((x) => !x.icon || x.icon === r.icon);
    return [
      ...(STATUS.has(r.icon) && !WORDS.test(text(r)) && !one
        ? [r.icon + ": " + text(r)]
        : []),
      ...silent(r.children ?? [], r),
    ];
  });
}
const seen = new Set();
function collect(rows) {
  for (const r of rows) {
    if (STATUS.has(r.icon)) seen.add(r.icon);
    collect(r.children ?? []);
  }
  return rows;
}

test("rows built from fixtures say their status", () => {
  const checks = ["Pass", "Fail", "Warning", "Unknown", "Not applicable"].map(
    (status) => ({
      id: "build",
      label: "Build",
      status,
      explanation: "x",
      source: "local",
    }),
  );
  const none = { added: [], modified: [], deleted: [] };
  const local = (o) =>
    flow.localRows({
      root: "/w/app",
      bsp: "ZAPP",
      since: "deployment",
      changes: none,
      stale: false,
      conflicts: [],
      checked: false,
      incomplete: false,
      text: () => true,
      open: (p) => p,
      ...o,
    });
  for (const rows of [
    [readinessRow(checks, "/w/app")],
    ...checks.map((c) => [readinessRow([c], "/w/app")]),
    flow.unfitReport([{ name: "a.js", why: "empty" }], "/w/app", "ZAPP", "f")
      .rows,
    flow.cancelRows(
      "/w/app",
      incompleteText({
        completed: ["a.js"],
        planned: ["a.js", "b.js"],
        uncertain: [],
        result: "Cancelled",
      }),
      ["a.js"],
      ["b.js"],
      true,
      "j",
    ),
    local({}),
    local({ checked: true }),
    local({ since: "preview", stale: true }),
    local({ conflicts: ["a.js"], changes: { ...none, modified: ["b.js"] } }),
  ])
    a.deepEqual(silent(collect(rows)), []);
});

test("every view says its status through the demo", async (t) => {
  const { ed, root, edit } = await demo(t);
  const look = async () => {
    for (const [id, tree] of Object.entries(ed.trees))
      a.deepEqual(silent(collect(await tree.getChildren())), [], id);
  };
  const p = { id: "p", name: "DEV", url: "https://sap.example.com" };
  const g = ed.ctx.globalState;
  await g.update("connections", [{ ...p, client: "100", user: "DEVELOPER" }]);
  await g.update("active", "p");
  await ed.run("fdm.refresh");
  await look();
  const row = { label: "", root };
  await ed.run("fdm.preview", row);
  await look();
  ed.cancel.after = 2;
  ed.answers.push("Continue");
  await ed.run("fdm.full", row);
  delete ed.cancel.after;
  a.equal(ed.ctx.workspaceState.get("history")[0].result, "Cancelled");
  await look();
  ed.answers.push("Continue");
  await ed.run("fdm.full", row);
  await look();
  edit(...STEP3());
  ed.answers.push("Deploy");
  await ed.run("fdm.incremental");
  await ed.run("fdm.preview", row);
  await look();
  await ed.run("fdm.playgroundTeammate");
  edit(...STEP5());
  await ed.run("fdm.preview", row);
  await look();
  for (const icon of ["pass", "pass-filled", "warning", "debug-continue"])
    a.ok(seen.has(icon), icon + " was never shown");
});

test("no colour of its own: the editor's theme decides", () => {
  const dir = path.join(__dirname, "../src");
  for (const f of fs.readdirSync(dir))
    a.doesNotMatch(
      fs.readFileSync(path.join(dir, f), "utf8"),
      /#[0-9a-fA-F]{3,8}\b|ThemeColor/,
      f,
    );
});

test("every keyboard shortcut is also in the Command Palette", () => {
  const { keybindings = [], menus } = require("../package.json").contributes;
  const hidden = menus.commandPalette
    .filter((m) => m.when === "false")
    .map((m) => m.command);
  for (const k of keybindings) a.ok(!hidden.includes(k.command), k.command);
});
