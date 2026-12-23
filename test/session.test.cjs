const { test } = require("node:test"),
  a = require("node:assert/strict"),
  https = require("node:https"),
  fs = require("node:fs"),
  os = require("node:os"),
  path = require("node:path");
const {
  SapSession,
  fieldError,
  firstWait,
  message,
  validate,
  MAX_REQUEST_MS,
} = require("../out/session");
const WRITE = "/sap/bc/adt/filestore/ui5-bsp/objects/";
test("sensitive exception suppressed and insecure URL rejected", () => {
  a.ok(!message(Error("Authorization: secret")).includes("secret"));
  a.throws(() => validate({ url: "http://localhost" }));
});
test("a CA file that is not a regular PEM file of at most 1 MiB is refused when the session is made", (t) => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "fdm-ca-"));
  t.after(() => fs.rmSync(d, { recursive: true, force: true }));
  const p = {
    url: "https://127.0.0.1:1",
    user: "dev",
    client: "100",
    timeout: 1000,
  };
  const PEM = "-----BEGIN CERTIFICATE-----\nMIIB\n-----END CERTIFICATE-----\n";
  fs.writeFileSync(d + "/big.pem", PEM + "x".repeat(2 * 1024 * 1024));
  fs.writeFileSync(d + "/text.pem", "not a certificate");
  for (const ca of [d, d + "/big.pem", d + "/text.pem", d + "/missing.pem"]) {
    const e = (() => {
      try {
        new SapSession({ ...p, ca }, "x");
      } catch (x) {
        return x;
      }
    })();
    a.equal(message(e), "Cannot read the CA certificate file.", ca);
  }
  a.equal(fieldError("ca", "relative/root.pem") !== undefined, true);
  a.equal(fieldError("ca", path.join(d, "root.pem")), undefined);
});
test("loopback TLS authentication, cookies, token, discovery, packages, denial and timeout", async (t) => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "fdm-")),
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
  const pass = require("crypto").randomUUID();
  const s = https.createServer(
    { cert: fs.readFileSync(ca), key: fs.readFileSync(key) },
    (q, r) => {
      if (
        q.headers.authorization !==
        "Basic " + Buffer.from("dev:" + pass).toString("base64")
      )
        return r.writeHead(401).end();
      a.match(q.url, /sap-client=100/);
      if (q.url.includes("discovery")) {
        a.equal(q.headers["x-csrf-token"], "Fetch");
        return r
          .writeHead(200, {
            "set-cookie": "sid=abc; Secure",
            "x-csrf-token": "xyz",
          })
          .end("<service/>");
      }
      a.equal(q.headers.cookie, "sid=abc");
      a.equal(q.headers["x-csrf-token"], "xyz");
      if (q.url.includes("slow")) return;
      // Four parts 400 ms apart: longer than the timeout, always progressing.
      if (q.url.includes("trickle")) {
        r.writeHead(200);
        let n = 0;
        const t = setInterval(() => {
          r.write("x");
          if (++n === 4) {
            clearInterval(t);
            r.end();
          }
        }, 400);
        return;
      }
      // One part, then nothing.
      if (q.url.includes("stall")) return r.writeHead(200).write("x");
      // A write answered after 1.5 s, as SAP does for a large file.
      if (q.url.includes("late")) {
        q.resume();
        return setTimeout(() => r.writeHead(200).end(), 1500);
      }
      if (q.url.includes("deny")) return r.writeHead(403).end();
      r.end(
        q.url.includes("search")
          ? '<adtcore:objectReference adtcore:name="ZDEMO"/>'
          : "<edmx:Edmx/>",
      );
    },
  );
  await new Promise((resolve) => s.listen(0, "127.0.0.1", resolve));
  t.after(() => {
    s.closeAllConnections();
    s.close();
  });
  const p = {
    url: "https://127.0.0.1:" + s.address().port,
    user: "dev",
    ca,
    client: "100",
    timeout: 1000,
  };
  const client = new SapSession(p, pass);
  a.ok((await client.probe()).every((x) => x.includes("OK")));
  // The CA file is read once, when the session is made.
  const once = d + "/once.pem";
  fs.copyFileSync(ca, once);
  const early = new SapSession({ ...p, ca: once }, pass);
  fs.rmSync(once);
  a.ok((await early.probe()).every((x) => x.includes("OK")));
  a.deepEqual(await client.search("Z"), ["ZDEMO"]);
  await a.rejects(client.get("/deny"), /authorization/);
  await a.rejects(new SapSession(p, "").get("/"), /Authentication/);
  await a.rejects(client.get("/slow"), /timeout/);
  // The timeout is the time without progress, not the whole transfer.
  a.equal((await client.get("/trickle")).toString(), "xxxx");
  await a.rejects(client.get("/stall"), /timeout/);
  // A write waits longer for its answer, by its size.
  const late = WRITE + "ZAPP%2Flate/content";
  a.equal((await client.write("PUT", late, Buffer.alloc(600000))).status, 200);
  await a.rejects(client.write("PUT", late, Buffer.from("x")), /timeout/);
});
test("the first wait grows with the bytes sent, up to five minutes", () => {
  a.equal(firstWait(15000, 0), 15000);
  a.equal(firstWait(15000, 262143), 15000);
  a.equal(firstWait(15000, 262144), 25000);
  a.equal(firstWait(15000, 2 * 1024 * 1024), 95000);
  a.equal(firstWait(15000, 100 * 1024 * 1024), MAX_REQUEST_MS);
  a.equal(MAX_REQUEST_MS, 300000);
});
test("redirect, sign-in page and proxy challenge: clear message, nothing followed or kept (loopback mock)", async (t) => {
  const { contentUrl, readFile } = require("../out/filestore"),
    cts = require("../out/cts");
  const SSO =
      "This system asks for a browser sign-in (SSO). Only user name and password sign-in is supported at the moment.",
    PROXY = "The proxy requires authentication.";
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "fdm-")),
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
  const tls = { cert: fs.readFileSync(ca), key: fs.readFileSync(key) };
  // The other host trusts the same CA, so a followed redirect would arrive.
  const other = { connections: 0, requests: [] };
  const idp = https.createServer(tls, (q, r) => {
    other.requests.push(q.headers);
    r.end("<html>Logon</html>");
  });
  idp.on("connection", () => other.connections++);
  await new Promise((resolve) => idp.listen(0, "127.0.0.1", resolve));
  const away =
    "https://127.0.0.1:" + idp.address().port + "/idp/login?RelayState=abc";
  let mode = "ok";
  const seen = [];
  const s = https.createServer(tls, (q, r) => {
    seen.push({ line: q.method + " " + q.url, headers: q.headers });
    q.resume();
    if (mode === "cross")
      return r.writeHead(302, { location: away, "set-cookie": "evil=1" }).end();
    if (mode === "same")
      return r
        .writeHead(302, {
          location: "/sap/public/login",
          "set-cookie": "evil=1",
        })
        .end();
    if (mode === "login")
      return r
        .writeHead(200, {
          "content-type": "text/html; charset=utf-8",
          ...(q.method === "GET"
            ? { "set-cookie": "evil=1", "x-csrf-token": "leak" }
            : { "set-cookie": "w=1" }),
        })
        .end("<html>Logon</html>");
    if (mode === "407")
      return r
        .writeHead(407, {
          "proxy-authenticate": 'Basic realm="proxy"',
          "set-cookie": "evil=1",
        })
        .end();
    if (q.method === "PUT")
      return r
        .writeHead(201, { "content-type": "text/html" })
        .end(q.url.includes("empty") ? "" : "<html>created</html>");
    if (q.url.includes("discovery"))
      return r
        .writeHead(200, { "set-cookie": "sid=abc", "x-csrf-token": "tok" })
        .end("<service/>");
    if (q.url.includes("index.html"))
      return r
        .writeHead(200, { "content-type": "text/html" })
        .end("<html>app</html>");
    r.end("<edmx:Edmx/>");
  });
  await new Promise((resolve) => s.listen(0, "127.0.0.1", resolve));
  t.after(() => {
    for (const x of [s, idp]) {
      x.closeAllConnections();
      x.close();
    }
  });
  const client = new SapSession(
    {
      url: "https://127.0.0.1:" + s.address().port,
      user: "dev",
      ca,
      client: "100",
      timeout: 2000,
    },
    require("crypto").randomUUID(),
  );
  // A deployed HTML file is the file, not a sign-in page.
  a.equal(
    (await readFile(client, "ZAPP", "index.html")).body.toString(),
    "<html>app</html>",
  );
  await client.get("/sap/bc/adt/discovery");
  const js = contentUrl("ZAPP", "app.js"),
    body = Buffer.from("x");
  // The answer to a write is judged by its status only, whatever its type:
  // what SAP labels a successful write is not known.
  for (const u of [js, contentUrl("ZAPP", "empty.js")])
    a.equal((await client.write("PUT", u, body, '"1"')).status, 201);
  for (const [m, text] of [
    ["cross", SSO],
    ["same", SSO],
    ["login", SSO],
    ["407", PROXY],
  ]) {
    mode = m;
    const calls = {
      "text GET": () => client.get("/sap/bc/adt/discovery"),
      "XML read": () => client.read(js, "application/atom+xml"),
      "file bytes": () => readFile(client, "ZAPP", "app.js"),
      // A redirect and a 407 are refused on every method; a sign-in page
      // only where data is read (below).
      ...(m === "login"
        ? {}
        : {
            "PUT ": () => client.write("PUT", js, body, '"1"'),
            "POST /sap/bc/adt/cts/transportchecks": () =>
              client.transportCheck(body),
            "POST /sap/bc/adt/cts/transports": () =>
              client.createTransport(body),
          }),
    };
    for (const [name, call] of Object.entries(calls)) {
      const from = seen.length;
      const e = await call().then(
        () => undefined,
        (x) => x,
      );
      a.ok(e instanceof Error, m + " " + name + " must reject");
      a.equal(e.message, text, m + " " + name);
      a.equal(message(e), text);
      a.equal(e.cause, undefined);
      // Exactly one request: not followed, not retried.
      a.equal(seen.length, from + 1, m + " " + name);
      if (/^P/.test(name)) a.ok(seen[from].line.startsWith(name));
    }
    // Test SAP Connection shows the same text, and nothing of the redirect.
    a.deepEqual(await client.probe(), [
      "/sap/bc/adt/discovery " + text,
      "/sap/opu/odata/UI5/ABAP_REPOSITORY_SRV/$metadata " + text,
    ]);
  }
  // A sign-in page answered to a write: the PUT resolves with its status (the
  // readback, a GET, reports the page), and both CTS calls fail closed.
  mode = "login";
  a.equal((await client.write("PUT", js, body, '"1"')).status, 200);
  await a.rejects(readFile(client, "ZAPP", "app.js"), { message: SSO });
  await a.rejects(cts.transportCheck(client, "$TMP", "ZAPP"), {
    message: "Unexpected transport check answer",
  });
  await a.rejects(
    cts.createTransport(client, "ZPKG", "ZAPP", "text", true),
    (e) => e instanceof cts.Unconfirmed && e.status === 200,
  );
  // Nothing of a redirect, a 407 or a sign-in page answered to a read was
  // kept: no cookie, no token. A 2xx answer to a write is absorbed as before.
  mode = "ok";
  const from = seen.length;
  a.ok((await client.probe()).every((x) => x.includes("OK")));
  for (const q of seen.slice(from)) {
    a.equal(q.headers.cookie, "sid=abc; w=1");
    a.equal(q.headers["x-csrf-token"], "tok");
  }
  // A sign-in page for index.html is only told apart by the caller's check.
  mode = "login";
  a.equal(
    (await readFile(client, "ZAPP", "index.html")).body.toString(),
    "<html>Logon</html>",
  );
  // No connection, so no credentials, ever reached the other host.
  a.equal(other.connections, 0);
  a.deepEqual(other.requests, []);
});

test("the package search answer is parsed in linear time (SA-04)", () => {
  const { parseSearch, MAX_SEARCH_BYTES } = require("../out/session");
  a.deepEqual(
    parseSearch(
      '<adtcore:objectReferences xmlns:adtcore="x">' +
        '<adtcore:objectReference adtcore:uri="/x" adtcore:type="DEVC/K" adtcore:name="ZDEMO" adtcore:description="d"/>' +
        '<adtcore:objectReference adtcore:name="$TMP"/>' +
        '<adtcore:objectReference adtcore:name="/NSP/PKG"/>' +
        "<adtcore:objectReference adtcore:name='[x](command:y)'/>" +
        '<adtcore:objectReference adtcore:name="lower"/>' +
        '<other adtcore:name="ZNOT"/>' +
        "</adtcore:objectReferences>",
    ),
    ["ZDEMO", "$TMP", "/NSP/PKG"],
  );
  // The inputs that took the old expression quadratic time: one tag that
  // repeats "objectReference ", and many such tags. 1 MiB each; the old
  // expression needs more than ten seconds for the first one.
  const repeat = (unit, bytes) => unit.repeat(Math.floor(bytes / unit.length));
  const hostile = [
    "<" + repeat("objectReference ", MAX_SEARCH_BYTES - 2) + ">",
    repeat("<objectReference objectReference x='1' >", MAX_SEARCH_BYTES),
    repeat("<objectReference ", MAX_SEARCH_BYTES),
    repeat('<a:objectReference a:name="ZPKG"/>', MAX_SEARCH_BYTES),
  ];
  const start = process.hrtime.bigint();
  for (const xml of hostile) {
    a.ok(xml.length <= MAX_SEARCH_BYTES);
    try {
      parseSearch(xml).every((n) => a.equal(n, "ZPKG"));
    } catch (e) {
      a.match(e.message, /^Unexpected document$/);
    }
  }
  const ms = Number(process.hrtime.bigint() - start) / 1e6;
  a.ok(ms < 5000, "4 MiB of hostile input took " + ms + " ms");
  a.throws(
    () => parseSearch("x".repeat(MAX_SEARCH_BYTES + 1)),
    /^Error: Response too large$/,
  );
});

test("Add SAP Connection: each field says what it lacks while it is typed", () => {
  const { fieldError } = require("../out/session");
  a.equal(fieldError("url", "https://sap.example.com:44300"), undefined);
  a.equal(fieldError("url", "https://sap.example.com"), undefined);
  for (const x of [
    "sap.example.com:44300",
    "http://sap.example.com:44300",
    "https://sap.example.com:44300/",
    "https://sap.example.com:44300/sap/bc/gui",
    "https://user:pw@sap.example.com",
    "",
  ])
    a.match(fieldError("url", x), /^Like https:\/\/sap\.example\.com:44300/, x);
  a.equal(fieldError("client", "100"), undefined);
  for (const x of ["10", "1000", "abc", ""])
    a.equal(fieldError("client", x), "Three digits, for example 100", x);
  a.equal(fieldError("user", "DEVELOPER"), undefined);
  a.ok(fieldError("user", "a:b"));
  a.ok(fieldError("user", " "));
  a.equal(fieldError("timeout", "15000"), undefined);
  for (const x of ["999", "120001", "x", ""]) a.ok(fieldError("timeout", x), x);
  a.equal(fieldError("name", "DEV 100"), undefined);
  a.equal(fieldError("name", "  "), "Required");
  // A password with a colon passes: it is checked as "name", only for presence.
  a.equal(fieldError("name", "pa:ss"), undefined);
});

test("with parallel reads, a wrong password is refused once: the first request goes alone (SA-15)", async (t) => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "fdm-")),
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
  let requests = 0;
  const s = https.createServer(
    { cert: fs.readFileSync(ca), key: fs.readFileSync(key) },
    (q, r) => {
      requests++;
      // Slow enough that six parallel reads would all be on their way.
      setTimeout(() => r.writeHead(401).end(), 50);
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
      timeout: 2000,
    },
    "wrong",
  );
  const all = await Promise.allSettled(
    Array.from({ length: 6 }, (_, i) => client.get("/x" + i)),
  );
  a.ok(all.every((x) => x.status === "rejected"));
  for (const x of all) a.match(x.reason.message, /^Authentication failed/);
  a.equal(requests, 1);
});

test("saved connection guard covers every mutation but allows read-only transport checks", async (t) => {
  const { serve } = require("./fake-sap.cjs");
  const { profile, password, seen } = await serve(t);
  const { ConnectionChanged } = require("../out/names");
  const cts = require("../out/cts");
  const client = new SapSession(profile, password, () => {
    throw new ConnectionChanged("changed");
  });
  await cts.transportCheck(client, "$TMP", "ZAPP");
  const count = seen.length;
  for (const send of [
    () => client.write("POST", WRITE + "ZAPP", Buffer.from("create")),
    () =>
      client.write(
        "PUT",
        WRITE + "ZAPP%2FComponent.js/content",
        Buffer.from("update"),
        '"1"',
      ),
    () => client.recalculateAppIndex("ZAPP"),
    () => cts.createTransport(client, "ZDEMO", "ZAPP", "test", true),
  ])
    await a.rejects(send(), ConnectionChanged);
  a.equal(seen.length, count);
});
