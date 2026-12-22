// Bounded parallel reads (spec 010), against a loopback HTTPS mock only.
// The mock counts the requests in progress; nothing here was run against a
// real SAP system.
const { test, after } = require("node:test"),
  a = require("node:assert/strict"),
  https = require("node:https"),
  fs = require("node:fs"),
  os = require("node:os"),
  path = require("node:path");
const { SapSession, message: messageOf } = require("../out/session");
const fsx = require("../out/filestore");
const { FilestoreRepository } = require("../out/sap");
const { importBsp } = require("../out/importer");
const { plan, deploy } = require("../out/core");
const { Cancelled, digest, preload } = require("../out/build");

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "fdm-par-")),
  ca = path.join(tmp, "cert"),
  key = path.join(tmp, "key");
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
require("node:child_process").execFileSync(
  "openssl",
  [
    "req",
    "-x509",
    "-newkey",
    "rsa:2048",
    "-nodes",
    "-keyout",
    key,
    "-out",
    ca,
    "-days",
    "1",
    "-subj",
    "/CN=localhost",
    "-addext",
    "subjectAltName=IP:127.0.0.1",
  ],
  { stdio: "ignore" },
);
// The tested limit, passed explicitly: the shipped limit for live reads is 1.
const LIMIT = fsx.PARALLEL_READ_LIMIT;
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
const TOKEN = "tok-1",
  COOKIE = "SAP_SESSIONID_T01_100=abc";
const LOCAL_CHECK =
  '<?xml version="1.0" encoding="utf-8"?><asx:abap version="1.0" xmlns:asx="http://www.sap.com/abapxml"><asx:values><DATA>' +
  "<DEVCLASS>$TMP</DEVCLASS><DLVUNIT>LOCAL</DLVUNIT><RESULT>S</RESULT><RECORDING></RECORDING><MESSAGES/><REQUESTS/><LOCKS/>" +
  "</DATA></asx:values></asx:abap>";

/**
 * Filestore of one BSP (ZAPP) behind HTTPS. `delay(rel, n, method)` gives the
 * milliseconds a request takes, `status(rel, n)` an error status for a GET.
 * A request counts as in progress from its arrival until just before its
 * answer is sent.
 */
async function sap(t, initial = {}, opts = {}) {
  const files = new Map(),
    folders = new Set();
  let app = false,
    version = 0;
  const tag = (text) =>
    text
      ? String(20261215000000 + ++version)
      : (++version).toString(16).toUpperCase().padStart(32, "0");
  const put = (rel, bytes, text = false) => {
    app = true;
    const parts = rel.split("/");
    for (let i = 1; i < parts.length; i++)
      folders.add(parts.slice(0, i).join("/"));
    files.set(rel, { bytes: Buffer.from(bytes), etag: tag(text) });
  };
  for (const [rel, bytes] of Object.entries(initial)) put(rel, bytes);
  const feed = (dir) =>
    "<feed>" +
    [...folders]
      .map((p) => [p, "folder"])
      .concat([...files.keys()].map((p) => [p, "file"]))
      .filter(([p]) => p.slice(0, Math.max(0, p.lastIndexOf("/"))) === dir)
      .map(
        ([p, kind]) =>
          `<entry><title>ZAPP/${p}</title><category term="${kind}"/></entry>`,
      )
      .join("") +
    "</feed>";
  const m = {
    files,
    put,
    /** One entry per request, in arrival order. */
    log: [],
    /** Paths in the order their answers were sent. */
    answered: [],
    active: 0,
    max: 0,
    /** Requests that arrived while a write was in progress, and writes that
     * arrived while anything was. */
    overlaps: 0,
    writing: false,
    delay: opts.delay ?? (() => 0),
    status: opts.status ?? (() => 0),
    /** Another answer to a listing, for hostile and broken ones. */
    listing: opts.listing ?? (() => undefined),
  };
  const s = https.createServer(
    { cert: fs.readFileSync(ca), key: fs.readFileSync(key) },
    (q, r) => {
      const u = new URL(q.url, "https://x"),
        write = q.method !== "GET",
        n = m.log.length;
      const hit = /\/filestore\/ui5-bsp\/objects\/([^/]+)\/content$/.exec(
        u.pathname,
      );
      const full = hit ? decodeURIComponent(hit[1]) : "";
      const rel = full.startsWith("ZAPP/") ? full.slice(5) : "";
      const e = {
        method: q.method,
        path: hit ? full : u.pathname,
        cookie: q.headers.cookie ?? "",
        token: q.headers["x-csrf-token"] ?? "",
        conditional: "if-none-match" in q.headers,
        alone: m.active === 0,
      };
      m.log.push(e);
      if (m.writing || (write && m.active)) m.overlaps++;
      if (write) m.writing = true;
      m.max = Math.max(m.max, ++m.active);
      const chunks = [];
      q.on("data", (c) => chunks.push(c)).on("end", async () => {
        const body = Buffer.concat(chunks);
        const ms = m.delay(rel, n, q.method);
        if (ms) await sleep(ms);
        const send = (status, out = "", headers = {}) => {
          m.active--;
          if (write) m.writing = false;
          m.answered.push(e.path);
          r.writeHead(status, {
            ...(e.cookie ? {} : { "set-cookie": COOKIE + "; path=/" }),
            ...(e.token === "Fetch" ? { "x-csrf-token": TOKEN } : {}),
            ...headers,
          }).end(out);
        };
        if (!q.headers.authorization) return send(401);
        if (write && e.token !== TOKEN)
          return send(403, "", { "x-csrf-token": "Required" });
        if (u.pathname === "/sap/bc/adt/discovery")
          return send(200, "<app:service/>");
        if (u.pathname.endsWith("/informationsystem/search"))
          return send(
            200,
            "<adtcore:objectReferences xmlns:adtcore='x'>" +
              (app
                ? '<adtcore:objectReference adtcore:type="WAPA/WO" adtcore:name="ZAPP" adtcore:packageName="$TMP"/>'
                : "") +
              "</adtcore:objectReferences>",
          );
        if (u.pathname === "/sap/bc/adt/cts/transportchecks")
          return send(200, LOCAL_CHECK);
        if (!hit) return send(404);
        const p = u.searchParams;
        if (!write) {
          const status = m.status(rel, n);
          if (status) return send(status);
          if (!app || (full !== "ZAPP" && !full.startsWith("ZAPP/")))
            return send(404);
          if (!rel || folders.has(rel))
            return send(200, m.listing(rel) ?? feed(rel));
          const f = files.get(rel);
          return f
            ? send(200, f.bytes, {
                "content-type": "application/octet-stream",
                etag: f.etag,
              })
            : send(404);
        }
        if (full === " ") {
          app = true;
          return send(201);
        }
        if (q.method === "POST") {
          const child = (rel ? rel + "/" : "") + p.get("name");
          if (p.get("type") === "folder") folders.add(child);
          else
            files.set(child, {
              bytes: body,
              etag: tag(p.get("isBinary") !== "true"),
            });
          e.wrote = child + (p.get("type") === "folder" ? " (folder)" : "");
          return send(201);
        }
        const f = files.get(rel);
        if (!f || q.headers["if-match"] !== f.etag) return send(412);
        f.bytes = body;
        f.etag = tag(p.get("isBinary") !== "true");
        e.wrote = rel;
        send(200);
      });
    },
  );
  await new Promise((resolve) => s.listen(0, "127.0.0.1", resolve));
  t.after(() => {
    s.closeAllConnections();
    s.close();
  });
  m.session = (timeout = 5000) =>
    new SapSession(
      {
        url: "https://127.0.0.1:" + s.address().port,
        user: "dev",
        ca,
        client: "100",
        timeout,
      },
      "pw",
    );
  return m;
}
/** `n` files over folders three levels deep, with a preload. */
function tree(n) {
  const o = { [preload]: "preload", "manifest.json": "{}" };
  for (let i = 0; Object.keys(o).length < n; i++)
    o[
      ["", "controller/", "view/", "view/fragment/", "i18n/", "lib/a/b/"][
        i % 6
      ] +
        "f" +
        i +
        ".js"
    ] = "content " + i;
  return o;
}
const random = () => Math.floor(Math.random() * 12);
const fileReads = (m) =>
  m.log.filter((e) => m.files.has(e.path.slice(5))).map((e) => e.path.slice(5));

test("mapLimit: input order, bound, first error stops new starts, in-flight work is awaited", async () => {
  let active = 0,
    max = 0;
  const started = [];
  const work = (fail) => async (x) => {
    started.push(x);
    max = Math.max(max, ++active);
    await sleep(x === fail ? 1 : 20 - x);
    active--;
    if (x === fail) throw Error("boom " + x);
    return x * 2;
  };
  const items = [...Array(20).keys()];
  a.deepEqual(
    await fsx.mapLimit(items, 6, work()),
    items.map((x) => x * 2),
  );
  a.equal(max, 6);
  a.deepEqual(await fsx.mapLimit([], 6, work()), []);
  a.equal(LIMIT, 6);

  started.length = 0;
  await a.rejects(fsx.mapLimit(items, 6, work(2)), /^Error: boom 2$/);
  // Rejected only once nothing is running, and nothing started afterwards.
  a.equal(active, 0);
  a.deepEqual(started, [0, 1, 2, 3, 4, 5]);
  await sleep(40);
  a.equal(started.length, 6);

  // Several failures: the first one is reported, none is left unhandled.
  await a.rejects(
    fsx.mapLimit([3, 1, 2], 3, async (x) => {
      await sleep(x * 5);
      throw Error("e" + x);
    }),
    /^Error: e1$/,
  );

  started.length = 0;
  await a.rejects(
    fsx.mapLimit(items, 6, work(), () => started.length >= 9),
    Cancelled,
  );
  a.equal(active, 0);
  a.equal(started.length, 9);
  await a.rejects(
    fsx.mapLimit(items, 6, work(), () => true),
    Cancelled,
  );
  a.equal(started.length, 9);

  // A predicate that throws is a failure like any other: awaited, reported.
  started.length = 0;
  await a.rejects(
    fsx.mapLimit(items, 6, work(), () => {
      if (started.length >= 3) throw Error("predicate");
      return false;
    }),
    /^Error: predicate$/,
  );
  a.equal(active, 0);
  a.equal(started.length, 3);
  for (const limit of [0, -1, 1.5, NaN, Infinity])
    await a.rejects(fsx.mapLimit(items, limit, work()), /Invalid read limit/);
  a.equal(started.length, 3);
});

test("release gate: live reads ship one at a time and no setting overrides it (mock)", async (t) => {
  a.equal(fsx.READ_LIMIT, 1);
  a.deepEqual(
    Object.keys(
      require("../package.json").contributes.configuration.properties,
    ),
    ["fdm.keepCommonVersions"],
  );
  const app = tree(30);
  const m = await sap(t, app, { delay: () => 3 });
  // Nothing passed: inventory, repository and import use the shipped limit.
  const inv = await fsx.inventory(m.session(), "ZAPP", true);
  a.equal(Object.keys(inv.index).length, 30);
  const repo = new FilestoreRepository(m.session(), "ZAPP", { pkg: "$TMP" });
  a.deepEqual(await repo.inventory(), inv.index);
  const dir = fs.mkdtempSync(path.resolve("test/tmp-par-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  a.equal(
    (await importBsp(m.session(), "ZAPP", true, path.join(dir, "a"))).files,
    30,
  );
  a.equal(m.max, 1);
  a.ok(m.log.every((e) => e.alone && e.method === "GET"));
});

test("listing: a tree over the object limit stops after a few listings", async () => {
  const kids = (dir, n, kind) =>
    "<feed>" +
    Array.from(
      { length: n },
      (_, i) =>
        `<entry><title>ZAPP/${dir}${kind[0]}${i}</title><category term="${kind}"/></entry>`,
    ).join("") +
    "</feed>";
  let reads = 0;
  const reader = {
    async read(u) {
      reads++;
      await sleep(2);
      const full = decodeURIComponent(/objects\/([^/?]+)\/content/.exec(u)[1]);
      return {
        status: 200,
        headers: {},
        body: Buffer.from(
          full === "ZAPP"
            ? kids("", 3000, "folder")
            : kids(full.slice(5) + "/", 500, "file"),
        ),
      };
    },
  };
  for (const limit of [LIMIT, 1]) {
    reads = 0;
    await a.rejects(fsx.list(reader, "ZAPP", true, undefined, limit), {
      message: "Too many objects",
    });
    // 3000 folders, then 500 files each: over 5000 with the fifth listing.
    a.ok(reads >= 6 && reads < 6 + LIMIT, String(reads));
  }
});

test("inventory: at most 6 reads in progress, and only after the first request is answered (mock)", async (t) => {
  const app = tree(60);
  const m = await sap(t, app, { delay: (rel, n) => (n ? 15 : 60) });
  const inv = await fsx.inventory(m.session(), "ZAPP", true, undefined, LIMIT);
  a.equal(Object.keys(inv.index).length, 60);
  for (const [rel, text] of Object.entries(app))
    a.equal(inv.index[rel], digest(Buffer.from(text)));
  a.equal(m.max, LIMIT);
  // 1 root + 7 folders + 60 files, each exactly once.
  a.equal(m.log.length, 68);
  a.equal(new Set(m.log.map((e) => e.path)).size, 68);
  // Sign-in: the first request is alone, without cookie and token. It was
  // answered before the second arrived, and every later request reuses its
  // session, so the exchange happens once and not once per parallel read.
  a.deepEqual(
    [m.log[0].path, m.log[0].cookie, m.log[0].token],
    ["ZAPP", "", "Fetch"],
  );
  a.equal(m.answered[0], "ZAPP");
  a.equal(m.log[1].alone, true);
  for (const e of m.log.slice(1))
    a.deepEqual([e.cookie, e.token, e.method], [COOKIE, TOKEN, "GET"]);
  a.ok(m.log.every((e) => !e.conditional));

  // The folder listings share the bound: a wide tree, files answered late.
  const wide = {};
  for (let i = 0; i < 20; i++) wide["d" + i + "/s/f.js"] = "x" + i;
  const w = await sap(t, wide, { delay: () => 15 });
  a.equal(
    Object.keys(
      (await fsx.inventory(w.session(), "ZAPP", true, undefined, LIMIT)).index,
    ).length,
    20,
  );
  a.equal(w.max, LIMIT);
  a.equal(w.log.length, 61);
});

test("inventory and plan are identical to the sequential read for the same remote state (mock, random delays)", async (t) => {
  const app = tree(48);
  app["__proto__"] = "odd name";
  const m = await sap(t, app, { delay: random });
  const local = new Map(
    Object.entries(tree(52)).map(([k, v], i) => [
      k,
      Buffer.from(i % 5 ? v : v + " edited"),
    ]),
  );
  const view = (inv) => JSON.stringify([inv, Object.entries(inv.index)]);
  const sequential = await fsx.inventory(
    m.session(),
    "ZAPP",
    true,
    undefined,
    1,
  );
  a.equal(m.max, 1);
  a.deepEqual(Object.keys(sequential.index), Object.keys(app).sort());
  const base = { index: { ...sequential.index, "gone.js": "x" }, build: "a" };
  for (let round = 0; round < 5; round++) {
    m.max = 0;
    m.answered.length = 0;
    m.log.length = 0;
    const parallel = await fsx.inventory(
      m.session(),
      "ZAPP",
      true,
      undefined,
      LIMIT,
    );
    a.ok(m.max > 1 && m.max <= LIMIT);
    a.equal(view(parallel), view(sequential));
    a.equal(
      JSON.stringify(plan(local, "b", parallel.index, base)),
      JSON.stringify(plan(local, "b", sequential.index, base)),
    );
    a.equal(
      JSON.stringify(plan(local, "b", parallel.index)),
      JSON.stringify(plan(local, "b", sequential.index)),
    );
  }
  // The answers did arrive out of request order.
  a.notDeepEqual(
    m.answered,
    m.log.map((e) => e.path),
  );
});

test("an error in one read stops the inventory with the usual message and starts no further read (mock)", async (t) => {
  const app = tree(60);
  const bad = Object.keys(app).sort()[8];
  const m = await sap(t, app, {
    delay: (rel) => (rel === bad ? 1 : 60),
    status: (rel) => (rel === bad ? 500 : 0),
  });
  // Counted where the reads start: an arrival at the mock can lag behind.
  const s = m.session();
  let started = 0,
    atFailure = 0;
  const reader = {
    async read(...x) {
      started++;
      try {
        return await s.read(...x);
      } catch (e) {
        atFailure ||= started;
        throw e;
      }
    },
  };
  await a.rejects(fsx.inventory(reader, "ZAPP", true, undefined, LIMIT), {
    message: "Unexpected HTTP 500",
  });
  // Nothing started after the failure, and the reads on their way were
  // answered before the inventory rejected.
  a.equal(started, atFailure);
  a.equal(m.active, 0);
  a.equal(m.log.length, started);
  a.ok(fileReads(m).length < 20);
  await sleep(150);
  a.equal(m.log.length, started);

  // The same without parallel reads: same message.
  const one = await sap(t, app, { status: m.status });
  await a.rejects(fsx.inventory(one.session(), "ZAPP", true, undefined, 1), {
    message: "Unexpected HTTP 500",
  });

  // A session that expires answers several reads at once with 401: one
  // message, nothing is retried and no new sign-in is attempted.
  const expired = await sap(t, app, {
    delay: () => 20,
    status: (rel, n) => (n >= 20 ? 401 : 0),
  });
  await a.rejects(
    fsx.inventory(expired.session(), "ZAPP", true, undefined, LIMIT),
    {
      message: "Authentication failed or expired",
    },
  );
  a.equal(expired.active, 0);
  const count = expired.log.length;
  a.ok(count >= 21 && count <= 20 + LIMIT);
  a.ok(expired.log.every((e) => e.path.startsWith("ZAPP")));
  a.equal(new Set(expired.log.map((e) => e.path)).size, count);
  await sleep(60);
  a.equal(expired.log.length, count);
});

test("cancel during a parallel inventory: no read starts afterwards, none is left running (mock)", async (t) => {
  const m = await sap(t, tree(60), { delay: random });
  const s = m.session();
  for (const at of [0, 1, 4, 30, 67]) {
    m.log.length = 0;
    let started = 0;
    const reader = { read: (...x) => (started++, s.read(...x)) };
    await a.rejects(
      fsx.inventory(reader, "ZAPP", true, () => started >= at, LIMIT),
      Cancelled,
    );
    a.equal(started, at);
    a.equal(m.active, 0);
    a.equal(m.log.length, at);
    await sleep(30);
    a.equal(m.log.length, at);
  }
  a.ok(m.log.every((e) => e.method === "GET"));
});

test("import: parallel reads, progress counts 1 to N while files finish out of order (mock)", async (t) => {
  const app = tree(40);
  app["manifest.json"] = '{"sap.app":{"id":"demo.parallel"}}';
  const names = Object.keys(app).sort();
  // Every sixth file is slow, so later files finish before earlier ones.
  const m = await sap(t, app, {
    delay: (rel) => (names.indexOf(rel) % 6 === 0 ? 60 : 5),
  });
  const dir = fs.mkdtempSync(path.resolve("test/tmp-par-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const calls = [];
  const r = await importBsp(
    m.session(),
    "ZAPP",
    true,
    path.join(dir, "a"),
    (done, total) => calls.push([done, total]),
    LIMIT,
  );
  a.deepEqual(
    calls,
    names.map((_, i) => [i + 1, 40]),
  );
  a.equal(r.files, 40);
  a.deepEqual(Object.keys(r.index), names);
  a.equal(
    r.bytes,
    Object.values(app).reduce((n, x) => n + x.length, 0),
  );
  for (const [rel, text] of Object.entries(app))
    a.equal(
      fs.readFileSync(path.join(dir, "a", "webapp", ...rel.split("/")), "utf8"),
      text,
    );
  // Parallel and within the limit. How many overlap depends on the machine
  // (a slow CI runner once reached 5 of 6); reaching it is pinned above.
  a.ok(m.max > 1 && m.max <= LIMIT, String(m.max));
  a.equal(m.log[1].alone, true);
  a.deepEqual(fileReads(m).sort(), names);
  a.notDeepEqual(
    m.answered.filter((p) => m.files.has(p.slice(5))),
    names.map((n) => "ZAPP/" + n),
  );
  a.ok(m.log.every((e) => e.method === "GET"));

  // One read at a time gives the same result.
  m.max = 0;
  const one = await importBsp(
    m.session(),
    "ZAPP",
    true,
    path.join(dir, "b"),
    undefined,
    1,
  );
  a.equal(m.max, 1);
  a.equal(
    JSON.stringify([one.index, Object.keys(one.index), one.bytes, one.id]),
    JSON.stringify([r.index, Object.keys(r.index), r.bytes, r.id]),
  );

  // A failed read stops the import with the usual message.
  const bad = await sap(t, app, {
    delay: (rel) => (rel === names[8] ? 1 : 40),
    status: (rel) => (rel === names[8] ? 500 : 0),
  });
  await a.rejects(
    importBsp(
      bad.session(),
      "ZAPP",
      true,
      path.join(dir, "c"),
      undefined,
      LIMIT,
    ),
    {
      message: "Unexpected HTTP 500",
    },
  );
  a.equal(bad.active, 0);
  a.ok(fileReads(bad).length < 20);
});

test("deployment: reads run in parallel, every write is alone and is read back in full (mock)", async (t) => {
  const target = {
    system: "S",
    client: "100",
    user: "dev",
    pkg: "$TMP",
    request: "",
    bsp: "ZAPP",
  };
  const journal = () => ({
    completed: [],
    failed: [],
    uncertain: [],
    result: "Running",
  });
  const local = (o) =>
    new Map(Object.entries(o).map(([k, v]) => [k, Buffer.from(v)]));
  const m = await sap(t, {}, { delay: (rel, n, method) => 3 + random() });
  const repo = () =>
    new FilestoreRepository(
      m.session(),
      "ZAPP",
      { pkg: "$TMP" },
      "Test app",
      false,
      undefined,
      LIMIT,
    );
  /** Every write alone, each file write followed by the GET of that file. */
  const checkWrites = (p) => {
    a.equal(m.overlaps, 0);
    const writes = m.log.filter((e) => e.method !== "GET");
    a.ok(writes.every((e) => e.alone && e.token === TOKEN));
    const uploaded = [];
    m.log.forEach((e, i) => {
      if (!e.wrote || e.wrote.endsWith("(folder)")) return;
      uploaded.push(e.wrote);
      const back = m.log[i + 1];
      a.deepEqual(
        [back.method, back.path, back.alone, back.conditional],
        ["GET", "ZAPP/" + e.wrote, true, false],
      );
    });
    a.deepEqual(uploaded, p.upload);
    a.equal(uploaded.at(-1), preload);
    a.ok(m.log.every((e) => !e.conditional));
    return writes;
  };

  // New application: created, folders parent-first, files, preload last.
  const f1 = local(tree(24));
  const r1 = repo();
  const p1 = plan(f1, "b1", await r1.inventory(), undefined, true);
  const j1 = journal();
  const next = await deploy(r1, target, f1, p1, j1, async () => {});
  a.equal(j1.result, "Verified");
  const w1 = checkWrites(p1);
  a.equal(w1[1].path, " ");
  const made = w1.filter((e) => e.wrote?.endsWith("(folder)"));
  a.deepEqual(made.map((e) => e.wrote.slice(0, -9)).sort(), [
    "controller",
    "i18n",
    "lib",
    "lib/a",
    "lib/a/b",
    "view",
    "view/fragment",
  ]);
  for (const [i, e] of made.entries())
    a.ok(
      !e.wrote.includes("/") ||
        made
          .slice(0, i)
          .some(
            (x) =>
              x.wrote ===
              e.wrote.slice(0, e.wrote.lastIndexOf("/")) + " (folder)",
          ),
    );
  // The final verification read the new files several at a time.
  a.ok(m.max > 1 && m.max <= LIMIT);

  // Existing application: conditional updates and new files.
  m.log.length = 0;
  m.max = 0;
  const o2 = tree(27);
  for (const k of Object.keys(o2).slice(3, 9)) o2[k] += " changed";
  o2[preload] = "preload 2";
  const f2 = local(o2);
  const r2 = repo();
  const p2 = plan(f2, "b2", await r2.inventory(), next);
  a.ok(p2.upload.length > 6 && p2.upload.length < 14);
  const j2 = journal();
  await deploy(r2, target, f2, p2, j2, async () => {});
  a.equal(j2.result, "Verified");
  a.deepEqual(j2.completed, p2.upload);
  const w2 = checkWrites(p2);
  a.ok(w2.some((e) => e.method === "PUT"));
  a.ok(w2.some((e) => e.method === "POST"));
  a.ok(m.max > 1 && m.max <= LIMIT);
  for (const [rel, bytes] of f2) a.deepEqual(m.files.get(rel).bytes, bytes);
});

test("SA-15: once SAP refuses the password, the operation sends nothing more (mock)", async (t) => {
  const { SapSession } = require("../out/session");
  const { FilestoreRepository } = require("../out/sap");
  const { plan, deploy } = require("../out/core");
  const { preload } = require("../out/build");
  const { serve } = require("./fake-sap.cjs");
  const srv = await serve(t, undefined, { delay: 5 });
  const target = {
    system: "S",
    client: "100",
    user: "u",
    pkg: "$TMP",
    request: "",
    bsp: "ZAPP",
  };
  const files = new Map([[preload, Buffer.from("p")]]);
  for (let i = 0; i < 40; i++)
    files.set("f" + (i % 4) + "/m" + i + ".js", Buffer.from("x" + i));
  const writer = new FilestoreRepository(
    new SapSession(srv.profile, srv.password),
    "ZAPP",
    { pkg: "$TMP" },
    "Bench",
  );
  await writer.validate(target);
  await deploy(
    writer,
    target,
    files,
    plan(files, "b", {}, undefined, true),
    { completed: [], failed: [], uncertain: [], result: "Running" },
    async () => {},
  );
  // The password stops working after the first few reads of the next run.
  const read = srv.sap.read.bind(srv.sap);
  let answered = 0,
    refused = 0;
  srv.sap.read = async (u) => {
    if (++answered <= 5) return read(u);
    refused++;
    return { status: 401, headers: {}, body: Buffer.alloc(0) };
  };
  const session = new SapSession(srv.profile, srv.password);
  const reader = new FilestoreRepository(
    session,
    "ZAPP",
    { pkg: "$TMP" },
    "",
    true,
    undefined,
    6,
  );
  await a.rejects(reader.inventory(), /Authentication failed or expired/);
  const sent = srv.seen.length;
  a.ok(refused >= 1 && refused <= 6, "refused " + refused);
  // Every later request of this operation fails here, without being sent.
  await a.rejects(
    session.read("/sap/bc/adt/filestore/ui5-bsp/objects/ZAPP/content"),
    /Authentication failed or expired/,
  );
  await a.rejects(
    session.write(
      "PUT",
      "/sap/bc/adt/filestore/ui5-bsp/objects/ZAPP%2Fa.js/content",
      Buffer.from("x"),
      "1",
    ),
    /Authentication failed or expired/,
  );
  a.equal(srv.seen.length, sent);
});

test("fake SAP counts peak concurrency and bytes", async (t) => {
  const { serve } = require("./fake-sap.cjs");
  for (const limit of [1, LIMIT]) {
    const srv = await serve(t, undefined, { delay: 20 });
    const s = new SapSession(srv.profile, srv.password);
    await fsx.mapLimit(
      Array.from({ length: 12 }, (_, i) => i),
      limit,
      () => s.get("/sap/bc/adt/discovery"),
    );
    // The first request signs in alone; the others share the limit.
    a.equal(srv.stats.peak, limit);
    a.equal(srv.stats.inFlight, 0);
    a.equal(srv.stats.requests, 12);
    a.ok(srv.stats.bytesOut > 12 * 500);
  }
});

// Every way a read can fail: the same message at 1 and at 6 reads at once,
// nothing started after the failure, nothing left running (mock).
{
  const app = tree(60);
  const bad = Object.keys(app).sort()[8];
  const entry = (title, kind) =>
    `<entry><title>${title}</title><category term="${kind}"/></entry>`;
  const status = (code) => ({
    opts: { status: (rel) => (rel === bad ? code : 0) },
    message: "Unexpected HTTP " + code,
  });
  const listing = (text) => ({
    opts: { listing: (rel) => (rel === "view" ? text : undefined) },
    message: "Unexpected document",
  });
  for (const [kind, { opts, message, timeout }] of Object.entries({
    "a timeout": {
      opts: { delay: (rel) => (rel === bad ? 1300 : 0) },
      message: "Network timeout",
      timeout: 1000,
    },
    "HTTP 503": status(503),
    "HTTP 429": status(429),
    "HTTP 403": { ...status(403), message: "Missing authorization" },
    "a password refused in the middle": {
      opts: { status: (rel, n) => (n >= 20 ? 401 : 0) },
      message: "Authentication failed or expired",
    },
    "a listing that is no feed": listing("<html><body>Hello</body></html>"),
    "a listing cut off in an entry": listing(
      "<feed>" + entry("ZAPP/view/a.js", "file") + "<entry><title>ZAPP/vi",
    ),
    "a child outside its folder": listing(
      "<feed>" + entry("ZAPP/other/a.js", "file") + "</feed>",
    ),
  }))
    test(`reads: ${kind} ends an inventory the same way at 1 and at 6 reads at once (mock)`, async (t) => {
      const shown = [];
      for (const limit of [1, LIMIT]) {
        const m = await sap(t, app, { delay: () => 5, ...opts });
        const s = m.session(timeout);
        let started = 0,
          atFailure = 0,
          running = 0;
        const reader = {
          async read(...x) {
            started++;
            running++;
            try {
              return await s.read(...x);
            } catch (e) {
              atFailure ||= started;
              throw e;
            } finally {
              running--;
            }
          },
        };
        const e = await fsx
          .inventory(reader, "ZAPP", true, undefined, limit)
          .then(
            () => undefined,
            (x) => x,
          );
        shown.push(messageOf(e));
        a.equal(running, 0, "every read on its way was awaited");
        if (atFailure) a.equal(started, atFailure, "none started afterwards");
        const sent = started;
        await sleep(40);
        a.equal(started, sent);
      }
      a.deepEqual(shown, [message, message]);
    });
}
