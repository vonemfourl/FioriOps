// The commands around recovery snapshots: switch them on or off, compare the
// versions of one run, export a report of one run. Nothing here asks SAP.
import type { Ctx, Entry } from "./deployment";
import type { Row } from "./flow";
import { history } from "./deployment";
import { plural } from "./flow";
import { ensure, isText } from "./build";
import { key } from "./core";
import {
  DAYS,
  GONE,
  NO_KEY,
  QUOTAS,
  SnapshotStore,
  policyOf,
  redact,
  reportText,
  setPolicy,
  short,
} from "./snapshots";
import { confirm, required } from "./ui";

const at = (iso: string) => new Date(iso).toLocaleString();
/** Start-up: runs past their time go, without a word unless it fails. */
export async function purgeSnapshots(c: Ctx) {
  const policy = policyOf(c.g);
  const opened = await SnapshotStore.open(c.storage, c.secrets, false);
  await opened?.store.purge(policy, Date.now());
}

export async function configure(c: Ctx) {
  const { ui, g } = c;
  const now = policyOf(g);
  const KEEP = "Keep encrypted copies of overwritten SAP files",
    META = "Metadata only",
    DELETE = "Delete all stored copies now";
  const pick = required(
    await ui.quickPick(
      [
        {
          label: META,
          description: now.mode === "metadata" ? "current" : "default",
          detail: "History keeps file names and digests, never contents.",
        },
        {
          label: KEEP,
          description:
            now.mode === "content"
              ? "current · " + now.quotaMiB + " MiB · " + now.days + " days"
              : "",
          detail:
            "Before each deployment, SAP's version of every file it overwrites is stored on this computer.",
        },
        { label: DELETE, description: "", detail: "SAP is not changed." },
      ],
      { title: "Recovery snapshots", ignoreFocusOut: true },
    ),
  ).label;
  if (pick === DELETE) return deleteAll(c);
  if (pick === META) {
    await setPolicy(g, { ...now, mode: "metadata" });
    ui.notify(
      "info",
      "Recovery snapshots are off. Copies already stored stay until their retention ends, or until you delete them.",
      { label: DELETE, command: "fdm.snapshots" },
    );
    return;
  }
  const number = async (title: string, unit: string, values: number[]) =>
    parseInt(
      required(
        await ui.quickPick(
          values.map((n) => n + " " + unit),
          { title, ignoreFocusOut: true },
        ),
      ),
      10,
    );
  const quotaMiB = await number("How much space may they use?", "MiB", QUOTAS);
  const days = await number("How long are they kept?", "days", DAYS);
  await confirm(
    ui,
    "Keep encrypted copies of overwritten SAP files?",
    "Before each deployment FioriOps reads SAP's version of every file it will overwrite and stores it here. If a copy cannot be stored, nothing is uploaded.\n\nFolder: " +
      SnapshotStore.folder(c.storage) +
      "\nAt most " +
      quotaMiB +
      " MiB, for " +
      days +
      " days; the oldest go first.\nEncrypted with a key in the editor's secret storage. Without that key nobody can read them, FioriOps included.\n\nThey are SAP's previous files, not a backup of your project.",
  );
  if (c.remote)
    await confirm(
      ui,
      "Store the copies on " + c.remote + "?",
      "This is a remote window: the folder above is on the remote host, not on your computer. People who administer it can reach the encrypted files.",
    );
  await setPolicy(g, {
    mode: "content",
    quotaMiB,
    days,
    ...(c.remote ? { remote: c.remote } : {}),
  });
  ui.notify(
    "info",
    "Recovery snapshots are on. The next deployment stores what it overwrites.",
  );
}
async function deleteAll(c: Ctx) {
  await confirm(
    c.ui,
    "Delete all stored copies?",
    "Previous versions can then no longer be compared or restored. Your project and SAP are not changed.",
  );
  const n = await SnapshotStore.clear(c.storage);
  c.ui.notify(
    "info",
    n
      ? "Deleted the stored copies of " + plural(n, "run") + "."
      : "No copies were stored.",
  );
}

export const title = (e: Entry) =>
  [e.target.bsp, e.mode, e.result, at(e.start)].join(" · ");
/** The run of a History row, or the one chosen from a list. */
export async function chooseRun(
  c: Ctx,
  row: Row | undefined,
  o: { title: string; none: string; of?(e: Entry): boolean },
) {
  const all = history(c);
  const known = row?.journal && all.find((e) => e.id === row.journal);
  if (known) return known;
  const list = all.filter(o.of ?? (() => true));
  if (!list.length) {
    c.ui.notify("info", o.none);
    return undefined;
  }
  return required(
    await c.ui.quickPick(
      list.map((entry) => ({ label: title(entry), entry })),
      { title: o.title, ignoreFocusOut: true },
    ),
  ).entry;
}
const NO_RUNS = "No deployment is in the history of this workspace yet.";

export async function exportReport(c: Ctx, row?: Row) {
  const { ui } = c;
  const e = await chooseRun(c, row, {
    title: "Export which run?",
    none: NO_RUNS,
  });
  if (!e) return;
  const kind = required(
    await ui.quickPick(["Markdown", "JSON"], {
      title: "Report format",
      ignoreFocusOut: true,
    }),
  );
  const report = redact(e);
  const text =
    kind === "JSON"
      ? JSON.stringify(report, null, 2) + "\n"
      : reportText(report);
  const SAVE = "Save";
  const answer = await ui.modal(
    "Export this report?",
    "Included: mode, source, result, times, Git commit, file names and digests.\nReplaced: system, client, user, project folder, BSP, package, transport request, branch.\nLeft out: file contents.\n\n" +
      text.split("\n").slice(0, 12).join("\n") +
      "\n…",
    SAVE,
  );
  if (answer !== SAVE) return;
  const file = await ui.saveReport(
    "deployment-" +
      e.start.replace(/[^0-9TZ-]/g, "-") +
      (kind === "JSON" ? ".json" : ".md"),
    text,
  );
  await ui.showDocument(file);
}

const readable = (e: Entry | undefined) => e?.snapshot?.state === "complete";
/** The stored version of a file before this run. */
async function before(c: Ctx, e: Entry, name: string) {
  const opened = await SnapshotStore.open(c.storage, c.secrets, false);
  ensure(opened, NO_KEY);
  const run = await opened.store.read(e.snapshot?.run ?? "", {
    target: e.target,
    root: e.canon ?? "",
    files: Object.keys(e.files ?? {}),
  });
  return run.body(name);
}
/**
 * The version a run replaced beside the one that followed it: the first
 * comes from this run's copies, the second from those of a later run on the
 * same target that found exactly what this one had uploaded.
 */
export async function compareVersions(c: Ctx, row?: Row) {
  const { ui } = c;
  const e = await chooseRun(c, row, {
    title: "Compare the versions of which run?",
    none: NO_RUNS,
  });
  if (!e) return;
  const names = Object.keys(e.files ?? {});
  if (!names.length) {
    ui.notify(
      "info",
      "This run was recorded without the details a comparison needs.",
    );
    return;
  }
  const name = required(
    await ui.quickPick(names, { title: "Compare which file?" }),
  );
  const f = e.files![name];
  const all = history(c);
  const idx = all.findIndex((x) => x.id === e.id);
  const later =
    idx > 0
      ? all
          .slice(0, idx)
          .reverse()
          .find(
            (x) =>
              readable(x) &&
              key(x.target) === key(e.target) &&
              x.files?.[name]?.before === f.intended,
          )
      : undefined;
  const load = (run: Entry) =>
    before(c, run, name).catch((err) => {
      if (err instanceof Error && err.message === GONE) return undefined;
      throw err;
    });
  const old = readable(e) && f.before !== null ? await load(e) : undefined;
  const next = old && later ? await load(later) : undefined;
  if (old && next && isText(name, old) && isText(name, next)) {
    await ui.diff(
      { conn: "snapshot", bsp: e.target.bsp, ts: Date.parse(e.start), name },
      old.toString("utf8"),
      next.toString("utf8"),
      name + " · before and after the run of " + at(e.start),
    );
    return;
  }
  const why =
    old && next
      ? "A binary file is not shown as text."
      : f.before === null
        ? "The file was not on SAP before this run."
        : !readable(e)
          ? "No recovery content for this run."
          : old
            ? "The following version is not stored."
            : GONE;
  const line = (label: string, b: Buffer | undefined, d: string | null) =>
    label + ": " + (d ?? "not on SAP") + (b ? " · " + b.length + " bytes" : "");
  ui.explain(
    name,
    [
      why,
      "",
      line("Before", old, f.before),
      line("Uploaded", next, f.intended),
      "Read back: " +
        (f.observed === undefined ? "not recorded" : short(f.observed)),
    ].join("\n"),
  );
}
