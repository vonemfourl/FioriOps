const { test } = require("node:test"),
  a = require("node:assert/strict"),
  https = require("node:https"),
  fs = require("node:fs"),
  os = require("node:os"),
  path = require("node:path");
const { CookieJar, MAX_COOKIES, MAX_COOKIE_BYTES } = require("../out/cookies");
const { SapSession, validate } = require("../out/session");

/**
 * Loopback HTTPS server: answers every GET with the Set-Cookie headers in
 * `reply.cookies` and records the Cookie header of each request.
 */
async function server(t) {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "fdm-cookie-")),
    ca = d + "/cert",
    key = d + "/key";
  t.after(() => fs.rmSync(d, { recursive: true, force: true }));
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
  const reply = { cookies: [] };
  const s = https.createServer(
    { cert: fs.readFileSync(ca), key: fs.readFileSync(key) },
    (q, r) => {
      const cookies = reply.cookies;
      reply.cookies = [];
      r.writeHead(200, {
        "set-cookie": cookies,
        "x-sent": q.headers.cookie ?? "",
      }).end("ok");
      reply.last = q.headers.cookie ?? "";
    },
  );
  await new Promise((resolve) => s.listen(0, "127.0.0.1", resolve));
  t.after(() => {
    s.closeAllConnections();
    s.close();
  });
  const profile = {
    url: "https://127.0.0.1:" + s.address().port,
    user: "dev",
    ca,
    client: "100",
    timeout: 2000,
  };
  const open = () => {
    const session = new SapSession(profile, "pw");
    return {
      /** The server sets `cookies` in its answer to a GET of `at`. */
      async set(cookies, at = "/sap/bc/adt/discovery") {
        reply.cookies = cookies;
        await session.read(at);
      },
      /** The Cookie header the server receives with a GET of `at`. */
      async sent(at = "/sap/bc/adt/discovery") {
        await session.read(at);
        return reply.last;
      },
    };
  };
  return { open };
}

test("a cookie for another domain is not stored and not sent (loopback)", async (t) => {
  const c = (await server(t)).open();
  await c.set([
    "evil=1; Domain=other.example; Path=/",
    "host=2; Domain=127.0.0.1; Path=/",
    "plain=3; Path=/",
    "suffix=4; Domain=0.0.1; Path=/",
    "tld=5; Domain=.example",
    "empty=6; Domain=",
  ]);
  a.equal(await c.sent(), "host=2; plain=3; empty=6");
  // Unit: a parent domain of the host is accepted (the MYSAPSSO2 shape),
  // anything else is dropped. The jar still serves its one host only.
  const jar = new CookieJar("sap.corp.example");
  for (const h of [
    "MYSAPSSO2=AjEx; path=/; domain=.corp.example; secure; HttpOnly",
    "same=1; Domain=sap.corp.example",
    "upper=1; Domain=CORP.EXAMPLE",
    "sibling=1; Domain=other.corp.example",
    "child=1; Domain=x.sap.corp.example",
    "glued=1; Domain=p.corp.example",
    "tail=1; Domain=orp.example",
    "foreign=1; Domain=evil.example",
  ])
    jar.store(h);
  a.equal(jar.header("/"), "MYSAPSSO2=AjEx; same=1; upper=1");
});

test("a cookie is returned only below its Path; the same name can exist for two paths (loopback)", async (t) => {
  const c = (await server(t)).open();
  await c.set([
    "adt=1; Path=/sap/bc/adt",
    "store=2; Path=/sap/bc/adt/filestore/",
    "other=3; Path=/other",
    "all=4",
    "n=top; Path=/",
    "n=deep; Path=/sap/bc/adt",
    "bad=5; Path=relative",
  ]);
  a.equal(
    await c.sent("/sap/bc/adt/discovery"),
    "adt=1; n=deep; all=4; n=top; bad=5",
  );
  a.equal(
    await c.sent("/sap/bc/adt/filestore/ui5-bsp/objects"),
    "store=2; adt=1; n=deep; all=4; n=top; bad=5",
  );
  // A path that only starts with the same characters is another path.
  a.equal(await c.sent("/sap/bc/adtx"), "all=4; n=top; bad=5");
  a.equal(await c.sent("/sap/bc/adt"), "adt=1; n=deep; all=4; n=top; bad=5");
  a.equal(await c.sent("/other/x"), "other=3; all=4; n=top; bad=5");
  // Deleting one path's cookie leaves the other.
  await c.set(["n=; Path=/sap/bc/adt; Max-Age=0"]);
  a.equal(await c.sent("/sap/bc/adt/x"), "adt=1; all=4; n=top; bad=5");
});

test("expired and deleted cookies are no longer sent (loopback)", async (t) => {
  const c = (await server(t)).open();
  const past = "Thu, 01 Jan 2015 00:00:00 GMT",
    future = new Date(Date.now() + 3600e3).toUTCString();
  await c.set([
    "a=1",
    "b=1",
    "c=1",
    "short=1; Max-Age=2",
    "long=1; Expires=" + future,
    "both=1; Expires=" + past + "; Max-Age=3600",
    "odd=1; Expires=not a date",
    "gone=1; Expires=" + past,
    // Set and deleted in one reply: the last header decides.
    "z=1",
    "z=1; Max-Age=0",
    "y=1; Max-Age=0",
    "y=2",
  ]);
  a.equal(await c.sent(), "a=1; b=1; c=1; short=1; long=1; both=1; odd=1; y=2");
  await c.set([
    "a=; Max-Age=0",
    "b=x; Expires=" + past,
    "c=1; Max-Age=-5",
    "long=1; Expires=" + future + "; Max-Age=0",
  ]);
  a.equal(await c.sent(), "short=1; both=1; odd=1; y=2");
  await new Promise((resolve) => setTimeout(resolve, 2200));
  a.equal(await c.sent(), "both=1; odd=1; y=2");
  // Unit, with a clock: Max-Age counts from the reply.
  const jar = new CookieJar("sap.example");
  jar.store("s=1; Max-Age=60", 1000);
  jar.store("e=1; Expires=Thu, 01 Jan 2015 00:01:00 GMT", 0);
  a.equal(jar.header("/", 60999), "s=1; e=1");
  a.equal(jar.header("/", 61000), "e=1");
  a.equal(jar.header("/", Date.UTC(2015, 0, 1, 0, 1)), "");
  a.equal(jar.size, 0);
});

test("more or larger cookies than the limits are dropped and the session keeps working (loopback)", async (t) => {
  const c = (await server(t)).open();
  a.equal(MAX_COOKIES, 32);
  a.equal(MAX_COOKIE_BYTES, 4096);
  const many = Array.from({ length: 40 }, (_, i) => "k" + i + "=" + i);
  await c.set(many);
  const first = many.slice(0, 32).join("; ");
  a.equal(await c.sent(), first);
  // Full: a known cookie can still change, a new one is dropped, and a
  // deletion makes room.
  await c.set(["k0=changed", "new=1"]);
  a.equal(await c.sent(), first.replace("k0=0", "k0=changed"));
  await c.set(["k1=; Max-Age=0", "new=1"]);
  a.equal(
    await c.sent(),
    ["k0=changed", ...many.slice(2, 32), "new=1"].join("; "),
  );
  // Size: name plus value.
  const s = (await server(t)).open();
  await s.set([
    "big=" + "x".repeat(MAX_COOKIE_BYTES),
    "fits=" + "y".repeat(MAX_COOKIE_BYTES - 4),
    "ok=1",
    "=noname",
    "novalue",
    "sp ace=1",
    "ctl=aéb",
  ]);
  a.equal(
    await s.sent(),
    "fits=" + "y".repeat(MAX_COOKIE_BYTES - 4) + "; ok=1",
  );
  // Expired cookies do not hold a slot.
  const jar = new CookieJar("sap.example");
  for (let i = 0; i < MAX_COOKIES; i++) jar.store("o" + i + "=1; Max-Age=1", 0);
  jar.store("late=1", 500);
  a.equal(jar.size, MAX_COOKIES);
  jar.store("late=1", 1000);
  a.equal(jar.header("/", 1000), "late=1");
});

test("SAP's session cookies work; Secure cookies go over HTTPS only; a new session starts empty (loopback)", async (t) => {
  const { open } = await server(t);
  const c = open();
  await c.set([
    "sap-usercontext=sap-client=100; path=/",
    "SAP_SESSIONID_D01_100=Zm9v%3d; path=/; secure; HttpOnly",
    "MYSAPSSO2=AjEx; path=/; domain=127.0.0.1; secure; HttpOnly",
    "saplb_*=(J2EE7969920)7969950; Version=1; Path=/",
  ]);
  const all =
    "sap-usercontext=sap-client=100; SAP_SESSIONID_D01_100=Zm9v%3d; MYSAPSSO2=AjEx; saplb_*=(J2EE7969920)7969950";
  a.equal(await c.sent("/sap/bc/adt/filestore/ui5-bsp/objects"), all);
  a.equal(
    await c.sent("/sap/opu/odata/UI5/ABAP_REPOSITORY_SRV/$metadata"),
    all,
  );
  // There is no session over plain HTTP, so no cookie can leave over it.
  a.throws(() => validate({ url: "http://127.0.0.1", client: "100" }));
  a.throws(
    () => new SapSession({ url: "http://127.0.0.1", client: "100" }, "pw"),
  );
  // Re-authentication, an edited or a removed connection: every operation
  // signs in with a new session, which has none of the earlier cookies.
  a.equal(await open().sent(), "");
  a.equal(await c.sent(), all);
  const jar = new CookieJar("sap.example");
  jar.store("a=1");
  jar.clear();
  a.equal(jar.header("/"), "");
});
