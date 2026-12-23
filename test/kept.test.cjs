// Global state as the editor keeps it: one block, and every write comes back
// a moment later, also over a newer one (src/kept.ts).
const test = require("node:test"),
  a = require("node:assert/strict");
const { Kept } = require("../out/kept");

/** The editor's store. `late()` hands back the block as it was at `mark()`. */
function editor() {
  let block = {},
    saved = "{}",
    marked;
  return {
    get: (k, d) => block[k] ?? d,
    keys: () => Object.keys(block).filter((k) => block[k] !== undefined),
    async update(k, v) {
      block[k] = v === undefined ? v : JSON.parse(JSON.stringify(v));
      saved = JSON.stringify(block);
    },
    mark: () => (marked = JSON.stringify(block)),
    late: () => (block = JSON.parse(marked)),
    saved: () => JSON.parse(saved),
  };
}
const nap = (ms) => new Promise((r) => setTimeout(r, ms));

test("a late copy of an older write does not bring a deleted connection back", async () => {
  const raw = editor(),
    g = new Kept(raw);
  await g.update("connections", ["DEV"]);
  await g.update("active", "DEV");
  raw.mark();
  await g.update("active", undefined);
  await g.update("connections", []);
  raw.late();
  a.deepEqual(raw.get("connections"), ["DEV"], "the editor holds the old copy");
  a.deepEqual(g.get("connections"), []);
  a.equal(g.get("active", "none"), "none");
  a.deepEqual(g.keys(), ["connections"]);
  // The next write of any key saves the whole block.
  await g.update("pkgs", ["ZDEMO"]);
  a.deepEqual(raw.saved(), { connections: [], pkgs: ["ZDEMO"] });
});

test("a value lost with no later write is written again, then let go", async () => {
  const raw = editor(),
    g = new Kept(raw, 20);
  await g.update("connections", ["DEV"]);
  raw.mark();
  await g.update("connections", []);
  raw.late();
  for (let i = 0; i < 100 && raw.get("connections").length; i++) await nap(10);
  a.deepEqual(raw.saved(), { connections: [] });
  await nap(300);
  // Held no longer: the old value may now be set by another window.
  await raw.update("connections", ["DEV"]);
  a.deepEqual(g.get("connections"), ["DEV"]);
});

test("a newer value of another window wins, and a caller cannot change what is held", async () => {
  const raw = editor(),
    g = new Kept(raw);
  await g.update("connections", ["DEV"]);
  await raw.update("connections", ["DEV", "QA"]);
  a.deepEqual(g.get("connections"), ["DEV", "QA"]);
  await g.update("pkgs", []);
  a.deepEqual(raw.saved().connections, ["DEV", "QA"]);

  raw.mark();
  const mine = ["PRD"];
  await g.update("connections", mine);
  mine.push("x");
  raw.late();
  g.get("connections").push("y");
  a.deepEqual(g.get("connections"), ["PRD"]);
});

test("an import's handoff that another window removed is not written again", async () => {
  const raw = editor(),
    g = new Kept(raw);
  await g.update("handoffx", { bsp: "ZAPP" });
  await raw.update("handoffx", undefined);
  await g.update("active", "DEV");
  await nap(120);
  a.deepEqual(raw.saved(), { active: "DEV" });
});

test("repair stops after the cap when storage keeps reverting or failing", async () => {
  let writes = 0;
  const raw = {
    get: (k, d) => (k === "active" ? "OLD" : d),
    keys: () => ["active"],
    async update() {
      writes++;
      throw new Error("storage unavailable");
    },
  };
  const g = new Kept(raw, 20);
  await a.rejects(() => g.update("active", "NEW"));
  writes = 0;
  await nap(350);
  a.equal(writes, 3, "bounded repair attempts even when storage fails");
  const after = writes;
  await nap(150);
  a.equal(writes, after, "no further retries after cap");
});

test("dispose stops pending repair timers", async () => {
  const raw = editor(),
    g = new Kept(raw, 200);
  await g.update("connections", ["DEV"]);
  raw.mark();
  await g.update("connections", []);
  raw.late();
  g.dispose();
  await nap(120);
  a.deepEqual(raw.get("connections"), ["DEV"], "timer was cancelled");
});
