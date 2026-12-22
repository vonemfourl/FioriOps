// Merge with SAP and the stored common versions, through the registered
// commands against Simulation (test/vscode-fake.cjs). Nothing talks to SAP.
const test = require("node:test"),
  a = require("node:assert/strict"),
  fs = require("node:fs"),
  os = require("node:os"),
  path = require("node:path");
const { editor, load } = require("./vscode-fake.cjs");
const { digest, preload } = require("../out/build");
const { key } = require("../out/core");

const FILE = "controller/Main.controller.js";
const BODY =
  ["// MARKERTEXT", "const a = 1;", "const b = 2;", "const c = 3;"].join("\n") +
  "\nconst d = 4;\nconst e = 5;\n";
const MINE = BODY.replace("a = 1", "a = 10"),
  THEIRS = BODY.replace("e = 5", "e = 50"),
  BOTH = MINE.replace("e = 5", "e = 50");
const target = { system: "SIM", client: "000", bsp: "ZAPP" };
const remoteKey = "remote" + key(target),
  bodiesKey = "bodies" + key(target);

/** An application deployed to Simulation from an editor with the setting. */
async function setup(t, o = {}) {
  const ws = fs.mkdtempSync(path.join(os.tmpdir(), "fdm-merge-"));
  t.after(() => fs.rmSync(ws, { recursive: true, force: true }));
  const root = path.join(ws, "freestyle");
  fs.cpSync(path.resolve("test/freestyle"), root, { recursive: true });
  fs.symlinkSync(
    path.resolve("node_modules"),
    path.join(root, "node_modules"),
    process.platform === "win32" ? "junction" : "dir",
  );
  const at = (n) => path.join(root, "webapp", ...n.split("/"));
  for (const [n, text] of Object.entries({ [FILE]: BODY, ...o.files })) {
    fs.mkdirSync(path.dirname(at(n)), { recursive: true });
    fs.writeFileSync(at(n), text);
  }
  const ed = editor(ws);
  const st = ed.ctx.workspaceState;
  ed.settings["fdm.keepCommonVersions"] = o.keep ?? true;
  if (o.remote) ed.vscode.env.remoteName = o.remote;
  const { api } = load(ed);
  await api.refresh;
  ed.answers.push("Simulation", 0, "$TMP", "New BSP", "ZAPP", "App");
  ed.answers.push("Continue");
  await ed.run("fdm.full", { label: "", root });
  a.equal(ed.answers.length, 0, JSON.stringify(ed.asked));
  const store = path.join(ed.ctx.globalStorageUri.fsPath, "content-v1");
  const x = { ed, root, st, at, store };
  x.baseKey = st.keys().find((k) => st.get(k)?.index?.[FILE]);
  x.base = () => st.get(x.baseKey);
  /** A teammate's change of one file on (simulated) SAP. */
  x.sap = async (text, n = FILE) => {
    const b = Buffer.from(text);
    await st.update(remoteKey, { ...st.get(remoteKey), [n]: digest(b) });
    await st.update(bodiesKey, {
      ...st.get(bodiesKey),
      [n]: b.toString("base64"),
    });
  };
  x.preview = async () => {
    ed.answers.push("Simulation");
    await ed.run("fdm.preview", { label: "", root });
    a.equal(ed.answers.length, 0);
  };
  x.row = (n = FILE) =>
    ed
      .rows()
      .flatMap((r) => r.children ?? [])
      .find((r) => r.label === n);
  x.group = (n = FILE) =>
    ed.rows().find((g) => g.children?.some((r) => r.label === n))?.label ?? "";
  /** Both sides changed, compared and the merge started. */
  x.start = async (mine = MINE, theirs = THEIRS) => {
    fs.writeFileSync(at(FILE), mine);
    await x.sap(theirs);
    await x.preview();
    ed.messages.length = ed.executed.length = 0;
    await ed.run("fdm.merge", x.row());
    return x.open();
  };
  /** The message with the buttons, and the draft that is open. */
  x.open = () => {
    const m = ed.messages.findLast((y) =>
      y.buttons.includes("Accept Merge Result"),
    );
    const d = drafts(x);
    return { m, draft: d.at(-1), drafts: d };
  };
  x.said = (re) => ed.messages.some((m) => re.test(m.text));
  return x;
}
const drafts = (x) => {
  const dir = path.join(x.ed.ctx.globalStorageUri.fsPath, "merge");
  return !fs.existsSync(dir)
    ? []
    : fs
        .readdirSync(dir)
        .map((d) => path.join(dir, d, path.basename(FILE)))
        .sort((p, q) => fs.statSync(p).mtimeMs - fs.statSync(q).mtimeMs);
};
const read = (f) => fs.readFileSync(f, "utf8");

test("merge: both changes land in the draft; accept writes the project and the baseline, never SAP", async (t) => {
  const x = await setup(t);
  a.ok(fs.existsSync(x.store));
  const { m, draft } = await x.start();
  a.match(m.text, /^Both changes are in the draft of controller\/Main/);
  a.equal(read(draft), BOTH);
  a.equal(read(x.at(FILE)), MINE, "nothing written before Accept");
  const diffs = x.ed.executed.filter((e) => e.name === "vscode.diff");
  a.deepEqual(
    diffs.map((d) => d.args[2].replace(/^.*: /, "")),
    [FILE + " (Base ↔ Local)", FILE + " (Base ↔ SAP)"],
  );
  a.equal(x.ed.text(diffs[0].args[0]), BODY);
  a.equal(x.ed.text(diffs[1].args[1]), THEIRS);
  const before = structuredClone(x.st.get(remoteKey)),
    old = x.base();
  await x.ed.click(m, "Accept Merge Result");
  a.ok(x.said(/^Merged into webapp\/controller\/Main\.controller\.js\./));
  a.equal(read(x.at(FILE)), BOTH);
  a.deepEqual(drafts(x), []);
  a.deepEqual(x.st.get(remoteKey), before, "SAP is not written");
  a.deepEqual(x.base(), {
    ...old,
    index: { ...old.index, [FILE]: digest(Buffer.from(THEIRS)) },
  });
  a.match(x.group(), /^Upload/, "listed as a local change at once");
  await x.preview();
  a.match(x.group(), /^Upload/);
  a.ok(!x.ed.rows().some((r) => /^Conflicts/.test(r.label)));
  // A further edit is an ordinary local change; it deploys with the merge.
  fs.writeFileSync(x.at(FILE), BOTH + "// later\n");
  x.ed.answers.push("Simulation", "Continue");
  await x.ed.run("fdm.incremental", { label: "", root: x.root });
  a.equal(x.ed.answers.length, 0);
  a.equal(
    Buffer.from(x.st.get(bodiesKey)[FILE], "base64").toString(),
    BOTH + "// later\n",
  );
  // FR-014: no content in the state or the log.
  const kept = [x.st, x.ed.ctx.globalState]
    .flatMap((s) =>
      s
        .keys()
        .filter((k) => k !== bodiesKey)
        .map((k) => s.get(k)),
    )
    .concat(x.ed.log);
  a.ok(!JSON.stringify(kept).includes("MARKERTEXT"));
});
test("merge: overlapping changes are marked; accept waits until they are resolved and saved", async (t) => {
  const x = await setup(t);
  const { m, draft } = await x.start(MINE, BODY.replace("a = 1", "a = 7"));
  a.match(m.text, /^1 conflict to resolve in the draft/);
  a.match(
    read(draft),
    /<<<<<<< Local\nconst a = 10;\n\|{7} Base\nconst a = 1;\n=======\nconst a = 7;\n>>>>>>> SAP\n/,
  );
  await x.ed.click(m, "Accept Merge Result");
  a.ok(x.said(/^Resolve the conflict markers in the draft first\.$/));
  a.equal(read(x.at(FILE)), MINE);
  const docs = x.ed.vscode.workspace.textDocuments;
  docs.push({
    uri: x.ed.vscode.Uri.file(draft),
    isDirty: true,
    version: 1,
  });
  fs.writeFileSync(draft, BODY.replace("a = 1", "a = 17"));
  await x.ed.run("fdm.acceptMerge");
  a.ok(x.said(/^Save the merge draft first\.$/));
  a.equal(read(x.at(FILE)), MINE);
  docs.length = 0;
  // From the button above the draft, which passes the editor's address.
  await x.ed.run("fdm.acceptMerge", x.ed.vscode.Uri.file(draft));
  a.equal(read(x.at(FILE)), BODY.replace("a = 1", "a = 17"));
});
test("merge: a side that changed since keeps the draft; Merge Again uses the sides as they are now", async (t) => {
  const x = await setup(t);
  const first = await x.start();
  const base = structuredClone(x.base());
  fs.writeFileSync(x.at(FILE), MINE.replace("b = 2", "b = 20"));
  await x.ed.click(first.m, "Accept Merge Result");
  const no = x.ed.messages.at(-1);
  a.match(
    no.text,
    /^webapp\/controller\/Main\.controller\.js changed here since the merge started\. Your draft is kept: merge again\.$/,
  );
  a.equal(read(first.draft), BOTH);
  a.deepEqual(x.base(), base);
  a.equal(read(x.at(FILE)), MINE.replace("b = 2", "b = 20"));
  await x.sap(THEIRS.replace("d = 4", "d = 40"));
  await x.ed.run("fdm.acceptMerge");
  a.match(x.ed.messages.at(-1).text, /merge again/);
  await x.ed.click(no, "Merge Again");
  const second = x.open();
  a.equal(second.drafts.length, 2, "the refused draft is kept");
  const all = BOTH.replace("b = 2", "b = 20").replace("d = 4", "d = 40");
  a.equal(read(second.draft), all);
  await x.ed.click(second.m, "Accept Merge Result");
  a.equal(read(x.at(FILE)), all);
  a.deepEqual(drafts(x), []);
  // SAP changed after the preview: the rows on screen are void, not wrong.
  a.equal(x.ed.rows()[0].label, "Comparison out of date");
  await x.preview();
  a.match(x.group(), /^Upload/);
});
test("merge: SAP changed since: refused, nothing written", async (t) => {
  const x = await setup(t);
  const { m, draft } = await x.start();
  await x.sap(THEIRS + "// more\n");
  await x.ed.click(m, "Accept Merge Result");
  a.equal(
    x.ed.messages.at(-1).text,
    "SAP changed since the merge started. Your draft is kept: merge again.",
  );
  a.equal(read(x.at(FILE)), MINE);
  a.ok(fs.existsSync(draft));
  // The buttons went with the notification; the commands remain.
  await x.ed.run("fdm.discardMerge");
  a.deepEqual(drafts(x), []);
  a.equal(read(x.at(FILE)), MINE);
  await x.ed.run("fdm.acceptMerge");
  a.ok(x.said(/^This merge is no longer open/));
});
test("merge: a local file with unsaved changes is refused at the start and at the end", async (t) => {
  const x = await setup(t);
  const { m } = await x.start();
  x.ed.vscode.workspace.textDocuments.push({
    uri: x.ed.vscode.Uri.file(x.at(FILE)),
    isDirty: true,
    version: 3,
  });
  await x.ed.click(m, "Accept Merge Result");
  a.match(x.ed.messages.at(-1).text, /changed here since the merge started/);
  await x.ed.run("fdm.merge", x.row());
  a.match(x.ed.messages.at(-1).text, /^Save or revert your changes first/);
  a.equal(drafts(x).length, 1);
  a.equal(read(x.at(FILE)), MINE);
});
test("merge: the draft keeps CRLF line ends and the byte order mark of the local file", async (t) => {
  const crlf = (s) => "\uFEFF" + s.replace(/\n/g, "\r\n");
  const x = await setup(t, { files: { [FILE]: crlf(BODY) } });
  const { draft } = await x.start(crlf(MINE), THEIRS);
  a.equal(read(draft), crlf(BOTH));
});
test("off by default: nothing stored, no Merge on the row; the command compares two sides", async (t) => {
  for (const o of [{ keep: false }, { remote: "ssh-remote" }]) {
    const x = await setup(t, o);
    a.ok(!fs.existsSync(x.store), "no folder");
    a.equal(x.ed.ctx.secrets.size ?? 0, 0);
    await x.start();
    a.match(x.group(), /^Conflicts/);
    a.doesNotMatch(x.row().context, /merge/);
    a.ok(
      x.said(
        /^No stored common version of controller\/Main\.controller\.js\. Showing a two-way comparison\.$/,
      ),
    );
    const diffs = x.ed.executed.filter((e) => e.name === "vscode.diff");
    a.equal(diffs.length, 1);
    a.match(diffs[0].args[2], /Simulated SAP ↔ Local/);
    a.deepEqual(drafts(x), []);
    x.ed.asked.length = 0;
    x.ed.answers.push(undefined);
    await x.ed.run("fdm.commonVersions");
    a.match(JSON.stringify(x.ed.asked), /Stored common versions/);
  }
});
test("merge: without the copy, or with one of another application, only two sides are compared", async (t) => {
  await t.test("the copy is gone although the row offers Merge", async (t) => {
    const x = await setup(t);
    fs.writeFileSync(x.at(FILE), MINE);
    await x.sap(THEIRS);
    await x.preview();
    a.match(x.row().context, /^file open conflict merge pull$/);
    fs.rmSync(path.join(x.store, "blobs"), { recursive: true });
    await x.ed.run("fdm.merge", x.row());
    a.ok(x.said(/^No stored common version/));
    a.deepEqual(drafts(x), []);
  });
  await t.test("another application id", async (t) => {
    const x = await setup(t);
    const f = x.at("manifest.json");
    fs.writeFileSync(
      f,
      read(f).replace(
        /("sap\.app"\s*:\s*{[^}]*?"id"\s*:\s*")[^"]+/,
        "$1other.app",
      ),
    );
    fs.writeFileSync(x.at(FILE), MINE);
    await x.sap(THEIRS);
    await x.preview();
    a.match(x.row().context, /conflict/);
    a.doesNotMatch(x.row().context, /merge/);
  });
  await t.test("a baseline from before the setting", async (t) => {
    const x = await setup(t, { keep: false });
    x.ed.settings["fdm.keepCommonVersions"] = true;
    fs.writeFileSync(x.at(FILE), MINE);
    await x.sap(THEIRS);
    await x.preview();
    a.doesNotMatch(x.row().context, /merge/);
  });
});
test("merge: the last conflicting source leaves a teammate's preload to the confirmation that names it", async (t) => {
  const x = await setup(t);
  await x.sap("// their bundle\n", preload);
  const { m } = await x.start();
  a.match(x.group(preload), /^Conflicts/);
  await x.ed.click(m, "Accept Merge Result");
  a.ok(!x.ed.rows().some((r) => /^Conflicts/.test(r.label)));
  a.equal(x.base().preload, digest(Buffer.from("// their bundle\n")));
  x.ed.asked.length = 0;
  x.ed.answers.push("Simulation", "Continue");
  await x.ed.run("fdm.incremental", { label: "", root: x.root });
  a.equal(x.ed.answers.length, 0);
  a.ok(x.ed.asked.some((q) => /^Overwrite 1 file that changed/.test(q.title)));
  a.notEqual(
    x.st.get(remoteKey)[preload],
    digest(Buffer.from("// their bundle\n")),
  );
});
test("a pull stores what it wrote; Manage Stored Common Versions deletes everything", async (t) => {
  const x = await setup(t);
  await x.sap(THEIRS);
  await x.preview();
  x.ed.answers.push("Continue");
  await x.ed.run("fdm.pullFile", x.row());
  a.equal(read(x.at(FILE)), THEIRS);
  // The pulled version is the common one now.
  const { m, draft } = await x.start(
    THEIRS.replace("a = 1", "a = 10"),
    THEIRS.replace("c = 3", "c = 30"),
  );
  a.ok(m);
  a.equal(read(draft), BOTH.replace("c = 3", "c = 30"));
  x.ed.asked.length = 0;
  x.ed.answers.push("Delete All Stored Versions", "Continue");
  await x.ed.run("fdm.commonVersions");
  a.equal(x.ed.answers.length, 0);
  a.ok(!fs.existsSync(x.store));
  await x.preview();
  a.doesNotMatch(x.row().context, /merge/);
});
test("drafts: one of an earlier session is not accepted, and goes after seven days", async (t) => {
  const x = await setup(t);
  const dir = path.join(x.ed.ctx.globalStorageUri.fsPath, "merge");
  for (const d of ["old", "new"]) {
    fs.mkdirSync(path.join(dir, d), { recursive: true });
    fs.writeFileSync(path.join(dir, d, path.basename(FILE)), "x");
  }
  await x.ed.run("fdm.acceptMerge", x.ed.vscode.Uri.file(drafts(x)[0]));
  a.ok(x.said(/^This merge is no longer open/));
  const { dropOldDrafts } = require("../out/mergeflow");
  const past = new Date(Date.now() - 8 * 864e5);
  fs.utimesSync(path.join(dir, "old"), past, past);
  await dropOldDrafts(x.ed.ctx.globalStorageUri.fsPath);
  a.deepEqual(fs.readdirSync(dir), ["new"]);
});
