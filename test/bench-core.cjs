// What test/bench.cjs measures, and test/bench.test.cjs checks with tiny
// sizes: Full, incremental and unchanged runs against test/fake-sap.cjs, in
// the order src/deployment.ts makes the calls. Timed from outside, so that
// src/ holds nothing for the benchmark. Loopback mock only.
const { SapSession } = require("../out/session");
const { FilestoreRepository } = require("../out/sap");
const { plan, deploy } = require("../out/core");
const { preload } = require("../out/build");

const target = {
  system: "S",
  client: "100",
  user: "u",
  pkg: "$TMP",
  request: "",
  bsp: "ZAPP",
};
/** Pseudo-random numbers in [0, 1), the same for the same seed (mulberry32). */
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  };
}
const module_ = (i) => "f" + Math.floor(i / 10) + "/m" + i + ".js";
/** The fixture of the results up to 0.3.x: n modules and the preload. */
function app(n, edit = "") {
  const m = new Map();
  for (let i = 0; i < n; i++)
    m.set(
      module_(i),
      Buffer.from(
        "sap.ui.define([], () => " + i + ");" + (i === 0 ? edit : ""),
      ),
    );
  m.set(preload, Buffer.from("preload" + edit));
  return m;
}
/** app(n), and one 2 KiB image for every 20 modules unless `binary` is off. */
function fixture(n, seed, { binary = true } = {}) {
  const files = app(n);
  if (!binary) return files;
  const next = rng(seed);
  for (let i = 0; i < n; i += 20)
    files.set(
      "img/p" + i + ".png",
      Buffer.from(Array.from({ length: 2048 }, () => Math.floor(next() * 256))),
    );
  return files;
}
/** One module and one image changed; without images, module 0 and the preload. */
function delta(files, seed, { binary = true } = {}) {
  if (!binary) return app(files.size - 1, "//x");
  const out = new Map(files),
    next = rng(seed + 1);
  const pick = (re) => {
    const names = [...files.keys()].filter((n) => re.test(n));
    return names[Math.floor(next() * names.length)];
  };
  const js = pick(/\/m\d+\.js$/),
    png = pick(/\.png$/);
  out.set(js, Buffer.concat([files.get(js), Buffer.from("//x" + seed)]));
  if (png) {
    const b = Buffer.from(files.get(png));
    b[0] ^= 255;
    out.set(png, b);
  }
  return out;
}
/** Notes when the writes and the final check begin, and counts the writes. */
function timedRepo(repo, marks) {
  let writing = 0;
  const put = repo.put.bind(repo),
    inventory = repo.inventory.bind(repo);
  repo.put = async (...x) => {
    marks.firstPut ??= performance.now();
    marks.writes++;
    marks.peakWrites = Math.max(marks.peakWrites, ++writing);
    try {
      return await put(...x);
    } finally {
      writing--;
    }
  };
  repo.inventory = (...x) => {
    if (marks.firstPut) marks.finalCheck ??= performance.now();
    return inventory(...x);
  };
  return repo;
}
/**
 * Counts what each inventory of a run asks: all requests, and how many ask
 * for something the same inventory has asked for before.
 */
function countInventories(repo, srv, samples, role) {
  const inventory = repo.inventory.bind(repo);
  repo.inventory = async (...x) => {
    const before = srv.stats.requests,
      from = srv.seen.length,
      start = performance.now(),
      item = { role, ordinal: samples.length + 1, ok: false };
    try {
      const result = await inventory(...x);
      item.ok = true;
      return result;
    } finally {
      const asked = srv.seen.slice(from);
      samples.push({
        ...item,
        requests: srv.stats.requests - before,
        repeated: asked.length - new Set(asked).size,
        ms: Math.round(performance.now() - start),
      });
    }
  };
  return repo;
}
const session = (srv) => new SapSession(srv.profile, srv.password);
/** Files created or updated on the server: no folder, application or check. */
const stored = (srv) =>
  srv.sap.log.filter((l) => !/\(folder\)$|<app>$/.test(l)).length;

/** One plan and, unless nothing is to be uploaded, its deployment. */
async function runOnce({ files, base, limit, srv, full, session: given }) {
  const s = given ?? session(srv);
  const from = { ...srv.stats },
    wrote = stored(srv);
  srv.stats.peak = 0;
  const marks = { writes: 0, peakWrites: 0 };
  const start = performance.now();
  // As src/deployment.ts does: one package lookup and planning's transport
  // check shared by the run's repositories (ADR 2026-12-16, option D).
  const seen = {};
  const repo = (description, readOnly) =>
    new FilestoreRepository(
      s,
      "ZAPP",
      { pkg: "$TMP" },
      description,
      readOnly,
      undefined,
      limit,
      seen,
    );
  const inventories = [];
  const reader = countInventories(repo("", true), srv, inventories, "preview");
  await reader.validate(target);
  const listing = performance.now();
  const remote = await reader.inventory();
  const listed = performance.now();
  const p = plan(files, "b", remote, base, full);
  const planned = performance.now();
  let next;
  if (p.upload.length) {
    const writer = timedRepo(
      countInventories(repo("Bench", false), srv, inventories, "deploy"),
      marks,
    );
    await writer.validate(target);
    next = await deploy(
      writer,
      target,
      files,
      p,
      { completed: [], failed: [], uncertain: [], result: "Running" },
      async () => {},
    );
  }
  const end = performance.now();
  if (stored(srv) - wrote !== marks.writes)
    throw Error("The server stored another number of files than were written");
  return {
    inventories,
    phases: {
      preview: planned - start,
      inventory: listed - listing,
      upload: marks.firstPut ? marks.finalCheck - marks.firstPut : 0,
      verification: marks.finalCheck ? end - marks.finalCheck : 0,
      total: end - start,
    },
    requests: srv.stats.requests - from.requests,
    writes: marks.writes,
    peakWrites: marks.peakWrites,
    bytesIn: srv.stats.bytesIn - from.bytesIn,
    bytesOut: srv.stats.bytesOut - from.bytesOut,
    peak: srv.stats.peak,
    inventory: remote,
    lists: {
      upload: p.upload,
      conflicts: p.conflicts,
      unchanged: p.unchanged,
      deleted: p.deleted,
    },
    final: next?.index,
    next,
  };
}
/** Median and 95th percentile (nearest rank). */
function summary(values) {
  const v = [...values].sort((x, y) => x - y);
  const at = (q) => v[Math.max(0, Math.ceil(q * v.length) - 1)];
  return { median: at(0.5), p95: at(0.95) };
}
/** What differs first between two runs of one step, or undefined. */
function compare(x, y) {
  const flat = (v) =>
    JSON.stringify(
      v && !Array.isArray(v) && typeof v === "object"
        ? Object.entries(v).sort(([i], [j]) => (i < j ? -1 : 1))
        : v,
    );
  return ["inventory", "lists", "final"].find((k) => flat(x[k]) !== flat(y[k]));
}
module.exports = {
  app,
  compare,
  delta,
  fixture,
  runOnce,
  session,
  summary,
};
