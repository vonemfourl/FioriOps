// Fails when a function in src/ is longer than the limit, counted in lines
// from its first to its last line. Arrow functions and methods count too.
const ts = require("typescript"),
  fs = require("node:fs"),
  path = require("node:path");
const LIMIT = Number(process.argv[2] ?? 150);
const dir = path.join(__dirname, "..", "src");
const long = [];
for (const f of fs.readdirSync(dir).filter((x) => x.endsWith(".ts"))) {
  const text = fs.readFileSync(path.join(dir, f), "utf8");
  const src = ts.createSourceFile(f, text, ts.ScriptTarget.ES2022, true);
  const line = (pos) => src.getLineAndCharacterOfPosition(pos).line;
  const visit = (n) => {
    if (ts.isFunctionLike(n) && "body" in n && n.body) {
      const lines = line(n.getEnd()) - line(n.getStart(src)) + 1;
      if (lines > LIMIT) {
        const name =
          n.name?.getText(src) ??
          (ts.isVariableDeclaration(n.parent)
            ? n.parent.name.getText(src)
            : "");
        long.push(
          `src/${f}:${line(n.getStart(src)) + 1} ${name || "(anonymous)"} ${lines} lines`,
        );
      }
    }
    ts.forEachChild(n, visit);
  };
  visit(src);
}
for (const l of long) console.error(l);
if (long.length) {
  console.error(`functions over ${LIMIT} lines (listed above)`);
  process.exit(1);
}
