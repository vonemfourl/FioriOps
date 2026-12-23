const test = require("node:test");
const a = require("node:assert/strict");
const { afterPreload, onlyPreload, whyNot } = require("../out/artifact.js");
const { plan } = require("../out/core.js");
const { digests, preload } = require("../out/build.js");

const files = new Map([
  ["Component.js", Buffer.from("sap.ui.define([]);")],
  ["i18n/i18n.properties", Buffer.from("a=1")],
  ["logo.png", Buffer.from([1, 2, 3])],
  [preload, Buffer.from("built")],
]);
const index = digests(files),
  base = { index, build: "b" };
const facts = (o = {}) => {
  const remote = { ...index, [preload]: "x".repeat(64), ...o.remote };
  const local = o.files ?? files;
  return {
    plan: plan(local, "b", remote, o.noBase ? undefined : base, o.full),
    files: local,
    remote,
    base: o.noBase ? undefined : base,
    source: "webapp",
    partial: false,
    unfinished: false,
    ...o.set,
  };
};

test("the preload alone may be replaced when everything else is equal", () => {
  a.equal(whyNot(facts()), undefined);
  const p = onlyPreload(facts().plan, files);
  a.deepEqual([p.upload, p.conflicts, p.replaced], [[preload], [], [preload]]);
  a.equal(p.bytes, 5);
  // Only the preload's entry moves.
  a.deepEqual(afterPreload(base, "new").index, { ...index, [preload]: "new" });
});

test("the preload alone is refused without complete evidence", () => {
  const without = (n) => new Map([...files].filter(([k]) => k !== n));
  for (const [why, o] of [
    [/not finished/, { set: { unfinished: true } }],
    [/no deployment record/, { noBase: true }],
    [/no deployment record/, { full: true }],
    [/inputs FioriOps cannot check/, { set: { source: "dist" } }],
    [/inputs FioriOps cannot check/, { set: { rebuild: "custom tasks" } }],
    [/selected files only/, { set: { partial: true } }],
    [
      /does not have.*view\/Main\.view\.xml/,
      {
        remote: { "view/Main.view.xml": "y" },
      },
    ],
    [/does not have.*Component\.js/, { files: without("Component.js") }],
    [/not the same: logo\.png/, { remote: { "logo.png": "y" } }],
    [/not the same: logo\.png/, { remote: { "logo.png": undefined } }],
    [/is not on SAP/, { remote: { [preload]: undefined } }],
    [/not the only file/, { remote: { [preload]: index[preload] } }],
  ])
    a.match(whyNot(facts(o)) ?? "allowed", why);
});

test("files SAP keeps that no preload holds do not stand in the way", () => {
  a.equal(
    whyNot(facts({ remote: { "old.png": "y", "Component-dbg.js": "y" } })),
    undefined,
  );
});
