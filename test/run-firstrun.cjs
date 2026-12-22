// npm run firstrun: the VSIX as built, unpacked, in an editor with a clean
// profile (test/firstrun-host/run.cjs). CODE_BIN names the editor; nothing
// is downloaded. The time it prints is machine time, not a user's.
const { runTests } = require("@vscode/test-electron");
const { execFileSync } = require("node:child_process"),
  fs = require("node:fs"),
  os = require("node:os"),
  path = require("node:path");
const yauzl = require("yauzl");
const LIMIT_MS = 600000;

function unpack(vsix, to) {
  return new Promise((done, fail) =>
    yauzl.open(vsix, { lazyEntries: true }, (e, zip) => {
      if (e) return fail(e);
      zip.on("error", fail).on("end", done);
      zip.on("entry", (entry) => {
        // yauzl refuses names that leave the folder.
        const file = path.join(to, entry.fileName);
        if (entry.fileName.endsWith("/")) return zip.readEntry();
        fs.mkdirSync(path.dirname(file), { recursive: true });
        zip.openReadStream(entry, (e, from) => {
          if (e) return fail(e);
          from
            .pipe(fs.createWriteStream(file))
            .on("error", fail)
            .on("finish", () => zip.readEntry());
        });
      });
      zip.readEntry();
    }),
  );
}
async function main() {
  if (!process.env.CODE_BIN)
    throw Error("Set CODE_BIN to an installed VS Code-compatible executable.");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "fdm-first-run-"));
  const at = (...n) => path.join(dir, ...n);
  try {
    const vsix = at("fioriops.vsix");
    execFileSync(
      process.execPath,
      [
        require.resolve("@vscode/vsce/vsce"),
        "package",
        "--no-dependencies",
        "--out",
        vsix,
      ],
      { stdio: "inherit" },
    );
    await unpack(vsix, at("vsix"));
    fs.mkdirSync(at("empty"));
    fs.writeFileSync(
      at("first.code-workspace"),
      JSON.stringify({ folders: [{ path: "empty" }] }),
    );
    fs.mkdirSync(at("user", "User"), { recursive: true });
    // No test can answer the trust dialog. The proxy refuses every request.
    fs.writeFileSync(
      at("user", "User", "settings.json"),
      JSON.stringify({
        "http.proxy": "http://127.0.0.1:9",
        "http.proxyStrictSSL": true,
        "security.workspace.trust.enabled": false,
      }),
    );
    let timer;
    const late = new Promise((_, fail) => {
      timer = setTimeout(() => fail(Error("timeout")), LIMIT_MS);
    });
    await Promise.race([
      runTests({
        vscodeExecutablePath: process.env.CODE_BIN,
        // An installed extension has no test API; its files, unpacked, do.
        extensionDevelopmentPath: at("vsix", "extension"),
        extensionTestsPath: require.resolve("./firstrun-host/run.cjs"),
        launchArgs: [
          at("first.code-workspace"),
          "--user-data-dir=" + at("user"),
          "--extensions-dir=" + at("extensions"),
          "--disable-gpu",
          "--disable-telemetry",
          "--sync=off",
        ],
      }),
      late,
    ]).finally(() => clearTimeout(timer));
  } finally {
    try {
      fs.rmSync(dir, { recursive: true, force: true });
    } catch {
      // An editor that hangs still holds its profile; the folder is temporary.
    }
  }
}
main().then(
  () => process.exit(0),
  (e) => {
    console.error(e.message ?? e);
    process.exit(1);
  },
);
