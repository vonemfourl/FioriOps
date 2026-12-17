// The commands of a row in Changes to Deploy: compare with SAP, open the
// local file, pull from SAP. Headless: the editor is reached through Ui.
import { readFile } from "node:fs/promises";
import { ensure, preload, snapshot } from "./build";
import { Base, Index, Simulator } from "./core";
import { STALE, compare, remote as readRemote, rowFile } from "./diff";
import { appName, plural, Row } from "./flow";
import { printable } from "./names";
import {
  collect,
  listing,
  LocalChanged,
  patched,
  Pulled,
  pullRows,
  toolConflicts,
  write,
} from "./pull";
import { Ctx, forgetPreview, Preview, run } from "./deployment";
import { confirm } from "./ui";

/** SAP side of one previewed file, read now; undefined when not on SAP. */
async function sapSide(c: Ctx, pv: Preview, name: string) {
  if (pv.sim)
    return new Simulator(
      "",
      "",
      [],
      c.state.get<Index>(pv.sim.index, {}),
      false,
      c.state.get<Record<string, string>>(pv.sim.bodies, {}),
    ).body(name);
  const p = c.profiles().find((x) => x.id === pv.conn);
  ensure(p, "Add a connection first");
  return readRemote(await c.session(p), pv.bsp, (pv.folder ?? "") + name);
}
const outdated = (c: Ctx) =>
  c.ui.notify("warn", "Run Preview again to compare files with SAP.");
/** Compare one file row with SAP. Reads only; nothing is stored. */
export async function diff(c: Ctx, r?: Row) {
  const { ui } = c;
  const pv = c.preview,
    f = rowFile(pv, r);
  if (!pv || !f) return outdated(c);
  const name = f.name;
  const sap = await ui.progress(
    {
      title: "Reading " + name + (pv.sim ? " from simulation" : " from SAP"),
    },
    () => sapSide(c, pv, name),
  );
  const disk = f.onDisk ? pv.root + "/webapp/" + name : undefined;
  const local = disk ? await readFile(disk) : pv.files.get(name);
  // After the last await: a preview that ran meanwhile, or a connection
  // that was forgotten, must not get this content cached or shown.
  if (c.preview !== pv) return;
  // A simulated BSP holds only what was deployed to the simulation: an
  // empty side says nothing about SAP, so the way to SAP is offered.
  if (pv.sim && sap === undefined) {
    ui.notify(
      "info",
      "This preview was a simulation: " +
        name +
        " is not in the simulated " +
        pv.bsp +
        ". Preview on SAP to compare with the files on SAP.",
      {
        label: "Preview on SAP",
        command: "fdm.preview",
        arg: { label: "", root: pv.root },
      },
    );
    return;
  }
  const d = compare(
    name,
    local,
    sap,
    Object.hasOwn(pv.index, name) ? pv.index[name] : undefined,
  );
  if (d.kind === "stale") {
    ui.notify("warn", STALE, {
      label: "Preview Again",
      command: "fdm.preview",
      arg: { label: "", root: pv.root },
    });
    return;
  }
  if (d.kind === "binary") {
    ui.explain(
      name + " is a binary file, so it is not shown as text.",
      d.summary,
    );
    return;
  }
  await ui.diff(
    { conn: pv.conn, bsp: pv.bsp, ts: pv.ts, name },
    d.sap,
    disk ? { path: disk } : d.local,
    appName(pv.root) +
      " · " +
      pv.bsp +
      ": " +
      name +
      (pv.sim ? " (Simulated SAP ↔ " : " (SAP ↔ ") +
      (disk ? "Local)" : local ? "Local build output)" : "Not in project)"),
  );
}
export async function openLocal(c: Ctx, r?: Row) {
  const f = rowFile(c.preview, r);
  if (!c.preview || !f?.onDisk) return outdated(c);
  await c.ui.open(c.preview.root + "/webapp/" + f.name);
}
/**
 * Whether an editor holds unsaved changes of a file, or edited it since
 * this call: its version then differs from the one seen here.
 */
function editing(c: Ctx, items: Pulled[]) {
  const seen = new Map(
    items.map((i) => [i.file, c.ui.document(i.file)?.version]),
  );
  return (file: string) => {
    const d = c.ui.document(file);
    if (d?.dirty) return "unsaved" as const;
    const was = seen.get(file);
    if (was !== undefined && d?.version !== undefined && d.version !== was)
      return "edited" as const;
  };
}
/** The text of the pull's confirmation: every path, and what is left out. */
function detail(from: string, items: Pulled[], left: number) {
  const changed = items.filter((i) => i.changed).map((i) => i.name);
  return (
    "From " +
    from +
    ". Nothing on SAP is changed.\n\n" +
    listing(items) +
    "\n\nEach file is written exactly as it is stored on SAP, line endings included." +
    (changed.length
      ? "\n\nSAP changed again since this preview: " +
        changed
          .slice(0, 5)
          .map((n) => printable(n))
          .join(", ") +
        (changed.length > 5 ? " and " + (changed.length - 5) + " more" : "") +
        ". The current SAP version is written."
      : "") +
    (left
      ? "\n\n" +
        plural(left, "conflicting file") +
        " cannot be pulled (generated, a file local tools would run, or no longer on SAP) and " +
        (left === 1 ? "stays a conflict." : "stay conflicts.")
      : "")
  );
}
/** The baseline after a pull: only the entries of the written files change. */
async function advance(
  c: Ctx,
  pv: Preview,
  items: Pulled[],
  written: string[],
) {
  // Read again: only the entries of the written files are replaced.
  const base = c.state.get<Base>(pv.base);
  if (!base) return;
  // What a deployment would take now. Unreadable: existing entries only.
  const staged = await snapshot(pv.root).then(
    (x) => x.files,
    () => new Map(),
  );
  const next = patched(base, items, written, staged);
  // The last conflicting source is pulled: the teammate's preload, which
  // is generated and cannot be pulled, may be replaced by the one built
  // here. The plan names it and the deployment asks first.
  const open = pv.conflicts.filter((x) => !written.includes(x));
  const resolved =
    pv.conflicts.length > 1 && open.length === 1 && open[0] === preload;
  await c.state.update(
    pv.base,
    resolved ? { ...next, preload: pv.index[preload] } : next,
  );
}
/**
 * Pull one row, or every conflict, from SAP into webapp/. Reads from SAP
 * and writes local files only, after one confirmation that lists them.
 */
export async function pull(c: Ctx, all: boolean, r?: Row) {
  const { ui } = c;
  const pv = c.preview,
    names = pullRows(pv, r, all);
  if (!pv || !names) {
    ui.notify("warn", "Run Preview again to pull files from SAP.");
    return;
  }
  const sys = c.profiles().find((x) => x.id === pv.conn);
  const from =
    pv.bsp +
    (pv.sim
      ? " in Simulation"
      : sys
        ? " on " + sys.name + " " + sys.client
        : "");
  const items = await ui.progress(
    {
      title:
        "Reading " +
        plural(names.length, "file") +
        (pv.sim ? " from simulation" : " from SAP"),
    },
    () => collect(pv.root, names, pv.index, (n) => sapSide(c, pv, n)),
  );
  // A connection that was forgotten meanwhile: its content is not used.
  if (c.preview !== pv) return;
  // Unsaved changes would be lost, or written back over the pulled file.
  const busy = editing(c, items);
  const dirty = items.find((i) => busy(i.file) === "unsaved");
  ensure(
    !dirty,
    "Save or revert your changes first: webapp/" + printable(dirty?.name ?? ""),
  );
  // Generated, deleted on SAP, or a tool file: not pulled.
  const left = all ? pv.conflicts.length - names.length : 0;
  ui.log("\nPull from " + from + " · " + listing(items));
  const tools = all ? toolConflicts(pv) : [];
  if (tools.length)
    ui.log(
      "Not pulled • " +
        tools.map((n) => printable(n, 60)).join(", ") +
        " (files local tools would read as configuration or run; compare them instead)",
    );
  await confirm(
    ui,
    "Pull " +
      (items.length === 1
        ? printable(items[0].name)
        : plural(items.length, "file")) +
      " from " +
      (pv.sim ? "simulated SAP" : "SAP") +
      "?",
    detail(from, items, left),
  );
  // Commands wait for each other, but nothing must have replaced the
  // preview while the question was open.
  if (c.preview !== pv) return outdated(c);
  // Each file is checked again just before it is replaced: its bytes as
  // read before the question, and no unsaved changes in an editor.
  const done = await write(pv.root, items, undefined, busy);
  const n = done.written.length;
  if (n) {
    await advance(c, pv, items, done.written);
    // The plan on screen is no longer true. It goes before the new preview
    // runs, so a preview that fails or is dismissed leaves no stale rows.
    c.cache.clear(pv.conn, pv.ts);
    c.preview = undefined;
    c.counts.delete(pv.root);
    ui.changes([
      {
        label: "Pulled " + plural(n, "file") + " from " + from,
        description: "run Preview to see the current state",
        icon: "cloud-download",
        command: "fdm.preview",
        args: [{ label: "", root: pv.root }],
      },
    ]);
    ui.log("Pulled " + plural(n, "file") + " · " + done.written.join(", "));
  }
  const partly = "Pulled " + n + " of " + plural(items.length, "file") + ". ";
  const rest = items.length - n - 1;
  if (done.error instanceof LocalChanged)
    ui.notify(
      "warn",
      partly +
        done.error.message +
        ". It was not overwritten" +
        (rest === 1
          ? ", nor was the file after it."
          : rest
            ? ", nor were the " + rest + " files after it."
            : "."),
      {
        label: "Preview Again",
        command: "fdm.preview",
        arg: { label: "", root: pv.root },
      },
    );
  else if (done.error) ui.fail(done.error, partly);
  else
    ui.notify(
      "info",
      "Pulled " +
        plural(n, "file") +
        " from " +
        from +
        " into " +
        appName(pv.root) +
        ". Nothing on SAP was changed.",
    );
  // Local files changed: the buttons of the earlier preview are void.
  forgetPreview(c, await c.canonical(pv.root));
  if (n) await run(c, "preview", { label: "", root: pv.root });
}
