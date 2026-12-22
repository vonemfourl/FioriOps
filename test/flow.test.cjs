const { test } = require("node:test"),
  a = require("node:assert/strict");
const f = require("../out/flow");
const { plan } = require("../out/core");

// Every plan needs the generated preload among the local files.
const files = (o) =>
  new Map(
    Object.entries({ ...o, "Component-preload.js": "p" }).map(([k, v]) => [
      k,
      Buffer.from(v),
    ]),
  );

test("fixedMode: what each command runs without asking", () => {
  // op, reviewed, row, reuse, base, fresh -> mode (undefined: ask)
  const table = [
    ["deploy", "Full", false, false, false, false, "Full"],
    ["deploy", undefined, true, true, true, false, "Incremental"],
    ["deploy", undefined, true, true, false, false, "Incremental"],
    ["deploy", undefined, true, true, false, true, "Full"],
    ["deploy", undefined, true, false, true, false, undefined],
    ["deploy", undefined, false, true, true, false, undefined],
    ["full", undefined, false, false, false, false, "Full"],
    ["preview", undefined, false, false, false, false, "Preview"],
    ["reconcile", undefined, false, false, false, false, "Reconcile"],
    ["incremental", undefined, false, false, false, false, "Incremental"],
    ["retry", undefined, true, true, true, false, "Incremental"],
  ];
  for (const [op, rv, row, reuse, base, fresh, want] of table)
    a.equal(
      f.fixedMode(op, rv, row, reuse, base, fresh),
      want,
      JSON.stringify([op, rv, row, reuse, base, fresh]),
    );
});

test("modeChoices: no Incremental for a new BSP without a baseline", () => {
  a.deepEqual(
    f.modeChoices("ZAPP", false, true).map((c) => c.label),
    ["Full", "Preview"],
  );
  a.match(f.modeChoices("ZAPP", false, true)[0].description, /create ZAPP/);
  const existing = f.modeChoices("ZAPP", false, false);
  a.deepEqual(
    existing.map((c) => c.label),
    ["Incremental", "Full", "Preview"],
  );
  a.match(existing[0].description, /differ from the ones on SAP/);
  a.match(f.modeChoices("ZAPP", true, false)[0].description, /since the last/);
});

test("reviewOf: a preview deploys in the mode it planned", () => {
  const p = plan(files({ "a.js": "1" }), "b", {}, undefined, true);
  const x = {
    root: "/r",
    conn: "c",
    target: { system: "S", client: "100", user: "U" },
    bsp: "ZAPP",
    pkg: "$TMP",
    source: "webapp",
    build: "b",
    config: { bsp: "ZAPP" },
    plan: p,
    remote: {},
    hash: (s) => "h" + s.length,
  };
  const fresh = f.reviewOf({
    ...x,
    fresh: true,
    base: undefined,
    mode: "Preview",
  });
  a.equal(fresh.mode, "Full");
  a.equal(fresh.exists, false);
  a.equal(fresh.base, "");
  a.deepEqual(fresh.upload, p.upload);
  const base = { index: {}, build: "" };
  const known = f.reviewOf({ ...x, fresh: false, base, mode: "Preview" });
  a.equal(known.mode, "Incremental");
  a.equal(known.base, "h" + JSON.stringify(base).length);
  a.equal(f.reviewOf({ ...x, fresh: false, base, mode: "Full" }).mode, "Full");
});

test("unfitReport: at most 20 rows and 5 names in the warning", () => {
  const bad = Array.from({ length: 23 }, (_, i) => ({
    name: "f" + i + ".js",
    why: "empty",
  }));
  const r = f.unfitReport(bad, "/w/app", "ZAPP", "fdm.config.json");
  a.equal(r.rows[0].label, "Cannot deploy");
  a.equal(r.rows[0].description, "23 problems · nothing was sent");
  a.equal(r.rows[0].children.length, 21);
  a.equal(r.rows[0].children[20].label, "and 3 more");
  a.match(r.warning, /f4\.js \(empty\) and 18 more\. /);
  a.match(r.warning, /exclude in fdm\.config\.json\. Nothing was sent\.$/);
  a.equal(r.log.split("\n").length, 24);
  // A problem of the whole application is named after its folder.
  const all = f.unfitReport(
    [{ name: "", why: "too many files" }],
    "/w/app",
    "ZAPP",
    "x",
  );
  a.equal(all.rows[0].children[0].label, "app (too many files)");
  a.equal(all.rows[0].children.length, 1);
  a.doesNotMatch(all.warning, /more/);
});

test("planRows: Deploy row carries the review; rows by kind", () => {
  const local = files({ "a.js": "1", "b.js": "2", "c.png": "\x89PNG" });
  const remote = { "b.js": "x", "old.js": "y" };
  const p = plan(local, "b", remote, {
    index: { "b.js": "x", "old.js": "y" },
    build: "a",
  });
  const base = {
    root: "/w/app",
    source: "webapp",
    files: local,
    remote,
    plan: p,
    where: "ZAPP on DEV 100 · $TMP",
    fresh: false,
    blocked: false,
    review: "R1",
    preview: "p1",
    open: (x) => "uri:" + x,
  };
  const { rows, uploads, pulls } = f.planRows({ ...base, mode: "Preview" });
  a.equal(rows[0].label, "Deploy " + p.upload.length + " files");
  a.deepEqual(rows[0].args, [{ label: "", root: "/w/app", review: "R1" }]);
  a.match(rows[0].description, / · source files$/);
  a.deepEqual(
    rows.slice(1).map((r) => r.label),
    ["Upload (" + p.upload.length + ")", "Kept on SAP (1)"],
  );
  const a1 = uploads.find((r) => r.label === "a.js");
  a.equal(a1.description, "new");
  a.equal(a1.command, "vscode.open");
  a.deepEqual(a1.args, ["uri:/w/app/webapp/a.js"]);
  a.equal(uploads.find((r) => r.label === "b.js").command, "fdm.diff");
  a.equal(pulls.kept[0], "old.js");
  // Not a preview: the next step names the mode.
  a.equal(f.planRows({ ...base, mode: "Full" }).rows[0].label, "Full");
  // Blocked: no Deploy button.
  const first = plan(local, "b", remote, undefined, false);
  const blocked = f.planRows({
    ...base,
    plan: first,
    mode: "Preview",
    blocked: true,
  });
  a.equal(blocked.rows[0].label, "First deployment to an existing BSP");
  a.equal(blocked.rows[0].command, "fdm.full");
  a.deepEqual(blocked.rows[0].args, [{ label: "", root: base.root }]);
  // Build files are never opened from disk.
  const dist = f.planRows({ ...base, source: "dist", mode: "Preview" });
  const d = dist.uploads.find((r) => r.label === "a.js");
  a.equal(d.command, undefined);
  a.equal(d.tooltip, "Produced by the UI5 build");
});

test("planRows: conflicts and up to date", () => {
  const local = files({ "a.js": "1" });
  const conflict = plan(
    local,
    "b",
    { "a.js": "sap" },
    {
      index: { "a.js": "old" },
      build: "b",
    },
  );
  const r = f.planRows({
    root: "/w/app",
    source: "webapp",
    files: local,
    remote: { "a.js": "sap" },
    plan: conflict,
    mode: "Incremental",
    where: "w",
    fresh: false,
    blocked: true,
    review: "R",
    preview: "p1",
    open: () => undefined,
  });
  a.equal(r.rows[0].label, "1 file changed on SAP");
  a.equal(r.rows[1].label, "Conflicts (1)");
  a.equal(r.rows[1].context, "conflicts");
  const same = plan(local, "b", {}, { index: {}, build: "b" });
  const done = f.planRows({
    root: "/w/app",
    source: "webapp",
    files: new Map(),
    remote: {},
    plan: { ...same, upload: [] },
    mode: "Incremental",
    where: "w",
    fresh: false,
    blocked: false,
    review: "R",
    preview: "p1",
    open: () => undefined,
  });
  a.equal(done.rows[0].label, "Up to date");
});

test("planSummary and planLog name every part of the plan", () => {
  const p = plan(
    files({ "a.js": "1" }),
    "b",
    { "z.js": "q" },
    { index: { "z.js": "q" }, build: "b" },
  );
  const s = f.planSummary({
    mode: "Preview",
    where: "ZAPP on DEV 100",
    configFile: "fdm.config.json",
    off: ["BSP ZOTHER"],
    source: "dist",
    omitted: 2,
    left: 1,
    direct: true,
    retry: true,
    plan: p,
  });
  const lines = s.split("\n");
  a.equal(lines[0], "Preview · ZAPP on DEV 100");
  a.equal(lines[1], "fdm.config.json names BSP ZOTHER, not this target.");
  a.equal(lines[2], "Source: Build files (output of ui5 build)");
  a.match(lines[3], /^2 TypeScript files in the build output/);
  a.match(lines[4], /^1 file left out by name/);
  a.match(lines[5], /continuing the last deployment/);
  a.match(
    lines[6],
    /^\d+ files? to upload \(\d+ B\) · 0 unchanged · 0 conflicts · 1 kept on SAP$/,
  );
  const plain = f.planSummary({
    mode: "Full",
    where: "w",
    configFile: "x",
    off: [],
    source: "webapp",
    omitted: 0,
    left: 0,
    direct: true,
    retry: false,
    plan: p,
  });
  a.match(plain, /^Full deployment · w\nSource: Source files/);
  a.match(plain, /first deployment from this workspace/);
  const log = f.planLog("T", "S", [{ label: "a.js", description: "new" }], p, [
    "k\u0007ey",
  ]);
  a.deepEqual(log.split("\n").slice(0, 4), [
    "",
    "T  S",
    "  upload  a.js  (new)",
    "  kept on SAP  z.js",
  ]);
  a.match(log.split("\n")[4], /^  left out by name  k\\u\{7\}ey$/);
});

test("cancelRows: Continue first, uploaded and remaining files grouped", () => {
  const rows = f.cancelRows(
    "/r",
    "Deployment incomplete · 1 of 3 files uploaded · ZAPP on DEV",
    ["a.js"],
    ["b.js", "c.js"],
    true,
    "j1",
  );
  a.equal(rows[0].label, "Continue Deployment");
  a.equal(
    rows[0].description,
    "Deployment incomplete · 1 of 3 files uploaded · ZAPP on DEV",
  );
  a.deepEqual(rows[0].args, [{ label: "", root: "/r", journal: "j1" }]);
  a.equal(rows[1].label, "Uploaded (1)");
  a.equal(rows[1].children[0].description, "stays on SAP");
  a.equal(rows[2].label, "Not uploaded (2)");
  const sim = f.cancelRows("/r", "w", [], ["b.js"], false, "j1");
  a.equal(sim.length, 2);
  a.equal(sim[1].label, "Not uploaded (1)");
  a.equal(
    f.cancelRows("/r", "w", ["a"], [], false, "j1")[1].children[0].description,
    "stays on simulated SAP",
  );
});

test("continueRow: a retry pinned to its run", () => {
  a.deepEqual(f.continueRow("/r", "j1", "why"), {
    label: "Continue Deployment",
    description: "why",
    icon: "debug-continue",
    command: "fdm.retry",
    args: [{ label: "", root: "/r", journal: "j1" }],
  });
});

test("small helpers", () => {
  a.equal(f.kb(1023), "1023 B");
  a.equal(f.kb(1536), "1.5 KB");
  a.equal(f.plural(1, "file"), "1 file");
  a.equal(f.plural(0, "file"), "0 files");
  a.equal(f.appName("C:\\w\\my-app"), "my-app");
  a.equal(f.appName("/w/my-app"), "my-app");
  a.deepEqual(f.group("/r", "X", [], "i", true), []);
  a.deepEqual(f.group("/r", "X", [{ label: "a" }], "i", false, "d", "ctx")[0], {
    label: "X (1)",
    description: "d",
    icon: "i",
    children: [{ label: "a" }],
    expanded: false,
    context: "ctx",
    root: "/r",
  });
});

test("localChanges: changed, new and deleted since the baseline; the preload and line endings do not count", () => {
  const { digest } = require("../out/build");
  const { localChanges, sameFiles } = require("../out/flow");
  const files = new Map([
    ["Component.js", Buffer.from("a\r\nb\r\n")],
    ["view/Main.view.xml", Buffer.from("<v/>")],
    ["util.js", Buffer.from("new")],
    ["Component-preload.js", Buffer.from("x")],
  ]);
  const base = {
    "Component.js": digest(Buffer.from("a\nb\n")),
    "view/Main.view.xml": digest(Buffer.from("<old/>")),
    "gone.js": digest(Buffer.from("g")),
    "Component-preload.js": "other",
  };
  a.deepEqual(localChanges(files, base), {
    added: ["util.js"],
    modified: ["view/Main.view.xml"],
    deleted: ["gone.js"],
  });
  const other = new Map(files);
  other.set("Component-preload.js", Buffer.from("y"));
  a.ok(sameFiles(files, other, "Component-preload.js"));
  other.delete("util.js");
  a.ok(!sameFiles(files, other, "Component-preload.js"));
});

test("recent packages: eight kept, the newest first, the ninth dropped", () => {
  const { recentPackages } = require("../out/flow");
  const list = ["Z1", "Z2", "Z3", "Z4", "Z5", "Z6", "Z7", "Z8"];
  a.deepEqual(recentPackages(list, "Z5"), {
    keep: ["Z5", "Z1", "Z2", "Z3", "Z4", "Z6", "Z7", "Z8"],
    dropped: [],
  });
  a.deepEqual(recentPackages(list, "Z9"), {
    keep: ["Z9", ...list.slice(0, 7)],
    dropped: ["Z8"],
  });
});

test("blockedText: confirmed files, other conflicts, no record", () => {
  const text = (conflicts, approved, needsFull = false) =>
    f.blockedText(
      { conflicts, needsFull, unbundled: [], lacking: [], states: new Map() },
      approved,
      "ZAPP",
    );
  const SINCE =
    " you confirmed to overwrite changed since that confirmation, on SAP or in your project";
  const END =
    " Nothing was uploaded. Review Changes to Deploy, then choose Full to overwrite ";
  a.equal(text(["a"], ["a"]), "1 file" + SINCE + "." + END + "it.");
  a.equal(
    text(["a", "b"], ["a", "b"]),
    "2 files" + SINCE + "." + END + "them.",
  );
  a.equal(
    text(["a", "b", "c"], ["a"]),
    "1 file" +
      SINCE +
      ", and 2 other files changed on SAP since your last deployment." +
      END +
      "them.",
  );
  a.equal(
    text(["b", "c"], []),
    "2 files changed on SAP since your last deployment." + END + "them.",
  );
  a.equal(
    text([], [], true),
    "Nothing was uploaded: ZAPP has no deployment record here. Choose Full, or Use SAP Version as Baseline.",
  );
});

test("unbundledNote: names at most three modules", () => {
  a.equal(f.unbundledNote({ unbundled: [] }), "");
  a.equal(
    f.unbundledNote({ unbundled: ["a.js", "b.js", "c.js", "d.js", "e.js"] }),
    " SAP has modules your project does not have: a.js, b.js, c.js and 2 more. Its Component-preload.js may contain them.",
  );
});

test("planLog: no empty line without uploads", () => {
  const p = {
    conflicts: ["a"],
    deleted: [],
    remoteChanged: [],
    states: new Map(),
  };
  a.equal(f.planLog("t", "s", [], p, []), "\nt  s\n  conflict  a");
});

test("unfitReport: an application too large gets its own warning", () => {
  const why = "application larger than FioriOps can read: x";
  a.equal(
    f.unfitReport([{ name: "", why }], "/w/app", "ZAPP", "x").warning,
    "Cannot deploy: app (" +
      why +
      "). After a deployment FioriOps reads the whole application back, files kept on SAP included. Nothing was sent.",
  );
});

test("driftText: count and the first five names, printable", () => {
  const { driftText } = require("../out/flow");
  a.equal(
    driftText(["i18n/i18n_fr.properties"]),
    "SAP changed during the deployment: 1 file not part of it (i18n/i18n_fr.properties).",
  );
  a.equal(
    driftText(["1", "2", "3", "4", "5", "6", "7"]),
    "SAP changed during the deployment: 7 files not part of it (1, 2, 3, 4, 5 and 2 more).",
  );
  a.ok(!driftText(["a\u202eb.js"]).includes("\u202e"));
});

test("planRows: remote changes apart from conflicts, each with its kind", () => {
  const { digest } = require("../out/build");
  const h = (s) => digest(Buffer.from(s));
  const B = "Component-preload.js";
  const local = files({
    "both.js": "mine",
    "theirs.js": "old",
    "logo.png": "logo",
    "gone.png": "gone",
    "same.txt": "new",
  });
  const base = {
    build: "b",
    index: {
      "both.js": h("old"),
      "theirs.js": h("old"),
      "logo.png": h("logo"),
      "gone.png": h("gone"),
      "same.txt": h("old"),
      "del.js": h("old"),
    },
    kept: {},
  };
  const remote = {
    "both.js": h("sap"),
    "theirs.js": h("sap"),
    "logo.png": h("sap"),
    "same.txt": h("new"),
    "del.js": h("sap"),
    "added.txt": h("sap"),
  };
  const show = (files, remote, base, o) => {
    const p = plan(files, "b", remote, base, false, [], undefined, o);
    const x = f.planRows({
      root: "/w/app",
      source: "webapp",
      files,
      remote,
      plan: p,
      mode: "Preview",
      where: "w",
      fresh: false,
      blocked: p.conflicts.length > 0,
      review: "R",
      preview: "p1",
      open: () => undefined,
    });
    const of = (label) =>
      x.rows.find((r) => r.label.startsWith(label))?.children ?? [];
    return { ...x, p, of };
  };
  const x = show(local, remote, base);
  a.deepEqual(
    x.of("Conflicts").map((r) => [r.label, r.description]),
    [
      ["both.js", "changed here and on SAP"],
      ["del.js", "deleted here, changed on SAP"],
    ],
  );
  a.deepEqual(
    x.of("Remote changes").map((r) => r.label),
    ["theirs.js", "logo.png", "gone.png", "added.txt"],
  );
  const row = (n) => x.of("Remote changes").find((r) => r.label === n);
  a.match(row("theirs.js").description, /^changed on SAP, not here$/);
  a.match(row("theirs.js").context, /conflict pull$/);
  a.match(row("logo.png").context, /^file open pull$/);
  a.match(row("gone.png").description, /^deleted on SAP, not here/);
  a.doesNotMatch(row("gone.png").context, /pull/);
  a.match(row("added.txt").description, /not in your project/);
  a.equal(x.of("Unchanged")[0].description, "same here and on SAP");
  a.equal(x.of("Kept on SAP").length, 0);
  // Pull All means the files of its own group.
  const { pullRows } = require("../out/pull");
  const group = (g) => ({ root: "/w/app", group: g, preview: "p1" });
  a.deepEqual(pullRows(x.pulls, group("conflicts"), true), [
    "both.js",
    "del.js",
  ]);
  a.deepEqual(pullRows(x.pulls, group("remote"), true), [
    "theirs.js",
    "logo.png",
    "added.txt",
  ]);
  a.deepEqual(
    pullRows(x.pulls, { preview: "p1", root: "/w/app", file: "logo.png" }),
    ["logo.png"],
  );

  // Nothing to upload, but SAP differs: never "Up to date".
  const only = new Map([
    ["logo.png", Buffer.from("logo")],
    [B, local.get(B)],
  ]);
  const at = { "logo.png": h("logo"), [B]: h("p") };
  only.set(B, Buffer.from("p"));
  const y = show(
    only,
    { ...at, "logo.png": h("sap") },
    { index: at, build: "b", kept: {} },
  );
  a.equal(y.rows[0].label, "1 file changed on SAP");
  a.match(y.rows[0].description, /^nothing to upload/);
  a.match(y.p.conflicts.join(), /^$/);

  // Without a common baseline the plan says so.
  const z = show(local, remote, { index: remote, build: "" }, { direct: true });
  a.equal(z.rows[1].label, "No common baseline");
  a.equal(z.of("Remote changes").length + z.of("Conflicts").length, 0);
  a.ok(!x.rows.some((r) => r.label === "No common baseline"));
  const said = (p) =>
    f.planSummary({
      mode: "Incremental",
      where: "w",
      configFile: "c",
      off: [],
      source: "webapp",
      omitted: 0,
      left: 0,
      direct: false,
      retry: false,
      plan: p,
    });
  a.match(
    said(z.p),
    /No common baseline\. Concurrent edits cannot be identified\./,
  );
  a.doesNotMatch(said(x.p), /No common baseline/);
  a.match(said(x.p), /2 conflicts · 4 changed on SAP/);
});
test("blockedText: remote changes are not called conflicts with your own", () => {
  const p = (state) => ({
    conflicts: ["a.js", "Component-preload.js"],
    needsFull: false,
    unbundled: [],
    lacking: [],
    states: new Map([["a.js", { state, kind: "modify" }]]),
  });
  a.match(f.blockedText(p("remote"), [], "Z"), /changed on SAP, not here/);
  a.doesNotMatch(f.blockedText(p("conflict"), [], "Z"), /not here/);
});
