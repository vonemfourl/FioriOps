// What a command run showed the user and sent to SAP, without times, ports
// or paths, and its comparison with a golden file in test/traces
// (UPDATE_TRACES=1 writes the files instead).
const a = require("node:assert/strict"),
  fs = require("node:fs"),
  path = require("node:path");

/** What the user saw and SAP received, without times, ports or paths. */
function trace(ed, root, seen = [], profile = { url: "\0" }) {
  const clean = (s) =>
    String(s ?? "")
      .replace(
        /(Previously verified|Last write refused \(403\)) · \d{4}-\d{2}-\d{2} \d{2}:\d{2} UTC/g,
        "$1 · <time>",
      )
      .split(root)
      .join("<root>")
      .split(path.dirname(root))
      .join("<workspace>")
      .split(profile.url)
      .join("<url>")
      .split(require("node:os").tmpdir())
      .join("<tmp>")
      .replace(/\b\d{1,2}:\d{2}:\d{2}( ?[AP]M)?/g, "<time>")
      .replace(
        /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g,
        "<id>",
      )
      .replace(/ in \d+(\.\d+)? ?m?s\b/g, " in <ms>")
      // Simulated request numbers carry the time they were made.
      .replace(/\bSIMK\d{13}\b/g, "SIMK<time>")
      // Windows paths below a cleaned folder read as on Linux.
      .replace(
        /(<(?:root|workspace|tmp)>)((?:\\[^\s\\'",;)]+)+)/g,
        (_, at, p) => at + p.replace(/\\/g, "/"),
      );
  const rows = (list) =>
    list.map((r) => ({
      label: clean(r.label),
      description: clean(r.description),
      ...(r.command ? { command: r.command } : {}),
      ...(r.children ? { children: rows(r.children) } : {}),
    }));
  return {
    asked: ed.asked.map((q) => q.kind + ": " + clean(q.title)),
    messages: ed.messages.map(
      (m) =>
        m.level +
        ": " +
        clean(m.text) +
        (m.detail ? "\n" + clean(m.detail) : "") +
        (m.buttons.length ? " [" + m.buttons.join(" | ") + "]" : ""),
    ),
    log: ed.log.flatMap((l) => clean(l).split("\n")),
    tree: rows(ed.rows()),
    sap: seen.filter((x) => !x.endsWith("/sap/bc/adt/discovery")),
  };
}

function golden(name, actual) {
  const file = path.join(__dirname, "traces", name + ".json");
  if (process.env.UPDATE_TRACES) {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify(actual, null, 2) + "\n");
    return;
  }
  a.deepEqual(actual, JSON.parse(fs.readFileSync(file, "utf8")));
}

module.exports = { trace, golden };
