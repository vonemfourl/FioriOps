const { test } = require("node:test"),
  a = require("node:assert/strict"),
  https = require("node:https"),
  fs = require("node:fs"),
  os = require("node:os"),
  path = require("node:path");
const { offersAppIndex, recalculateAppIndex } = require("../out/appindex");
const { SapSession } = require("../out/session");
const { loadConfig } = require("../out/config");

const feed = (href, rel = "appindex") =>
  `<atom:feed><atom:link rel="${rel}" href="${href}"/></atom:feed>`;
const BASE = "/sap/bc/adt/filestore/ui5-bsp/appindex/";

test("the index link counts only for the application's own entry", () => {
  a.ok(offersAppIndex(feed("../appindex/ZTRAVEL"), "ZTRAVEL"));
  a.ok(offersAppIndex(feed(BASE + "ZTRAVEL"), "ZTRAVEL"));
  a.ok(offersAppIndex(feed("../../appindex/ZTRAVEL"), "ZTRAVEL"));
  a.ok(offersAppIndex(feed("appindex/ZTRAVEL?sap-client=100"), "ZTRAVEL"));
  for (const name of ["%2fACME%2fTRAVEL", "%2FACME%2FTRAVEL", "/ACME/TRAVEL"])
    a.ok(offersAppIndex(feed("../appindex/" + name), "/ACME/TRAVEL"), name);
  for (const href of [
    "",
    "../appindex/",
    "../appindex/ZOTHER",
    "../appindex/ZTRAVEL/more",
    "../appindex/%E0%A4%A",
    "../objects/ZTRAVEL",
    "//evil.example.com/appindex/ZTRAVEL",
    "https://evil.example.com" + BASE + "ZTRAVEL",
    "../otherappindex/ZTRAVEL",
    "../appindex/ZOTHER?x=/appindex/ZTRAVEL",
  ])
    a.ok(!offersAppIndex(feed(href), "ZTRAVEL"), href);
  a.ok(!offersAppIndex(feed("../appindex/ZTRAVEL", "self"), "ZTRAVEL"));
});

const fake = (status, xml = feed("../appindex/ZTRAVEL")) => {
  const calls = [];
  const reply = (s, body = "") => ({
    status: s,
    headers: {},
    body: Buffer.from(body),
  });
  return {
    calls,
    async read() {
      return xml === undefined ? reply(404) : reply(200, xml);
    },
    async recalculateAppIndex(bsp) {
      calls.push(bsp);
      if (status instanceof Error) throw status;
      return reply(status);
    },
  };
};

test("recalculation is asked for once, for the deployed application", async () => {
  const s = fake(200);
  const r = await recalculateAppIndex(s, "ZTRAVEL");
  a.equal(r.state, "recalculated");
  a.deepEqual(s.calls, ["ZTRAVEL"]);
});

test("nothing is requested when SAP does not offer it", async () => {
  for (const xml of ["<feed/>", feed("../appindex/ZOTHER")]) {
    const s = fake(200, xml);
    a.equal((await recalculateAppIndex(s, "ZTRAVEL")).state, "not offered");
    a.deepEqual(s.calls, []);
  }
});

test("a refusal or a failure is one warning and never an error", async () => {
  for (const status of [403, 404, 501]) {
    const r = await recalculateAppIndex(fake(status), "ZTRAVEL");
    a.deepEqual(r, {
      state: "warning",
      text: "Deployed & verified, but UI5 Application Index recalculation was not permitted; run report /UI5/APP_INDEX_CALCULATE if Launchpad metadata is cached",
    });
  }
  for (const failure of [500, Error("Network timeout")]) {
    const s = fake(failure);
    const r = await recalculateAppIndex(s, "ZTRAVEL");
    a.equal(r.state, "warning");
    a.match(r.text, /^Deployed & verified, but .*APP_INDEX_CALCULATE/);
    a.equal(s.calls.length, 1);
  }
  a.equal((await recalculateAppIndex(fake(200), "no name")).state, "warning");
});

test("the request: a POST with the CSRF token to the application's own index only (loopback mock)", async (t) => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "fdm-")),
    ca = path.join(d, "cert"),
    key = path.join(d, "key");
  t.after(() => fs.rmSync(d, { recursive: true, force: true }));
  require("node:child_process").execFileSync(
    "openssl",
    [
      ..."req -x509 -newkey rsa:2048 -nodes -days 1 -subj /CN=localhost -addext subjectAltName=IP:127.0.0.1".split(
        " ",
      ),
      "-keyout",
      key,
      "-out",
      ca,
    ],
    { stdio: "ignore" },
  );
  const posts = [];
  const s = https.createServer(
    { cert: fs.readFileSync(ca), key: fs.readFileSync(key) },
    (q, r) => {
      if (q.method === "POST") {
        posts.push([q.url.split("?")[0], q.headers["x-csrf-token"]]);
        return r.writeHead(200).end();
      }
      r.writeHead(200, { "x-csrf-token": "xyz" }).end("<service/>");
    },
  );
  await new Promise((resolve) => s.listen(0, "127.0.0.1", resolve));
  t.after(() => {
    s.closeAllConnections();
    s.close();
  });
  const client = new SapSession(
    {
      url: "https://127.0.0.1:" + s.address().port,
      user: "dev",
      ca,
      client: "100",
      timeout: 5000,
    },
    require("node:crypto").randomUUID(),
  );
  a.equal((await client.recalculateAppIndex("ZTRAVEL")).status, 200);
  for (const bad of ["", "../objects/ZTRAVEL", "Z TRAVEL", "ZTRAVEL?x=1"])
    await a.rejects(client.recalculateAppIndex(bad), bad);
  // The file write stays shut for the index address.
  await a.rejects(
    client.write("POST", BASE + "ZTRAVEL", Buffer.alloc(0)),
    /Write blocked/,
  );
  a.deepEqual(posts, [[BASE + "ZTRAVEL", "xyz"]]);
});

test("appIndex in fdm.config.json: true or false, nothing else", async (t) => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "fdm-"));
  t.after(() => fs.rmSync(d, { recursive: true, force: true }));
  const load = (value) => {
    fs.writeFileSync(
      path.join(d, "fdm.config.json"),
      JSON.stringify({ appIndex: value }),
    );
    return loadConfig(d);
  };
  a.equal((await load(false)).appIndex, false);
  a.equal((await load(true)).appIndex, true);
  for (const bad of ["false", 0, null])
    await a.rejects(load(bad), /^Error: Invalid appIndex in fdm\.config\.json/);
});

test("the editor asks only after a verified live deployment, and says so first", () => {
  const src = fs.readFileSync(
    path.join(__dirname, "../src/deployment.ts"),
    "utf8",
  );
  const call = "await indexAfter(x.c, j, live?.client, config, rows)";
  a.equal(src.split(call).length, 2);
  a.equal(src.split("recalculateAppIndex(client, bsp)").length, 2);
  // After the success message, so that a slow answer does not hold it back.
  a.ok(src.indexOf('"Deployed and verified "') > 0);
  a.ok(src.indexOf(call) > src.indexOf('"Deployed and verified "'));
  // Not in Simulation, and not when fdm.config.json switches it off.
  const [, body] = src.split("export async function indexAfter(");
  const ask = body.indexOf("recalculateAppIndex(client, bsp)");
  for (const stop of ["if (!client) return;", "if (config.appIndex === false)"])
    a.ok(body.indexOf(stop) > 0 && body.indexOf(stop) < ask, stop);
  // The deploy flow is the only caller.
  a.doesNotMatch(
    fs.readFileSync(path.join(__dirname, "../src/extension.ts"), "utf8"),
    /recalculateAppIndex/,
  );
  a.match(
    src,
    /live && config\.appIndex !== false\s*\? "\\n\\n" \+ INDEX_NOTE/,
  );
});
