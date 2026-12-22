// What a real editor did in CI and the scripted one does not by itself.
const test = require("node:test"),
  a = require("node:assert/strict"),
  fs = require("node:fs"),
  path = require("node:path");
const { clean } = require("./demo.cjs");

const p = {
  id: "p",
  name: "DEV",
  url: "https://sap.example.com",
  client: "100",
  user: "DEVELOPER",
  timeout: 2000,
};

test("a deleted connection stays deleted when an earlier save arrives late", async (t) => {
  const ed = await clean(t);
  const g = ed.ctx.globalState;
  await g.update("connections", [p]);
  const update = g.update.bind(g);
  let late = 1;
  g.update = async (k, x) => {
    await update(k, x);
    if (k === "connections" && late-- > 0)
      setTimeout(() => void update(k, [p]), 20);
  };
  ed.answers.push(0, "Delete", "Continue");
  await ed.run("fdm.manage");
  a.deepEqual(g.get("connections"), []);
  await new Promise((r) => setTimeout(r, 100));
  a.deepEqual(g.get("connections"), []);
});

test("an application in a folder added to the workspace is listed at once", async (t) => {
  const ed = await clean(t);
  const [ws] = ed.vscode.workspace.workspaceFolders;
  a.equal(ed.trees.fdm0.getChildren().length, 0);
  fs.cpSync("test/freestyle", path.join(ws.uri.fsPath, "freestyle"), {
    recursive: true,
  });
  ed.foldersChanged();
  await new Promise((r) => setTimeout(r, 200));
  a.deepEqual(
    ed.trees.fdm0.getChildren().map((r) => r.label),
    ["freestyle"],
  );
});
