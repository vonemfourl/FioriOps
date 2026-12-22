// Arguments of test/run.cjs and of the editors it starts, apart from it so
// that they are tested without an editor.
const fs = require("node:fs"),
  os = require("node:os"),
  path = require("node:path");

/** --repeat N or --repeat=N, 1 to 50; 1 without it. */
function parseRepeat(argv) {
  if (!argv.length) return 1;
  const text = argv.join("=");
  const n = Number(/^--repeat=(\d{1,2})$/.exec(text)?.[1]);
  if (!(n >= 1 && n <= 50)) throw Error("--repeat takes 1 to 50");
  return n;
}
/** A new, empty profile folder, so that no run sees another's state. */
const userDir = (i) =>
  fs.mkdtempSync(path.join(os.tmpdir(), "fdm-host-" + i + "-"));
const launchArgs = (dir) => [
  "--user-data-dir=" + dir,
  "--disable-extensions",
  "--disable-gpu",
  "--disable-telemetry",
  // Settings Sync starting up was seen just before a deleted connection
  // came back (CI run 49989856588).
  "--sync=off",
  path.resolve("test"),
];
module.exports = { launchArgs, parseRepeat, userDir };
