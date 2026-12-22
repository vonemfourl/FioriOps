// The transport list: what is read from it, and what it proves about one
// application. The view is in test/live.test.cjs. No live answer was seen:
// the documents here follow open-source ADT clients.
const test = require("node:test"),
  a = require("node:assert/strict"),
  fs = require("node:fs");
const { parseRequests, listRequests } = require("../out/cts");
const { classify, evidenceText, SUBMITTED } = require("../out/transports");

const R = "D01K900001",
  T = "D01K900002";
const obj = (name, type = "WAPA", pgmid = "R3TR") =>
  `<tm:abap_object tm:pgmid="${pgmid}" tm:type="${type}" tm:name="${name}"/>`;
const task = (n, body = "") =>
  `<tm:task tm:number="${n}" tm:owner="DEVELOPER" tm:status="D">${body}</tm:task>`;
const request = (n, body = "", more = 'tm:status="D"') =>
  `<tm:request tm:number="${n}" tm:owner="DEVELOPER" tm:desc="Fix &amp; go" ${more}>${body}</tm:request>`;
const root = (body, box = "modifiable") =>
  `<?xml version="1.0"?><tm:root xmlns:tm="http://www.sap.com/cts/adt/tm"><tm:workbench><tm:target tm:name="Q01"><tm:${box}>${body}</tm:${box}></tm:target></tm:workbench></tm:root>`;
const list = (body, box) => parseRequests(root(body, box));

test("requests, tasks and objects are read, with or without a prefix", () => {
  const xml = root(request(R, obj("ZOTHER") + task(T, obj("ZAPP"))));
  for (const x of [
    xml,
    xml.replaceAll("tm:", "").replace(/ xmlns:tm="[^"]*"| xmlns="[^"]*"/, ""),
  ]) {
    const l = parseRequests(x);
    a.deepEqual([l.complete, l.dropped, l.requests.length], [true, 0, 1]);
    const [r] = l.requests;
    a.deepEqual(
      [r.number, r.desc, r.owner, r.status, r.target, r.modifiable],
      [R, "Fix & go", "DEVELOPER", "D", "Q01", true],
    );
    a.deepEqual(r.objects, [{ pgmid: "R3TR", type: "WAPA", name: "ZOTHER" }]);
    a.deepEqual(r.tasks, [
      {
        number: T,
        owner: "DEVELOPER",
        status: "D",
        objects: [{ pgmid: "R3TR", type: "WAPA", name: "ZAPP" }],
      },
    ]);
  }
  a.equal(list(request(R), "released").requests[0].modifiable, false);
  a.equal(list(request(R, "", 'tm:status="R"')).requests[0].modifiable, false);
  a.deepEqual(parseRequests("<root/>"), {
    requests: [],
    complete: true,
    dropped: 0,
  });
});
test("every bound of the list holds", () => {
  const unsafe = /^The transport list could not be read safely\.$/;
  const bad = (xml) => a.throws(() => parseRequests(xml), { message: unsafe });
  bad("<a>" + " ".repeat(1024 * 1024) + "</a>");
  bad("<a>".repeat(65) + "</a>".repeat(65));
  a.ok(parseRequests("<a>".repeat(64) + "</a>".repeat(64)));
  bad(root(request(R, "", `tm:target="${"x".repeat(257)}"`)));
  for (const x of [
    "",
    "text",
    "<a>",
    "<a></b>",
    "</a>",
    "<!DOCTYPE x><a/>",
    '<a b="1',
  ])
    bad(x);
  const n = (i) => "D01K" + String(100000 + i);
  const many = list(
    Array.from({ length: 501 }, (_, i) => request(n(i))).join(""),
  );
  a.deepEqual([many.requests.length, many.complete], [500, false]);
  // Without prefixes and owners, to stay below the size limit.
  const small = (f, k) => Array.from({ length: k }, (_, i) => f(i)).join("");
  const tasks = parseRequests(
    `<r><request number="${R}">${small((i) => `<task number="${n(i)}"/>`, 2001)}</request></r>`,
  );
  a.deepEqual([tasks.requests[0].tasks.length, tasks.complete], [2000, false]);
  const objects = parseRequests(
    `<r><request number="${R}">${small(() => '<abap_object type="X"/>', 20001)}</request></r>`,
  );
  a.deepEqual(
    [objects.requests[0].objects.length, objects.complete],
    [20000, false],
  );
});
test("numbers that are none are left out and counted; texts are plain", () => {
  const l = list(
    request("../x", obj("ZAPP")) +
      request(R, task("bad", obj("ZAPP")), 'tm:target="[a](command:b)"'),
  );
  a.equal(l.dropped, 2);
  a.equal(l.requests.length, 1);
  a.doesNotMatch(l.requests[0].target, /[[\]]/);
  // The object of the unknown task is nobody's.
  a.equal(l.requests[0].objects, undefined);
  a.equal(l.complete, false);
});
test("each evidence class, with its reason", () => {
  const c = (l, r = R, b = "ZAPP") => classify(l, r, b);
  const eq = (e, cls, why) => {
    a.deepEqual([e.cls, e.why], [cls, why]);
    const text = evidenceText(R, e);
    if (cls === "unknown" || cls === "partial evidence")
      a.ok(
        text.endsWith(
          "Check request D01K900001 in SE09 or SE10 (Display objects of the request and its tasks).",
        ),
      );
  };
  eq(
    c(list(request(R, obj("ZAPP")))),
    "confirmed",
    "R3TR WAPA ZAPP in request " + R,
  );
  const inTask = c(list(request(R, task(T, obj("ZAPP")))));
  eq(inTask, "confirmed", "R3TR WAPA ZAPP in task " + T);
  a.equal(inTask.where, T);
  const two = list(request(R, obj("ZAPP") + task(T, obj("ZTWO"))));
  eq(c(two, R, "ZTWO"), "confirmed", "R3TR WAPA ZTWO in task " + T);
  for (const b of ["ZTW", "ZTHREE", "ZAPP2"])
    eq(
      c(two, R, b),
      "missing from complete listing",
      "R3TR WAPA " + b + " is not listed in the request or its tasks",
    );
  // The same name as another kind of object is no evidence.
  a.equal(
    c(list(request(R, obj("ZAPP", "PROG")))).cls,
    "missing from complete listing",
  );
  eq(
    c(list(request(R, obj("ZOTHER") + task(T)))),
    "partial evidence",
    "no objects are listed for task " + T,
  );
  eq(
    c(list(request(R))),
    "partial evidence",
    "no objects are listed for the request",
  );
  eq(
    c(list(request(R, obj("ZAPP      Component.js", "WAPP", "LIMU")))),
    "partial evidence",
    "only parts of ZAPP are listed, in request " + R,
  );
  const cut = { ...list(request(R, obj("ZOTHER"))), complete: false };
  eq(c(cut), "partial evidence", "the list was not read whole");
  a.equal(
    c({ ...list(request(R, obj("ZAPP"))), complete: false }).cls,
    "partial evidence",
  );
  eq(
    c(list(request(T))),
    "unknown",
    "not in your list of modifiable requests (released, owned by someone else, or not listed)",
  );
  eq(
    c({ ...cut, requests: [] }),
    "unknown",
    "not in the part of the list that was read",
  );
  eq(c(undefined), "unknown", "the transport list could not be read");
  a.match(SUBMITTED, /proves only that it was submitted/);
});
test("the list is one GET for the user of the connection", async () => {
  const asked = [];
  const s = {
    read: async (path, accept) => {
      asked.push([path, accept]);
      return { status: 200, headers: {}, body: Buffer.from(root(request(R))) };
    },
  };
  a.equal((await listRequests(s, "dev&x")).requests.length, 1);
  a.deepEqual(asked, [
    [
      "/sap/bc/adt/cts/transportrequests?user=DEV%26X&targets=true",
      "application/vnd.sap.adt.transportorganizer.v1+xml",
    ],
  ]);
  await a.rejects(
    listRequests({ read: async () => ({ status: 404 }) }, "X"),
    /^Shown: This SAP system does not list transport requests\.|does not list/,
  );
});
test("no command releases, reassigns or deletes a request", () => {
  const { commands } = JSON.parse(
    fs.readFileSync("package.json", "utf8"),
  ).contributes;
  for (const c of commands)
    a.doesNotMatch(c.command + " " + c.title, /release|reassign|delete/i);
  const js = fs.readFileSync("src/transports.ts", "utf8");
  a.doesNotMatch(js, /\.write\(|createTransport|recalculateAppIndex/);
});
module.exports = { R, T, obj, task, request, root };
