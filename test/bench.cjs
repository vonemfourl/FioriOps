// Requests and time of planning and deploying 10, 100 and 500 files against
// the loopback SAP of test/fake-sap.cjs, with a fixed delay per answer.
// Mocks only: the numbers compare builds with each other, never with SAP.
//   node test/bench.cjs [delay ms, default 20]
const { SapSession } = require("../out/session");
const { FilestoreRepository } = require("../out/sap");
const { plan, deploy } = require("../out/core");
const { preload } = require("../out/build");
const { fakeSap, serve } = require("./fake-sap.cjs");

const delay = Number(process.argv[2] ?? 20);
const cleanups = [];
const t = { after: (f) => cleanups.push(f) };
const target = {
  system: "S",
  client: "100",
  user: "u",
  pkg: "$TMP",
  request: "",
  bsp: "ZAPP",
};
const app = (n, edit = "") => {
  const m = new Map();
  for (let i = 0; i < n; i++)
    m.set(
      "f" + Math.floor(i / 10) + "/m" + i + ".js",
      Buffer.from(
        "sap.ui.define([], () => " + i + ");" + (i === 0 ? edit : ""),
      ),
    );
  m.set(preload, Buffer.from("preload" + edit));
  return m;
};
const journal = () => ({
  completed: [],
  failed: [],
  uncertain: [],
  result: "Running",
});

async function run(files, base, limit, srv, full) {
  const session = new SapSession(srv.profile, "pw");
  const start = Date.now(),
    from = srv.seen.length;
  // As src/deployment.ts does: one package lookup and planning's transport
  // check shared by the run's repositories (ADR 2026-12-16, option D).
  const seen = {};
  const reader = new FilestoreRepository(
    session,
    "ZAPP",
    { pkg: "$TMP" },
    "",
    true,
    undefined,
    limit,
    seen,
  );
  await reader.validate(target);
  const remote = await reader.inventory();
  const p = plan(files, "b", remote, base, full);
  const planned = { ms: Date.now() - start, requests: srv.seen.length - from };
  const writer = new FilestoreRepository(
    session,
    "ZAPP",
    { pkg: "$TMP" },
    "Bench",
    false,
    undefined,
    limit,
    seen,
  );
  await writer.validate(target);
  const next = await deploy(
    writer,
    target,
    files,
    p,
    journal(),
    async () => {},
  );
  return {
    planned,
    total: { ms: Date.now() - start, requests: srv.seen.length - from },
    uploaded: p.upload.length,
    next,
  };
}

(async () => {
  const rows = [];
  for (const n of [10, 100, 500])
    for (const limit of [1, 6]) {
      const srv = await serve(t, fakeSap(), { delay });
      const first = await run(app(n), undefined, limit, srv, true);
      const second = await run(app(n, "//x"), first.next, limit, srv, false);
      rows.push([
        n,
        limit,
        first.uploaded,
        first.total.requests,
        (first.total.ms / 1000).toFixed(1),
        second.uploaded,
        second.planned.requests,
        second.total.requests,
        (second.planned.ms / 1000).toFixed(1),
        (second.total.ms / 1000).toFixed(1),
      ]);
    }
  console.log(
    "Delay per answer: " +
      delay +
      " ms\n\n" +
      "| Files | Reads at once | Full: files | Full: requests | Full: s | Incremental: files | Plan: requests | Incremental: requests | Plan: s | Incremental: s |\n" +
      "| --: | --: | --: | --: | --: | --: | --: | --: | --: | --: |\n" +
      rows.map((r) => "| " + r.join(" | ") + " |").join("\n"),
  );
  for (const f of cleanups.reverse()) await f();
})();
