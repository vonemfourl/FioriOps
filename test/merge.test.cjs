const test = require("node:test"),
  a = require("node:assert/strict");
const { merge3, MAX_LINES, isMarker } = require("../out/merge");
const t = (...l) => l.join("\n") + "\n";
const BASE = t("1", "2", "3", "4", "5", "6", "7", "8");
const swap = (s, from, to) => s.replace(from + "\n", to);

test("merge3: changes in different places need no marker, whichever side has them", () => {
  const l = swap(BASE, "2", "two\n"),
    s = swap(swap(BASE, "7", ""), "5", "5\n5b\n");
  const want = t("1", "two", "3", "4", "5", "5b", "6", "8");
  a.deepEqual(merge3(BASE, l, s), { text: want, conflicts: 0 });
  a.deepEqual(merge3(BASE, s, l), { text: want, conflicts: 0 });
  a.equal(merge3(BASE, BASE, s).text, s);
  a.equal(merge3(BASE, l, BASE).text, l);
});
test("merge3: the same change on both sides is taken once", () => {
  const x = swap(BASE, "4", "four\n");
  a.deepEqual(merge3(BASE, x, x), { text: x, conflicts: 0 });
});
test("merge3: changes that meet give one block with the three versions", () => {
  const m = merge3(
    BASE,
    swap(BASE, "4", "mine\n"),
    swap(BASE, "4", "theirs\n"),
  );
  a.equal(m.conflicts, 1);
  a.equal(
    m.text,
    t(
      "1",
      "2",
      "3",
      "<<<<<<< Local",
      "mine",
      "||||||| Base",
      "4",
      "=======",
      "theirs",
      ">>>>>>> SAP",
      "5",
      "6",
      "7",
      "8",
    ),
  );
  a.equal(m.text.split("\n").filter(isMarker).length, 4);
  // Deleted here, changed there.
  a.equal(
    merge3(BASE, swap(BASE, "4", ""), swap(BASE, "4", "x\n")).conflicts,
    1,
  );
  // Neighbouring lines.
  a.equal(
    merge3(BASE, swap(BASE, "4", "x\n"), swap(BASE, "5", "y\n")).conflicts,
    1,
  );
});
test("merge3: insertions conflict at one place and merge at two", () => {
  const at = (n, x) => swap(BASE, n, n + "\n" + x + "\n");
  a.equal(merge3(BASE, at("3", "a"), at("3", "b")).conflicts, 1);
  a.deepEqual(merge3(BASE, at("2", "a"), at("6", "b")), {
    text: t("1", "2", "a", "3", "4", "5", "6", "b", "7", "8"),
    conflicts: 0,
  });
});
test("merge3: CRLF reads as LF; a missing last line end and empty texts", () => {
  const crlf = (s) => s.replace(/\n/g, "\r\n");
  a.equal(
    merge3(BASE, crlf(swap(BASE, "1", "one\n")), BASE).text,
    swap(BASE, "1", "one\n"),
  );
  a.equal(merge3("a\nb\nc", "a\nb\nc\n", "x\nb\nc").text, "x\nb\nc\n");
  a.deepEqual(merge3("", "", ""), { text: "", conflicts: 0 });
  a.equal(merge3("", "mine", "theirs").conflicts, 1);
});
test("merge3: random edits: one side only gives that side; no line of a side is lost", () => {
  let seed = 7;
  const rnd = (n) => (seed = (seed * 1103515245 + 12345) % 2147483648) % n;
  const edit = (x, tag) => {
    const y = [...x];
    for (let i = 0; i < 1 + rnd(4); i++)
      y.splice(rnd(y.length), rnd(3), tag + rnd(1000));
    return y;
  };
  for (let k = 0; k < 300; k++) {
    const b = Array.from({ length: 5 + rnd(30) }, () => "l" + rnd(12));
    const l = edit(b, "L"),
      s = edit(b, "S");
    const J = (x) => x.join("\n");
    a.equal(merge3(J(b), J(l), J(b)).text, J(l));
    a.equal(merge3(J(b), J(b), J(s)).text, J(s));
    const m = merge3(J(b), J(l), J(s)).text.split("\n");
    for (const x of [...l, ...s].filter((x) => /^[LS]/.test(x)))
      a.ok(m.includes(x), x);
  }
});
test("merge3: a side with too many lines is not merged", () => {
  a.equal(merge3("a", "a\n".repeat(MAX_LINES), "a"), undefined);
});
test("merge3: one empty line added or removed on one side is kept (review S1)", () => {
  const base = "a\nb\nc\nd\ne";
  for (const theirs of ["a\n\nb\nc\nd\ne", "a\nb\nc\nd\n\ne"]) {
    a.equal(merge3(base, base, theirs).text, theirs);
    a.equal(merge3(base, theirs, base).text, theirs);
  }
  const mine = "a\nb\nc\nd\nE";
  a.deepEqual(merge3(base, mine, "a\n\nb\nc\nd\ne"), {
    text: "a\n\nb\nc\nd\nE",
    conflicts: 0,
  });
  a.equal(merge3("a\n\nb", "a\n\nb", "a\nb").text, "a\nb");
});
