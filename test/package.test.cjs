// The manifest and the files that make up the marketplace listing.
const test = require("node:test"),
  a = require("node:assert/strict"),
  fs = require("node:fs"),
  path = require("node:path");
const root = path.join(__dirname, "..");
const read = (f) => fs.readFileSync(path.join(root, f), "utf8");
const pkg = JSON.parse(read("package.json"));
const { commands, menus, viewsWelcome, keybindings = [] } = pkg.contributes;
const ids = commands.map((c) => c.command);
const src = read("src/extension.ts"),
  flow = read("src/flow.ts"),
  deployment = read("src/deployment.ts");

test("no legacy Simulation command is contributed", () => {
  for (const c of commands) a.doesNotMatch(c.title, /\(Simulation\)/);
  for (const id of ["fdm.package", "fdm.bsp", "fdm.create", "fdm.transport"])
    a.ok(!ids.includes(id), id);
  for (const s of [src, deployment])
    a.doesNotMatch(s, /transport creation is disabled/i);
});

test("only src/extension.ts imports vscode", () => {
  const dir = path.join(root, "src");
  const engine = fs.readdirSync(dir).filter((f) => f !== "extension.ts");
  a.ok(engine.includes("deployment.ts") && engine.includes("ui.ts"));
  for (const f of engine)
    a.doesNotMatch(read("src/" + f), /from "vscode"|require\("vscode"\)/, f);
});

test("every contributed command is unique and the deploy names are contributed", () => {
  a.equal(new Set(ids).size, ids.length);
  // That each one is handled is run in test/commands.test.cjs.
  for (const op of require("../out/flow").DEPLOY_OPS)
    a.ok(ids.includes("fdm." + op), op);
});

test("menus, keybindings and welcome links name contributed commands only", () => {
  const used = [...Object.values(menus).flat(), ...keybindings].map(
    (m) => m.command,
  );
  for (const w of viewsWelcome)
    for (const m of w.contents.matchAll(/\(command:([\w.]+)\)/g))
      if (m[1].startsWith("fdm.")) used.push(m[1]);
  a.ok(used.length);
  for (const id of used) a.ok(ids.includes(id), id);
  a.equal(pkg.activationEvents, undefined);
});

test("the pull commands show only on rows and groups that can be pulled", () => {
  const where = (id) =>
    Object.entries(menus).flatMap(([menu, items]) =>
      items.filter((m) => m.command === id).map((m) => [menu, m.when]),
    );
  const file = "view == fdm2 && viewItem =~ /^file.* pull$/",
    group =
      "view == fdm2 && (viewItem == conflicts || viewItem == conflicts-pull)",
    keepFile = "view == fdm2 && viewItem =~ /^file.* conflict/",
    keepGroup =
      "view == fdm2 && (viewItem == conflicts || viewItem == conflicts-keep)";
  a.deepEqual(where("fdm.pullFile"), [
    ["view/item/context", file],
    ["view/item/context", file],
    ["commandPalette", "false"],
  ]);
  a.deepEqual(where("fdm.pullConflicts"), [
    ["view/item/context", group],
    ["view/item/context", group],
    ["commandPalette", "false"],
  ]);
  a.deepEqual(where("fdm.keepLocal"), [
    ["view/item/context", keepFile],
    ["view/item/context", keepFile],
    ["commandPalette", "false"],
  ]);
  a.deepEqual(where("fdm.keepAllLocal"), [
    ["view/item/context", keepGroup],
    ["view/item/context", keepGroup],
    ["commandPalette", "false"],
  ]);
  // The row contexts the manifest matches are the ones the view sets, and
  // the existing Compare and Open entries still match a pullable or conflict row.
  a.ok(flow.includes('? " pull" : ""'));
  a.ok(flow.includes('? " conflict" : ""'));
  a.ok(flow.includes('"conflicts"'));
  for (const c of [
    "file pull",
    "file open pull",
    "file conflict pull",
    "file open conflict pull",
  ])
    a.match(c, /^file.* pull$/);
  for (const c of [
    "file conflict",
    "file open conflict",
    "file conflict pull",
    "file open conflict pull",
  ])
    a.match(c, /^file.* conflict/);
  a.match("file open conflict pull", /^file open/);
  for (const c of ["file", "file open", "app", "conflicts"])
    a.doesNotMatch(c, /^file.* pull$/);
});

test("the guides agree with the recorded owner reports", () => {
  // The owner's reports of live runs are in one place; no other document may
  // still say that nothing ran on SAP, or name a supported release.
  const report = read("docs/TEST-RESULTS.md");
  a.match(report, /2026-12-17, owner report:/);
  a.match(report, /2026-12-21, owner report: transport deployments run/);
  const stale =
    /not yet on a real system|not yet been confirmed on a real system|No live request or modification performed|no run on a real system is documented|no transport deployment has been run on a real system|transport deployment was not run on a real system|tested (with|against) mocks only|covered only by unit tests and read-only probes/i;
  for (const f of [
    "README.md",
    "docs/USER-GUIDE.md",
    "docs/SAP-UAT-GUIDE.md",
    "docs/PUBLISHING.md",
    "docs/MARKETPLACE-CHECKLIST.md",
  ])
    a.doesNotMatch(read(f), stale, f);
  for (const f of ["README.md", "docs/USER-GUIDE.md", "docs/SECURITY.md"]) {
    a.doesNotMatch(read(f), /transportable deployment is switched off/i, f);
    a.doesNotMatch(read(f), /live-verified transport deployment/i, f);
  }
});

test("listing metadata", () => {
  a.equal(pkg.icon, "icon.png");
  const png = fs.readFileSync(path.join(root, pkg.icon));
  a.equal(png.subarray(1, 4).toString(), "PNG");
  a.ok(png.readUInt32BE(16) >= 128 && png.readUInt32BE(20) >= 128);
  a.equal(pkg.contributes.viewsContainers.activitybar[0].icon, "icon.svg");
  a.ok(pkg.categories.length >= 1);
  for (const k of ["sap", "fiori", "ui5", "abap", "bsp", "deploy", "adt"])
    a.ok(pkg.keywords.includes(k), k);
  const repo = /^https:\/\/github\.com\/[\w.-]+\/[\w.-]+$/;
  a.match(pkg.repository.url, repo);
  a.ok(pkg.homepage.startsWith(pkg.repository.url));
  a.equal(pkg.bugs.url, pkg.repository.url + "/issues");
  a.doesNotMatch(pkg.description, /read-only|simulated/i);
  a.match(pkg.description, /deploy/i);
  // The listing states clearly that there is no automatic rollback, and what
  // "Verified" covers. The listing uses the current silent walkthroughs.
  const readme = read("README.md");
  const top = readme.slice(0, readme.indexOf("## Features"));
  const clips = [...readme.matchAll(/!\[[^\]]+\]\(([^)]+)\)/g)].map(
    (m) => m[1],
  );
  const prefix =
    "https://raw.githubusercontent.com/vonemfourl/FioriOps/main/docs/demo/";
  a.equal(clips.length, 6);
  a.equal(new Set(clips).size, 6);
  for (const url of clips) {
    a.ok(url.startsWith(prefix));
    const name = url.slice(prefix.length);
    a.match(name, /^[a-z-]+\.gif$/);
    const file = path.join(root, "docs/demo", name);
    a.equal(fs.readFileSync(file).subarray(0, 6).toString(), "GIF89a");
    a.equal(
      fs
        .readFileSync(file.replace(/\.gif$/, ".mp4"))
        .subarray(4, 8)
        .toString(),
      "ftyp",
    );
  }
  a.match(top, /no automatic rollback/);
  a.match(readme, /"Verified"\*\* means every uploaded file was read back/);
  a.doesNotMatch(top, /not yet been confirmed on a real system/i);
  a.doesNotMatch(pkg.description, /Preview release|mocks|experimental/i);
  if (!require("../out/cts").TRANSPORT_DEPLOY) {
    a.match(pkg.description, /\$TMP/);
    a.match(readme, /only for local objects \(package `\$TMP`\)/);
  } else {
    a.match(readme, /Start on a development system/);
    a.match(readme, /SE09 or SE10/);
  }
});

test("publishing builds first and needs no bypass flag", () => {
  a.equal(pkg.scripts["vscode:prepublish"], "npm run build");
  a.doesNotMatch(
    pkg.scripts.package,
    /allow-missing-repository|no-rewrite-relative-links/,
  );
  a.match(pkg.scripts.package, /--no-dependencies/);
  a.equal(pkg.dependencies, undefined);
});

const SAMPLE = "samples/playground/";
test("the package holds only listing files, and the README links resolve in it", async () => {
  const files = (
    await require("@vscode/vsce").listFiles({ cwd: root, dependencies: false })
  ).map((f) => f.replace(/\\/g, "/"));
  const readme = read("README.md");
  const linked = [...readme.matchAll(/\]\((?!https?:|#)([^)#]+)(#[^)]*)?\)/g)];
  a.ok(linked.length);
  for (const [, file] of linked) a.ok(files.includes(file), file);
  // In-page and cross-file anchors point at existing headings.
  const anchors = (md) =>
    [...md.matchAll(/^#+ (.+)$/gm)].map((m) =>
      m[1]
        .toLowerCase()
        .replace(/[^\w\- ]/g, "")
        .replace(/ /g, "-"),
    );
  for (const [, file, hash] of readme.matchAll(/\]\(([^)#]*)(#[^)]+)\)/g))
    if (!/^https?:/.test(file))
      a.ok(anchors(file ? read(file) : readme).includes(hash.slice(1)), hash);
  const guides = new Set(linked.map((m) => m[1]));
  const bytes = (list) =>
    list.reduce((n, f) => n + fs.statSync(path.join(root, f)).size, 0);
  const sample = files.filter((f) => f.startsWith(SAMPLE));
  a.deepEqual(
    sample.filter((f) => !/\/builds\/[0-9a-f]{64}\.js$/.test(f)).sort(),
    [
      "TUTORIAL.md",
      "fdm.config.json",
      "remote/Component-preload.js",
      "remote/controller/Main.controller.js",
      "states.json",
      "webapp/Component.js",
      "webapp/controller/Main.controller.js",
      "webapp/i18n/i18n.properties",
      "webapp/index.html",
      "webapp/manifest.json",
      "webapp/view/Main.view.xml",
    ].map((n) => SAMPLE + n),
  );
  a.ok(bytes(sample) <= 256 * 1024);
  a.ok(bytes(files) <= 2 * 1024 * 1024, String(bytes(files)));
  for (const f of files.filter((f) => !sample.includes(f))) {
    if (f.startsWith("out/")) a.match(f, /^out\/[\w.-]+\.js$/);
    else if (f.endsWith(".md")) a.ok(f === "README.md" || guides.has(f), f);
    else
      a.ok(["package.json", "LICENSE", "icon.png", "icon.svg"].includes(f), f);
  }
  a.ok(files.includes("out/extension.js"));
  // Nothing shipped names the reference system's test application or client.
  for (const f of files.filter((f) => !/\.(png|gif)$/.test(f)))
    a.doesNotMatch(read(f), /ZFDM_|client 100\b|sign-off/i, f);
});

test("README: non-affiliation note and current command names", () => {
  const readme = read("README.md");
  a.match(readme, /not affiliated with, sponsored by or endorsed by SAP SE/);
  a.ok(readme.includes("Deploy All Files (Full)"));
  a.ok(readme.includes("Deploy Changed Files (Incremental)"));
  for (const f of [
    "README.md",
    "docs/USER-GUIDE.md",
    "docs/TROUBLESHOOTING.md",
  ])
    a.doesNotMatch(read(f), /Full Source Deployment|Incremental Deployment/, f);
  // Every command in the README table exists, and every palette command is listed.
  const hidden = menus.commandPalette
    .filter((m) => m.when === "false")
    .map((m) => m.command);
  for (const c of commands)
    a.ok(readme.includes(c.title), c.title + " missing in README");
  a.deepEqual(hidden.sort(), [
    "fdm.copyRequest",
    "fdm.diff",
    "fdm.inspectRequest",
    "fdm.keepAllLocal",
    "fdm.keepLocal",
    "fdm.merge",
    "fdm.open",
    "fdm.pullConflicts",
    "fdm.pullFile",
    "fdm.refreshChanges",
    "fdm.replacePreload",
    "fdm.requestHistory",
  ]);
});

test("a local edit cannot reach SAP: src/local.ts imports no client", () => {
  const imports = [
    ...read("src/local.ts").matchAll(/import \{([^}]*)\} from "\.\/(\w+)"/g),
  ].map((m) => [
    m[2],
    m[1]
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean)
      .sort(),
  ]);
  a.deepEqual(imports, [
    ["preflight", ["isReadiness", "recheck"]],
    ["build", ["hash", "snapshot", "type Files"]],
    ["common", ["mergeable"]],
    ["core", ["Base", "key"]],
    ["deployment", ["Ctx", "Preview", "Selection", "history", "validHandoff"]],
    [
      "flow",
      [
        "localChanges",
        "localRows",
        "openCounts",
        "preloadName",
        "readOnlyRows",
        "remoteNames",
        "sameFiles",
        "workingRows",
      ],
    ],
    ["retry", ["sameApp"]],
    [
      "status",
      [
        "asTarget",
        "baseAt",
        "committed",
        "openRun",
        "previewRow",
        "savedBase",
        "setEvidence",
        "setLocal",
        "statusKey",
        "statusOf",
        "targetOf",
        "type Local",
        "withOpen",
      ],
    ],
    // Only the heading of the view.
    ["surface", ["showHeading"]],
  ]);
});

test("Deploy Changed Files has a key, in trusted workspaces only", () => {
  const { keybindings } = require("../package.json").contributes;
  a.deepEqual(
    keybindings.map((k) => [k.command, k.key, k.mac, k.when]),
    [
      [
        "fdm.incremental",
        "ctrl+alt+shift+d",
        "cmd+alt+shift+d",
        "workspaceTrusted",
      ],
    ],
  );
});

test("src/preflight.ts judges only: it imports no SAP, file or process module", () => {
  const src = read("src/preflight.ts");
  a.deepEqual(
    [...new Set([...src.matchAll(/from "([^"]+)"/g)].map((m) => m[1]))].sort(),
    ["./flow", "./names"],
  );
  a.doesNotMatch(src, /import\(|require\(/);
});

test("the live qualification checklist covers the scenario groups and measurements, and the prompt uses it", () => {
  const list = read("docs/live-qualification.md"),
    prompt = read("docs/live-test-prompt.md"),
    template = read("docs/live-result-template.md");
  for (const h of [
    "Before the run (with Basis)",
    "Read-only discovery",
    "Stop rules",
    "Existing BSP and import",
    "Create and update",
    "Delta and repeat",
    "Conflict and interruption",
    "Transport",
    "Runtime",
    "Parallel inventory (candidate build)",
    "Changed since the earlier DEV pass",
    "Measurements",
    "Contingency",
    "Privacy",
  ])
    a.match(
      list,
      new RegExp("^##+ " + h.replace(/[()]/g, "\\$&") + "$", "m"),
      h,
    );
  const ids = [...list.matchAll(/^- \[ \] (LQ-\w+|M\d) ·/gm)].map((m) => m[1]);
  a.equal(new Set(ids).size, ids.length, "each case once");
  const numbered = (p, n) =>
    Array.from({ length: n }, (_, i) => p + String(i + 1).padStart(2, "0"));
  for (const id of [
    ...numbered("LQ-", 23),
    ...numbered("LQ-T", 14),
    "LQ-P01",
    "M1",
    "M2",
    "M3",
    "M4",
    "M5",
    "M6",
  ])
    a.ok(ids.includes(id), id);
  for (const s of [
    "404 followed by POST",
    "exactly four",
    "preload last",
    "retained remote copy",
    "zero mutations",
    "between the file read and its PUT",
    "SE09",
    "never release",
    "runtime freshness",
  ])
    a.ok(list.includes(s), s);
  // Every changed path since the earlier run names its spec and its case.
  for (let n = 23; n <= 33; n++)
    a.match(list, new RegExp("\\| 0" + n + " +\\|"));
  for (const f of [
    "docs/live-qualification.md",
    "docs/live-result-template.md",
  ])
    a.ok(prompt.includes(f), f);
  for (const s of [
    "owner-reported live",
    "loopback mock",
    "Simulation",
    "editor host",
    "Approved build: kept privately",
  ])
    a.ok(template.includes(s), s);
});
test("the result template never states a live pass without an evidence class", () => {
  const rows = read("docs/live-result-template.md")
    .split("\n")
    .filter((l) => /^\| LQ-/.test(l))
    .map((l) => l.split("|").map((c) => c.trim()));
  a.ok(rows.length > 0);
  for (const [, id, , capability, evidence, outcome] of rows) {
    a.ok(capability, id);
    a.match(
      evidence,
      /^(owner-reported live|loopback mock|Simulation|editor host)$/,
    );
    a.equal(outcome, "NOT RUN", "the template holds no result");
  }
});

test("the independent review scope names existing files and the behaviours that must be absent", () => {
  const scope = read("docs/reviews/independent-review-scope.md");
  const files = [...scope.matchAll(/`(src\/[\w.]+\.ts)`/g)].map((m) => m[1]);
  a.ok(new Set(files).size >= 14);
  for (const f of files) a.ok(fs.existsSync(path.join(root, f)), f);
  a.match(scope, /Deletion of anything on SAP/);
  a.match(scope, /Release of a transport request/);
  a.match(scope, /`SECURITY\.md`/);
});
test("the sign-in interview guide has its sections, and unsupported sign-ins stay documented", () => {
  const guide = read("docs/research/sign-in-interviews.md");
  for (const h of [
    "Purpose",
    "Consent",
    "Questions",
    "Summary table",
    "Decision rule",
    "What is never recorded",
  ])
    a.match(guide, new RegExp("^## " + h + "$", "m"), h);
  a.match(guide, /at least five interviews/);
  a.match(
    read("README.md"),
    /Single sign-on and client certificates are not supported/,
  );
  const help = read("docs/TROUBLESHOOTING.md");
  a.match(help, /browser sign-in \(SSO\)/);
  a.match(help, /Proxies are not supported/);
});

test("documents are in docs/, listed there, and every relative link leads somewhere", () => {
  const root = path.resolve(__dirname, "..");
  const names = (d) =>
    fs.readdirSync(path.join(root, d)).filter((f) => f.endsWith(".md"));
  a.deepEqual(names(".").sort(), [
    "AGENTS.md",
    "CHANGELOG.md",
    "CLAUDE.md",
    "README.md",
  ]);
  const index = fs.readFileSync(path.join(root, "docs/README.md"), "utf8");
  for (const f of names("docs"))
    a.ok(f === "README.md" || index.includes("](" + f + ")"), f);
  const files = [...names("."), ...names("docs").map((f) => "docs/" + f)];
  const broken = [];
  for (const f of files) {
    const text = fs.readFileSync(path.join(root, f), "utf8");
    const at = path.dirname(path.join(root, f));
    for (const [, to] of text.matchAll(/\]\(([^)#\s:]+)(?:#[^)]*)?\)/g))
      if (!/^[A-Za-z0-9._/-]+$/.test(to)) continue;
      else if (!fs.existsSync(path.join(at, to))) broken.push(f + " → " + to);
    // Names in text are given from the root of the repository.
    for (const [, to] of text.matchAll(/`(docs\/[A-Za-z0-9._/-]+\.md)`/g))
      if (!fs.existsSync(path.join(root, to))) broken.push(f + " → " + to);
  }
  a.deepEqual(broken, []);
});

test("SAP Connections is the first view of the sidebar", () => {
  a.deepEqual(
    pkg.contributes.views.fdm.map((v) => v.name),
    [
      "SAP Connections",
      "Applications",
      "Changes to Deploy",
      "History",
      "Transports",
    ],
  );
});
