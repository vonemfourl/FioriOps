// The one status of an application in Applications and Changes to Deploy.
const test = require("node:test"),
  a = require("node:assert/strict");
const s = require("../out/status");

const T = { system: "SIM", client: "000", bsp: "ZA" };
const entry = (result = "Cancelled", more = {}) => ({
  id: "j1",
  result,
  completed: ["a.js"],
  planned: ["a.js", "b.js"],
  uncertain: [],
  target: { ...T, user: "", pkg: "", request: "" },
  start: "2026-01-02T03:04:05.000Z",
  ...more,
});
const EV = { at: 1, pending: 0, conflicts: 0 };

test("facts: setEvidence clears a local mark, forgetEvidence keeps it, setLocal keeps the evidence", () => {
  const m = new Map(),
    of = () => s.statusOf({ target: T, facts: m.get("k") });
  s.setLocal(m, "k", "dist");
  a.deepEqual(of(), { kind: "compare", why: "dist" });
  s.setEvidence(m, "k", { pending: 0, conflicts: 0 });
  a.equal(m.get("k").local, 0);
  a.equal(typeof m.get("k").evidence.at, "number");
  a.equal(of().kind, "current");
  s.setLocal(m, "k", 3);
  a.ok(m.get("k").evidence);
  a.deepEqual(of(), { kind: "local", n: 3 });
  s.forgetEvidence(m, "k");
  a.deepEqual(m.get("k"), { local: 3 });
  a.deepEqual(of(), { kind: "local", n: 3 });
  s.forgetEvidence(m, "none");
  a.equal(m.has("none"), false);
});

test("statusOf: precedence", () => {
  const of = (facts, more = {}) => s.statusOf({ target: T, facts, ...more });
  a.equal(
    of({ evidence: EV, local: 0 }, { entry: entry() }).kind,
    "incomplete",
  );
  for (const why of ["dist", "unreadable", "unknown"])
    a.deepEqual(of({ evidence: EV, local: why }), { kind: "compare", why });
  a.deepEqual(of({ local: 0 }), { kind: "compare", why: "unchecked" });
  a.deepEqual(of(undefined), { kind: "compare", why: "unchecked" });
  a.deepEqual(of({ evidence: { ...EV, conflicts: 2 }, local: 1 }), {
    kind: "conflicts",
    n: 2,
  });
  a.deepEqual(of({ evidence: { ...EV, pending: 2 }, local: 1 }), {
    kind: "local",
    n: 1,
  });
  a.deepEqual(of({ evidence: { ...EV, pending: 2 }, local: 0 }), {
    kind: "deploy",
    n: 2,
  });
  a.equal(of({ evidence: EV, local: 0 }).kind, "current");
  a.equal(of({ evidence: EV }).kind, "current");
  a.deepEqual(s.statusOf({ removed: true }), {
    kind: "compare",
    why: "connection",
  });
  a.equal(s.statusOf({}).kind, "none");
});

test("statusText: texts and icons", () => {
  const W = "ZA on simulation";
  const t = (x, others = 0) => {
    const { description, icon } = s.statusText(x, W, others);
    return [description, icon];
  };
  const compare = (why) => t({ kind: "compare", why });
  a.deepEqual(t({ kind: "incomplete", entry: entry() }), [
    "Deployment incomplete · 1 of 2 files uploaded · " + W,
    "circle-slash",
  ]);
  a.deepEqual(
    t({
      kind: "incomplete",
      entry: entry("Interrupted", { uncertain: ["b.js"] }),
    }),
    [
      "Deployment incomplete · 1 of 2 files uploaded · 1 file not confirmed · " +
        W,
      "warning",
    ],
  );
  a.deepEqual(compare("dist"), [
    "local files changed · preview to build and compare · " + W,
    "question",
  ]);
  a.deepEqual(compare("unreadable"), [
    "local files unreadable · preview to see why · " + W,
    "question",
  ]);
  a.deepEqual(compare("unknown"), [
    "local files changed · preview to compare with SAP · " + W,
    "question",
  ]);
  a.deepEqual(compare("unchecked"), [
    "not compared with SAP yet · " + W,
    "question",
  ]);
  a.deepEqual(compare("connection"), [
    "connection removed · preview to choose another · " + W,
    "question",
  ]);
  a.deepEqual(t({ kind: "conflicts", n: 1 }), [
    "1 conflict to review · " + W,
    "warning",
  ]);
  a.deepEqual(t({ kind: "local", n: 2 }), [
    "2 local files changed · not checked with SAP · " + W,
    "edit",
  ]);
  a.deepEqual(t({ kind: "deploy", n: 1 }), [
    "1 file to deploy · " + W,
    "package",
  ]);
  a.deepEqual(t({ kind: "current" }), ["up to date · " + W, "pass"]);
  a.deepEqual(t({ kind: "current" }, 1), [
    "up to date · " + W + " · 1 other deployment incomplete",
    "pass",
  ]);
  a.deepEqual(t({ kind: "none" }, 2), [
    "not previewed yet · click to preview",
    "package",
  ]);
});

test("statusKey: same target, other source, other root differ", () => {
  const k = s.statusKey("/a", T, "webapp");
  a.equal(s.statusKey("/a", { ...T, pkg: "X", user: "U" }, "webapp"), k);
  a.equal(
    new Set([
      k,
      s.statusKey("/a", T, "dist"),
      s.statusKey("/b", T, "webapp"),
      s.statusKey("/a", { ...T, bsp: "ZB" }, "webapp"),
    ]).size,
    4,
  );
});

test("committed: a removed connection has no target but keeps its BSP's name", () => {
  const p = {
    id: "c1",
    name: "DEV",
    url: "https://sap.example.com",
    client: "100",
  };
  a.deepEqual(s.committed({ profile: "", bsp: "ZA" }, [p]), {
    target: T,
    where: "ZA on simulation",
  });
  a.equal(
    s.committed({ profile: "c1", bsp: "ZA" }, [p]).where,
    "ZA on DEV 100",
  );
  a.deepEqual(s.committed({ profile: "c2", bsp: "ZA" }, [p]), {
    target: undefined,
    where: "ZA on removed connection",
  });
});
