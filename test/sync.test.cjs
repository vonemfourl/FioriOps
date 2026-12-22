const test = require("node:test"),
  a = require("node:assert/strict");
const { classify, classifyAll } = require("../out/sync");

/**
 * The expected state, written as a table: a row per B, a column per R, and
 * per cell the states for L = unknown, absent, d1, d2, d3.
 * ? unknown, = unchanged, f first, l local, r remote, c conflict.
 */
const LETTER = {
  "?": "unknown",
  "=": "unchanged",
  f: "first",
  l: "local",
  r: "remote",
  c: "conflict",
};
const SIDES = [undefined, null, "d1", "d2", "d3"];
const TABLE = [
  // R:  unknown  absent   d1       d2       d3
  ["?????", "?=fff", "?f=ff", "?ff=f", "?fff="], // B unknown
  ["?????", "?=lll", "?r=cc", "?rc=c", "?rcc="], // B absent
  ["?????", "?=rcc", "?l=ll", "?cr=c", "?crc="], // B d1
  ["?????", "?=crc", "?c=rc", "?ll=l", "?ccr="], // B d2
  ["?????", "?=ccr", "?c=cr", "?cc=r", "?lll="], // B d3
];
test("classify: every combination of unknown, absent and three digests has one state", () => {
  let n = 0;
  const seen = new Set();
  SIDES.forEach((b, i) =>
    SIDES.forEach((r, j) =>
      SIDES.forEach((l, k) => {
        const v = classify(b, l, r);
        a.equal(v.state, LETTER[TABLE[i][j][k]], [b, l, r].join("/"));
        seen.add(v.state);
        n++;
      }),
    ),
  );
  a.equal(n, 125);
  a.equal(seen.size, 6);
});
test("classify: the kinds", () => {
  for (const [b, l, r, kind] of [
    [null, "x", "y", "add-add"],
    ["b", "x", null, "edit-delete"],
    ["b", null, "y", "delete-edit"],
    ["b", "x", "y", "edit-edit"],
    ["b", "b", null, "remove"],
    ["b", "b", "y", "modify"],
    [null, null, "y", "add"],
    ["b", null, "b", "remove"],
    ["b", "x", "b", "modify"],
    [null, "x", null, "add"],
    ["b", "x", "x", "converged"],
    ["x", "x", "x", "same"],
    [undefined, "x", "x", "same"],
    ["b", null, null, "gone"],
    [undefined, null, "y", "sap-only"],
    [undefined, "x", null, "local-only"],
    [undefined, "x", "y", "different"],
  ])
    a.equal(classify(b, l, r).kind, kind, [b, l, r].join("/"));
});
test("classifyAll: the union of the paths; a missing side is unknown, not empty", () => {
  const s = classifyAll({
    local: { a: "1", __proto__x: "1" },
    remote: { b: "2" },
    common: { gone: "3" },
    kept: {},
  });
  a.deepEqual([...s.keys()].sort(), ["__proto__x", "a", "b", "gone"]);
  a.equal(s.get("gone").kind, "gone");
  for (const v of classifyAll({
    local: { a: "1" },
    remote: undefined,
    common: {},
  }).values())
    a.equal(v.state, "unknown");
  const first = classifyAll({
    local: { a: "1" },
    remote: { a: "2", b: "1" },
    common: undefined,
  });
  a.deepEqual(
    [...first.values()].map((v) => v.state),
    ["first", "first"],
  );
  // A name of Object.prototype is a file like any other.
  a.equal(
    classifyAll({ local: { toString: "1" }, remote: {}, common: {} }).get(
      "toString",
    ).kind,
    "add",
  );
});
test("classifyAll: a file only on SAP is a remote change only when the baseline shows it is new", () => {
  const of = (kept) =>
    classifyAll({ local: {}, remote: { x: "2" }, common: {}, kept }).get("x");
  a.deepEqual(of({ x: "2" }), { state: "local", kind: "remove" });
  a.deepEqual(of({ x: "1" }), { state: "remote", kind: "add" });
  a.deepEqual(of({}), { state: "remote", kind: "add" });
  // Baselines up to 0.3.6 did not record these files.
  a.deepEqual(of(undefined), { state: "first", kind: "sap-only" });
});
