const test = require("node:test"),
  a = require("node:assert/strict");
const s = require("../out/surface");

const head = {
  system: "DEV",
  client: "100",
  bsp: "ZAPP",
  pkg: "ZFIORI",
  source: "webapp",
  at: Date.UTC(2026, 0, 2, 3, 4),
};
test("heading: live, Simulation, edited and failed", () => {
  const h = s.heading(head);
  a.equal(h.description, "DEV · client 100 · ZAPP · ZFIORI · source files");
  a.match(h.message, /^Compared with SAP at \d{1,2}:\d{2}/);
  a.doesNotMatch(h.message, /edits|failed/);
  a.match(
    s.heading({ ...head, edited: true }).message,
    / · local edits since$/,
  );
  a.equal(
    s.heading({ ...head, edited: true, failed: true }).message,
    "Last comparison failed · preview again",
  );
  a.equal(
    s.heading({ ...head, system: "Simulation", client: undefined }).description,
    "Simulation · ZAPP · ZFIORI · source files",
  );
});
test("isStale: only a row with another comparison's id", () => {
  a.equal(s.isStale({ id: "p1" }, { preview: "p1" }), false);
  a.equal(s.isStale({ id: "p1" }, { preview: "p0" }), true);
  a.equal(s.isStale(undefined, { preview: "p0" }), true);
  a.equal(s.isStale({ id: "p1" }, {}), false);
  a.equal(s.isStale({ id: "p1" }, undefined), false);
});
