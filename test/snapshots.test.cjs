// Recovery snapshots: the store on disk and what a capture refuses.
const test = require("node:test"),
  a = require("node:assert/strict"),
  crypto = require("node:crypto"),
  fs = require("node:fs"),
  os = require("node:os"),
  path = require("node:path");
const { digest, hash } = require("../out/build");
const { seal } = require("../out/vault");
const {
  SnapshotStore,
  capture,
  policyOf,
  redact,
  reportText,
  setPolicy,
} = require("../out/snapshots");
const { newFolders, trim } = require("../out/deployment");

const posix = process.platform !== "win32";
const target = {
  system: "https://sap.example.com",
  client: "001",
  bsp: "ZAPP",
  pkg: "ZPKG",
};
const content = { mode: "content", quotaMiB: 64, days: 30 };
function box(t) {
  const storage = fs.realpathSync.native(
    fs.mkdtempSync(path.join(os.tmpdir(), "fdm-snap-")),
  );
  t.after(() => fs.rmSync(storage, { recursive: true, force: true }));
  const held = new Map();
  const secrets = {
    get: async (k) => held.get(k),
    store: async (k, v) => void held.set(k, v),
    delete: async (k) => void held.delete(k),
  };
  const x = { storage, held, secrets, log: [], reads: [] };
  x.sap = new Map([
    ["Component.js", Buffer.from("old\r\ncode\r\n")],
    ["img/a.png", Buffer.from([0, 1, 2, 255])],
  ]);
  x.index = () =>
    Object.fromEntries([...x.sap].map(([n, b]) => [n, digest(b)]));
  x.take = (o = {}) =>
    capture({
      policy: content,
      storage,
      secrets,
      runId: crypto.randomUUID(),
      target,
      root: "/w/app",
      upload: ["Component.js", "img/a.png", "view/New.view.xml"],
      index: x.index(),
      read: async (n) => (x.reads.push(n), x.sap.get(n)),
      now: Date.now(),
      log: (s) => x.log.push(s),
      ...o,
    });
  x.runs = () =>
    fs.existsSync(SnapshotStore.folder(storage))
      ? fs.readdirSync(SnapshotStore.folder(storage))
      : [];
  x.store = async () =>
    (await SnapshotStore.open(storage, secrets, false)).store;
  x.want = {
    target,
    root: "/w/app",
    files: ["Component.js", "img/a.png", "view/New.view.xml"],
  };
  x.at = (...p) => path.join(SnapshotStore.folder(storage), ...p);
  return x;
}

test("without the user's consent nothing is read or stored", async (t) => {
  const x = box(t);
  const g = new Map();
  const state = { get: (k) => g.get(k), update: async (k, v) => g.set(k, v) };
  a.equal(policyOf(state).mode, "metadata");
  a.deepEqual(await x.take({ policy: policyOf(state) }), {
    state: "off",
    reason: "policy",
  });
  a.deepEqual(await x.take({ remote: "ssh-remote" }), {
    state: "off",
    reason: "remote",
  });
  a.deepEqual([x.reads, fs.readdirSync(x.storage), x.held.size], [[], [], 0]);
  // Only a policy this version writes counts.
  for (const p of [
    { ...content, quotaMiB: 1e9 },
    { ...content, days: 9999 },
  ]) {
    await setPolicy(state, p);
    a.equal(policyOf(state).mode, "metadata");
  }
  await setPolicy(state, content);
  a.deepEqual(policyOf(state), content);
  const allowed = { ...content, remote: "ssh-remote" };
  const r = await x.take({ policy: allowed, remote: "ssh-remote" });
  a.equal(r.state, "complete");
});
test("a run is stored whole: exact bytes, both digests, new files named", async (t) => {
  const x = box(t);
  const s = await x.take();
  a.equal(s.state, "complete");
  a.deepEqual(x.runs(), [s.run]);
  a.deepEqual(x.reads, ["Component.js", "img/a.png"]);
  a.deepEqual(fs.readdirSync(x.at(s.run)).sort(), ["0.bin", "1.bin", "m.bin"]);
  a.equal(
    s.bytes,
    fs
      .readdirSync(x.at(s.run))
      .reduce((n, f) => n + fs.statSync(x.at(s.run, f)).size, 0),
  );
  const { manifest, body } = await (await x.store()).read(s.run, x.want);
  const old = x.sap.get("Component.js"),
    f = manifest.files[0];
  a.deepEqual([f.raw, f.size, f.digest], [hash(old), old.length, digest(old)]);
  a.notEqual(f.raw, f.digest, "SAP's line ends are kept");
  a.deepEqual(manifest.absent, ["view/New.view.xml"]);
  for (const [n, b] of x.sap) a.ok((await body(n)).equals(b));
  a.equal(await body("view/New.view.xml"), undefined);
  // Neither names nor contents are readable on disk.
  const raw = Buffer.concat(
    fs.readdirSync(x.at(s.run)).map((n) => fs.readFileSync(x.at(s.run, n))),
  ).toString("latin1");
  a.doesNotMatch(raw, /Component|old\r|ZAPP|sap\.example/);
  if (posix) {
    a.equal(fs.statSync(x.at(s.run)).mode & 0o777, 0o700);
    a.equal(fs.statSync(x.at(s.run, "0.bin")).mode & 0o777, 0o600);
  }
});
test("a capture stops when SAP is not what was planned with or does not answer", async (t) => {
  const x = box(t);
  const index = x.index();
  x.sap.set("Component.js", Buffer.from("teammate"));
  await a.rejects(x.take({ index }), {
    message:
      "SAP changed since the preview (Component.js). Nothing was uploaded. Preview again.",
  });
  for (const read of [
    async () => undefined,
    async () => {
      throw Error("secret text");
    },
  ])
    await a.rejects(x.take({ read }), {
      message:
        "The previous version of Component.js could not be read for the recovery snapshot. Nothing was uploaded.",
    });
  await a.rejects(x.take({ isCancelled: () => true }), /[Cc]ancel/);
  a.deepEqual(x.runs(), []);
});
test("the oldest runs make room; young ones and an impossible size do not", async (t) => {
  const x = box(t);
  const MIB = 1024 * 1024,
    big = () => x.sap.set("Component.js", crypto.randomBytes(25 * MIB));
  const upload = ["Component.js"];
  const run = async (days) => {
    big();
    const s = await x.take({ upload });
    if (days) {
      const d = new Date(Date.now() - days * 864e5);
      fs.utimesSync(x.at(s.run), d, d);
    }
    return s.run;
  };
  const [one, two] = [await run(3), await run(2)];
  const three = await run();
  a.deepEqual(x.runs().sort(), [two, three].sort(), "the oldest went");
  const four = await run();
  a.deepEqual(x.runs().sort(), [three, four].sort());
  big();
  await a.rejects(x.take({ upload }), {
    message:
      "The recovery snapshot does not fit the quota (26 MiB needed, 13 MiB free). Nothing was uploaded.",
  });
  a.deepEqual(x.runs().sort(), [three, four].sort(), "both are too young");
  const d = new Date(Date.now() - 864e5);
  fs.utimesSync(x.at(three), d, d);
  x.sap.set("Component.js", Buffer.alloc(65 * MIB, 1));
  await a.rejects(x.take({ upload }), /66 MiB or more needed/);
  a.equal(x.runs().length, 2, "nothing goes for what can never fit");
  a.ok(one);
});
test("retention: old runs and abandoned captures go", async (t) => {
  const x = box(t);
  const old = await x.take(),
    kept = await x.take();
  const ago = (n, ms) => {
    const d = new Date(Date.now() - ms);
    fs.utimesSync(x.at(n), d, d);
  };
  ago(old.run, 31 * 864e5);
  fs.mkdirSync(x.at("a.tmp"));
  fs.mkdirSync(x.at("b.tmp"));
  ago("a.tmp", 11 * 60e3);
  await (await x.store()).purge(content, Date.now());
  a.deepEqual(x.runs().sort(), [kept.run, "b.tmp"].sort());
});
test("one changed byte, another run, target, project or path: not read", async (t) => {
  const x = box(t);
  const s = await x.take(),
    other = await x.take();
  const store = await x.store();
  const read = (run = s.run, o) => store.read(run, { ...x.want, ...o });
  const DAMAGED = { message: "The recovery content of this run is damaged." },
    OTHER = { message: "This recovery content belongs to another target." };
  for (const o of [
    ...["system", "client", "bsp", "pkg"].map((k) => ({
      target: { ...target, [k]: "x" },
    })),
    { root: "/w/other" },
  ])
    await a.rejects(read(s.run, o), OTHER);
  await a.rejects(read(s.run, { files: ["Component.js"] }), DAMAGED);
  await a.rejects(read(crypto.randomUUID()), /no longer stored/);
  await a.rejects(read("../" + s.run), /no longer stored/);
  for (const [name, get] of [
    ["m.bin", () => read()],
    ["0.bin", async () => (await read()).body("Component.js")],
  ]) {
    const f = x.at(s.run, name),
      good = fs.readFileSync(f);
    await get();
    for (let i = 0; i < 40; i++) {
      const bad = Buffer.from(good);
      bad[i < 33 ? i : crypto.randomInt(bad.length)] ^= 1 << (i % 8);
      fs.writeFileSync(f, bad);
      await a.rejects(get(), DAMAGED);
    }
    fs.copyFileSync(x.at(other.run, name), f);
    await a.rejects(get(), DAMAGED);
    fs.writeFileSync(f, good);
  }
  // Sealed with the right key, but not what the manifest of the run says.
  const key = Buffer.from([...x.held.values()][0], "base64");
  const { manifest } = await read();
  const put = (m) =>
    fs.writeFileSync(
      x.at(s.run, "m.bin"),
      seal(key, "FOS1|" + s.run + "|m", Buffer.from(JSON.stringify(m))),
    );
  const [f0, ...rest] = manifest.files;
  put({ ...manifest, files: [{ ...f0, size: f0.size + 1 }, ...rest] });
  await a.rejects((await read()).body("Component.js"), DAMAGED);
  put({ ...manifest, files: [{ ...f0, path: "../x.js" }, ...rest] });
  await a.rejects(
    read(s.run, { files: [...x.want.files, "../x.js"] }),
    DAMAGED,
  );
});
test("without its key a run cannot be read, and a new key starts afresh", async (t) => {
  const x = box(t);
  await x.take();
  x.held.clear();
  a.equal(await SnapshotStore.open(x.storage, x.secrets, false), undefined);
  a.equal(x.runs().length, 1);
  const s = await x.take();
  a.deepEqual(x.runs(), [s.run]);
  a.match(x.log[0], /the key was gone; 1 stored run was removed/);
  const broken = {
    ...x.secrets,
    get: async () => {
      throw Error("locked");
    },
  };
  await a.rejects(x.take({ secrets: broken }), {
    message: "The recovery snapshot could not be stored. Nothing was uploaded.",
  });
});
test("a link in place of the store, a run or a file is not followed", async (t) => {
  const link = (to, at) => fs.symlinkSync(to, at, posix ? "dir" : "junction");
  const x = box(t),
    y = box(t);
  const s = await y.take();
  link(path.join(y.storage, "snapshots"), path.join(x.storage, "snapshots"));
  await a.rejects(x.take(), /could not be stored/);
  a.equal(await SnapshotStore.clear(x.storage), 0);
  a.deepEqual(y.runs(), [s.run]);
  const away = path.join(y.storage, "away");
  fs.renameSync(y.at(s.run), away);
  link(away, y.at(s.run));
  await a.rejects((await y.store()).read(s.run, y.want), /damaged/);
  await (await y.store()).purge(content, Date.now());
  a.ok(fs.existsSync(path.join(away, "m.bin")), "the link's target stays");
  if (!posix) return;
  const z = box(t),
    r = await z.take();
  fs.renameSync(z.at(r.run, "0.bin"), path.join(z.storage, "body"));
  fs.symlinkSync(path.join(z.storage, "body"), z.at(r.run, "0.bin"));
  const run = await (await z.store()).read(r.run, z.want);
  await a.rejects(run.body("Component.js"), /damaged/);
});
test("a file in place of the store's folder: nothing is uploaded", async (t) => {
  const x = box(t);
  fs.writeFileSync(path.join(x.storage, "snapshots"), "");
  await a.rejects(x.take(), /could not be stored\. Nothing was uploaded/);
});
test("a report names no system, person, project or request", () => {
  const request = "D01K9" + "00123";
  const e = {
    schema: 2,
    id: crypto.randomUUID(),
    target: {
      ...target,
      system: "https://sap.example.com:44300",
      user: "DEVELOPER",
      request,
    },
    root: "/home/dev/zapp",
    canon: "/home/dev/zapp",
    profile: "p1",
    git: "feature/x " + "a".repeat(40),
    start: "2026-01-02T03:04:05.000Z",
    mode: "Incremental",
    result: "Interrupted",
    planned: ["Component.js", "a.js"],
    completed: ["Component.js"],
    uncertain: ["a.js"],
    failed: [],
    files: {
      "Component.js": {
        before: "b".repeat(64),
        intended: "c".repeat(64),
        observed: "c".repeat(64),
      },
      "a.js": { before: null, intended: "d".repeat(64), observed: "unknown" },
    },
  };
  const r = redact(e);
  for (const text of [JSON.stringify(r), reportText(r)]) {
    a.doesNotMatch(
      text,
      /sap\.example|DEVELOPER|\/home|ZAPP|zapp|ZPKG|D01K9|feature|001"|p1"/,
    );
    a.ok(!text.includes(e.id));
    a.match(text, /Component\.js/);
    a.match(text, /Interrupted/);
  }
  a.match(
    reportText(r),
    /\| `a\.js` \| not on SAP \| dddddddddddd \| unknown \|/,
  );
});
test("history keeps the newest 100 and every run that needs a decision", () => {
  const files = { a: { before: null, intended: "x" } };
  const e = (id, result, o) => ({ id, result, uncertain: [], files, ...o });
  const list = Array.from({ length: 130 }, (_, i) =>
    e(i, i >= 105 ? (i % 2 ? "Interrupted" : "Cancelled") : "Verified"),
  );
  const kept = trim(list);
  a.equal(kept.length, 125);
  a.ok(kept.slice(100).every((x) => x.result !== "Verified"));
  a.ok(kept[19].files && !kept[20].files, "digests of the newest only");
  const s = { state: "complete" };
  a.ok(trim(list.map((x) => ({ ...x, snapshot: s })))[99].files);
  a.equal(trim(list.map((x) => ({ ...x, settled: "t" }))).length, 100);
});
test("new folders are those that held nothing", () => {
  a.deepEqual(
    newFolders(["a/b/c.js", "view/N.xml", "x.js"], ["a/z.js", "views/q.js"]),
    ["a/b", "view"],
  );
});
test("switched off, stored copies keep the time and size chosen for them (review S3)", () => {
  const m = new Map();
  const g = { get: (k) => m.get(k), update: (k, v) => void m.set(k, v) };
  for (const days of [7, 90]) {
    setPolicy(g, { mode: "content", quotaMiB: 1024, days });
    setPolicy(g, { ...policyOf(g), mode: "metadata" });
    a.deepEqual(policyOf(g), { mode: "metadata", quotaMiB: 1024, days });
  }
  m.set("snapshotPolicy", { mode: "odd", quotaMiB: 64, days: 30 });
  a.equal(policyOf(g).mode, "metadata");
});
test("asking whether copies can be stored removes none and makes no key (review S6)", async (t) => {
  const x = box(t);
  a.equal((await x.take()).state, "complete");
  x.held.clear();
  const root = SnapshotStore.folder(x.storage);
  const before = fs.readdirSync(root);
  a.equal(await SnapshotStore.usable(x.storage, x.secrets), true);
  a.deepEqual(fs.readdirSync(root), before);
  a.equal(x.held.size, 0);
});
