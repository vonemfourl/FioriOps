// A UI5 project with a custom task that reads stamp.txt: an input that only
// the task knows. Used by dist.test.cjs and commands.test.cjs.
exports.STAMP_TASK = `const { readFileSync } = require("node:fs");
const { join } = require("node:path");
module.exports = async function ({ workspace, taskUtil }) {
  const root = taskUtil.getProject().getRootPath();
  const stamp = readFileSync(join(root, "stamp.txt"), "utf8").trim();
  const r = await workspace.byPath(
    "/resources/demo/distapp/i18n/i18n.properties",
  );
  r.setString((await r.getString()) + "\\nstamp=" + stamp + "\\n");
  await workspace.write(r);
};
`;
exports.STAMP_EXTENSION = `specVersion: "3.0"
kind: extension
type: task
metadata:
  name: fdm-test-stamp
task:
  path: lib/stamp.js
`;
exports.STAMP_YAML =
  `specVersion: "3.0"
metadata:
  name: demo.distapp
type: application
builder:
  customTasks:
    - name: fdm-test-stamp
      afterTask: replaceVersion
---
` + exports.STAMP_EXTENSION;
