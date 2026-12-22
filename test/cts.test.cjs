const { test } = require("node:test"),
  a = require("node:assert/strict");
const { parseCheck, checkBody } = require("../out/cts");

// Shapes of the ADT transport check, with made-up names and texts.
const wrap = (data) =>
  `<?xml version="1.0" encoding="utf-8"?><asx:abap version="1.0" xmlns:asx="http://www.sap.com/abapxml"><asx:values><DATA>${data}</DATA></asx:values></asx:abap>`;
const hdr = (n, text = "t") =>
  `<REQ_HEADER><TRKORR>${n}</TRKORR><TRFUNCTION>K</TRFUNCTION><TRSTATUS>D</TRSTATUS><TARSYSTEM>QAS</TARSYSTEM><AS4USER>u</AS4USER><AS4DATE>2026-11-17</AS4DATE><AS4TIME>01:49:15</AS4TIME><AS4TEXT>${text}</AS4TEXT><CLIENT>100</CLIENT><REPOID/></REQ_HEADER>`;

test("local package needs no request", () => {
  const r = parseCheck(
    wrap(
      "<PGMID>R3TR</PGMID><OBJECT>WAPA</OBJECT><DEVCLASS>$TMP</DEVCLASS><DLVUNIT>LOCAL</DLVUNIT><RESULT>S</RESULT><RECORDING/><MESSAGES/><REQUESTS/><LOCKS/>",
    ),
    "$TMP",
  );
  a.deepEqual(r, { local: true, requests: [] });
});

test("transportable package lists modifiable requests", () => {
  const r = parseCheck(
    wrap(
      `<DEVCLASS>ZDEMO1</DEVCLASS><KORRFLAG>X</KORRFLAG><DLVUNIT>HOME</DLVUNIT><RESULT>S</RESULT><RECORDING>X</RECORDING><MESSAGES/><REQUESTS><CTS_REQUEST>${hdr("DEVK900201", "Test UI5")}<REQ_ATTRS/><TASK_HEADERS/></CTS_REQUEST><CTS_REQUEST>${hdr("DEVK900202", "A &amp; B")}<REQ_ATTRS/><TASK_HEADERS/></CTS_REQUEST></REQUESTS><LOCKS/>`,
    ),
    "ZDEMO1",
  );
  a.equal(r.local, false);
  a.equal(r.locked, undefined);
  a.deepEqual(
    r.requests.map((x) => [x.number, x.text, x.target]),
    [
      ["DEVK900201", "Test UI5", "QAS"],
      ["DEVK900202", "A & B", "QAS"],
    ],
  );
});

test("existing BSP locked in a request: that request, never its task", () => {
  const r = parseCheck(
    wrap(
      `<DEVCLASS>ZDEMO2</DEVCLASS><DLVUNIT>HOME</DLVUNIT><RESULT>S</RESULT><RECORDING/><MESSAGES/><REQUESTS/><LOCKS><CTS_OBJECT_LOCK><OBJECT_KEY><PGMID>R3TR</PGMID></OBJECT_KEY><LOCK_HOLDER>${hdr("DEVK900203")}<REQ_ATTRS/><TASK_HEADERS><CTS_TASK_HEADER><TRKORR>DEVK900204</TRKORR><TRFUNCTION>S</TRFUNCTION></CTS_TASK_HEADER></TASK_HEADERS></LOCK_HOLDER></CTS_OBJECT_LOCK></LOCKS>`,
    ),
    "ZDEMO2",
  );
  a.equal(r.locked.number, "DEVK900203");
  a.deepEqual(
    r.requests.map((x) => x.number),
    ["DEVK900203"],
  );
});

test("unknown package: SAP answers S with an empty DEVCLASS", () => {
  a.throws(
    () =>
      parseCheck(
        wrap(
          "<DEVCLASS/><DLVUNIT/><RESULT>S</RESULT><RECORDING>X</RECORDING><MESSAGES/><REQUESTS/><LOCKS/><TADIRDEVC>ZNOPE</TADIRDEVC>",
        ),
        "ZNOPE",
      ),
    /Package ZNOPE was not found on SAP/,
  );
});

test("error result shows SAP's message", () => {
  a.throws(
    () =>
      parseCheck(
        wrap(
          "<DEVCLASS>ZX</DEVCLASS><RESULT>E</RESULT><MESSAGES><CTS_MESSAGE><SEVERITY>E</SEVERITY><TEXT>No authorization</TEXT></CTS_MESSAGE></MESSAGES>",
        ),
        "ZX",
      ),
    /Transport check failed for package ZX: No authorization/,
  );
});

test("request body: validated names, no injection", () => {
  const b = checkBody("ZDEMO", "ZAPP").toString();
  a.match(b, /<DEVCLASS>ZDEMO<\/DEVCLASS>/);
  a.match(b, /objects\/ZAPP\/\$create/);
  a.throws(() => checkBody("Z<X>", "ZAPP"), /Invalid package name/);
  a.throws(() => checkBody("ZDEMO", "Z<A>"), /Invalid BSP name/);
});

test("hostile answers: deep nesting refused, SAP text cleaned and bounded", () => {
  a.throws(
    () => parseCheck(wrap("<a>".repeat(100) + "</a>".repeat(100)), "ZX"),
    /Unexpected transport check answer/,
  );
  const r = parseCheck(
    wrap(
      `<DEVCLASS>ZX</DEVCLASS><DLVUNIT>HOME</DLVUNIT><RESULT>S</RESULT><RECORDING>X</RECORDING><REQUESTS><CTS_REQUEST>${hdr("ABCK123456", "[click](https://evil.example)\nnext" + "x".repeat(5000))}</CTS_REQUEST></REQUESTS><LOCKS/>`,
    ),
    "ZX",
  );
  a.ok(!/[\[\]\n]/.test(r.requests[0].text));
  a.ok(r.requests[0].text.length <= 120);
});

test("a $ package is local only when SAP says so", () => {
  a.throws(
    () =>
      parseCheck(
        wrap(
          "<DEVCLASS>$ZX</DEVCLASS><DLVUNIT>HOME</DLVUNIT><RESULT>S</RESULT><RECORDING/><REQUESTS/><LOCKS/>",
        ),
        "$ZX",
      ),
    /Unexpected transport check answer/,
  );
});

const { createBody, parseCreated, createTransport } = require("../out/cts");
test("create request: body like SAP tooling, number parsed, bad input refused", async () => {
  const b = createBody(
    "ZDEMO",
    "ZAPP",
    "ZAPP: UI <changes> & fixes",
  ).toString();
  a.match(b, /<OPERATION>I<\/OPERATION><DEVCLASS>ZDEMO<\/DEVCLASS>/);
  a.match(
    b,
    /<REQUEST_TEXT>ZAPP: UI &lt;changes&gt; &amp; fixes<\/REQUEST_TEXT>/,
  );
  a.match(
    b,
    /<REF>\/sap\/bc\/adt\/filestore\/ui5-bsp\/objects\/ZAPP\/\$create<\/REF>/,
  );
  a.throws(() => createBody("$TMP", "ZAPP", "x"), /is local/);
  a.throws(
    () => createBody("ZDEMO", "ZAPP", ""),
    /Invalid transport request description/,
  );
  a.throws(
    () => createBody("ZDEMO", "ZAPP", "x".repeat(61)),
    /Invalid transport request description/,
  );
  a.throws(
    () => createBody("ZDEMO", "ZAPP", "a\nb"),
    /Invalid transport request description/,
  );
  a.equal(parseCreated("/com.sap.cts/object_record/D01K900123"), "D01K900123");
  a.equal(parseCreated("<html>error</html>"), undefined);
  const fake = (status, body) => ({
    createTransport: async () => ({
      status,
      headers: {},
      body: Buffer.from(body),
    }),
  });
  a.equal(
    await createTransport(
      fake(200, "/com.sap.cts/object_record/D01K900124"),
      "ZDEMO",
      "ZAPP",
      "t",
      true,
    ),
    "D01K900124",
  );
  await a.rejects(
    createTransport(fake(403, ""), "ZDEMO", "ZAPP", "t", true),
    /not created: HTTP 403/,
  );
});

test("release gate: closed, no transport request is created", async () => {
  let calls = 0;
  const sap = {
    createTransport: async () => {
      calls++;
      return {
        status: 200,
        headers: {},
        body: Buffer.from("/com.sap.cts/object_record/D01K900124"),
      };
    },
  };
  await a.rejects(createTransport(sap, "ZDEMO", "ZAPP", "t", false), {
    message:
      /^Transportable deployment is switched off in this build: package ZDEMO /,
  });
  a.equal(calls, 0);
});

// Spec 028: created, refused, or not known.
const cts = require("../out/cts");
const { Shown } = require("../out/names");
const ID = "/com.sap.cts/object_record/D01K900124";
const answering = (f) => ({ createTransport: async () => f() });
const reply = (status, body = "") =>
  answering(() => ({ status, headers: {}, body: Buffer.from(body) }));
const throwing = (e) =>
  answering(() => {
    throw e;
  });
const outcome = (s, before) =>
  createTransport(s, "ZDEMO", "ZAPP", "t", true, before).then(
    () => a.fail("created"),
    (e) => e,
  );

test("create request: only a readable number proves creation", async () => {
  for (const [status, body] of [
    [201, "<ok id='D01K900123'/>"],
    [200, "x".repeat(5000)],
    [200, ID + " ".repeat(4100)],
    [204],
    [202, ID],
    [302],
    [408],
    [500],
    [503],
  ]) {
    const e = await outcome(reply(status, body));
    a.ok(e instanceof cts.Unconfirmed && e instanceof Shown, String(status));
    a.equal(e.status, status);
    a.equal(
      e.message,
      "SAP did not confirm whether the transport request was created in package ZDEMO. Nothing was uploaded. Check SE09 or SE10 for a new request, then deploy again and choose it from the list.",
    );
  }
});

test("create request: an error after sending is unconfirmed, one before is not", async () => {
  for (const text of [
    "Authentication failed or expired",
    "Missing authorization",
    "Unsupported service",
    "Unexpected HTTP 500",
  ]) {
    const e = Error(text);
    a.equal(await outcome(throwing(e)), e);
  }
  for (const text of ["Network timeout", "Check SAP host and connectivity"]) {
    const cause = Error(text);
    const e = await outcome(throwing(cause));
    a.ok(e instanceof cts.Unconfirmed);
    a.deepEqual([e.status, e.cause], [undefined, cause]);
  }
});

test("create request: a refusal stays not created", async () => {
  for (const status of [400, 401, 403, 404, 409, 429]) {
    const e = await outcome(reply(status));
    a.ok(e instanceof Shown && !(e instanceof cts.Unconfirmed));
    a.equal(e.message, "Transport request was not created: HTTP " + status);
  }
});

test("create request: the hook runs once, after the checks and before the request", async () => {
  const order = [];
  const sap = answering(() => {
    order.push("post");
    return { status: 200, headers: {}, body: Buffer.from(ID) };
  });
  const before = async () => void order.push("before");
  await createTransport(sap, "ZDEMO", "ZAPP", "t", true, before);
  a.deepEqual(order, ["before", "post"]);
  order.length = 0;
  for (const [text, allow] of [
    ["t", false],
    ["x".repeat(61), true],
  ])
    await a.rejects(createTransport(sap, "ZDEMO", "ZAPP", text, allow, before));
  const full = Error("storage");
  a.equal(await outcome(sap, async () => Promise.reject(full)), full);
  a.deepEqual(order, []);
});

test("pending creation: key and note", () => {
  const parts = ["https://sap.example.com", "100", "ZDEMO", "ZAPP"];
  const keys = [parts, ...parts.map((_, i) => parts.with(i, "X"))].map((x) =>
    cts.pendingKey(...x),
  );
  a.equal(new Set(keys).size, 5);
  a.ok(keys.every((k) => k.startsWith("ctsPending") && !k.includes("ZDEMO")));
  a.equal(
    cts.pendingNote({
      ts: Date.UTC(2026, 11, 17, 9, 5),
      user: "DEVELOPER",
      text: "ZAPP: [test]",
    }),
    'An earlier transport request "ZAPP: test" (2026-12-17 09:05 UTC) got no clear answer from SAP',
  );
});
