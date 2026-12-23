// The readiness checks: every status of every check, and what stops a run.
const test = require("node:test"),
  a = require("node:assert/strict");
const {
  concurrencyBlocked,
  evaluate,
  firstBlocking,
  readinessDetail,
  readinessLog,
  readinessRow,
} = require("../out/preflight");

const now = new Date("2026-01-02T03:04:05.000Z");
const plan = { needsFull: false, conflicts: [], full: false, deleted: [] };
const healthy = {
  live: true,
  pkg: "$TMP",
  unfit: [],
  appId: "demo.app",
  manifestSame: true,
  excluded: 0,
  base: true,
  fresh: false,
  plan,
  index: "requested",
};
const seen = [];
const ev = (o = {}, phase = "preview") => {
  const cs = evaluate({ ...healthy, ...o }, phase, now);
  seen.push(...cs);
  return Object.fromEntries(cs.map((c) => [c.id, c]));
};
const statuses = (cs) => Object.values(cs).map((c) => c.status);

test("a healthy live preview: eight checks in their order, none blocking", () => {
  const cs = ev();
  a.deepEqual(Object.keys(cs), [
    "connection",
    "request",
    "build",
    "concurrency",
    "permissions",
    "retained",
    "index",
    "recovery",
  ]);
  a.deepEqual(statuses(cs), [
    "Pass",
    "Not applicable",
    "Pass",
    "Pass",
    "Info",
    "Pass",
    "Info",
    "Not applicable",
  ]);
  a.ok(Object.values(cs).every((c) => !c.blocking));
  a.ok(Object.values(cs).every((c) => c.observedAt === now.toISOString()));
});
test("request: unknown only without evidence in a preview, required when it writes, and proven only by SAP", () => {
  const pkg = "ZDEMO",
    request = "D01K9" + "00123";
  const p = ev({ pkg }).request;
  a.deepEqual([p.status, p.required, p.blocking], ["Unknown", false, false]);
  const held = ev({ pkg, lockedIn: request }).request;
  a.equal(held.status, "Pass");
  a.match(held.explanation, new RegExp(request));
  a.equal(
    ev({ pkg, lockedIn: request, otherOwner: true }).request.status,
    "Warning",
  );
  a.match(ev({ pkg, listed: [] }).request.explanation, /No lock reported/);
  const x = ev({ pkg }, "execute").request;
  a.deepEqual([x.status, x.required, x.blocking], ["Unknown", true, true]);
  const on = (o) => ev({ pkg, request, ...o }, "execute").request;
  a.equal(on({ lockedIn: request }).status, "Pass");
  a.match(on({ lockedIn: request }).explanation, new RegExp(request));
  a.equal(on({ listed: [request] }).status, "Pass");
  a.equal(on({ made: request, listed: [] }).status, "Pass");
  for (const o of [{}, { listed: [] }, { lockedIn: "D01K9" + "00999" }]) {
    a.equal(on(o).status, "Warning");
    a.match(on(o).explanation, /entered by hand; SAP did not list it as yours/);
  }
  a.equal(ev({ pkg, live: false }, "execute").request.status, "Not applicable");
});
test("build: what cannot be uploaded fails; an identity that was not compared warns", () => {
  const f = ev({
    unfit: [
      { name: "big.bin", why: "larger than 16 MiB on SAP" },
      { name: "b", why: "empty" },
    ],
  }).build;
  a.deepEqual([f.status, f.blocking], ["Fail", true]);
  a.equal(f.explanation, "big.bin: larger than 16 MiB on SAP (and 1 more)");
  a.equal(ev({ appId: undefined }).build.status, "Warning");
  const d = ev({ manifestSame: false }).build;
  a.deepEqual([d.status, d.blocking], ["Warning", false]);
  a.match(d.explanation, /^Application ID on SAP not compared/);
  a.equal(ev({ manifestSame: false, fresh: true }).build.status, "Pass");
  a.match(ev({ excluded: 2 }).build.explanation, /2 files excluded/);
});
test("concurrency: blocks exactly when the plan does", () => {
  for (const needsFull of [false, true])
    for (const conflicts of [[], ["a.js"]])
      for (const full of [false, true]) {
        const p = { ...plan, needsFull, conflicts, full };
        a.equal(ev({ plan: p }).concurrency.blocking, concurrencyBlocked(p));
      }
  const none = ev({ base: false });
  a.deepEqual(
    [none.concurrency.status, none.concurrency.explanation],
    ["Warning", "No common baseline. Concurrent edits cannot be identified."],
  );
  a.doesNotMatch(JSON.stringify(none), /No conflicts/);
  a.equal(ev({ fresh: true }).concurrency.status, "Not applicable");
  a.equal(
    ev({ plan: { ...plan, conflicts: ["a.js"], full: true } }).concurrency
      .status,
    "Warning",
  );
});
test("write permission is never a Pass", () => {
  for (const phase of ["preview", "execute"])
    for (const o of [{}, { fresh: true }, { base: false }]) {
      const p = ev(o, phase).permissions;
      a.deepEqual([p.status, p.blocking], ["Info", false]);
    }
  a.equal(ev({ live: false }).permissions.status, "Not applicable");
  a.deepEqual(
    [
      ev({ denied: true }).permissions.status,
      ev({ denied: true }).permissions.blocking,
    ],
    ["Fail", true],
  );
});
test("retained files and the state of the index are named", () => {
  const one = ev({ plan: { ...plan, deleted: ["old.js"] } }).retained;
  a.equal(one.status, "Info");
  a.match(
    one.explanation,
    /^1 file on SAP is not in your project and is kept: old\.js$/,
  );
  const seven = ["g", "f", "e", "d", "c", "b", "a"];
  a.match(
    ev({ plan: { ...plan, deleted: seven } }).retained.explanation,
    /: a, b, c, d, e and 2 more$/,
  );
  const off = ev({ index: "off" }).index;
  a.equal(off.status, "Warning");
  a.match(off.explanation, /disabled in fdm\.config\.json/);
  a.match(ev().index.explanation, /requested after verification/);
  a.match(ev({ index: "simulation" }).index.explanation, /Simulation/);
});
test("recovery: off, off on a remote host, promised, proven, or stopping", () => {
  const is = (r, phase) => {
    const c = ev({ recovery: { copies: 2, creates: 1, ...r } }, phase).recovery;
    return [c.status, c.blocking, c.explanation];
  };
  for (const phase of ["preview", "execute"]) {
    a.deepEqual(is({ off: "policy" }, phase).slice(0, 2), ["Info", false]);
    a.deepEqual(is({ off: "remote" }, phase), [
      "Warning",
      false,
      "Recovery snapshots are off in this remote window",
    ]);
  }
  const text =
    "2 files copied before they are overwritten · 1 new file has no earlier version";
  a.deepEqual(is({}, "preview"), [
    "Info",
    false,
    "Enabled · 2 files to back up",
  ]);
  a.deepEqual(is({ usable: true }, "execute"), ["Pass", false, text]);
  a.deepEqual(is({ usable: false }, "execute"), [
    "Fail",
    true,
    "The recovery snapshot cannot be stored",
  ]);
});
test("a new BSP: the creation is named", () => {
  a.match(
    ev({ fresh: true }).connection.explanation,
    /will be created in \$TMP/,
  );
});
test("sidebar actions, summary and confirmation separate settings from blockers", () => {
  const list = (o) => evaluate({ ...healthy, ...o }, "preview", now);
  const row = (o) =>
    readinessRow(list(o), "/w", { upload: ["a", "b"], bytes: 2048 });
  const r = row({ index: "off" });
  a.deepEqual(
    [r.description, r.icon, r.expanded],
    ["Review required · 2 files · 2.0 KB", "warning", false],
  );
  a.ok(
    !r.children.some(
      (x) =>
        x.label === "Request and lock" ||
        x.label === "Recovery" ||
        x.description.includes("Not applicable"),
    ),
  );
  a.equal(row({}).description, "Ready to deploy · 2 files · 2.0 KB");
  a.equal(
    row({ plan: { ...plan, conflicts: ["a"] } }).description,
    "Deployment blocked",
  );
  a.equal(
    readinessRow(list({}), "/w", { upload: [], bytes: 0 }).description,
    "Nothing to upload",
  );
  const recovery = { copies: 1, creates: 1, off: "policy" };
  const action = row({ recovery }).children.find((c) => c.label === "Recovery");
  a.equal(action.command, "fdm.snapshots");
  a.match(action.description, /Disabled/);
  a.equal(
    row({ recovery: { copies: 0, creates: 2 } }).children.some(
      (c) => c.label === "Recovery",
    ),
    false,
  );
  a.equal(
    row({ recovery: { copies: 1, creates: 0, tooLarge: true } }).description,
    "Deployment blocked",
  );
  const cs = list({ index: "off" });
  a.equal(readinessLog(cs).split("\n").length, 9);
  a.doesNotMatch(readinessLog(cs), /2026-01-02/);
  a.match(
    readinessDetail(cs),
    /^\n\nReadiness:\n• Application index: Warning · .*$/,
  );
  a.equal(readinessDetail(list({ live: false, index: "simulation" })), "");
});
test("write evidence is scoped to real verified files, with later refusals taking precedence", () => {
  const { writeEvidence } = require("../out/deployment");
  const t = {
    system: "https://example.test",
    user: "DEV",
    client: "200",
    pkg: "ZTEST",
    bsp: "ZAPP",
  };
  const h = {
    target: t,
    canon: "/p",
    profile: "dev",
    start: now.toISOString(),
    completed: ["a"],
    result: "Verified",
  };
  const from = (...runs) => ev(writeEvidence(runs, "/p", "dev", t)).permissions;
  a.match(from(h).explanation, /Previously verified · 2026-01-02 03:04 UTC/);
  a.equal(from(h).status, "Info");
  for (const prop of Object.keys(t))
    a.match(
      from({ ...h, target: { ...t, [prop]: "other" } }).explanation,
      /Revalidation required/,
    );
  for (const patch of [
    { profile: "other" },
    { canon: "/other" },
    { completed: [] },
    { unsent: true },
    { result: "Interrupted" },
  ])
    a.doesNotMatch(from({ ...h, ...patch }).explanation, /Previously verified/);
  const refused = {
    ...h,
    completed: [],
    result: "Interrupted",
    writeRefused: true,
  };
  a.equal(from(refused, h).status, "Warning");
  a.equal(from(refused, h).blocking, false);
  a.equal(from(h, refused).status, "Info");
});
test("every blocking result of this file says what to do next", () => {
  const stops = seen.filter((c) => c.blocking);
  a.ok(stops.length > 4);
  for (const c of seen)
    a.equal(
      c.blocking,
      c.status === "Fail" || (c.status === "Unknown" && c.required),
    );
  for (const c of stops) a.ok(c.nextAction, c.id);
  a.equal(firstBlocking(stops), stops[0]);
});
