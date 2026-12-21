// Changes to Deploy after a local edit: what changed in webapp/ since the
// last deployment, from the baseline held in workspace state. It reads local
// files only: no build, no request to SAP, no sign-in. The preview, and the
// deployment's own checks, still decide what is uploaded.
import { isText, snapshot } from "./build";
import { Base, key } from "./core";
import { Ctx, Selection, history } from "./deployment";
import type { Row } from "./flow";
import { localChanges, localRows, preloadName, sameFiles } from "./flow";

/**
 * Shows the local changes of `root` in Changes to Deploy, unless another
 * application's preview is on screen. `still` says whether nothing else has
 * started meanwhile: a running command owns the view. False when it gave
 * way to one, so the edit is shown after it.
 */
export async function localEdit(c: Ctx, root: string, still: () => boolean) {
  const { ui, state, counts } = c;
  const pv = c.preview;
  if (pv && pv.root !== root) return true;
  const last = history(c).find((h) => h.root === root);
  const saved = pv || last ? undefined : savedKey(c, root);
  const k = pv?.base ?? (last ? key(last.target, root) : saved?.k);
  // A preview without a deployment from here compared with SAP's files.
  const deployed = k ? state.get<Base>(k) : undefined;
  const base = deployed ?? (pv ? { index: pv.index, build: "" } : undefined);
  const source =
    pv?.source ??
    last?.source ??
    state.get<Selection>("sel" + root)?.source ??
    "webapp";
  const preview = { command: "fdm.preview", args: [{ label: "", root }] };
  // A cancelled or interrupted run stays first: Retry continues it with
  // the current files.
  const retry: Row[] =
    !pv && last && last.result !== "Verified"
      ? [
          {
            label: "Continue Deployment",
            description:
              "last deployment " +
              last.result.toLowerCase() +
              " · continues with your current files",
            icon: "debug-continue",
            command: "fdm.retry",
            args: [{ label: "", root }],
          },
        ]
      : [];
  const show = (rows: Row[]) => {
    if (!still()) return false;
    ui.changes([...retry, ...rows]);
    return true;
  };
  const changed = (description: string) =>
    show([
      { label: "Local files changed", description, icon: "edit", ...preview },
    ]);
  const planned = c.planned?.root === root ? c.planned : undefined;
  // Build files exist only after a build: the plan stays, marked out of
  // date, and the preview builds again.
  if (source === "dist")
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
  if (!base)
    return changed(
      last
        ? "preview to compare with SAP"
        : "no deployment from this workspace yet · preview to compare with SAP",
    );
  let files;
  try {
    files = (await snapshot(root)).files;
  } catch {
    // An unreadable or unsupported folder: the preview says why.
    return changed("preview to see what can be deployed");
  }
  // Back to what the preview showed: its rows and buttons stand again.
  if (pv && planned && sameFiles(files, pv.files, preloadName)) {
    if (!show(planned.rows)) return false;
    counts.set(root, planned.count);
    return true;
  }
  const changes = localChanges(files, base.index);
  const n = changes.added.length + changes.modified.length;
  if (
    !show(
      localRows({
        root,
        bsp: pv?.bsp ?? last?.target.bsp ?? saved?.bsp ?? "",
        since: !deployed ? "preview" : saved ? "baseline" : "deployment",
        changes,
        stale: Boolean(pv),
        conflicts: pv?.conflicts ?? [],
        text: (m) => isText(m, pv?.files.get(m) ?? Buffer.alloc(0)),
        open: (f) => ui.file(f),
      }),
    )
  )
    return false;
  counts.set(
    root,
    n + (n || changes.deleted.length ? 1 : 0) + (pv?.conflicts.length ?? 0),
  );
  return true;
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
export function localTarget(c: Ctx, root: string) {
  const last = history(c).find((h) => h.root === root);
  if (!last) return savedKey(c, root);
  const { system, client, user, bsp } = last.target;
  return { k: key(last.target, root), bsp, system, client, user };
}
