// Changes to Deploy after a local edit: what changed in webapp/ since the
// last deployment, from the baseline held in workspace state. It reads local
// files only: no build, no request to SAP, no sign-in. The preview, and the
// deployment's own checks, still decide what is uploaded.
import { hash, isText, snapshot } from "./build";
import { Base, key } from "./core";
import { Ctx, Selection, history, validHandoff } from "./deployment";
import type { Row } from "./flow";
import { localChanges, localRows, preloadName, sameFiles } from "./flow";
import { sameApp } from "./retry";
import {
  type Local,
  asTarget,
  committed,
  openRun,
  previewRow,
  savedBase,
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
  // A preview without a deployment from here compared with SAP's files.
  const deployed = k ? state.get<Base>(k) : undefined;
  const base = deployed ?? (pv ? { index: pv.index, build: "" } : undefined);
  const source = pv?.source ?? last?.source ?? sel?.source ?? "webapp";
  const preview = { command: "fdm.preview", args: [{ label: "", root }] };
  const open = openRun(c, root, canon);
  const sk = target && statusKey(canon, target, sel?.source ?? "webapp");
  const facts = () => (sk ? c.status.get(sk) : undefined);
  const note = (l: Local) => {
    if (sk && still()) setLocal(c.status, sk, l);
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
          ...planned.rows.slice(1),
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
    // An unreadable or unsupported folder: the preview says why.
    note("unreadable");
    return changed("preview to see what can be deployed");
  }
  // Back to what the preview showed: its rows and buttons stand again.
  // Of a selection only the selected files matter: the others are not in it.
  const as = pv?.selected
    ? pv.selected.names.every((n) => {
        const b = files.get(n);
        return b && pv.files.get(n)?.equals(b);
      })
    : pv && sameFiles(files, pv.files, preloadName);
  if (pv && planned && as) {
    note(0);
    return show(planned.rows);
  }
  const changes = localChanges(files, base.index);
  const n =
    changes.added.length + changes.modified.length + changes.deleted.length;
  // As last deployed, but not as last compared: that number is void.
  note(n || !facts()?.evidence?.pending ? n : "unknown");
  const rows = localRows({
    root,
    bsp: pv?.bsp ?? last?.target.bsp ?? saved?.bsp ?? "",
    since: !deployed ? "preview" : saved ? "baseline" : "deployment",
    changes,
    stale: Boolean(pv),
    conflicts: pv?.conflicts ?? [],
    checked: !open && statusOf({ target, facts: facts() }).kind === "current",
    incomplete: Boolean(open),
    preview: pv?.id,
    text: (m) => isText(m, pv?.files.get(m) ?? Buffer.alloc(0)),
    open: (f) => ui.file(f),
  });
  return show(open && !n ? [previewRow(root), ...rows] : rows);
}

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
