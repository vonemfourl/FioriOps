// Changes to Deploy after a local edit: what changed in webapp/ since the
// last deployment, from the baseline held in workspace state. It reads local
// files only: no build, no request to SAP, no sign-in. The preview, and the
// deployment's own checks, still decide what is uploaded.
import { isReadiness, recheck } from "./preflight";
import { type Files, hash, snapshot } from "./build";
import { mergeable } from "./common";
import { Base, key } from "./core";
import { Ctx, Preview, Selection, history, validHandoff } from "./deployment";
import type { Row } from "./flow";
import {
  localChanges,
  localRows,
  preloadName,
  openCounts,
  readOnlyRows,
  remoteNames,
  sameFiles,
  workingRows,
} from "./flow";
import { sameApp } from "./retry";
import {
  type Local,
  asTarget,
  baseAt,
  committed,
  openRun,
  previewRow,
  savedBase,
  setEvidence,
  setLocal,
  statusKey,
  statusOf,
  targetOf,
  withOpen,
} from "./status";
import { showHeading } from "./surface";

/**
 * Shows the local changes of `root` in Changes to Deploy, unless another
 * application's preview is on screen. `still` says whether nothing else has
 * started meanwhile: a running command owns the view. False when it gave
 * way to one, so the edit is shown after it.
 */
export async function localEdit(c: Ctx, root: string, still: () => boolean) {
  const { ui, state } = c;
  // Another application's preview stays on screen: only the status changes.
  const other = Boolean(c.preview && c.preview.root !== root);
  const pv = other ? undefined : c.preview;
  const canon = await c.canonical(root);
  const sel = state.get<Selection>("sel" + root);
  const last = lastOf(c, root, canon);
  const saved =
    pv || last
      ? undefined
      : (savedBase(c, root) ?? (await importedBase(c, root, canon)));
  const { target } = targetOf(c, root, canon);
  const k = pv?.base ?? (last ? key(last.target, root) : saved?.k);
  // A preview without a deployment from here, or of an application that moved
  // to another folder on SAP, compared with SAP's files.
  const deployed = k ? baseAt(c, k, pv && (pv.folder ?? "")) : undefined;
  const base = deployed ?? (pv ? asSeen(pv) : undefined);
  const source = pv?.source ?? last?.source ?? sel?.source ?? "webapp";
  const preview = { command: "fdm.preview", args: [{ label: "", root }] };
  const open = openRun(c, root, canon);
  const sk =
    pv?.status ?? (target && statusKey(canon, target, sel?.source ?? "webapp"));
  const facts = () => (sk ? c.status.get(sk) : undefined);
  const note = (l: Local, names?: ReadonlySet<string>) => {
    if (!still()) return;
    if (sk) setLocal(c.status, sk, l);
    if (pv) pv.localNames = names;
  };
  const planned = c.planned?.root === root ? c.planned : undefined;
  // A cancelled or interrupted run stays first: Retry continues it with
  // the current files.
  const show = (rows: Row[]) => {
    if (!still()) return false;
    if (other) return true;
    ui.changes(withOpen(c, root, canon, rows));
    showHeading(c, { edited: rows !== planned?.rows });
    return true;
  };
  const changed = (description: string) =>
    show([
      { label: "Local files changed", description, icon: "edit", ...preview },
    ]);
  // Build files exist only after a build: the plan stays, marked out of
  // date, and the preview builds again.
  if (source === "dist") {
    note("dist");
    return pv && planned
      ? show([
          {
            label: "Local files changed since this preview",
            description: "preview again to build and compare with SAP",
            icon: "warning",
            ...preview,
          },
          ...recheck(planned.rows.slice(1)),
        ])
      : changed("preview to build and compare with SAP");
  }
  if (!base) {
    note("unknown");
    return changed(
      last
        ? "preview to compare with SAP"
        : "no deployment from this workspace yet · preview to compare with SAP",
    );
  }
  let files;
  try {
    files = (await snapshot(root)).files;
  } catch {
    // An unreadable or unsupported folder: the preview says why. What it
    // found stays listed, but nothing there can be pulled or kept.
    note("unreadable");
    const text = "preview to see what can be deployed";
    return pv && planned
      ? show([
          {
            label: "Local files changed",
            description: text,
            icon: "edit",
            ...preview,
          },
          ...recheck(readOnlyRows(planned.rows.slice(1))),
        ])
      : changed(text);
  }
  // Also when the preview was drawn again meanwhile: that is shown.
  if (!still()) return false;
  if (pv) {
    adoptFiles(pv, files);
    // An edit can make a file SAP changed one to merge.
    const next = await mergeable(c, {
      scope: pv.scope,
      pkg: pv.head.pkg,
      source: pv.source,
      files: pv.files,
      states: pv.plan.states,
      base: deployed,
    });
    if (!still()) return false;
    pv.mergeable = next;
  }
  // Back to what the preview showed: its rows and buttons stand again.
  if (pv && planned && sameFiles(pv.files, pv.drawn, preloadName)) {
    noteEvidence(c, pv);
    note(planned.local ?? 0, pv.drawnNames);
    return show(planned.rows);
  }
  const changes = localChanges(files, base.index);
  const n =
    changes.added.length + changes.modified.length + changes.deleted.length;
  // As last deployed, but not as last compared: that number is void.
  const seen: Local = n || !facts()?.evidence?.pending ? n : "unknown";
  if (pv) noteEvidence(c, pv);
  note(
    seen,
    typeof seen === "number"
      ? new Set([...changes.added, ...changes.modified, ...changes.deleted])
      : undefined,
  );
  const rows = localRows({
    root,
    bsp: pv?.bsp ?? last?.target.bsp ?? saved?.bsp ?? "",
    since: !deployed ? "preview" : saved ? "baseline" : "deployment",
    changes,
    stale: Boolean(pv),
    working: pv && [
      ...recheck((planned?.rows ?? []).filter(isReadiness)),
      ...working(c, pv, changes.deleted),
    ],
    checked: !open && statusOf({ target, facts: facts() }).kind === "current",
    incomplete: Boolean(open),
    preview: pv?.id,
    open: (f) => ui.file(f),
  });
  return show(open && !n ? [previewRow(root), ...rows] : rows);
}

/** What planRows() needs of the comparison on screen. */
export const planOf = (c: Ctx, pv: Preview) => ({
  root: pv.root,
  source: pv.source,
  files: pv.files,
  remote: pv.index,
  plan: pv.plan,
  mode: pv.mode,
  where: pv.where,
  fresh: pv.fresh,
  blocked: pv.plan.needsFull || (pv.plan.conflicts.length > 0 && !pv.plan.full),
  sim: Boolean(pv.sim),
  preview: pv.id,
  mergeable: pv.mergeable,
  // An edit takes the ground away until the next preview, or until undone.
  replaceable: pv.replaceable && sameFiles(pv.files, pv.drawn, preloadName),
  selected: pv.selected,
  open: (f: string) => c.ui.file(f),
});
function working(c: Ctx, pv: Preview, deleted: string[]) {
  return workingRows(planOf(c, pv), deleted).rows;
}
/** The status follows the plan on screen; SAP was not read again. */
export function noteEvidence(c: Ctx, pv: Preview) {
  const { plan: p } = pv;
  setEvidence(c.status, pv.status, {
    pending: p.upload.length,
    ...openCounts(p),
  });
}
/**
 * The comparison on screen, planned again for the project's files as they
 * are now, against what the preview read from SAP. The preload stays the one
 * built then: only a new preview builds another.
 */
export function adoptFiles(pv: Preview, files: Files) {
  let next = new Map(files);
  if (pv.selected) {
    // Only the selected files are the project's; the others stay as deployed.
    next = new Map(pv.files);
    for (const n of pv.selected.names) {
      const b = files.get(n);
      if (b) next.set(n, b);
      else next.delete(n);
    }
  }
  const built = pv.files.get(preloadName);
  if (built) next.set(preloadName, built);
  const p = pv.replan(next, pv.index);
  // An edit may change the bundle: until it is built, it counts as an upload.
  if (
    !sameFiles(next, pv.drawn, preloadName) &&
    p.upload.length &&
    ![...p.upload, ...p.conflicts].includes(preloadName)
  )
    p.upload.push(preloadName);
  pv.files = next;
  pv.plan = p;
  pv.conflicts = p.conflicts;
  pv.kept = p.deleted;
  pv.remote = remoteNames(p);
}

/**
 * SAP's files as the preview read them, for counting edits. Files that were
 * only on SAP then are none: nobody deleted them here.
 */
const asSeen = (pv: Preview) => ({
  index: Object.fromEntries(
    Object.entries(pv.index).filter(([n]) => pv.drawn.has(n)),
  ),
});

/** The newest deployment to the remembered target, or without one, of all. */
function lastOf(c: Ctx, root: string, canon: string) {
  const { target } = committed(
    c.state.get<Selection>("sel" + root),
    c.profiles(),
  );
  return history(c).find(
    (h) =>
      sameApp(h, root, canon) &&
      (!target || key(h.target) === key(asTarget(target))),
  );
}

/**
 * The baseline an import into this folder recorded in another window (global
 * state, see importApp()), taken over by this workspace: only a well-formed,
 * unexpired record whose address and client name one saved connection, or the
 * one last chosen here, and only when nothing here names another target. A
 * stored baseline is never replaced. The record stays for the deployment.
 */
async function importedBase(c: Ctx, root: string, canon: string) {
  const { state, g, ui } = c;
  const h = g.get<unknown>("handoff" + hash(canon));
  if (!validHandoff(h, Date.now())) return undefined;
  const { system, client, bsp, index } = h;
  const sel = state.get<Selection>("sel" + root);
  const same = c
    .profiles()
    .filter((p) => p.url === system && p.client === client);
  const p =
    same.length === 1 ? same[0] : same.find((x) => x.id === sel?.profile);
  if (!p || (sel && (sel.profile !== p.id || sel.bsp !== bsp)))
    return undefined;
  const pointer = "bsp" + p.id + root;
  if ((state.get<string>(pointer) ?? bsp) !== bsp) return undefined;
  const k = key(asTarget({ system, client, bsp }), root);
  if (!state.get<Base>(k)) {
    const base: Base = { index, build: "", folder: h.folder ?? "" };
    await state.update(k, base);
    ui.log("Baseline from the import of " + bsp + " used.");
  }
  await state.update(pointer, bsp);
  return savedBase(c, root);
}

/**
 * The target whose baseline Changes to Deploy compares `root` with: the last
 * deployment from here, else the saved baseline of its last choices.
 */
export function localTarget(c: Ctx, root: string, canon: string) {
  const last = lastOf(c, root, canon);
  if (!last) return savedBase(c, root);
  const { system, client, user, bsp } = last.target;
  return { k: key(last.target, root), bsp, system, client, user };
}
