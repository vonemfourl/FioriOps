// Time and requests of a Full, an incremental and an unchanged run against
// the loopback SAP of test/fake-sap.cjs, with a fixed delay per answer.
// Mocks only: the numbers compare builds and settings, never SAP systems.
//   node test/bench.cjs [delay ms]
//   FIORIOPS_INVENTORY_TRACE=1 also writes the requests of each inventory
//   node test/bench.cjs --delays 0,20,50,100 --files 10,100,500,1000 --trials 5
//     [--limits 1,6] [--seed 1] [--json file] [--build] [--no-binary]
const { parseArgs } = require("node:util");
const { execFileSync } = require("node:child_process");
const fs = require("node:fs"),
  os = require("node:os"),
  path = require("node:path");
const { simPace } = require("../out/core");
const { prepare } = require("../out/build");
const { fakeSap, serve } = require("./fake-sap.cjs");
const core = require("./bench-core.cjs");

const { values: o, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    delays: { type: "string" },
    files: { type: "string", default: "10,100,500" },
    limits: { type: "string", default: "1,6" },
    trials: { type: "string", default: "3" },
    seed: { type: "string", default: "1" },
    json: { type: "string" },
    build: { type: "boolean", default: false },
    "no-binary": { type: "boolean", default: false },
  },
});
const numbers = (name, text, min) =>
  text.split(",").map((x) => {
    const n = Number(x);
    if (!x.trim() || !Number.isInteger(n) || n < min) {
      console.error("--" + name + ": whole numbers from " + min + ", please");
      process.exit(2);
    }
    return n;
  });
const delays = numbers("delays", o.delays ?? positionals[0] ?? "20", 0),
  counts = numbers("files", o.files, 1),
  limits = numbers("limits", o.limits, 1),
  [trials] = numbers("trials", o.trials, 1),
  [seed] = numbers("seed", o.seed, 0),
  binary = !o["no-binary"];

const git = () => {
  try {
    return execFileSync("git", ["rev-parse", "--short", "HEAD"], {
      cwd: __dirname,
      stdio: ["ignore", "pipe", "ignore"],
    })
      .toString()
      .trim();
  } catch {
    return "unknown";
  }
};
const meta = {
  // The path of --json is left out: it can name the user.
  command:
    "node test/bench.cjs --delays " +
    delays +
    " --files " +
    counts +
    " --limits " +
    limits +
    " --trials " +
    trials +
    " --seed " +
    seed +
    (o.build ? " --build" : "") +
    (binary ? "" : " --no-binary"),
  note: "Loopback mock with a fixed delay per answer. Not measured on SAP.",
  version: require("../package.json").version,
  commit: git(),
  seed,
  trials,
  node: process.version,
  os: os.platform() + " " + os.release(),
  cpu: os.cpus()[0]?.model ?? "unknown",
  fixture: binary
    ? "text modules and one binary image per 20 files; --no-binary gives the fixture of earlier results"
    : "text modules only, as in earlier results",
};

/**
 * Milliseconds of one UI5 build of the freestyle fixture with n more modules,
 * and of the check that lets the next preview use it again.
 */
async function buildTime(n) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "fdm-bench-"));
  try {
    const root = path.join(dir, "app"),
      here = path.resolve(__dirname, "..");
    fs.cpSync(path.join(here, "test", "freestyle"), root, { recursive: true });
    fs.symlinkSync(
      path.join(here, "node_modules"),
      path.join(root, "node_modules"),
      process.platform === "win32" ? "junction" : "dir",
    );
    for (const [name, bytes] of core.app(n))
      if (name.includes("/")) {
        const f = path.join(root, "webapp", name);
        fs.mkdirSync(path.dirname(f), { recursive: true });
        fs.writeFileSync(f, bytes);
      }
    const start = performance.now();
    const built = await prepare(root, "webapp");
    const made = performance.now();
    await built.verify();
    return { build: made - start, reuse: performance.now() - made };
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}
const STEPS = ["Full", "Incremental", "Unchanged"];
/** One trial: the three steps on a server of its own. */
async function trial(t, delay, files, limit, warm) {
  const srv = await serve(t, fakeSap(), { delay });
  const kept = warm ? core.session(srv) : undefined;
  const run = (x) => core.runOnce({ srv, limit, session: kept, ...x });
  // A warm session has signed in before the first step is timed.
  if (kept) await kept.get("/sap/bc/adt/discovery");
  const edited = core.delta(files, seed, { binary });
  const full = await run({ files, full: true });
  const part = await run({ files: edited, base: full.next });
  const none = await run({ files: edited, base: part.next });
  if (none.writes || none.lists.upload.length)
    throw Error("The unchanged run was not empty");
  return [full, part, none];
}
async function measure(delay, n) {
  const files = core.fixture(n, seed, { binary });
  const rows = [];
  let first;
  for (const limit of limits)
    for (const temp of ["cold", "warm"]) {
      const runs = [];
      for (let i = 0; i < trials; i++) {
        const cleanups = [];
        try {
          runs.push(
            await trial(
              { after: (f) => cleanups.push(f) },
              delay,
              files,
              limit,
              temp === "warm",
            ),
          );
        } finally {
          for (const f of cleanups.reverse()) await f();
        }
      }
      first ??= runs[0];
      STEPS.forEach((step, k) => {
        const mine = runs.map((r) => r[k]);
        if (process.env.FIORIOPS_INVENTORY_TRACE === "1")
          mine.forEach((run, i) =>
            console.error(
              JSON.stringify({
                step,
                files: n,
                delay,
                limit,
                temp,
                trial: i + 1,
                inventories: run.inventories,
                otherRequests:
                  run.requests -
                  run.inventories.reduce((sum, x) => sum + x.requests, 0),
              }),
            ),
          );
        for (const r of mine) {
          const differs = core.compare(first[k], r);
          if (differs)
            throw Error(
              `${n} files, ${step}: ${differs} differs at ${limit} reads at once`,
            );
          if (r.peakWrites > 1) throw Error("Two writes at the same time");
        }
        const r = mine[0];
        rows.push({
          files: n,
          delay,
          limit,
          temp,
          step,
          ms: Object.fromEntries(
            Object.keys(r.phases).map((p) => [
              p,
              core.summary(mine.map((x) => x.phases[p])),
            ]),
          ),
          requests: r.requests,
          writes: r.writes,
          bytesIn: r.bytesIn,
          bytesOut: r.bytesOut,
          peak: Math.max(...mine.map((x) => x.peak)),
          peakWrites: r.peakWrites,
        });
      });
    }
  return rows;
}
const table = (head, rows) =>
  [head, head.map((_, i) => (i ? "--:" : "--")), ...rows]
    .map((r) => "| " + r.join(" | ") + " |")
    .join("\n");

async function main() {
  // About 8 requests per file over the three steps, one after the other.
  const minutes =
    (delays.reduce((x, d) => x + d, 0) *
      counts.reduce((x, n) => x + 8 * n + 100, 0) *
      trials *
      2 *
      limits.reduce((x, l) => x + 1 / l, 0)) /
    60000;
  console.error("Estimate: about " + Math.ceil(minutes) + " min of delays.");
  for (const [k, v] of Object.entries(meta)) console.log("- " + k + ": " + v);
  const rows = [],
    builds = {};
  // Unmeasured, so that the first row does not pay for loading and compiling.
  const cleanups = [];
  await trial(
    { after: (f) => cleanups.push(f) },
    0,
    core.fixture(20, seed, { binary }),
    1,
    false,
  );
  for (const f of cleanups.reverse()) await f();
  for (const n of counts) if (o.build) builds[n] = await buildTime(n);
  for (const delay of delays)
    for (const n of counts) rows.push(...(await measure(delay, n)));
  const ms = (x) => Math.round(x.median) + " / " + Math.round(x.p95);
  const kib = (b) => (b / 1024).toFixed(0);
  console.log(
    "\nMilliseconds as median / 95th percentile.\n\n" +
      table(
        [
          "Step",
          "Files",
          "Delay ms",
          "Reads at once",
          "Session",
          "Preview",
          "Inventory",
          "Upload",
          "Verification",
          "Total",
          "Requests",
          "Writes",
          "KiB in",
          "KiB out",
          "Peak",
          "Peak writes",
          "Build ms",
          "Reuse check ms",
        ],
        rows.map((r) => [
          r.step,
          r.files,
          r.delay,
          r.limit,
          r.temp,
          ms(r.ms.preview),
          ms(r.ms.inventory),
          ms(r.ms.upload),
          ms(r.ms.verification),
          ms(r.ms.total),
          r.requests,
          r.writes,
          kib(r.bytesIn),
          kib(r.bytesOut),
          r.peak,
          r.peakWrites,
          ...["build", "reuse"].map((k) =>
            o.build ? Math.round(builds[r.files][k]) : "not measured",
          ),
        ]),
      ) +
      "\n\nSimulation only: the pause that makes a practice run visible.\n\n" +
      table(
        ["Files uploaded", "Pause per file ms", "All ms"],
        counts.map((n) => [n, simPace(n), simPace(n) * n]),
      ),
  );
  if (o.json)
    fs.writeFileSync(o.json, JSON.stringify({ meta, builds, rows }, null, 2));
}
main().catch((e) => {
  console.error(e.message);
  process.exitCode = 1;
});
