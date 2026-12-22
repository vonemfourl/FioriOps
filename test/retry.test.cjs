// Which deployment a Continue Deployment action continues (src/retry.ts).
const test = require("node:test"),
  a = require("node:assert/strict");
const r = require("../out/retry");

const URL = "https://sap.example.com";
const conn = (id, more = {}) => ({
  id,
  name: "DEV " + id,
  url: URL,
  client: "100",
  user: "DEVELOPER",
  ...more,
});
const SIM = { system: "SIM", client: "000", user: "" };
const LIVE = { system: URL, client: "100", user: "DEVELOPER" };
const entry = (id, bsp, result, more = {}, sys = SIM) => ({
  id,
  root: "/w/app",
  canon: "/real/app",
  start: "2026-01-02T03:04:05.000Z",
  mode: "Full",
  result,
  target: { ...sys, bsp, pkg: "$TMP", request: "" },
  ...more,
});
const pin = (
  entries,
  id,
  profiles = [],
  root = "/w/app",
  canon = "/real/app",
) => r.resolvePin(entries, id, root, canon, profiles);

test("resolvePin: every refusal, in order", () => {
  const za = entry("1", "ZA", "Cancelled");
  a.match(pin([za], "x").refused, /no longer in History/);
  a.match(
    pin([za], "1", [], "/w/app", "/real/b").refused,
    /another application/,
  );
  const old = entry("1", "ZA", "Cancelled", { canon: undefined });
  a.match(pin([old], "1", [], "/w/b").refused, /another application/);
  a.equal(pin([old], "1").entry, old, "an old entry goes by its root");
  const done = entry("2", "ZA", "Verified");
  a.match(pin([done, za], "1").refused, /ZA on simulation was completed/);
  const open = entry("2", "ZA", "Interrupted");
  const p = pin([open, za], "1");
  a.match(p.refused, /is the one to continue/);
  a.equal(p.later, open);
  a.match(pin([done, za], "2").refused, /already completed/);
  const settled = { ...za, settled: "2026-01-02T04:00:00.000Z" };
  a.match(pin([settled], "1").refused, /resolved with Use SAP Version/);
  a.deepEqual(r.openRuns([settled], "/w/app", "/real/app"), []);
  a.deepEqual(pin([entry("2", "ZB", "Verified"), za], "1"), {
    entry: za,
    profile: undefined,
  });
  const live = entry("1", "ZA", "Cancelled", { profile: "c1" }, LIVE);
  const c1 = conn("c1"),
    c2 = conn("c2"),
    c3 = conn("c3");
  a.equal(pin([live], "1", [c2, c1]).profile, c1, "the recorded connection");
  a.equal(pin([live], "1", [c2, c3]).profile, c2, "its first equal");
  for (const other of [
    [],
    [conn("c1", { client: "200" })],
    [conn("c1", { url: "https://other.example.com" })],
    [conn("c2", { user: "OTHER" })],
  ])
    a.match(pin([live], "1", other).refused, /removed or now points to/);
});

test("isOpen, newestFor, openFor and openRuns: newest per target, In progress counts, Verified does not", () => {
  const a1 = entry("1", "ZA", "Cancelled"),
    b2 = entry("2", "ZB", "In progress"),
    a3 = entry("3", "ZA", "Interrupted"),
    c4 = entry("4", "ZC", "Cancelled"),
    c5 = entry("5", "ZC", "Verified"),
    x6 = entry("6", "ZD", "Cancelled", { canon: "/real/other" });
  const all = [x6, c5, c4, a3, b2, a1];
  const at = ["/w/app", "/real/app"];
  a.ok(r.isOpen(b2));
  a.ok(!r.isOpen(c5));
  a.equal(r.newestFor(all, ...at, a1.target), a3);
  a.equal(r.openFor(all, ...at, a1.target), a3);
  a.equal(r.newestFor(all, ...at, c4.target), c5);
  a.equal(r.openFor(all, ...at, c4.target), undefined);
  a.deepEqual(r.openRuns(all, ...at), [a3, b2]);
});

test("connectionOf, runItem, runName and movedText show no host and no user", () => {
  const sim = entry("1", "ZA", "Cancelled"),
    live = entry("2", "ZA", "Interrupted", { profile: "c1" }, LIVE);
  a.equal(r.connectionOf(sim, [conn("c1")]), undefined);
  a.equal(r.runName(sim), "ZA on simulation");
  a.equal(r.runName(live), "ZA on client 100");
  const item = r.runItem(live, [conn("c1")]);
  a.deepEqual(item, {
    label: "ZA",
    description: "DEV c1 100 · Full",
    detail: "Interrupted · started " + new Date(live.start).toLocaleString(),
    id: "2",
  });
  a.doesNotMatch(JSON.stringify(item), /example\.com|DEVELOPER/);
  a.equal(r.runItem(live, []).description, "removed connection 100 · Full");
  a.equal(r.runItem(sim, []).description, "simulation · Full");
  a.equal(r.movedText(live, "ZA", "$TMP"), undefined);
  a.equal(
    r.movedText(live, "ZA", "ZOTHER"),
    "ZA is now in package ZOTHER, not in $TMP as when the deployment started. Nothing was uploaded.",
  );
});
