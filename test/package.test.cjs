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
/** The text from `from` up to `to`; both must be there. */
const between = (s, from, to) => {
  const i = s.indexOf(from),
    j = s.indexOf(to, i);
  a.ok(i >= 0 && j > i, from + " … " + to);
  return s.slice(i, j);
};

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

test("every contributed command is handled, and nothing else is", () => {
  a.equal(new Set(ids).size, ids.length);
  // Commands are registered in one loop over the manifest and dispatched by
  // run() on the name after "fdm."; an unknown name would start the wizard.
  // The deploy flow's run() in src/deployment.ts and the modes it passes to
  // fixedMode() in src/flow.ts count as handled.
  const run =
    between(src, "async function run(op: string", "const fail = ") +
    between(deployment, "export async function run(", "\n}\n") +
    between(flow, "export function fixedMode(", "/** The choices of");
  const ops = new Set();
  for (const m of run.matchAll(/\bop === "(\w+)"/g)) ops.add(m[1]);
  for (const m of run.matchAll(/\[([^\]]*)\]\.includes\(op\)/g))
    for (const s of m[1].matchAll(/"(\w+)"/g)) ops.add(s[1]);
  // "incremental" is the default mode of the wizard and has no branch.
  ops.add("incremental");
  const rows = [
    ...between(src, "const rowCommands", "for (const [command").matchAll(
      /"(fdm\.\w+)":/g,
    ),
  ].map((m) => m[1]);
  a.deepEqual(
    [...ids].sort(),
    [...rows, ...[...ops].map((o) => "fdm." + o)].sort(),
  );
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
    group = "view == fdm2 && viewItem == conflicts";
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
  // The row contexts the manifest matches are the ones the view sets, and
  // the existing Compare and Open entries still match a pullable row.
  a.ok(flow.includes('? " pull" : ""'));
  a.ok(flow.includes('? "conflicts" : undefined'));
  for (const c of ["file pull", "file open pull"]) a.match(c, /^file.* pull$/);
  a.match("file open pull", /^file open/);
  for (const c of ["file", "file open", "app", "conflicts"])
    a.doesNotMatch(c, /^file.* pull$/);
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
  // The listing says how far the product was tested (constitution VI): the
  // clips are Simulation, the tests use mocks, no live run is recorded yet,
  // and what "Verified" covers. Both states of the release gate (spec 002).
  const readme = read("README.md");
  const top = readme.slice(0, readme.indexOf("## See it in action"));
  a.match(top, /\*\*Preview release\.\*\*/);
  a.match(top, /recorded in Simulation/);
  a.match(top, /local SAP service mocks/);
  a.match(top, /not yet been confirmed on a real system/);
  a.match(top, /no automatic rollback/);
  for (const h of readme
    .match(/^### .*$/gm)
    .filter((x) => readme.indexOf(x) < readme.indexOf("## Features")))
    a.match(h, /\(Simulation\)$/, h);
  a.match(readme, /"Verified"\*\* means every uploaded file was read back/);
  a.match(pkg.description, /Preview release/);
  a.match(pkg.description, /mocks/);
  // The closed state is prepared as a patch for the owner (spec 020): it
  // applies to this tree and carries the closed-gate wording.
  const patch = read("specs/020-reliability-0.3.3/close-transport-gate.patch");
  a.match(patch, /^\+export const TRANSPORT_DEPLOY: boolean = false;$/m);
  a.match(patch, /^\+.*only for local objects \(package `\$TMP`\)/m);
  a.match(patch, /^\+  "description": .*\(\$TMP\)/m);
  if (require("../out/cts").TRANSPORT_DEPLOY)
    require("node:child_process").execFileSync("git", [
      "apply",
      "--check",
      "specs/020-reliability-0.3.3/close-transport-gate.patch",
    ]);
  if (!require("../out/cts").TRANSPORT_DEPLOY) {
    a.match(pkg.description, /\$TMP/);
    a.match(readme, /only for local objects \(package `\$TMP`\)/);
  } else {
    a.match(pkg.description, /transport deployment is experimental/);
    a.match(top, /transportable packages is experimental/);
    a.match(readme, /Start on a development system/);
    a.match(readme, /check the request in SE09 or SE10/);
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
  for (const f of files) {
    if (f.startsWith("out/")) a.match(f, /^out\/[\w.-]+\.js$/);
    else if (f.endsWith(".md")) a.ok(f === "README.md" || guides.has(f), f);
    else if (f.startsWith("docs/"))
      // Inline demo clips of the README: named there, and small.
      a.ok(
        /^docs\/demo\/[\w.-]+\.gif$/.test(f) &&
          guides.has(f) &&
          fs.statSync(path.join(root, f)).size < 5 * 1024 * 1024,
        f,
      );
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
  for (const f of ["README.md", "USER-GUIDE.md", "TROUBLESHOOTING.md"])
    a.doesNotMatch(read(f), /Full Source Deployment|Incremental Deployment/, f);
  // Every command in the README table exists, and every palette command is listed.
  const hidden = menus.commandPalette
    .filter((m) => m.when === "false")
    .map((m) => m.command);
  for (const c of commands)
    a.ok(readme.includes(c.title), c.title + " missing in README");
  a.deepEqual(hidden.sort(), [
    "fdm.diff",
    "fdm.open",
    "fdm.pullConflicts",
    "fdm.pullFile",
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
      .sort(),
  ]);
  a.deepEqual(imports, [
    ["build", ["isText", "snapshot"]],
    ["core", ["Base", "key"]],
    ["deployment", ["Ctx", "Selection", "history"]],
    ["flow", ["localChanges", "localRows", "preloadName", "sameFiles"]],
  ]);
});
