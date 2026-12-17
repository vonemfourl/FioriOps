const { runTests } = require("@vscode/test-electron");
// Never download an editor build: point CODE_BIN at an installed VS Code
// (or compatible fork such as Antigravity IDE) desktop executable.
if (!process.env.CODE_BIN) {
  console.error("Set CODE_BIN to an installed VS Code-compatible executable.");
  process.exit(1);
}
runTests({
  vscodeExecutablePath: process.env.CODE_BIN,
  extensionDevelopmentPath: process.cwd(),
  extensionTestsPath: require.resolve("./host.cjs"),
  launchArgs: [
    "--user-data-dir=" +
      require("fs").mkdtempSync(
        require("path").join(require("os").tmpdir(), "fdm-host-"),
      ),
    "--disable-extensions",
    "--disable-gpu",
    "--disable-telemetry",
    // Settings Sync starting up was seen just before a deleted connection
    // came back (CI run 49989856588).
    "--sync=off",
    require("path").resolve("test"),
  ],
}).catch(() => (process.exitCode = 1));
