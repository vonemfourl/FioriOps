// Builds the demo's bundles and the teammate's files from states.json with
// the real UI5 tooling. Run by hand after a change to samples/playground:
//   npm run build && node test/playground-fixtures.cjs
const fs = require("node:fs"),
  os = require("node:os"),
  path = require("node:path");
const { prepare } = require("../out/build");
const { fingerprint } = require("../out/demo");

const sample = path.join(__dirname, "..", "samples", "playground");
const CONTROLLER = "controller/Main.controller.js",
  PRELOAD = "Component-preload.js";
const states = () =>
  JSON.parse(fs.readFileSync(path.join(sample, "states.json"), "utf8"));
/** `text` after the edits of one state; every edit must apply exactly once. */
function edited(text, edits) {
  for (const [from, to] of edits) {
    if (text.split(from).length !== 2)
      throw Error("Edit does not fit: " + from);
    text = text.replace(from, () => to);
  }
  return text;
}
/** A copy of the sample in one state. */
function project(name) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "fdm-demo-"));
  fs.cpSync(path.join(sample, "webapp"), path.join(root, "webapp"), {
    recursive: true,
  });
  const f = path.join(root, "webapp", CONTROLLER);
  fs.writeFileSync(f, edited(fs.readFileSync(f, "utf8"), states()[name].edits));
  return root;
}
async function main() {
  const builds = path.join(sample, "builds");
  fs.rmSync(builds, { recursive: true, force: true });
  fs.mkdirSync(builds);
  for (const name of Object.keys(states())) {
    const root = project(name);
    // What the UI5 tooling needs and the demo does without.
    for (const n of ["package.json", "ui5.yaml"])
      fs.copyFileSync(path.join(__dirname, "freestyle", n), path.join(root, n));
    fs.symlinkSync(
      path.join(__dirname, "..", "node_modules"),
      path.join(root, "node_modules"),
      "junction",
    );
    const { files } = await prepare(root, "webapp");
    const id = fingerprint(files);
    fs.writeFileSync(path.join(builds, id + ".js"), files.get(PRELOAD));
    if (name === "teammate")
      for (const n of [CONTROLLER, PRELOAD]) {
        const f = path.join(sample, "remote", n);
        fs.mkdirSync(path.dirname(f), { recursive: true });
        fs.writeFileSync(f, files.get(n));
      }
    fs.rmSync(root, { recursive: true, force: true });
    console.log(name, id);
  }
}
if (require.main === module) void main();
module.exports = { edited, project, sample, states };
