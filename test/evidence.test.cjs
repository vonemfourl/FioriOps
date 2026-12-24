// The repository is public: no document may hold details of a real SAP
// system. This finds what has a pattern (hosts, addresses, transport numbers,
// clients). Users, packages and BSP names have none: for those the laptop's
// search with the owner's private list stays the only check (spec 034).
const test = require("node:test"),
  a = require("node:assert/strict"),
  fs = require("node:fs"),
  path = require("node:path");
const root = path.resolve(__dirname, "..");
// Public sites that the documents link to. A new link adds its host here.
const PUBLIC = new Set([
  "github.com",
  "www.youtube.com",
  "raw.githubusercontent.com",
  "marketplace.visualstudio.com",
  "code.visualstudio.com",
  "open-vsx.org",
  "sap.com",
  "help.sap.com",
  "ui5.sap.com",
  "www.npmjs.com",
  "nodejs.org",
  "dev.azure.com",
  "accounts.eclipse.org",
  "localhost",
  "127.0.0.1",
]);
const known = (h) => PUBLIC.has(h) || /(^|\.)example\.(com|org)$/.test(h);
const RULES = {
  host: [
    /https?:\/\/([a-z0-9-]+(?:\.[a-z0-9-]+)+)(?::\d+)?(?=[/\s)>"'`,;|]|\.?$|\.\s)/gi,
    (m) => !known(m[1].toLowerCase()),
  ],
  ip: [
    /(?<![\w.])(?:\d{1,3}\.){3}\d{1,3}(?![\w.]*\w)/g,
    (m) => m[0] !== "127.0.0.1",
  ],
  // Any system's requests, except the made-up D01K9001xx and Simulation's.
  transport: [
    /\b[A-Z][A-Z0-9]{2}K9\d{5}\b/g,
    (m) => !/^(D01K9001\d\d|SIMK9\d{5})$/.test(m[0]),
  ],
  client: [/sap-client=(\d{3})/g, (m) => !["100", "000"].includes(m[1])],
};
function scan(text) {
  return text
    .split("\n")
    .flatMap((l, i) =>
      Object.entries(RULES).flatMap(([kind, [re, bad]]) =>
        [...l.matchAll(re)]
          .filter(bad)
          .map((m) => ({ line: i + 1, kind, match: m[0] })),
      ),
    );
}
const markdown = (dir) =>
  fs
    .readdirSync(path.join(root, dir), { withFileTypes: true })
    .flatMap((e) =>
      e.isDirectory()
        ? markdown(dir + "/" + e.name)
        : e.name.endsWith(".md")
          ? [dir + "/" + e.name]
          : [],
    );

test("evidence scan: placeholders pass", () => {
  a.deepEqual(
    scan(
      [
        "deployed to D01K900123",
        "https://sap.example.com:44300/sap/bc and https://example.org.",
        "https://127.0.0.1:8443 or 127.0.0.1",
        "https://... and https://<host>/x?sap-client=100",
        "SIMK900001, version 1.2.3, v1.2.3.4",
      ].join("\n"),
    ),
    [],
  );
});
test("evidence scan: real-looking details fail, with their line", () => {
  a.deepEqual(
    scan(
      [
        "request DEVK912345",
        "https://sapdev.corp.local:44300",
        "at 10.1.2.3.",
        "?sap-client=321",
        "D01K9" + "12345",
      ].join("\n"),
    ).map((f) => f.line + " " + f.kind),
    ["1 transport", "2 host", "3 ip", "4 client", "5 transport"],
  );
});
test("public files hold no system details", () => {
  const files = [
    "README.md",
    "CHANGELOG.md",
    "AGENTS.md",
    ...markdown("docs"),
    ...markdown("samples"),
  ];
  for (const f of ["TEST-RESULTS", "SAP-UAT-GUIDE", "PUBLISHING", "SECURITY"])
    a.ok(files.includes("docs/" + f + ".md"), f);
  a.deepEqual(
    files.flatMap((f) =>
      scan(fs.readFileSync(path.join(root, f), "utf8")).map(
        (x) => f + ":" + x.line + " " + x.kind + " " + x.match,
      ),
    ),
    [],
  );
});
