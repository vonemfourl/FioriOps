const { test } = require("node:test"),
  a = require("node:assert/strict"),
  https = require("node:https"),
  fs = require("node:fs"),
  os = require("node:os"),
  path = require("node:path");
const { SapSession, message, validate } = require("../out/session");
test("sensitive exception suppressed and insecure URL rejected", () => {
  a.ok(!message(Error("Authorization: secret")).includes("secret"));
  a.throws(() => validate({ url: "http://localhost" }));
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
      if (q.url.includes("transportrequests"))
        return r.end('<tm:request tm:number="DEVK123456"/>');
      if (q.url.includes("Repositories")) return r.end("<entry/>");
      if (q.url.includes("slow")) return;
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
  a.deepEqual(await client.search("Z"), ["ZDEMO"]);
  await client.lookup("ZAPP");
  a.deepEqual(await client.transports(), ["DEVK123456"]);
  await a.rejects(client.get("/deny"), /authorization/);
  await a.rejects(new SapSession(p, "").get("/"), /Authentication/);
  await a.rejects(client.get("/slow"), /timeout/);
});
