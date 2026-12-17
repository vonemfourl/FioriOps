// Changes to Deploy after a local edit: what changed in webapp/ since the
// last deployment, from the baseline held in workspace state. It reads local
// files only: no build, no request to SAP, no sign-in. The preview, and the
// deployment's own checks, still decide what is uploaded.
import { isText, snapshot } from "./build";
import { Base, key } from "./core";
import { Ctx, Selection, history } from "./deployment";
import { localChanges, localRows, preloadName, sameFiles } from "./flow";

/**
 * Shows the local changes of `root` in Changes to Deploy, unless another
 * application's preview is on screen. `still` says whether nothing else has
 * started meanwhile: a running command owns the view.
 */
export async function localEdit(c: Ctx, root: string, still: () => boolean) {
  const { ui, state, counts } = c;
  const pv = c.preview;
  if (pv && pv.root !== root) return;
  const last = history(c).find((h) => h.root === root);
  const k = pv?.base ?? (last ? key(last.target, root) : undefined);
  // A preview without a deployment from here compared with SAP's files.
  const deployed = k ? state.get<Base>(k) : undefined;
  const base = deployed ?? (pv ? { index: pv.index, build: "" } : undefined);
  const source =
    pv?.source ??
    last?.source ??
    state.get<Selection>("sel" + root)?.source ??
    "webapp";
  const preview = { command: "fdm.preview", args: [{ label: "", root }] };
  const only = (description: string) => {
    if (still())
      ui.changes([
        { label: "Local files changed", description, icon: "edit", ...preview },
      ]);
  };
  // Build files exist only after a build, and without a deployment from
  // here there is nothing to compare with: the preview finds out.
  if (source === "dist") return only("preview to build and compare with SAP");
  if (!base)
    return only(
      "no deployment from this workspace yet · preview to compare with SAP",
    );
  let files;
  try {
    files = (await snapshot(root)).files;
  } catch {
    // An unreadable or unsupported folder: the preview says why.
    return only("preview to see what can be deployed");
  }
  if (!still()) return;
  // Back to what the preview showed: its rows and buttons stand again.
  const planned = c.planned;
  if (pv && planned?.root === root && sameFiles(files, pv.files, preloadName)) {
    counts.set(root, planned.count);
    ui.changes(planned.rows);
    return;
  }
  const changes = localChanges(files, base.index);
  const n = changes.added.length + changes.modified.length;
  counts.set(
    root,
    n + (n || changes.deleted.length ? 1 : 0) + (pv?.conflicts.length ?? 0),
  );
  ui.changes(
    localRows({
      root,
      bsp: pv?.bsp ?? last!.target.bsp,
      since: deployed ? "deployment" : "preview",
      changes,
      stale: Boolean(pv),
      conflicts: pv?.conflicts ?? [],
      text: (m) => isText(m, pv?.files.get(m) ?? Buffer.alloc(0)),
      open: (f) => ui.file(f),
    }),
  );
}
