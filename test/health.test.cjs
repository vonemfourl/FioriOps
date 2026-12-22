// Check Application Health: each finding (pure) and the whole check against a
// reader that only knows GET. The flow with the editor is in live.test.cjs.
const test = require("node:test"),
  a = require("node:assert/strict");
const { digest } = require("../out/build");
const h = require("../out/health");

const M = "manifest.json",
  P = "Component-preload.js";
const at = "2026-12-22T10:02:00.000Z";
const head = (f) => [f.status, f.confidence];
const open = (f) => !["Pass", "Not applicable"].includes(f.status);

test("repository content: matching, different, presence only, not there", () => {
  const now = {
    exists: true,
    index: { a: "1", b: "2", old: "9" },
    folders: ["view"],
  };
  const f = (index, o = {}, advertised = true) =>
    h.repositoryFinding(
      { ...now, ...o },
      "ZAPP",
      advertised,
      index && { index, when: "the deployment verified on X" },
    );
  const pass = f({ a: "1", b: "2" });
  a.deepEqual(head(pass), ["Pass", "direct"]);
  a.equal(
    pass.evidence,
    "2 files match the deployment verified on X · 1 kept on SAP",
  );
  a.deepEqual(pass.details, ["kept on SAP: old"]);
  const bad = f({ a: "1", b: "x", "c\n[l](u)": "3" });
  a.deepEqual(head(bad), ["Warning", "direct"]);
  a.match(bad.evidence, /^1 missing, 1 different · 1 file matches /);
  a.deepEqual(bad.details, [
    "missing on SAP: c\\u{a}\\u{5b}l\\u{5d}(u)",
    "differs: b",
    "kept on SAP: old",
  ]);
  const only = f(undefined, {}, false);
  a.deepEqual(head(only), ["Unknown", "direct"]);
  a.equal(
    only.evidence,
    "presence only: 3 files, 1 folder (filestore service not advertised in discovery)",
  );
  a.equal(only.details, undefined);
  a.equal(f({}, { exists: false }).status, "Fail");
  for (const x of [bad, only, f({}, { exists: false })]) a.ok(x.next);
  const many = Object.fromEntries(
    Array.from({ length: 60 }, (_, i) => ["f" + i, "1"]),
  );
  a.equal(f(many).details.filter((d) => /^missing/.test(d)).length, 51);
});
test("the served address comes from the checked name alone", () => {
  a.equal(h.servedPath("ZAPP", M), "/sap/bc/ui5_ui5/sap/zapp/" + M);
  a.equal(h.servedPath("/NS/APP", M), "/sap/bc/ui5_ui5/ns/app/" + M);
  for (const bad of ["Z APP", "../X", "//H/X", "ZAPP/", "", "zapp"])
    a.throws(() => h.servedPath(bad, M));
});
test("served content: same, different, absent, refused, sign-in page", async () => {
  const { SSO } = require("../out/session");
  const bytes = { [M]: Buffer.from("{}"), [P]: Buffer.from("p") };
  const index = { [M]: digest(bytes[M]), [P]: digest(bytes[P]) };
  const asked = [];
  const served = (f, i = index, dir = "") =>
    h.servedFinding(
      {
        read: async (path) => {
          asked.push(path);
          const r = f(path.split("/").pop());
          if (r instanceof Error) throw r;
          return r;
        },
      },
      "ZAPP",
      dir,
      i,
    );
  const ok = (body) => ({ status: 200, body, headers: {} });
  a.deepEqual(head(await served((n) => ok(bytes[n]))), ["Pass", "direct"]);
  const old = await served((n) => ok(n === P ? Buffer.from("old") : bytes[n]));
  a.equal(old.status, "Warning");
  a.match(old.evidence, /^Component-preload\.js served differs from the rep/);
  asked.length = 0;
  const gone = await served(() => ({ status: 404 }), index, "webapp/");
  a.deepEqual(head(gone), ["Unknown", "none"]);
  a.match(
    gone.evidence,
    /not served at \/sap\/bc\/ui5_ui5\/sap\/zapp\/webapp\//,
  );
  a.equal(asked.length, 2);
  for (const [error, text] of [
    ["Missing authorization", "not permitted"],
    ["Authentication failed or expired", "not permitted"],
    [SSO, "redirected, or answered with a sign-in page"],
    ["<b>raw</b>", "could not be read"],
  ]) {
    asked.length = 0;
    const f = await served(() => Error(error));
    a.equal(f.status, "Unknown");
    a.ok(f.evidence.includes(M + ": " + text), f.evidence);
    a.ok(!f.evidence.includes("raw"));
    a.equal(asked.length, 1, "nothing more after a refusal");
  }
  asked.length = 0;
  a.equal(
    (await served((n) => ok(bytes[n]), { [M]: index[M] })).status,
    "Pass",
  );
  a.equal(asked.length, 1);
  a.equal((await served(() => a.fail(), {})).status, "Unknown");
});
test("the application index is never called fresh", () => {
  const f = (index) =>
    h.indexFinding(index === null ? undefined : { target: {}, index }, "ZAPP");
  a.match(
    f({ state: "recalculated", at }).evidence,
    /^Last request accepted by SAP at .*; freshness is not observable/,
  );
  for (const x of [
    null,
    undefined,
    { state: "recalculated", at },
    { state: "off", at },
    { state: "not offered", at },
  ])
    a.equal(f(x).status, "Unknown");
  const w = f({ state: "warning", at, text: "was not permitted" });
  a.deepEqual(head(w), ["Warning", "indirect"]);
  a.match(w.evidence, /^was not permitted/);
  a.equal(w.next, "Ask Basis to check /UI5/APP_INDEX_CALCULATE for ZAPP");
});
test("the manifest of SAP is data: broken, foreign or hostile", () => {
  const m = (x) => h.manifestOf(Buffer.from(x));
  a.equal(m("{"), undefined);
  a.equal(m("null"), undefined);
  a.deepEqual(m("{}"), { id: "", version: "", minUI5: "" });
  const x = m(
    "\uFEFF" +
      JSON.stringify({
        "sap.app": {
          id: "my.app",
          applicationVersion: { version: "1.2.3\n# [x](command:y)" },
        },
        "sap.ui5": { dependencies: { minUI5Version: ["1.120.0", "2.0.0"] } },
      }),
  );
  a.equal(x.id, "my.app");
  a.doesNotMatch(x.version, /[\n[\]]/);
  a.equal(x.minUI5, "1.120.0 or 2.0.0");
});
test("a known runtime can only prove that it is too old", () => {
  const m = { id: "", version: "", minUI5: "1.120" };
  const f = (r, x = m) => h.runtimeFinding(x, r);
  a.equal(f().evidence, "manifest needs 1.120; runtime version not read");
  a.equal(f("1.71.60").status, "Warning");
  a.match(f("1.71.60").evidence, /^known incompatibility: runtime 1\.71\.60/);
  for (const r of ["1.120", "1.120.3", "1.121", "2.0"]) {
    a.equal(f(r).status, "Unknown");
    a.match(f(r).evidence, /^minimum met; full compatibility is not est/);
  }
  a.equal(f("x").status, "Unknown");
  a.equal(f(undefined, undefined).status, "Unknown");
  a.equal(f("1.0", { ...m, minUI5: "" }).status, "Unknown");
});
test("transport recording names what to look at", () => {
  const f = (target) => h.transportFinding(target && { target });
  a.equal(f({ pkg: "$TMP", request: "" }).status, "Not applicable");
  const r = f({ pkg: "ZDEMO", request: "D01K900001" });
  a.match(
    r.next,
    /^Inspect Objects .* check request D01K900001 in SE09 or SE10$/,
  );
  for (const x of [undefined, { pkg: "ZDEMO", request: "" }])
    a.ok(f(x).status === "Unknown" && f(x).next);
});
const feed = (names) =>
  "<feed>" +
  names
    .map(
      (n) =>
        `<entry><id>${encodeURIComponent("ZAPP/" + n)}</id><title>ZAPP/${n}</title><category term="file"/></entry>`,
    )
    .join("") +
  "</feed>";
test("one failing answer leaves the first finding alone; a failing inventory ends the check", async () => {
  const files = { [M]: "{}", [P]: "p" };
  const reader = (o = {}) => ({
    get: async () => "filestore-ui5-bsp",
    read: async (path) => {
      const p = decodeURIComponent(path);
      if (o.fail?.test(p)) throw Error("Unexpected HTTP 500");
      const n = Object.keys(files).find((f) => p.includes(f));
      return n
        ? { status: 200, headers: {}, body: Buffer.from(files[n]) }
        : { status: 200, headers: {}, body: Buffer.from(feed([M, P])) };
    },
  });
  const run = (o) =>
    h.check({ bsp: "ZAPP", reader: reader(o), now: () => new Date(at) });
  const all = await run();
  a.deepEqual(
    all.map((f) => f.question),
    [
      "Repository content",
      "Served content",
      "Application index",
      "Runtime compatibility",
      "Transport recording",
    ],
  );
  a.equal(all[1].status, "Pass");
  const bad = await run({ fail: /ui5_ui5/ });
  a.deepEqual(bad[0], all[0]);
  a.equal(bad[1].status, "Unknown");
  for (const f of [...all, ...bad]) {
    a.ok(f.confidence && f.at === at);
    if (open(f)) a.ok(f.next, f.question);
  }
  await a.rejects(run({ fail: /filestore/ }));
  const text = h.healthReport("ZAPP", all);
  a.equal(text.match(/^## \d\. /gm).length, 5);
  a.match(
    h.healthSummary("ZAPP", all),
    /^Health of ZAPP: 1 pass · 4 unknown\./,
  );
});
test("the check can reach nothing that writes", () => {
  const js = require("node:fs").readFileSync("src/health.ts", "utf8");
  a.doesNotMatch(
    js,
    /from "\.\/(sap|cts|appindex)"|\.write\(|transportCheck\(|createTransport|recalculateAppIndex\(/,
  );
});
