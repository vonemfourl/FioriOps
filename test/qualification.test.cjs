// The 1.0 claims: every SAP request is documented, every capability says how
// it was tested, and nothing public says more than that (spec 049).
const test = require("node:test"),
  a = require("node:assert/strict"),
  fs = require("node:fs"),
  path = require("node:path");
const root = path.resolve(__dirname, "..");
const read = (f) => fs.readFileSync(path.join(root, f), "utf8");
/** The text from a heading to the next one of its level or above. */
function section(file, heading) {
  const lines = read(file).split("\n");
  const i = lines.indexOf(heading);
  a.ok(i >= 0, file + " has no " + heading);
  const level = /^#+/.exec(heading)[0].length;
  const end = lines.findIndex(
    (l, n) => n > i && (/^(#+) /.exec(l)?.[1].length ?? 9) <= level,
  );
  return lines.slice(i, end < 0 ? undefined : end).join("\n");
}
/** The first table of a text, as one object per row. */
function table(text) {
  const rows = text
    .split("\n")
    .filter((l) => l.startsWith("|"))
    .map((l) =>
      l
        .split("|")
        .slice(1, -1)
        .map((c) => c.trim()),
    );
  const [head, , ...body] = rows;
  return body.map((r) => Object.fromEntries(head.map((h, i) => [h, r[i]])));
}
const operations = () => table(section("docs/OPERATIONS.md", "## Requests"));
const matrix = () =>
  table(section("docs/TEST-RESULTS.md", "## Capability evidence (1.0.0)"));

/** Every path under /sap/ that the source names, without its query. */
function paths() {
  const found = new Set();
  for (const f of fs.readdirSync(path.join(root, "src"))) {
    const text = read("src/" + f)
      .replace(/^\s*(\/\/|\*|\/\*).*$/gm, "")
      .replace(/" \+\s*"/g, "");
    for (const [p] of text.matchAll(/\/sap\/[\w$/.%-]+/g)) found.add(p);
  }
  return [...found];
}
test("every SAP path in src is in docs/OPERATIONS.md", () => {
  const doc = read("docs/OPERATIONS.md");
  const all = paths();
  a.ok(all.length >= 10, all.join());
  a.deepEqual(
    all.filter((p) => !doc.includes(p)),
    [],
  );
});
test("docs/OPERATIONS.md gives purpose, start, effect and access of each request", () => {
  const rows = operations();
  for (const r of rows) {
    a.match(r.Method, /^(GET|POST|PUT)$/);
    for (const k of ["Path", "Purpose", "Started by", "Effect on SAP"])
      a.ok(r[k], JSON.stringify(r));
    a.ok(r["Access needed"]);
    // A GET changes nothing; a change is marked.
    if (r.Method === "GET") a.equal(r["Effect on SAP"], "None");
    if (r.Method === "PUT") a.match(r["Effect on SAP"], /^\*\*Changes\*\*/);
  }
  const doc = read("docs/OPERATIONS.md");
  a.match(doc, /one HTTPS address of the connection/);
  a.match(doc, /Confirm the exact authorization with your SAP Basis team/);
  for (const what of ["401", "403", "404", "412", "sign-in page"])
    a.ok(
      section("docs/OPERATIONS.md", "## When SAP refuses").includes(what),
      what,
    );
});
test("docs/OPERATIONS.md states what is never done, and the source sends no DELETE", () => {
  const never = section("docs/OPERATIONS.md", "## Never done");
  for (const x of [
    /Nothing is deleted on SAP/,
    /No transport request is released/,
    /No request goes to another address/,
    /No change is sent outside the paths/,
  ])
    a.match(never, x);
  for (const f of fs.readdirSync(path.join(root, "src")))
    a.doesNotMatch(read("src/" + f), /"DELETE"|newreleasejobs/, f);
});

const KINDS = [
  "mock",
  "Simulation",
  "editor host",
  "packaged host",
  "live SAP (owner-reported)",
  "live SAP (release-qualified)",
  "people",
];
test("capability matrix rows are complete", () => {
  const rows = matrix();
  for (const r of rows) {
    const at = JSON.stringify(r);
    a.ok(KINDS.includes(r.Kind), at);
    a.match(r.Result, /^(passed|failed|not run)$/, at);
    if (r.Result === "not run") {
      a.equal(r.Date, "-", at);
      continue;
    }
    a.match(r.Date, /^\d{4}-\d\d-\d\d$/, at);
    a.ok(r.Version && r.Evidence && r.Version !== "-", at);
    for (const [, f] of r.Evidence.matchAll(/`((?:test|docs)\/[^`]+)`/g))
      a.ok(fs.existsSync(path.join(root, f)), f);
    if (r.Kind.startsWith("live"))
      a.ok(
        section("docs/TEST-RESULTS.md", "## Real SAP systems").includes(
          r.Date + ", owner report",
        ),
        at,
      );
  }
  const names = new Set(rows.map((r) => r.Capability));
  for (const c of [
    "Connection add and test",
    "Import",
    "Preview",
    "Create a BSP application",
    "Update files",
    "Incremental deployment (delta)",
    "Conflict detection and confirmed overwrite",
    "Full deployment to `$TMP`",
    "Deployment to a transportable package",
    "Transport request: choose",
    "Transport request: create",
    "Transport recording shown by FioriOps",
    "Cancel and continue",
    "Compare",
    "Pull",
    "Application index",
    "Runtime compatibility",
    "Launch",
    "Restore Previous Version",
    "Parallel inventory",
    "Simulation",
    "History",
    "Preflight",
    "Repeat deployment with one question",
    "Recovery snapshots",
    "Application health",
    "Transports view",
    "Interactive demo",
    "First run",
  ])
    a.ok(names.has(c), c);
});
const live = (capability) =>
  matrix().some(
    (r) =>
      r.Capability === capability &&
      r.Kind.startsWith("live") &&
      r.Result === "passed",
  );
test("mock-only capabilities are labelled where they are described", () => {
  const readme = read("README.md")
    .split("\n")
    .find((l) => l.includes("not yet on a live SAP system"));
  for (const [capability, inReadme, heading] of [
    ["Transport request: create", /creating a transport request/],
    [
      "Restore Previous Version",
      /Restore Previous Version/,
      "### Restore a previous version",
    ],
    ["Transports view", /Transports/, "## Transports view"],
    [
      "Application health",
      /Check Application Health/,
      "## Check application health",
    ],
  ]) {
    if (live(capability)) continue;
    a.match(readme ?? "", inReadme);
    if (heading)
      a.match(
        section("docs/USER-GUIDE.md", heading),
        /live SAP|live system|mocks/,
      );
  }
});
test("no document names a supported SAP release without a qualified row", () => {
  if (
    matrix().some(
      (r) => r.Kind === "live SAP (release-qualified)" && r.Result === "passed",
    )
  )
    return;
  for (const f of ["README.md", "docs/USER-GUIDE.md", "docs/OPERATIONS.md"])
    a.doesNotMatch(read(f), /SAP_BASIS|SAP_UI\b|S\/4HANA \d{4}|\bSP\d\d\b/, f);
  a.doesNotMatch(
    section("docs/TEST-RESULTS.md", "## Capability evidence (1.0.0)"),
    /SAP_(BASIS|UI) \d|\bSP\d\d\b/,
  );
});
test("every 10/10 measure has a row with an observation or 'not run'", () => {
  const rows = table(section("docs/TEST-RESULTS.md", "## 1.0 measures"));
  a.deepEqual(
    rows.map((r) => r.Measure),
    [
      "First simulated deployment",
      "Healthy repeat deployment",
      "Unchanged incremental writes",
      "Unreported overwrites",
      "Actionable failures",
      "Runtime npm dependencies",
      "Verified compatibility",
      "Would recommend to colleagues",
    ],
  );
  for (const r of rows) a.ok(r.Observed && r.Evidence, JSON.stringify(r));
  a.equal(Object.keys(require("../package.json").dependencies ?? {}).length, 0);
  a.match(read("docs/scorecard.md"), /\| \d{4}-\d\d-\d\d \| 1\.0\.0 /);
});
test("the 1.0 documents cover their topics", () => {
  for (const [file, heading] of [
    ["README.md", "## Security and privacy"],
    ["README.md", "## Known limits"],
    ["docs/USER-GUIDE.md", "## Recover from a failed or wrong deployment"],
    ["docs/USER-GUIDE.md", "## Installing FioriOps"],
    ["docs/TROUBLESHOOTING.md", "## Connection and sign-in"],
    ["docs/SECURITY.md", "## Life of a password"],
    ["docs/SECURITY.md", "## What is kept on the computer"],
    ["docs/SECURITY.md", "## Trust boundaries"],
    ["docs/SAP-UAT-GUIDE.md", "## E. Recovery drills"],
    ["docs/PUBLISHING.md", "## 1.0.0 release checklist"],
    ["docs/PUBLISHING.md", "## Verified publisher"],
  ])
    a.ok(section(file, heading).split("\n").length > 2, file + heading);
  a.match(read("docs/SECURITY.md"), /Report a vulnerability/);
  a.match(read("README.md"), /Outbound proxies are not supported/);
  a.match(read("CHANGELOG.md"), /SAP requests and access/);
});
test("the release checklist names every blocker and stays with the owner", () => {
  const text = section("docs/PUBLISHING.md", "## 1.0.0 release checklist");
  for (const x of [
    /high-severity finding/,
    /data loss/,
    /unreported overwrite/,
    /secret exposure/,
    /false verification/,
    /live evidence/,
    /audit items/,
    /npm dependencies/,
    /review probes/,
  ])
    a.match(text, x);
  for (const r of table(text))
    a.match(r.Status, /^(open|done \(\d{4}-\d\d-\d\d\))$/, JSON.stringify(r));
  const reviews = ["security", "ux"].map((k) => `docs/reviews/1.0-${k}.md`);
  for (const f of reviews)
    for (const x of [/Reviewer/, /Date/, /Scope/, /## Findings/])
      a.match(read(f), x, f);
});
test("no shipped document says that the publisher is verified", () => {
  a.match(
    section("docs/PUBLISHING.md", "## Verified publisher"),
    /^Status: pending/m,
  );
  for (const f of [
    "README.md",
    "docs/USER-GUIDE.md",
    "docs/TROUBLESHOOTING.md",
  ])
    a.doesNotMatch(
      read(f),
      /(is|as) a verified publisher|publisher is verified/i,
      f,
    );
});
