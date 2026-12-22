const test = require("node:test"),
  a = require("node:assert/strict"),
  fs = require("node:fs"),
  os = require("node:os"),
  path = require("node:path");
const { launchArgs, parseRepeat, userDir } = require("./run-args.cjs");
test("parseRepeat: default 1, both spellings, 1 to 50, nothing else", () => {
  a.equal(parseRepeat([]), 1);
  a.equal(parseRepeat(["--repeat", "10"]), 10);
  a.equal(parseRepeat(["--repeat=50"]), 50);
  for (const x of [
    ["--repeat"],
    ["--repeat=0"],
    ["--repeat=51"],
    ["--repeat=1.5"],
    ["--repeat", "x"],
    ["--other"],
    ["--repeat=2", "more"],
  ])
    a.throws(() => parseRepeat(x), /--repeat takes 1 to 50/, x.join(" "));
});
test("host runs: each has a new profile folder and keeps Settings Sync off", (t) => {
  const dirs = [userDir(1), userDir(1)];
  t.after(() => dirs.forEach((d) => fs.rmSync(d, { recursive: true })));
  a.notEqual(dirs[0], dirs[1]);
  a.equal(path.dirname(dirs[0]), os.tmpdir());
  for (const d of dirs) {
    a.deepEqual(fs.readdirSync(d), []);
    const args = launchArgs(d);
    a.ok(args.includes("--user-data-dir=" + d));
    a.ok(args.includes("--sync=off"));
  }
});
