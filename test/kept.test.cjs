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
    // Without the marks, which are no setting of their own.
    saved: () =>
      Object.fromEntries(
        Object.entries(JSON.parse(saved)).filter(
          ([k]) => !k.startsWith("mark:"),
        ),
      ),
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

/**
 * As VS Code saves (extHostMemento.ts, 1.96.4 and later): updates of one tick
 * are one save of the whole block, and `copies` holds each block saved.
 */
function batching() {
  let block = {},
    next;
  const copies = [];
  return {
    copies,
    get: (k, d) => block[k] ?? d,
    keys: () => Object.keys(block),
    update(k, v) {
      block[k] = v;
      return (next ??= new Promise((done) =>
        setTimeout(() => {
          next = undefined;
          copies.push(JSON.stringify(block));
          done();
        }),
      ));
    },
    copy: () => JSON.stringify(block),
    paste: (x) => (block = JSON.parse(x)),
  };
}
test("no copy the editor ever saved undoes a later write", async () => {
  // Windows, CI run 51234372115: a connection was gone right after it was
  // added. The copy had the new mark and still the earlier value.
  for (const key of ["connections", "active"]) {
    const raw = batching(),
      g = new Kept(raw);
    for (const value of [["DEV"], [], ["DEV"], ["DEV", "QAS"], ["QAS"]]) {
      await g.update(key, value);
      const now = raw.copy();
      for (const c of [...raw.copies]) {
        raw.paste(c);
        a.deepEqual(g.get(key), value, c);
      }
      raw.paste(now);
    }
    a.equal(raw.copies.length, 5, "one save for each write");
    g.dispose();
  }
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

test("a write the editor refuses is not repeated", async () => {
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
  a.equal(g.get("active"), "OLD");
  writes = 0;
  await nap(350);
  a.equal(writes, 0, "a refused write is over");
});

test("a value that is lost again and again is written back three times", async () => {
  const raw = editor();
  let writes = 0;
  const g = new Kept({
    ...raw,
    async update(k, v) {
      await raw.update(k, v);
      if (k !== "active" || v !== "QAS") return;
      writes++;
      raw.late();
    },
  });
  await g.update("active", "DEV");
  raw.mark();
  await g.update("active", "QAS");
  writes = 0;
  await nap(400);
  a.equal(writes, 3);
  a.equal(raw.get("active"), "DEV");
  g.dispose();
});

test("a choice the editor refused but remembers is made again by the user", async () => {
  const raw = editor();
  let broken = false;
  const g = new Kept({
    ...raw,
    async update(k, v) {
      await raw.update(k, v);
      if (broken && v !== undefined && !k.startsWith("mark:"))
        throw new Error("storage unavailable");
    },
  });
  await g.update("active", "DEV");
  await g.update("connections", ["DEV"]);
  broken = true;
  await a.rejects(g.update("active", "QAS"));
  a.equal(g.get("active"), undefined);
  await a.rejects(g.update("connections", []));
  a.deepEqual(g.get("connections"), ["DEV"]);
  g.dispose();
});

test("a value of unknown origin stands: an earlier release writes no mark", async () => {
  const raw = editor(),
    g = new Kept(raw);
  await raw.update("active", "DEV");
  await g.update("active", "QAS");
  await raw.update("active", "DEV");
  a.equal(g.get("active"), "DEV");
  await nap(150);
  a.equal(raw.get("active"), "DEV");
  g.dispose();
});

test("writes made at once are saved one after the other", async () => {
  const raw = editor(),
    g = new Kept(raw);
  const all = [["A"], ["A", "B"], ["B"]].map((x) => g.update("connections", x));
  await Promise.all(all);
  a.deepEqual(g.get("connections"), ["B"]);
  a.deepEqual(raw.saved().connections, ["B"]);
  g.dispose();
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

test("a newer explicit return to DEV survives the other window", async (t) => {
  const raw = editor();
  await raw.update("active", "DEV");
  const first = new Kept(raw);
  const second = new Kept(raw);
  t.after(() => {
    first.dispose();
    second.dispose();
  });
  await first.update("active", "QAS");
  await second.update("active", "DEV");
  second.dispose();
  a.equal(first.get("active"), "DEV");
  await first.update("handoff-test", { bsp: "ZAPP" });
  await nap(200);
  a.equal(raw.saved().active, "DEV");
});

test("a rejected choice is never reported or retried", async (t) => {
  let calls = 0;
  const raw = editor();
  await raw.update("active", "DEV");
  const g = new Kept({
    ...raw,
    async update() {
      calls++;
      throw Error("storage unavailable");
    },
  });
  t.after(() => g.dispose());
  await a.rejects(g.update("active", "QAS"), /storage unavailable/);
  a.equal(g.get("active"), "DEV");
  a.equal(calls, 2, "the mark and the value, in one save");
  await nap(250);
  a.equal(calls, 2, "nothing is sent again");
});

test("a connection added here and deleted in another window stays deleted", async (t) => {
  const raw = editor();
  const first = new Kept(raw, 200),
    second = new Kept(raw, 200);
  t.after(() => {
    first.dispose();
    second.dispose();
  });
  await first.update("connections", ["DEV"]);
  await first.update("connections", ["QAS", "DEV"]);
  await second.update("connections", ["DEV"]);
  a.deepEqual(first.get("connections"), ["DEV"]);
  await first.update("pkgs", ["ZDEMO"]);
  await nap(350);
  a.deepEqual(raw.saved().connections, ["DEV"]);
});

test("a delayed echo after observing a newer window never revives our choice", async (t) => {
  const raw = editor(),
    first = new Kept(raw),
    second = new Kept(raw);
  t.after(() => {
    first.dispose();
    second.dispose();
  });
  await first.update("active", "DEV");
  await first.update("connections", ["DEV"]);
  raw.mark();
  await first.update("active", "QAS");
  await first.update("connections", ["DEV", "QAS"]);
  await second.update("active", "DEV");
  await second.update("connections", ["DEV", "NEW"]);
  second.dispose();
  a.equal(first.get("active"), "DEV");
  a.deepEqual(first.get("connections"), ["DEV", "NEW"]);
  raw.late();
  await first.update("handoff-test", true);
  await nap(150);
  a.equal(raw.saved().active, "DEV");
  a.deepEqual(raw.saved().connections, ["DEV", "NEW"]);
});
