// Changes to Deploy after a local edit: what changed in webapp/ since the
// last deployment, from the baseline held in workspace state. It reads local
// files only: no build, no request to SAP, no sign-in. The preview, and the
// deployment's own checks, still decide what is uploaded.
import { isText, snapshot } from "./build";
import { Base, key } from "./core";
import { Ctx, Preview, Selection, history } from "./deployment";
import type { Row } from "./flow";
import { localChanges, localRows, preloadName, sameFiles } from "./flow";
import { sameApp } from "./retry";
import {
  type Local,
  asTarget,
  baseAt,
  committed,
  openRun,
  previewRow,
  setLocal,
  statusKey,
  statusOf,
  withOpen,
} from "./status";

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
  const { target } = committed(sel, c.profiles());
  const last = lastOf(c, root, canon);
  const saved = pv || last ? undefined : savedKey(c, root);
  const k = pv?.base ?? (last ? key(last.target, root) : saved?.k);
  // A preview without a deployment from here, or of an application that moved
  // to another folder on SAP, compared with SAP's files.
  const deployed = k ? baseAt(c, k, pv && (pv.folder ?? "")) : undefined;
  const base = deployed ?? (pv ? asSeen(pv) : undefined);
  const source = pv?.source ?? last?.source ?? sel?.source ?? "webapp";
  const preview = { command: "fdm.preview", args: [{ label: "", root }] };
  const open = openRun(c, root, canon);
  const sk = target && statusKey(canon, target, sel?.source ?? "webapp");
  const facts = () => (sk ? c.status.get(sk) : undefined);
  const note = (l: Local) => {
    if (sk && still()) setLocal(c.status, sk, l);
  };
  // A cancelled or interrupted run stays first: Retry continues it with
  // the current files.
  const show = (rows: Row[]) => {
    if (!still()) return false;
    if (!other) ui.changes(withOpen(c, root, canon, rows));
    return true;
  };
  const changed = (description: string) =>
    show([
      { label: "Local files changed", description, icon: "edit", ...preview },
    ]);
  const planned = c.planned?.root === root ? c.planned : undefined;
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
  if (pv && planned && sameFiles(files, pv.files, preloadName)) {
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
    text: (m) => isText(m, pv?.files.get(m) ?? Buffer.alloc(0)),
    open: (f) => ui.file(f),
  });
  return show(open && !n ? [previewRow(root), ...rows] : rows);
}

/**
 * SAP's files as the preview read them, for counting edits. Files that were
 * only on SAP then are none: nobody deleted them here.
 */
const asSeen = (pv: Preview) => ({
  index: Object.fromEntries(
    Object.entries(pv.index).filter(([n]) => pv.files.has(n)),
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
 * The baseline key of `root` without a deployment in History: the target of
 * its last choices, or of an import into it, when a baseline is saved there
 * (Use SAP Version as Baseline and Import record none in History).
 */
function savedKey(c: Ctx, root: string) {
  const { state } = c;
  const sel = state.get<Selection>("sel" + root);
  const at = (system: string, client: string, bsp: string) => ({
    k: key({ system, client, user: "", pkg: "", bsp, request: "" }, root),
    bsp,
    system,
    client,
    user: "",
  });
  const keys = [
    ...(sel?.profile === "" ? [at("SIM", "000", sel.bsp)] : []),
    ...c
      .profiles()
      .flatMap((p) =>
        [
          p.id === sel?.profile ? sel.bsp : undefined,
          state.get<string>("bsp" + p.id + root),
        ].flatMap((b) => (b ? [at(p.url, p.client, b)] : [])),
      ),
  ];
  return keys.find((x) => state.get<Base>(x.k));
}

/**
 * The target whose baseline Changes to Deploy compares `root` with: the last
 * deployment from here, else the saved baseline of its last choices.
 */
export function localTarget(c: Ctx, root: string, canon: string) {
  const last = lastOf(c, root, canon);
  if (!last) return savedKey(c, root);
  const { system, client, user, bsp } = last.target;
  return { k: key(last.target, root), bsp, system, client, user };
}
