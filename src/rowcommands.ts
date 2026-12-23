// The commands of a row in Changes to Deploy: compare with SAP, open the
// local file, pull from SAP, keep local version. Headless: the editor is reached through Ui.
import { isReadiness, recheck } from "./preflight";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import {
  type Files,
  Shown,
  digest,
  digests,
  ensure,
  hash,
  includedSource,
  preload,
  snapshot,
} from "./build";
import { loadConfig } from "./config";
import {
  settledWith,
  Base,
  Index,
  Simulator,
  approvals,
  approvedNow,
} from "./core";

import { STALE, compare, remote as readRemote, rowFile } from "./diff";
import { appName, choices, keepable, planRows, plural, Row } from "./flow";
import { printable } from "./names";
import {
  collect,
  listing,
  LocalChanged,
  patched,
  Pulled,
  localPath,
  pullMany,
  pullRows,
  listedIn,
  toolConflicts,
  write,
} from "./pull";
import { NO_RECORD, SOURCES_ONLY } from "./selection";
import { Ctx, forgetPreview, history, Preview, run } from "./deployment";
import { remember } from "./common";
import { APP_DIRS } from "./filestore";
import { adoptFiles, localTarget, noteEvidence, planOf } from "./local";
import {
  type Local,
  baseAt,
  folderSeen,
  openRun,
  setLocal,
  withOpen,
} from "./status";
import type { ByteReader } from "./filestore";
import { refuseStale, showHeading } from "./surface";
import { confirm } from "./ui";

/** SAP side of one previewed file, read now; undefined when not on SAP. */
export async function sapSide(c: Ctx, pv: Preview, name: string) {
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
  if (refuseStale(c, [r])) return;
  const pv = c.preview,
    f = rowFile(pv, r);
  // A row of Local changes with no preview of it: compared with SAP now.
  if (!pv || !f) return r?.root && r.file ? compareLocal(c, r) : outdated(c);
  const name = f.name;
  const sap = await ui.progress(
    {
      title: "Reading " + name + (pv.sim ? " from simulation" : " from SAP"),
      phase: "Reading a file",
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
      (sap === undefined
        ? " (Not on SAP ↔ "
        : pv.sim
          ? " (Simulated SAP ↔ "
          : " (SAP ↔ ") +
      (disk ? "Local)" : local ? "Local build output)" : "Not in project)"),
  );
}
/**
 * Where the application is in a BSP whose baseline does not say: the one of
 * the root, webapp/ and WebContent/ that holds a manifest.json.
 */
async function folderOf(s: ByteReader, bsp: string) {
  const all = ["", ...APP_DIRS];
  const found = await Promise.all(
    all.map((d) => readRemote(s, bsp, d + "manifest.json")),
  );
  const at = all.filter((_, i) => found[i] !== undefined);
  return at.length === 1 ? at[0] : "";
}
/**
 * Compare a locally changed file with its version on SAP, without a
 * preview: the target of the last deployment from here (or of the saved
 * baseline), one file read. Reads only; nothing is stored.
 */
async function compareLocal(c: Ctx, r: Row) {
  const { ui } = c;
  const root = String(r.root),
    name = String(r.file);
  if (!(await c.roots()).includes(root)) return outdated(c);
  const disk = localPath(root, name);
  const t = localTarget(c, root, await c.canonical(root));
  if (!t || t.system === "SIM") {
    ui.notify(
      "info",
      (t
        ? "The last deployment of this application went to Simulation. "
        : "") + "Preview to compare with the files on SAP.",
      { label: "Preview", command: "fdm.preview", arg: { label: "", root } },
    );
    return;
  }
  const p =
    c
      .profiles()
      .find(
        (x) => x.url === t.system && x.client === t.client && x.user === t.user,
      ) ??
    c.profiles().find((x) => x.url === t.system && x.client === t.client);
  ensure(p, "Add a connection first");
  const [local, sap] = await ui.progress(
    { title: "Reading " + name + " from SAP", phase: "Reading a file" },
    async () => {
      const s = await c.session(p);
      const folder =
        folderSeen(c, t.k) ??
        c.state.get<Base>(t.k)?.folder ??
        (await folderOf(s, t.bsp));
      return [
        await readFile(disk).catch(() => undefined),
        await readRemote(s, t.bsp, folder + name),
      ] as const;
    },
  );
  if (!c.profiles().some((x) => x.id === p.id)) return;
  const d = compare(name, local, sap, sap && digest(sap));
  if (d.kind === "binary") {
    ui.explain(
      name + " is a binary file, so it is not shown as text.",
      d.summary,
    );
    return;
  }
  if (d.kind !== "text") return;
  await ui.diff(
    { conn: p.id, bsp: t.bsp, ts: 0, name },
    d.sap,
    local ? { path: disk } : d.local,
    appName(root) +
      " · " +
      t.bsp +
      ": " +
      name +
      (sap ? " (SAP ↔ " : " (Not on SAP ↔ ") +
      (local ? "Local)" : "Not in project)"),
  );
}
export async function openLocal(c: Ctx, r?: Row) {
  if (refuseStale(c, [r])) return;
  const f = rowFile(c.preview, r);
  if (c.preview && f?.onDisk)
    return void (await c.ui.open(c.preview.root + "/webapp/" + f.name));
  // A local change listed without a comparison: opening it reads nothing.
  if (f || !r?.root || !r.file || !(await c.roots()).includes(r.root))
    return outdated(c);
  await c.ui.open(localPath(r.root, r.file));
}
/**
 * Whether an editor holds unsaved changes of a file, or edited it since
 * this call: its version then differs from the one seen here.
 */
function editing(c: Ctx, items: { file: string }[]) {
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
/** Preview some of the local changes only: the user ticks them. */
export async function selectFiles(c: Ctx, r?: Row, rows: Row[] = []) {
  if (refuseStale(c, [r, ...rows])) return;
  const pv = c.preview;
  if (!pv) return outdated(c);
  ensure(pv.source === "webapp", SOURCES_ONLY);
  ensure(c.state.get<Base>(pv.base), NO_RECORD);
  ensure(pv.selectable, SOURCES_ONLY);
  const names = choices(pv.plan, pv.selected);
  if (!names.length) {
    c.ui.notify("info", "There is no changed file to select.");
    return;
  }
  const ticked = new Set(
    rows.length > 1 ? rows.map((x) => x.file) : (pv.selected?.names ?? []),
  );
  const chosen = await c.ui.pickMany(
    names.map((n) => ({ label: n, picked: ticked.has(n) })),
    {
      title: "Choose the files to deploy",
      placeHolder: "The other changed files stay as last deployed",
    },
  );
  if (!chosen?.length || c.preview !== pv) return;
  await run(c, "preview", {
    label: "",
    root: pv.root,
    selection: chosen.map((x) => x.label),
  });
}
/**
 * Builds Component-preload.js again and writes it, and nothing else, over the
 * one of this comparison. The run reads SAP itself and refuses when anything
 * but that file differs.
 */
export async function replacePreload(c: Ctx, r?: Row) {
  if (refuseStale(c, [r])) return;
  const pv = c.preview,
    sap = pv?.plan.remote[preload];
  if (!pv || !sap || !planOf(c, pv).replaceable) return outdated(c);
  await run(c, "incremental", {
    label: "",
    root: pv.root,
    replace: { sap, base: pv.base },
  });
}
/** The text of the pull's confirmation: every path, and what is left out. */
function detail(from: string, items: Pulled[], left: number, many: boolean) {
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
        plural(left, many ? "selected file" : "conflicting file") +
        " cannot be pulled (generated, a file local tools would run, or no longer on SAP)" +
        (many
          ? "."
          : left === 1
            ? " and stays as it is."
            : " and stay as they are.")
      : "")
  );
}
/**
 * Whether these files settle the last conflicting source, or are the last
 * modules the project lacked, so that only the generated preload is left:
 * recorded in the baseline. While a module is missing, plan() finds it again.
 */
function settles(pv: Preview, done: readonly string[]) {
  const { lacking } = pv.plan;
  if (
    lacking.length &&
    lacking.every((n) => done.includes(n)) &&
    pv.conflicts.every((n) => n === preload || done.includes(n))
  )
    return pv.conflicts.includes(preload);
  const all = pv.conflicts.filter((n) => !pv.plan.unbundled.includes(n));
  const open = all.filter((n) => !done.includes(n));
  return all.length > 1 && open.length === 1 && open[0] === preload;
}
/** The baseline after a pull: only the entries of the written files change. */
async function advance(
  c: Ctx,
  pv: Preview,
  items: Pulled[],
  written: string[],
) {
  // By name alone: the project is not read again for it. With a settings file
  // that cannot be read, only files the baseline already knows move on.
  const config = await loadConfig(pv.root).catch(() => undefined);
  const staged = new Set(
    written.filter((n) => config && includedSource(n, config.exclude)),
  );
  const inView = new Set(
    written.filter((n) =>
      config ? includedSource(n, config.exclude) : pv.files.has(n),
    ),
  );
  const base = baseAt(c, pv.base, pv.folder ?? "");
  if (!base) return inView;
  const next = patched(base, items, written, staged);
  const local = written.filter(
    (n) => config && !staged.has(n) && !Object.hasOwn(base.index, n),
  );
  if (local.length)
    c.ui.log(
      "Local only, never deployed · " +
        local.map((n) => printable(n)).join(", "),
    );
  await remember(
    c,
    {
      scope: pv.scope,
      pkg: pv.head.pkg,
      source: pv.source,
      files: new Map([
        ...pv.files,
        ...items.map((i) => [i.name, i.body] as const),
      ]),
    },
    Object.fromEntries(written.map((n) => [n, next.index[n]])),
  );
  await c.state.update(
    pv.base,
    settles(pv, written) ? { ...next, preload: pv.index[preload] } : next,
  );
  return inView;
}
/**
 * Whether a changed path is only the echo of a pull that is already on
 * screen: the file still holds the bytes written then. The first other
 * content ends that, so a save is never taken for one.
 */
export async function echo(c: Ctx, file: string) {
  const wrote = c.pulled?.get(file);
  if (!wrote) return false;
  const now = await readFile(file).then(hash, () => undefined);
  if (now === wrote) return true;
  c.pulled?.delete(file);
  return false;
}
/**
 * The local changes left once `settled` hold SAP's bytes. A pulled file may
 * have been changed on SAP only, so it is taken off by name, never by number.
 */
function localAfter(
  pv: Preview,
  before: Local | undefined,
  settled: ReadonlySet<string>,
): Local | undefined {
  if (!settled.size || typeof before !== "number" || !before) return before;
  const names = pv.localNames;
  pv.localNames =
    names?.size === before
      ? new Set([...names].filter((n) => !settled.has(n)))
      : undefined;
  return pv.localNames?.size ?? "unknown";
}
/**
 * Redraw Changes to Deploy in place from the updated preview without
 * re-reading SAP. `settled`: files that hold SAP's version now.
 */
async function redraw(
  c: Ctx,
  pv: Preview,
  headline: string,
  settled: ReadonlySet<string> = new Set(),
) {
  const p = pv.plan;
  p.bytes = p.upload.reduce((s, n) => s + (pv.files.get(n)?.length ?? 0), 0);
  const { rows, pulls } = planRows({
    ...planOf(c, pv),
    stale: headline,
    review: "",
  });
  pv.remote = pulls.remote;
  // What the preview checked was checked before this change.
  const files = rows.findIndex((r) => r.children);
  rows.splice(
    files < 0 ? rows.length : files,
    0,
    ...recheck(
      (c.planned?.root === pv.root ? c.planned.rows : []).filter(isReadiness),
    ),
  );
  const canon = await c.canonical(pv.root);
  c.ui.changes(withOpen(c, pv.root, canon, rows));
  showHeading(c, { edited: true });
  // SAP was not read again; other local edits stay marked as they are.
  const local = localAfter(pv, c.status.get(pv.status)?.local, settled);
  noteEvidence(c, pv);
  if (local) setLocal(c.status, pv.status, local);
  pv.drawn = new Map(pv.files);
  pv.drawnNames = pv.localNames;
  c.planned = { root: pv.root, rows, local };
}
/** Updates the in-memory preview after files were pulled from SAP. */
function applyPulled(
  pv: Preview,
  items: Pulled[],
  written: string[],
  staged: Set<string>,
) {
  const done = new Set(written.filter((n) => staged.has(n)));
  for (const i of items) {
    if (!done.has(i.name)) continue;
    pv.files.set(i.name, i.body);
    pv.index[i.name] = i.digest;
    if (!pv.plan.unchanged.includes(i.name)) pv.plan.unchanged.push(i.name);
  }
  const drop = (list: string[]) => list.filter((x) => !done.has(x));
  // A preload that was the only conflict stays one, unless the last module
  // the project lacked was pulled: plan() decides the same.
  const several = pv.conflicts.length > 1 || settles(pv, written);
  pv.conflicts = drop(pv.conflicts);
  pv.kept = drop(pv.kept);
  pv.plan.remoteChanged = drop(pv.plan.remoteChanged);
  pv.plan.lacking = drop(pv.plan.lacking);
  pv.plan.conflicts = drop(pv.plan.conflicts);
  pv.plan.deleted = drop(pv.plan.deleted);
  pv.plan.upload = drop(pv.plan.upload);
  pv.plan.added = drop(pv.plan.added);
  pv.plan.modified = drop(pv.plan.modified);
  if (several && pv.conflicts.length === 1 && pv.conflicts[0] === preload) {
    pv.conflicts = [];
    pv.plan.conflicts = [];
    if (pv.files.has(preload) && !pv.plan.upload.includes(preload))
      pv.plan.upload.push(preload);
  }
}
/**
 * Pull one row, or every conflict, from SAP into webapp/. Reads only the
 * selected files from SAP, writes them locally, and updates Changes to
 * Deploy in place without triggering a full preview or UI5 build.
 */
export async function pull(c: Ctx, all: boolean, r?: Row, selected?: Row[]) {
  const { ui } = c;
  const many = !all && r && selected?.includes(r) ? selected : [];
  if (refuseStale(c, [r, ...many])) return;
  const pv = c.preview;
  const chosen = many.length > 1 ? pullMany(pv, many) : undefined;
  const names = many.length > 1 ? chosen?.names : pullRows(pv, r, all);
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
  if (c.preview !== pv) return;
  const busy = editing(c, items);
  const dirty = items.find((i) => busy(i.file) === "unsaved");
  ensure(
    !dirty,
    "Save or revert your changes first: webapp/" + printable(dirty?.name ?? ""),
  );
  const left =
    chosen?.left ?? (all ? listedIn(pv, r).length - names.length : 0);
  ui.log("\nPull from " + from + " · " + listing(items));
  const tools = all ? toolConflicts(pv, r) : [];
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
    detail(from, items, left, Boolean(chosen)),
  );
  if (c.preview !== pv) return outdated(c);
  const done = await write(pv.root, items, undefined, busy);
  const n = done.written.length;
  if (n) {
    // What the file watcher reports for them is no edit: see echo().
    const wrote = new Set(done.written);
    c.pulled ??= new Map();
    for (const i of items)
      if (wrote.has(i.name)) c.pulled.set(i.file, hash(i.body));
    const staged = await advance(c, pv, items, done.written);
    c.cache.clear(pv.conn, pv.ts);
    applyPulled(pv, items, done.written, staged);
    forgetPreview(c, await c.canonical(pv.root));
    await redraw(
      c,
      pv,
      "Pulled " + plural(n, "file") + " · preview to rebuild and deploy",
      new Set(done.written.filter((x) => staged.has(x))),
    );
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
      {
        label: "Preview Again",
        command: "fdm.preview",
        arg: { label: "", root: pv.root },
      },
    );
}
/**
 * An unfinished run keeps what the user confirmed to overwrite. Keeping the
 * local version of such a file confirms it anew, for the versions compared
 * now; otherwise Continue Deployment would stop at it again.
 */
async function reapprove(c: Ctx, pv: Preview, names: string[]) {
  const open = openRun(c, pv.root, await c.canonical(pv.root))?.entry;
  if (!open) return;
  const old = approvals(open);
  const again = names.filter((n) => Object.hasOwn(old, n));
  if (!again.length) return;
  const approved = {
    ...old,
    ...approvedNow(again, pv.index, digests(pv.files)),
  };
  await c.state.update(
    "history",
    history(c).map((h) => (h.id === open.id ? { ...h, approved } : h)),
  );
}
/**
 * The project's own versions of `names`: refused while an editor holds
 * unsaved changes of one. The returned function reads them again after the
 * question and refuses one that was edited or saved meanwhile.
 */
async function ownVersions(c: Ctx, pv: Preview, names: string[]) {
  const read = () =>
    snapshot(pv.root).then(
      (x) => x.files,
      () => {
        throw new Shown(
          "Your local files cannot be read. Preview to see why; nothing was settled.",
        );
      },
    );
  const items = names.map((name) => ({
    name,
    file: join(pv.root, "webapp", ...name.split("/")),
  }));
  const busy = editing(c, items);
  const dirty = items.find((i) => busy(i.file) === "unsaved");
  ensure(
    !dirty,
    "Save or revert your changes first: webapp/" + printable(dirty?.name ?? ""),
  );
  const before = await read();
  return async () => {
    const now = await read();
    const raw = (f: Files, n: string) => f.get(n)?.toString("latin1");
    const other = items.find(
      (i) => busy(i.file) || raw(before, i.name) !== raw(now, i.name),
    );
    ensure(
      !other,
      "Local files changed since the confirmation: webapp/" +
        printable(other?.name ?? "") +
        ". Nothing was settled: review the file and try again.",
    );
    return now;
  };
}
/**
 * Mark one conflicting file, or all conflicting source files, as resolved in
 * favour of the local version: records SAP's current digest in the baseline
 * so the next deployment uploads the local version (still behind confirmation
 * and ETag check). Sends nothing to SAP and does not touch local files.
 */
export async function keepLocal(c: Ctx, all: boolean, r?: Row) {
  const { ui } = c;
  if (refuseStale(c, [r])) return;
  const pv = c.preview;
  const names = !pv
    ? []
    : all
      ? listedIn(pv, r).filter(
          (n) => pv.conflicts.includes(n) && keepable(pv.plan, n),
        )
      : typeof r?.file === "string" &&
          keepable(pv.plan, r.file) &&
          pv.conflicts.includes(r.file)
        ? [r.file]
        : [];
  if (!pv || !names.length) {
    ui.notify("warn", "Run Preview again to resolve conflicts.");
    return;
  }
  // Build files have no local version of their own to look at.
  const kept =
    pv.source === "dist" ? undefined : await ownVersions(c, pv, names);
  await confirm(
    ui,
    "Keep local version of " + plural(names.length, "file") + "?",
    "Nothing is sent to SAP yet. On the next deployment, your local version of these files will overwrite SAP:\n\n" +
      names
        .slice(0, 20)
        .map((n) => printable(n))
        .join("\n") +
      (names.length > 20 ? "\nand " + (names.length - 20) + " more" : ""),
  );
  if (c.preview !== pv) return outdated(c);
  if (kept) {
    // The bytes on disk are what is kept, not those of the preview.
    const files = await kept();
    if (c.preview !== pv) return outdated(c);
    adoptFiles(pv, files);
  }
  await resolved(
    c,
    pv,
    names,
    "Kept local version of " + plural(names.length, "file"),
    true,
  );
  ui.log(
    "Kept local version (will overwrite SAP on next deploy) · " +
      names.join(", "),
  );
  ui.notify(
    "info",
    "Kept local version of " +
      plural(names.length, "file") +
      ". Preview again to deploy your changes.",
    {
      label: "Preview Again",
      command: "fdm.preview",
      arg: { label: "", root: pv.root },
    },
  );
}
/**
 * These conflicts are settled for the version in pv.files: SAP's version is
 * recorded in the baseline, an unfinished run confirmed anew, and the rows
 * redrawn as an upload.
 */
export async function resolved(
  c: Ctx,
  pv: Preview,
  names: string[],
  headline: string,
  /** The local version replaces SAP's: the next confirmation says so. */
  yours = false,
) {
  const base = baseAt(c, pv.base, pv.folder ?? "");
  const open = pv.conflicts.filter((x) => !names.includes(x));
  const resolvedPreload = open.length === 1 && open[0] === preload;
  if (base) {
    const index = { ...base.index };
    for (const n of names)
      if (Object.hasOwn(pv.index, n)) index[n] = pv.index[n];
      else delete index[n];
    await c.state.update(pv.base, {
      ...settledWith(base, names),
      index,
      ...(settles(pv, names) ? { preload: pv.index[preload] } : {}),
      ...(yours
        ? {
            yours: {
              ...base.yours,
              ...Object.fromEntries(
                names
                  .filter((n) => Object.hasOwn(pv.index, n))
                  .map((n) => [n, pv.index[n]]),
              ),
            },
          }
        : {}),
    });
  }
  await reapprove(c, pv, resolvedPreload ? [...names, preload] : names);
  const done = new Set(names);
  pv.conflicts = pv.conflicts.filter(
    (x) => !done.has(x) && !(resolvedPreload && x === preload),
  );
  pv.plan.conflicts = pv.plan.conflicts.filter(
    (x) => !done.has(x) && !(resolvedPreload && x === preload),
  );
  for (const n of names) {
    const local = pv.files.get(n);
    if (!local) continue;
    const same = Object.hasOwn(pv.index, n) && digest(local) === pv.index[n];
    if (same) {
      if (!pv.plan.unchanged.includes(n)) pv.plan.unchanged.push(n);
    } else if (!pv.plan.upload.includes(n)) {
      pv.plan.upload.push(n);
    }
  }
  if (
    pv.plan.upload.length &&
    pv.files.has(preload) &&
    !pv.plan.conflicts.includes(preload) &&
    !pv.plan.upload.includes(preload)
  )
    pv.plan.upload.push(preload);
  forgetPreview(c, await c.canonical(pv.root));
  await redraw(c, pv, headline + " · preview to deploy");
}
