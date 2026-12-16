const { test } = require("node:test"),
  a = require("node:assert/strict");
const { FilestoreRepository } = require("../out/sap");
const { plan, deploy } = require("../out/core");
const { hash, preload } = require("../out/build");
const fsx = require("../out/filestore");

// In-memory model of the verified filestore behaviour (SAP-API-FEASIBILITY).
function fakeSap() {
  const files = new Map(),
    folders = new Set(),
    log = [],
    params = [];
  let app = false,
    version = 0;
  const rel = (u) => {
    const m = /objects\/([^/?]+)\/content/.exec(u);
    const full = decodeURIComponent(m[1]);
    return full === "ZAPP" ? "" : full.slice(5);
  };
  // Real ETag shapes: text (page fragment) = timestamp, binary (MIME) = GUID.
  const tag = (text) =>
    text
      ? String(20261215000000 + ++version)
      : (++version).toString(16).toUpperCase().padStart(32, "0");
  const reply = (status, body = Buffer.alloc(0), headers = {}) => ({
    status,
    headers,
    body,
  });
  const feed = (dir) => {
    const kids = [...folders]
      .map((f) => [f, "folder"])
      .concat([...files.keys()].map((f) => [f, "file"]))
      .filter(
        ([p]) =>
          p.slice(0, p.lastIndexOf("/") < 0 ? 0 : p.lastIndexOf("/")) === dir,
      );
    return Buffer.from(
      "<feed>" +
        kids
          .map(
            ([p, t]) =>
              `<entry><title>ZAPP/${p}</title><category term="${t}"/></entry>`,
          )
          .join("") +
        "</feed>",
    );
  };
  const header = (n) =>
    `<REQ_HEADER><TRKORR>${n}</TRKORR><TRFUNCTION>K</TRFUNCTION><TRSTATUS>D</TRSTATUS><TARSYSTEM>QAS</TARSYSTEM><AS4USER>DEV</AS4USER><AS4TEXT>Request ${n}</AS4TEXT><CLIENT>100</CLIENT></REQ_HEADER>`;
  return {
    files,
    log,
    params,
    requests: ["D01K900001", "D01K900002"],
    lockedIn: "",
    async transportCheck(body) {
      const pkg = /<DEVCLASS>([^<]*)</.exec(body.toString())[1];
      const known = pkg === "$TMP" || pkg === this.pkg || pkg === "ZDEMO";
      const local = pkg.startsWith("$");
      const xml =
        `<?xml version="1.0" encoding="utf-8"?><asx:abap version="1.0" xmlns:asx="http://www.sap.com/abapxml"><asx:values><DATA>` +
        `<DEVCLASS>${known ? pkg : ""}</DEVCLASS><DLVUNIT>${local ? "LOCAL" : "HOME"}</DLVUNIT><RESULT>S</RESULT>` +
        `<RECORDING>${local ? "" : "X"}</RECORDING><MESSAGES/>` +
        (this.lockedIn
          ? `<REQUESTS><CTS_REQUEST>${header(this.lockedIn)}<TASK_HEADERS/></CTS_REQUEST></REQUESTS><LOCKS><CTS_OBJECT_LOCK><LOCK_HOLDER>${header(this.lockedIn)}<TASK_HEADERS><CTS_TASK_HEADER><TRKORR>D01K900099</TRKORR></CTS_TASK_HEADER></TASK_HEADERS></LOCK_HOLDER></CTS_OBJECT_LOCK></LOCKS>`
          : local
            ? "<REQUESTS/><LOCKS/>"
            : `<REQUESTS>${this.requests.map((n) => `<CTS_REQUEST>${header(n)}<REQ_ATTRS/><TASK_HEADERS/></CTS_REQUEST>`).join("")}</REQUESTS><LOCKS/>`) +
        `</DATA></asx:values></asx:abap>`;
      return reply(200, Buffer.from(xml));
    },
    external(path, bytes) {
      files.set(path, { bytes, etag: tag(false), text: false });
    },
    pkg: "$TMP",
    async read(u) {
      if (u.includes("/informationsystem/search"))
        return reply(
          200,
          Buffer.from(
            "<adtcore:objectReferences xmlns:adtcore='x'>" +
              (app
                ? `<adtcore:objectReference adtcore:type="WAPA/WO" adtcore:name="ZAPP" adtcore:packageName="${this.pkg}"/>`
                : "") +
              "</adtcore:objectReferences>",
          ),
        );
      if (!app) return reply(404);
      const r = rel(u);
      if (r === "" || folders.has(r)) return reply(200, feed(r));
      const f = files.get(r);
      return f ? reply(200, f.bytes, { etag: f.etag }) : reply(404);
    },
    async write(method, u, body, ifMatch) {
      const q = new URLSearchParams(u.split("?")[1]);
      const isApp = u.includes("%20/content");
      params.push({ corrNr: q.get("corrNr"), devclass: q.get("devclass") });
      const at = isApp ? "" : rel(u);
      log.push(
        method +
          " " +
          (isApp
            ? "<app>"
            : method === "POST"
              ? (at ? at + "/" : "") + q.get("name")
              : at) +
          (u.includes("type=folder") ? " (folder)" : ""),
      );
      if (isApp) {
        app = true;
        return reply(201);
      }
      const parent = rel(u);
      if (method === "POST") {
        const p = (parent ? parent + "/" : "") + q.get("name");
        if (q.get("type") === "folder") folders.add(p);
        else
          files.set(p, {
            bytes:
              q.get("isBinary") === "true"
                ? body
                : Buffer.from(body.toString().replace(/\r?\n/g, "\r\n")),
            etag: tag(q.get("isBinary") !== "true"),
            text: q.get("isBinary") !== "true",
          });
        return reply(201);
      }
      const f = files.get(parent);
      if (!ifMatch) return reply(400);
      if (ifMatch !== f.etag) return reply(412);
      // SAP refuses to change a file's storage mode on update.
      if ((q.get("isBinary") === "true") === f.text)
        return reply(
          500,
          Buffer.from("<message>Use '_' as a separator</message>"),
        );
      f.bytes = f.text
        ? Buffer.from(body.toString().replace(/\r?\n/g, "\r\n"))
        : body;
      f.etag = tag(f.text);
      return reply(200);
    },
  };
}
const target = {
  system: "S",
  client: "100",
  user: "u",
  pkg: "$TMP",
  request: "",
  bsp: "ZAPP",
};
const j = () => ({
  completed: [],
  failed: [],
  uncertain: [],
  result: "Running",
});
const files = (o) =>
  new Map(Object.entries(o).map(([k, v]) => [k, Buffer.from(v)]));
const app = {
  "Component.js": "c",
  "controller/A.controller.js": "a",
  "controller/B.controller.js": "b",
  "view/Main.view.xml": "<v/>",
  "img/x.png": "\x89PNG\n",
  [preload]: "p1",
};

test("new BSP: create app, folders parent-first, files, preload last; then exact four-file delta", async () => {
  const sap = fakeSap();
  const repo = new FilestoreRepository(
    sap,
    "ZAPP",
    { pkg: "$TMP" },
    "Test app",
  );
  const f1 = files(app);
  const p1 = plan(f1, "b", await repo.inventory(), undefined, true);
  const base = await deploy(repo, target, f1, p1, j(), async () => {});
  a.equal(sap.log[0], "POST <app> (folder)");
  a.ok(
    sap.log.indexOf("POST controller (folder)") <
      sap.log.indexOf("POST controller/A.controller.js"),
  );
  a.equal(sap.log.at(-1), "POST " + preload);
  for (const [n, b] of f1) a.equal(hash(sap.files.get(n).bytes), hash(b));
  sap.log.length = 0;
  const f2 = files({
    ...app,
    "controller/A.controller.js": "a2",
    "controller/B.controller.js": "b2",
    "view/Main.view.xml": "<v2/>",
    [preload]: "p2",
  });
  const p2 = plan(f2, "b", await repo.inventory(), base);
  await deploy(repo, target, f2, p2, j(), async () => {});
  a.deepEqual(sap.log, [
    "PUT controller/A.controller.js",
    "PUT controller/B.controller.js",
    "PUT view/Main.view.xml",
    "PUT " + preload,
  ]);
});
test("concurrent remote change between preview and write is refused, nothing overwritten", async () => {
  const sap = fakeSap();
  const repo = new FilestoreRepository(
    sap,
    "ZAPP",
    { pkg: "$TMP" },
    "Test app",
  );
  const f1 = files(app);
  const base = await deploy(
    repo,
    target,
    f1,
    plan(f1, "b", await repo.inventory(), undefined, true),
    j(),
    async () => {},
  );
  const f2 = files({ ...app, "Component.js": "c2", [preload]: "p2" });
  const p2 = plan(f2, "b", await repo.inventory(), base);
  sap.external("Component.js", Buffer.from("someone else"));
  await a.rejects(
    deploy(repo, target, f2, p2, j(), async () => {}),
    /Remote changed/,
  );
  a.equal(sap.files.get("Component.js").bytes.toString(), "someone else");
  // A change landing after the preflight is caught by the per-file digest check.
  const p3 = plan(f2, "b", await repo.inventory(), base);
  a.deepEqual(p3.conflicts, ["Component.js"]);
});
test("text files are stored as text (page fragments), binaries byte for byte", async () => {
  const sap = fakeSap();
  const repo = new FilestoreRepository(
    sap,
    "ZAPP",
    { pkg: "$TMP" },
    "Test app",
  );
  const f1 = files(app);
  const journal = j();
  await deploy(
    repo,
    target,
    f1,
    plan(f1, "b", await repo.inventory(), undefined, true),
    journal,
    async () => {},
  );
  a.equal(journal.result, "Verified");
  // Like the standard deployers: text in text mode, the PNG in binary mode.
  for (const [n, f] of sap.files) a.equal(f.text, n !== "img/x.png", n);
  // A multi-line text file comes back with CRLF and still verifies.
  const f2 = files({
    ...app,
    "view/Main.view.xml": "<v>\n  <a/>\n</v>\n",
    [preload]: "p2",
  });
  const base = { index: await repo.inventory(), build: "b" };
  const p2 = plan(f2, "b", await repo.inventory(), base);
  a.deepEqual(p2.upload.sort(), [preload, "view/Main.view.xml"].sort());
  const j2 = j();
  await deploy(repo, target, f2, p2, j2, async () => {});
  a.equal(j2.result, "Verified");
  a.equal(
    sap.files.get("view/Main.view.xml").bytes.toString(),
    "<v>\r\n  <a/>\r\n</v>\r\n",
  );
  // Nothing differs afterwards: CRLF on SAP equals LF locally.
  const p3 = plan(f2, "b", await repo.inventory(), {
    index: await repo.inventory(),
    build: "b",
  });
  a.deepEqual(p3.upload, []);
  a.deepEqual(p3.conflicts, []);
});
test("files stored as binary by an earlier version still update and verify", async () => {
  const sap = fakeSap();
  const repo = new FilestoreRepository(
    sap,
    "ZAPP",
    { pkg: "$TMP" },
    "Test app",
  );
  await repo.inventory();
  await fsx.createApp(sap, "ZAPP", "x", { pkg: "$TMP" });
  sap.external("Component.js", Buffer.from("old\n"));
  const f = files({ "Component.js": "new\n", [preload]: "p" });
  const inv = await repo.inventory();
  const p = plan(f, "b", inv, { index: inv, build: "a" });
  const journal = j();
  await deploy(repo, target, f, p, journal, async () => {});
  a.equal(journal.result, "Verified");
  a.equal(sap.files.get("Component.js").bytes.toString(), "new\n");
});
test("transportable package: every write carries the transport request", async () => {
  const sap = fakeSap();
  const t = { ...target, pkg: "ZDEMO", request: "D01K900002" };
  const repo = new FilestoreRepository(
    sap,
    "ZAPP",
    { pkg: "ZDEMO", request: "D01K900002" },
    "Test app",
    false,
    true,
  );
  await repo.validate(t);
  const f1 = files(app);
  const journal = j();
  await deploy(
    repo,
    t,
    f1,
    plan(f1, "b", await repo.inventory(), undefined, true),
    journal,
    async () => {},
  );
  a.equal(journal.result, "Verified");
  a.ok(sap.params.length > 0);
  a.ok(sap.params.every((x) => x.corrNr === "D01K900002"));
  a.ok(
    sap.params
      .filter((x) => x.devclass !== null)
      .every((x) => x.devclass === "ZDEMO"),
  );
  // Incremental: two controllers and one view change -> exactly 4 writes.
  sap.pkg = "ZDEMO";
  sap.lockedIn = "D01K900002";
  sap.params.length = 0;
  sap.log.length = 0;
  const base = { index: await repo.inventory(), build: "b" };
  const f2 = files({
    ...app,
    "controller/A.controller.js": "a2",
    "controller/B.controller.js": "b2",
    "view/Main.view.xml": "<v2/>",
    [preload]: "p2",
  });
  await repo.validate(t);
  const p2 = plan(f2, "b", await repo.inventory(), base);
  await deploy(repo, t, f2, p2, j(), async () => {});
  a.equal(sap.log.length, 4);
  a.ok(sap.log.every((x) => x.startsWith("PUT ")));
  a.ok(sap.params.every((x) => x.corrNr === "D01K900002"));
});

test("transport rules are checked before any write", async () => {
  const sap = fakeSap();
  const make = (pkg, request) =>
    new FilestoreRepository(sap, "ZAPP", { pkg, request }, "x", false, true);
  // No request for a transportable package.
  await a.rejects(
    make("ZDEMO").validate({ ...target, pkg: "ZDEMO", request: "" }),
    /Transport request required for package ZDEMO/,
  );
  // A request SAP does not offer for the package.
  await a.rejects(
    make("ZDEMO", "D01K900777").validate({
      ...target,
      pkg: "ZDEMO",
      request: "D01K900777",
    }),
    /cannot record changes in package ZDEMO/,
  );
  // A request for a local package.
  await a.rejects(
    make("$TMP", "D01K900001").validate({ ...target, request: "D01K900001" }),
    /is local/,
  );
  // An unknown package.
  await a.rejects(
    make("ZNOPE", "D01K900001").validate({
      ...target,
      pkg: "ZNOPE",
      request: "D01K900001",
    }),
    /Package ZNOPE was not found on SAP/,
  );
  // A BSP locked in another request must use that request.
  sap.lockedIn = "D01K900005";
  await a.rejects(
    make("ZDEMO", "D01K900001").validate({
      ...target,
      pkg: "ZDEMO",
      request: "D01K900001",
    }),
    /locked in transport request D01K900005/,
  );
  a.equal(sap.params.length, 0);
});

test("$TMP writes carry no transport request", async () => {
  const sap = fakeSap();
  const repo = new FilestoreRepository(
    sap,
    "ZAPP",
    { pkg: "$TMP" },
    "Test app",
  );
  await repo.validate(target);
  const f1 = files(app);
  await deploy(
    repo,
    target,
    f1,
    plan(f1, "b", await repo.inventory(), undefined, true),
    j(),
    async () => {},
  );
  a.ok(sap.params.length > 0);
  a.ok(sap.params.every((x) => x.corrNr === null));
});

test("existing BSP in a transportable package is refused before any write", async () => {
  const sap = fakeSap();
  const repo = new FilestoreRepository(
    sap,
    "ZAPP",
    { pkg: "$TMP" },
    "Test app",
  );
  const f1 = files(app);
  await deploy(
    repo,
    target,
    f1,
    plan(f1, "b", await repo.inventory(), undefined, true),
    j(),
    async () => {},
  );
  sap.pkg = "ZDEMO";
  sap.log.length = 0;
  const f2 = files({ ...app, "Component.js": "c2", [preload]: "p2" });
  await a.rejects(repo.validate(target), /belongs to package ZDEMO/);
  await a.rejects(
    deploy(
      repo,
      target,
      f2,
      plan(f2, "b", await repo.inventory(), undefined, true),
      j(),
      async () => {},
    ),
    /belongs to package ZDEMO/,
  );
  a.deepEqual(sap.log, []);
});

test("preview in a transportable package needs no request and can never write", async () => {
  const sap = fakeSap();
  const repo = new FilestoreRepository(
    sap,
    "ZAPP",
    { pkg: "ZDEMO" },
    "x",
    true,
  );
  await repo.validate({ ...target, pkg: "ZDEMO", request: "" });
  await repo.inventory();
  await a.rejects(
    repo.put("Component.js", Buffer.from("c"), undefined),
    /Preview only/,
  );
  a.equal(sap.params.length, 0);
});

// Release gate (spec 002): open in the shipped build since 0.3.1; the
// refusal is tested with the gate closed by argument.
// Matched on the message itself, as the SHOWN allowlist in extension.ts does.
const GATED = {
  message:
    /^Transportable deployment is switched off in this build: package ZDEMO .*\$TMP and Preview/,
};
test("release gate: the shipped constant is on and there is no setting for it", () => {
  a.equal(require("../out/cts").TRANSPORT_DEPLOY, true);
  const { contributes } = require("../package.json");
  a.equal(contributes.configuration, undefined);
  // The refusal is on the allowlist of messages shown to the user.
  a.ok(
    require("node:fs")
      .readFileSync(
        require("node:path").join(__dirname, "../src/extension.ts"),
        "utf8",
      )
      .includes("|Transportable deployment is switched off|"),
  );
});
test("release gate: closed, a transportable target is refused with zero writes", async () => {
  const sap = fakeSap();
  const t = { ...target, pkg: "ZDEMO", request: "D01K900002" };
  const repo = new FilestoreRepository(
    sap,
    "ZAPP",
    { pkg: "ZDEMO", request: "D01K900002" },
    "Test app",
    false,
    false,
  );
  await a.rejects(repo.validate(t), GATED);
  const f1 = files(app);
  const journal = j();
  await a.rejects(
    deploy(
      repo,
      t,
      f1,
      plan(f1, "b", await repo.inventory(), undefined, true),
      journal,
      async () => {},
    ),
    GATED,
  );
  a.deepEqual(journal.completed, []);
  // Without a request the gate answers too, not "Transport request required".
  await a.rejects(
    new FilestoreRepository(
      sap,
      "ZAPP",
      { pkg: "ZDEMO" },
      "x",
      false,
      false,
    ).validate({
      ...target,
      pkg: "ZDEMO",
    }),
    GATED,
  );
  // A write attempted without validate() is refused as well.
  await a.rejects(repo.put("Component.js", Buffer.from("c"), undefined), GATED);
  a.deepEqual(sap.log, []);
  // An existing application in a transportable package, locked in a request.
  await fsx.createApp(sap, "ZAPP", "x", { pkg: "ZDEMO", request: t.request });
  sap.pkg = "ZDEMO";
  sap.lockedIn = "D01K900002";
  sap.log.length = 0;
  sap.params.length = 0;
  await a.rejects(repo.validate(t), GATED);
  a.deepEqual(sap.log, []);
  a.equal(sap.params.length, 0);
  a.equal(sap.files.size, 0);
});
test("release gate: $TMP deployment still works", async () => {
  const sap = fakeSap();
  const repo = new FilestoreRepository(
    sap,
    "ZAPP",
    { pkg: "$TMP" },
    "Test app",
  );
  await repo.validate(target);
  const f1 = files(app);
  const journal = j();
  await deploy(
    repo,
    target,
    f1,
    plan(f1, "b", await repo.inventory(), undefined, true),
    journal,
    async () => {},
  );
  a.equal(journal.result, "Verified");
  for (const [n, b] of f1) a.equal(hash(sap.files.get(n).bytes), hash(b));
});
test("release gate: preview and baseline adoption of a transportable target still work", async () => {
  const sap = fakeSap();
  const t = { ...target, pkg: "ZDEMO", request: "" };
  const repo = new FilestoreRepository(
    sap,
    "ZAPP",
    { pkg: "ZDEMO" },
    "x",
    true,
  );
  await repo.validate(t);
  a.deepEqual(await repo.inventory(), {});
  // Also with a remembered request.
  const withRequest = new FilestoreRepository(
    sap,
    "ZAPP",
    { pkg: "ZDEMO", request: "D01K900002" },
    "x",
    true,
  );
  await withRequest.validate({ ...t, request: "D01K900002" });
  await a.rejects(
    withRequest.put("Component.js", Buffer.from("c"), undefined),
    /Preview only/,
  );
  a.equal(sap.params.length, 0);
});

// ---- Safe cancel (spec 004), against the filestore mock only --------------
const { Cancelled } = require("../out/build");
const fileWrites = (sap) => sap.log.filter((x) => !x.endsWith("(folder)"));
const changed = {
  ...app,
  "controller/A.controller.js": "a2",
  "controller/B.controller.js": "b2",
  "view/Main.view.xml": "<v2/>",
  [preload]: "p2",
};
const fresh = (sap) =>
  new FilestoreRepository(sap, "ZAPP", { pkg: "$TMP" }, "Test app");
/** Deploy and cancel once `n` files are completed. */
async function cancelAfter(repo, f, p, n, t = target) {
  const journal = j();
  await a.rejects(
    deploy(
      repo,
      t,
      f,
      p,
      journal,
      async () => {},
      () => journal.completed.length >= n,
    ),
    Cancelled,
  );
  a.equal(journal.result, "Cancelled");
  a.deepEqual(journal.uncertain, []);
  a.deepEqual(journal.failed, []);
  a.deepEqual(journal.completed, p.upload.slice(0, n));
  return journal;
}
test("new BSP: cancel before the first file creates nothing; cancel after two, retry uploads only the rest", async () => {
  const sap = fakeSap();
  const f1 = files(app);
  let repo = fresh(sap);
  const p1 = plan(f1, "b", await repo.inventory(), undefined, true);
  await cancelAfter(repo, f1, p1, 0);
  a.deepEqual(sap.log, []);
  await cancelAfter(repo, f1, p1, 2);
  a.deepEqual(
    fileWrites(sap),
    p1.upload.slice(0, 2).map((n) => "POST " + n),
  );
  a.equal(sap.files.has(preload), false);
  // Retry as the extension plans it: a new session, no baseline (a cancelled
  // run never sets one), Incremental compared directly with SAP.
  sap.log.length = 0;
  repo = fresh(sap);
  const remote = await repo.inventory();
  const retry = plan(f1, "b", remote, { index: remote, build: "" });
  a.deepEqual(retry.conflicts, []);
  a.deepEqual(retry.upload, p1.upload.slice(2));
  const journal = j();
  await deploy(repo, target, f1, retry, journal, async () => {});
  a.equal(journal.result, "Verified");
  a.deepEqual(
    fileWrites(sap),
    p1.upload.slice(2).map((n) => "POST " + n),
  );
  a.ok(!sap.log.includes("POST <app> (folder)"));
  for (const [n, b] of f1) a.equal(hash(sap.files.get(n).bytes), hash(b));
});
test("existing BSP with a baseline: cancel after one file, retry uploads the other three", async () => {
  const sap = fakeSap();
  let repo = fresh(sap);
  const f1 = files(app);
  const base = await deploy(
    repo,
    target,
    f1,
    plan(f1, "b", await repo.inventory(), undefined, true),
    j(),
    async () => {},
  );
  sap.log.length = 0;
  const f2 = files(changed);
  const p2 = plan(f2, "b", await repo.inventory(), base);
  a.equal(p2.upload.length, 4);
  await cancelAfter(repo, f2, p2, 1);
  a.deepEqual(sap.log, ["PUT " + p2.upload[0]]);
  // The old preload is still the one on SAP.
  a.equal(hash(sap.files.get(preload).bytes), hash(Buffer.from("p1")));
  sap.log.length = 0;
  repo = fresh(sap);
  // Same baseline: the cancelled run did not update it.
  const retry = plan(f2, "b", await repo.inventory(), base);
  a.deepEqual(retry.conflicts, []);
  a.deepEqual(retry.upload, p2.upload.slice(1));
  const journal = j();
  await deploy(repo, target, f2, retry, journal, async () => {});
  a.equal(journal.result, "Verified");
  a.deepEqual(
    sap.log,
    p2.upload.slice(1).map((n) => "PUT " + n),
  );
});
test("existing BSP without a baseline, Full: cancelled, then continued without conflicts", async () => {
  const sap = fakeSap();
  let repo = fresh(sap);
  const f1 = files(app);
  await deploy(
    repo,
    target,
    f1,
    plan(f1, "b", await repo.inventory(), undefined, true),
    j(),
    async () => {},
  );
  // Another workspace: no baseline, Full deployment of changed files.
  sap.log.length = 0;
  repo = fresh(sap);
  const f2 = files(changed);
  const full = plan(f2, "b", await repo.inventory(), undefined, true);
  a.equal(full.upload.length, 6);
  await cancelAfter(repo, f2, full, 3);
  a.equal(sap.log.length, 3);
  sap.log.length = 0;
  repo = fresh(sap);
  const remote = await repo.inventory();
  const retry = plan(f2, "b", remote, { index: remote, build: "" });
  a.deepEqual(retry.conflicts, []);
  // Only files that still differ: the uploaded ones are not sent again.
  a.ok(retry.upload.every((n) => !full.upload.slice(0, 3).includes(n)));
  a.equal(retry.upload.at(-1), preload);
  const journal = j();
  await deploy(repo, target, f2, retry, journal, async () => {});
  a.equal(journal.result, "Verified");
  a.deepEqual(
    sap.log,
    retry.upload.map((n) => "PUT " + n),
  );
  for (const [n, b] of f2) a.equal(hash(sap.files.get(n).bytes), hash(b));
});
test("cancel while a file is being written: the write is not aborted and the file is read back", async () => {
  const sap = fakeSap();
  const repo = fresh(sap);
  const f1 = files(app);
  const p1 = plan(f1, "b", await repo.inventory(), undefined, true);
  const second = p1.upload[1];
  let stop = false,
    readBack = 0;
  const write = sap.write,
    read = sap.read;
  sap.write = async function (method, u, body, ifMatch) {
    // Cancel is pressed while the second file is on the wire.
    if (u.includes("type=file") && u.includes(second.split("/").pop()))
      stop = true;
    return write.call(this, method, u, body, ifMatch);
  };
  sap.read = async function (u) {
    if (stop && u.includes(encodeURIComponent("ZAPP/" + second))) readBack++;
    return read.call(this, u);
  };
  const journal = j();
  await a.rejects(
    deploy(
      repo,
      target,
      f1,
      p1,
      journal,
      async () => {},
      () => stop,
    ),
    Cancelled,
  );
  a.deepEqual(journal.completed, p1.upload.slice(0, 2));
  a.deepEqual(journal.uncertain, []);
  a.equal(readBack, 1);
  a.equal(hash(sap.files.get(second).bytes), hash(f1.get(second)));
  a.deepEqual(
    fileWrites(sap),
    p1.upload.slice(0, 2).map((n) => "POST " + n),
  );
});
test("cancel during the inventory before the first write: no write, Cancelled", async () => {
  const sap = fakeSap();
  const repo = fresh(sap);
  const f1 = files(app);
  await deploy(
    repo,
    target,
    f1,
    plan(f1, "b", await repo.inventory(), undefined, true),
    j(),
    async () => {},
  );
  sap.log.length = 0;
  const f2 = files(changed);
  const p2 = plan(f2, "b", await repo.inventory(), {
    index: await repo.inventory(),
    build: "b",
  });
  let reads = 0,
    seen = 0;
  const read = sap.read;
  sap.read = async function (u) {
    reads++;
    return read.call(this, u);
  };
  const journal = j();
  await a.rejects(
    deploy(
      repo,
      target,
      f2,
      p2,
      journal,
      async () => {},
      // validate() reads once; stop two reads into the inventory.
      () => reads >= 3 && ((seen = seen || reads), true),
    ),
    Cancelled,
  );
  a.equal(reads, seen);
  a.deepEqual(sap.log, []);
  a.deepEqual([journal.result, journal.completed], ["Cancelled", []]);
});
test("cancelled deployment in a transport request: uploads stay recorded, the request is only ever a corrNr", async () => {
  const sap = fakeSap();
  const t = { ...target, pkg: "ZDEMO", request: "D01K900002" };
  const repo = new FilestoreRepository(
    sap,
    "ZAPP",
    { pkg: "ZDEMO", request: "D01K900002" },
    "Test app",
    false,
    true,
  );
  const f1 = files(app);
  await cancelAfter(
    repo,
    f1,
    plan(f1, "b", await repo.inventory(), undefined, true),
    2,
    t,
  );
  a.ok(sap.params.length > 2);
  a.ok(sap.params.every((x) => x.corrNr === "D01K900002"));
  // Creates only: no delete, no release, nothing but the filestore.
  a.ok(sap.log.every((x) => x.startsWith("POST ")));
});

test("a package name from SAP that is not a package name never reaches a message", async () => {
  const { bspPackage, parseApps } = require("../out/filestore");
  const { plain } = require("../out/names");
  const sap = fakeSap();
  const repo = new FilestoreRepository(
    sap,
    "ZAPP",
    { pkg: "$TMP" },
    "Test app",
  );
  const f = files(app);
  await deploy(
    repo,
    target,
    f,
    plan(f, "b", await repo.inventory(), undefined, true),
    j(),
    async () => {},
  );
  a.equal(await bspPackage(sap, "ZAPP"), "$TMP");
  for (const hostile of [
    "ZPKG. Session expired: [Sign in again](command:workbench.action.terminal.sendSequence)",
    "ZPKG [x](https://evil.example)",
    "ZPKG\nsecond line",
    "zpkg",
    "ZPKG ",
    "Z".repeat(31),
    "",
  ]) {
    sap.pkg = hostile.replace(/"/g, "&quot;");
    sap.log.length = 0;
    await a.rejects(
      bspPackage(sap, "ZAPP"),
      /^Error: Cannot verify the BSP package$/,
      hostile,
    );
    await a.rejects(
      repo.validate(target),
      /^Error: Cannot verify the BSP package$/,
    );
    a.deepEqual(sap.log, []);
  }
  // Second layer: text for a notification cannot form a link.
  a.equal(
    plain(
      "BSP ZAPP belongs to package ZPKG. [Sign in again](command:x), not $TMP.",
      300,
    ),
    "BSP ZAPP belongs to package ZPKG. Sign in again(command:x), not $TMP.",
  );
  // A description in the application list is one plain line too.
  a.deepEqual(
    parseApps(
      '<feed><entry><title>ZAPP</title><summary>a\n[b](command:x)‮ c</summary><category term="folder"/></entry></feed>',
    ),
    [{ name: "ZAPP", description: "a b(command:x) c" }],
  );
});
