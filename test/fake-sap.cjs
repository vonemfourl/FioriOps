// The verified filestore and transport behaviour of SAP, in memory, and the
// same model behind a loopback HTTPS server for the command-level tests.
const https = require("node:https"),
  fs = require("node:fs"),
  os = require("node:os"),
  path = require("node:path");
const { randomUUID } = require("node:crypto");

// In-memory model of the verified filestore behaviour (SAP-API-FEASIBILITY),
// for one BSP of any name, namespaced ones included.
function fakeSap(bsp = "ZAPP") {
  const files = new Map(),
    folders = new Set(),
    log = [],
    params = [];
  let app = false,
    version = 0;
  // The BSP-relative path of a content URL; undefined for another BSP.
  const rel = (u) => {
    const m = /objects\/([^/?]+)\/content/.exec(u);
    const full = decodeURIComponent(m[1]);
    if (full === bsp) return "";
    return full.startsWith(bsp + "/") ? full.slice(bsp.length + 1) : undefined;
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
              `<entry><title>${bsp}/${p}</title><category term="${t}"/></entry>`,
          )
          .join("") +
        "</feed>",
    );
  };
  // SAP refuses text whose lines end in both LF and CRLF (live run, 0.3.3).
  const mixed = (b) => /\r\n/.test(b) && /(^|[^\r])\n/.test(b);
  const header = (n) =>
    `<REQ_HEADER><TRKORR>${n}</TRKORR><TRFUNCTION>K</TRFUNCTION><TRSTATUS>D</TRSTATUS><TARSYSTEM>QAS</TARSYSTEM><AS4USER>DEV</AS4USER><AS4TEXT>Request ${n}</AS4TEXT><CLIENT>100</CLIENT></REQ_HEADER>`;
  // The open request that holds the application since a write into it.
  let held = "";
  return {
    bsp,
    files,
    folders,
    log,
    params,
    /** As in SE09: the application is deleted from its request. */
    takeOut: () => (held = ""),
    /** Whether a write records the application in its request, as SAP does. */
    records: true,
    requests: ["D01K900001", "D01K900002"],
    lockedIn: "",
    async transportCheck(body) {
      const pkg = /<DEVCLASS>([^<]*)</.exec(body.toString())[1];
      const known = pkg === "$TMP" || pkg === this.pkg || pkg === "ZDEMO";
      const local = pkg.startsWith("$");
      const lock = this.lockedIn || (this.requests.includes(held) ? held : "");
      const xml =
        `<?xml version="1.0" encoding="utf-8"?><asx:abap version="1.0" xmlns:asx="http://www.sap.com/abapxml"><asx:values><DATA>` +
        `<DEVCLASS>${known ? pkg : ""}</DEVCLASS><DLVUNIT>${local ? "LOCAL" : "HOME"}</DLVUNIT><RESULT>S</RESULT>` +
        `<RECORDING>${local ? "" : "X"}</RECORDING><MESSAGES/>` +
        (lock
          ? `<REQUESTS><CTS_REQUEST>${header(lock)}<TASK_HEADERS/></CTS_REQUEST></REQUESTS><LOCKS><CTS_OBJECT_LOCK><LOCK_HOLDER>${header(lock)}<TASK_HEADERS><CTS_TASK_HEADER><TRKORR>D01K900099</TRKORR></CTS_TASK_HEADER></TASK_HEADERS></LOCK_HOLDER></CTS_OBJECT_LOCK></LOCKS>`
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
    /** The BSP is there before the first deployment. */
    exists() {
      app = true;
    },
    async read(u) {
      if (u.includes("/informationsystem/search"))
        return reply(
          200,
          Buffer.from(
            "<adtcore:objectReferences xmlns:adtcore='x'>" +
              (app
                ? `<adtcore:objectReference adtcore:type="WAPA/WO" adtcore:name="${bsp}" adtcore:packageName="${this.pkg}"/>`
                : "") +
              "</adtcore:objectReferences>",
          ),
        );
      if (!app) return reply(404);
      const r = rel(u);
      if (r === undefined) return reply(404);
      if (r === "" || folders.has(r)) return reply(200, feed(r));
      const f = files.get(r);
      return f ? reply(200, f.bytes, { etag: f.etag }) : reply(404);
    },
    async write(method, u, body, ifMatch) {
      const q = new URLSearchParams(u.split("?")[1]);
      const isApp = u.includes("%20/content");
      params.push({ corrNr: q.get("corrNr"), devclass: q.get("devclass") });
      const at = isApp ? "" : rel(u);
      const done = (status) => {
        if (this.records) held = q.get("corrNr") ?? held;
        return reply(status);
      };
      if (at === undefined) return reply(404);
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
        return done(201);
      }
      const parent = rel(u);
      if (q.get("isBinary") === "false" && mixed(body.toString()))
        return reply(500, Buffer.from("<message>Mixed line ends</message>"));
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
        return done(201);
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
      return done(200);
    },
  };
}

const DISCOVERY = `<app:service xmlns:app="http://www.w3.org/2007/app" xmlns:atom="http://www.w3.org/2005/Atom">
<app:workspace><atom:title>Filestore</atom:title>
<app:collection href="/sap/bc/adt/filestore/ui5-bsp/objects"><atom:title>UI5 BSP</atom:title>
<atom:category term="filestore-ui5-bsp" scheme="http://www.sap.com/adt/categories/filestore"/>
</app:collection>
<app:collection href="/sap/bc/adt/cts/transports"><atom:title>Transports</atom:title><atom:category term="transports"/></app:collection>
</app:workspace></app:service>`;

/**
 * `fakeSap()` served over HTTPS on 127.0.0.1 with a throwaway certificate;
 * `delay` ms before each answer stands in for the network and SAP.
 * `seen` lists every request as "METHOD path" (no query); `created` the
 * transport requests made through it. Like SAP, it answers 401 to a request
 * without the profile's user and `password` (Basic authentication).
 * `create(n)` may replace the answer to a created request: a reply, "hangup"
 * or "stall" (never answered). `stats` counts requests, those in progress
 * (from arrival until just before the answer), their peak, and body bytes.
 */
async function serve(
  t,
  sap = fakeSap(),
  { delay = 0, password = randomUUID(), create } = {},
) {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "fdm-sap-")),
    ca = path.join(d, "cert"),
    key = path.join(d, "key");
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
  const seen = [],
    created = [],
    user = "DEVELOPER";
  const stats = { requests: 0, inFlight: 0, peak: 0, bytesIn: 0, bytesOut: 0 };
  const s = https.createServer(
    { cert: fs.readFileSync(ca), key: fs.readFileSync(key) },
    (q, r) => {
      const chunks = [];
      stats.requests++;
      stats.peak = Math.max(stats.peak, ++stats.inFlight);
      q.on("data", (c) => chunks.push(c));
      q.on("end", async () => {
        if (delay) await new Promise((r) => setTimeout(r, delay));
        const body = Buffer.concat(chunks),
          u = new URL(q.url, "https://x");
        seen.push(q.method + " " + u.pathname);
        stats.bytesIn += body.length;
        const send = (x) => {
          stats.inFlight--;
          stats.bytesOut += Buffer.byteLength(x.body ?? "");
          r.writeHead(x.status, { "x-csrf-token": "T", ...x.headers }).end(
            x.body,
          );
        };
        const basic =
          "Basic " + Buffer.from(user + ":" + password).toString("base64");
        if (q.headers.authorization !== basic) return send({ status: 401 });
        if (q.method !== "GET" && q.headers["x-csrf-token"] !== "T")
          return send({
            status: 403,
            headers: { "x-csrf-token": "Required" },
          });
        if (u.pathname === "/sap/bc/adt/discovery")
          return send({ status: 200, body: DISCOVERY });
        if (u.pathname === "/sap/bc/adt/cts/transportchecks")
          return send(await sap.transportCheck(body));
        if (u.pathname === "/sap/bc/adt/cts/transports") {
          const n = "D01K9" + String(100 + created.length).padStart(5, "0");
          created.push(n);
          sap.requests.push(n);
          const x = create?.(n);
          if (x === "hangup") return q.socket.destroy();
          if (x === "stall") return;
          return send(
            x ?? { status: 200, body: "/com.sap.cts/object_record/" + n },
          );
        }
        // The application list of the filestore root: the BSP once it exists.
        if (
          q.method === "GET" &&
          u.pathname === "/sap/bc/adt/filestore/ui5-bsp/objects"
        )
          return send({
            status: 200,
            body:
              "<feed>" +
              (sap.files.size
                ? `<entry><title>${sap.bsp}</title><summary>Test app</summary><category term="folder"/></entry>`
                : "") +
              "</feed>",
          });
        if (u.pathname === "/sap/bc/adt/cts/transportrequests")
          return send(sap.list?.(u.searchParams) ?? { status: 404 });
        if (q.method === "GET" && u.pathname.startsWith("/sap/bc/ui5_ui5/"))
          return send(sap.served?.(u.pathname) ?? { status: 404 });
        if (q.method === "GET")
          return send(await sap.read(q.url.replace(/[?&]sap-client=\d+/, "")));
        if (u.pathname.startsWith("/sap/bc/adt/filestore/ui5-bsp/objects/"))
          return send(
            await sap.write(
              q.method,
              q.url.replace(/[?&]sap-client=\d+$/, ""),
              body,
              q.headers["if-match"],
            ),
          );
        send(sap.other?.(q.method, u.pathname) ?? { status: 404 });
      });
    },
  );
  await new Promise((resolve) => s.listen(0, "127.0.0.1", resolve));
  t.after(() => {
    s.closeAllConnections();
    s.close();
  });
  const profile = {
    id: "c1",
    name: "DEV",
    url: "https://127.0.0.1:" + s.address().port,
    client: "100",
    user,
    sid: "DEV",
    timeout: 5000,
    ca,
  };
  return { sap, seen, created, profile, stats, password };
}

module.exports = { fakeSap, serve };
