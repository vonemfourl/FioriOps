// The benchmark's core with tiny sizes: counts and parity, never times.
const test = require("node:test"),
  a = require("node:assert/strict"),
  fs = require("node:fs"),
  os = require("node:os"),
  path = require("node:path");
const { execFileSync } = require("node:child_process");
const { fakeSap, serve } = require("./fake-sap.cjs");
const core = require("./bench-core.cjs");

/** Full, incremental and unchanged on one server, a new session each. */
async function steps(t, limit, { delay = 0, binary = true, n = 10 } = {}) {
  const srv = await serve(t, fakeSap(), { delay });
  const files = core.fixture(n, 1, { binary }),
    edited = core.delta(files, 1, { binary });
  const full = await core.runOnce({ files, limit, srv, full: true });
  const part = await core.runOnce({
    files: edited,
    base: full.next,
    limit,
    srv,
  });
  const none = await core.runOnce({
    files: edited,
    base: part.next,
    limit,
    srv,
  });
  return [full, part, none];
}
test("bench: serial and parallel give the same inventory, plan and final digests; an unchanged run writes nothing", async (t) => {
  const one = await steps(t, 1),
    six = await steps(t, 6);
  one.forEach((r, i) => a.equal(core.compare(r, six[i]), undefined));
  for (const [full, part, none] of [one, six]) {
    a.equal(full.writes, 12, "ten modules, an image and the preload");
    a.equal(part.writes, 2, "one module and one image");
    a.deepEqual([none.writes, none.lists.upload], [0, []]);
    a.equal(none.lists.unchanged.length, 11, "all but the preload");
  }
  a.equal(core.compare(one[0], one[1]), "inventory", "a difference is named");
});
test("bench: at limit 6 reads overlap and writes never do; only stored files count as writes", async (t) => {
  const [full, part] = await steps(t, 6, { delay: 10 });
  a.ok(part.peak > 1 && part.peak <= 6, "peak " + part.peak);
  a.equal(full.peakWrites, 1);
  a.equal(part.peakWrites, 1);
  // The token fetch, the transport check and the folders are requests too.
  a.ok(full.requests > full.writes * 2);
  const [serial] = await steps(t, 1, { delay: 5 });
  a.equal(serial.peak, 1);
});
test("bench: the fixture is the same for the same seed and differs for another", () => {
  const png = (seed) => core.fixture(20, seed).get("img/p0.png");
  a.ok(png(1).equals(png(1)));
  a.ok(!png(1).equals(png(2)));
  const names = (m) => [...m.keys()];
  a.deepEqual(
    names(core.fixture(10, 1, { binary: false })),
    names(core.app(10)),
  );
});
test("bench: without images, the incremental of 10 files at one read at a time takes 50 requests, as in earlier results", async (t) => {
  const [full, part] = await steps(t, 1, { binary: false });
  a.equal(full.requests, 55);
  a.equal(part.requests, 50);
});
test("bench: median and 95th percentile", () => {
  a.deepEqual(core.summary([5, 1, 3]), { median: 3, p95: 5 });
  a.deepEqual(core.summary([7]), { median: 7, p95: 7 });
});
test("bench: the report names the build and says it is a mock, and holds no user, address or local path", (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "fdm-bench-out-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const json = path.join(dir, "out.json");
  const out = execFileSync(
    process.execPath,
    [
      path.join(__dirname, "bench.cjs"),
      ..."--delays 0 --files 10 --trials 1 --json".split(" "),
      json,
    ],
    { stdio: ["ignore", "pipe", "ignore"] },
  ).toString();
  const report = fs.readFileSync(json, "utf8"),
    { meta, rows } = JSON.parse(report);
  a.match(
    out,
    /Loopback mock with a fixed delay per answer\. Not measured on SAP\./,
  );
  a.equal(meta.version, require("../package.json").version);
  a.equal(rows.length, 12, "two limits, cold and warm, three steps");
  for (const s of [report, out])
    for (const secret of ["DEVELOPER", "127.0.0.1", dir, os.homedir()])
      a.ok(!s.includes(secret), secret);
});
