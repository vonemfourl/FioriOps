// The editor host test: npm run host [-- --repeat N], one run after the
// other, each in a profile of its own.
const { runTests } = require("@vscode/test-electron");
const fs = require("node:fs");
const { launchArgs, parseRepeat, userDir } = require("./run-args.cjs");
const LIMIT_MS = 600000;

async function one(i) {
  const dir = userDir(i);
  let timer;
  const late = new Promise((done) => {
    timer = setTimeout(() => done("timeout"), LIMIT_MS);
  });
  try {
    return await Promise.race([
      runTests({
        vscodeExecutablePath: process.env.CODE_BIN,
        extensionDevelopmentPath: process.cwd(),
        extensionTestsPath: require.resolve("./host.cjs"),
        launchArgs: launchArgs(dir),
      }).then(
        () => "pass",
        () => "fail",
      ),
      late,
    ]);
  } finally {
    clearTimeout(timer);
    try {
      fs.rmSync(dir, { recursive: true, force: true });
    } catch {
      // An editor that hangs still holds its profile; the folder is temporary.
    }
  }
}
async function main() {
  const n = parseRepeat(process.argv.slice(2));
  // Never download an editor build: point CODE_BIN at an installed VS Code
  // (or compatible fork such as Antigravity IDE) desktop executable.
  if (!process.env.CODE_BIN)
    throw Error("Set CODE_BIN to an installed VS Code-compatible executable.");
  let passed = 0;
  for (let i = 1; i <= n; i++) {
    const result = await one(i);
    console.log("run " + i + "/" + n + ": " + result);
    if (result === "pass") passed++;
    // The editor of a run that hangs would disturb the next one.
    if (result === "timeout") break;
  }
  console.log("host: " + passed + " of " + n + " runs passed");
  // Ends a hanging editor's wait too.
  process.exit(passed === n ? 0 : 1);
}
main().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
