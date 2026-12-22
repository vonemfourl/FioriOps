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

test("a healthy live preview: seven checks in their order, none blocking", () => {
  const cs = ev();
  a.deepEqual(Object.keys(cs), [
    "connection",
    "request",
    "build",
    "concurrency",
    "permissions",
    "retained",
    "recovery",
  ]);
  a.deepEqual(statuses(cs), [
    "Pass",
    "Not applicable",
    "Pass",
    "Pass",
    "Unknown",
    "Pass",
    "Not applicable",
  ]);
  a.ok(Object.values(cs).every((c) => !c.blocking));
  a.ok(Object.values(cs).every((c) => c.observedAt === now.toISOString()));
});
test("request: unknown in a preview, required when it writes, and proven only by SAP", () => {
  const pkg = "ZDEMO",
    request = "D01K9" + "00123";
  const p = ev({ pkg }).request;
  a.deepEqual([p.status, p.required, p.blocking], ["Unknown", false, false]);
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
      a.deepEqual([p.status, p.blocking], ["Unknown", false]);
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
  a.equal(one.status, "Warning");
  a.match(
    one.explanation,
    /^1 file on SAP is not in your project and is kept: old\.js · /,
  );
  const seven = ["g", "f", "e", "d", "c", "b", "a"];
  a.match(
    ev({ plan: { ...plan, deleted: seven } }).retained.explanation,
    /: a, b, c, d, e and 2 more · /,
  );
  const off = ev({ index: "off" }).retained;
  a.equal(off.status, "Warning");
  a.match(off.explanation, /switched off in fdm\.config\.json/);
  a.match(ev().retained.explanation, /asked to refresh after verification/);
  a.match(ev({ index: "simulation" }).retained.explanation, /Simulation/);
});
test("recovery: off, off on a remote host, promised, proven, or stopping", () => {
  const is = (r, phase) => {
    const c = ev({ recovery: { copies: 2, creates: 1, ...r } }, phase).recovery;
    return [c.status, c.blocking, c.explanation];
  };
  for (const phase of ["preview", "execute"]) {
    a.deepEqual(is({ off: "policy" }, phase).slice(0, 2), [
      "Not applicable",
      false,
    ]);
    a.deepEqual(is({ off: "remote" }, phase), [
      "Warning",
      false,
      "Recovery snapshots are off in this remote window",
    ]);
  }
  const text =
    "2 files copied before they are overwritten · 1 new file has no earlier version";
  a.deepEqual(is({}, "preview"), [
    "Unknown",
    false,
    text + " · done when you deploy",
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
test("the row counts in words, the log and the confirmation name the checks", () => {
  const cs = evaluate({ ...healthy, index: "off" }, "execute", now);
  const r = readinessRow(cs, "/w");
  a.equal(r.description, "3 passed · 1 warning · 1 unknown");
  a.deepEqual([r.expanded, r.icon], [false, "warning"]);
  r.children.forEach((x, i) => {
    a.ok(x.description.startsWith(cs[i].status + " · "));
    a.equal(x.context, undefined);
  });
  a.equal(readinessRow(evaluate(healthy, "preview", now), "/w").icon, "info");
  a.equal(readinessLog(cs).split("\n").length, 8);
  a.doesNotMatch(readinessLog(cs), /2026-01-02/);
  a.match(
    readinessDetail(cs),
    /^\n\nReadiness:\n• Write permission: Unknown · .*\n• Retained files and index: Warning · .*$/,
  );
  a.equal(
    readinessDetail(evaluate({ ...healthy, live: false }, "execute", now)),
    "",
  );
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
