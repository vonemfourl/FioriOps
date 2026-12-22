// The deployment flow's decisions and texts, without the editor: which mode a
// run uses, the review record of a preview, the rows of Changes to Deploy and
// what the log and the dialogs say. src/extension.ts asks and shows; this
// module only computes, so every branch runs under node --test.
import type { Reviewed } from "./artifact";
import { Files, digests, isText } from "./build";
import type { DeployConfig, Source } from "./config";
import { Base, Index, Review, plan } from "./core";
import { printable } from "./names";
import { type Pullable, canPull } from "./pull";
import type { Kind } from "./sync";

export type Plan = ReturnType<typeof plan>;
export type Row = {
  /** An open merge, and one to start over with the sides as they are now. */
  merge?: string;
  again?: string;
  /** Preview these local changes only. */
  selection?: string[];
  /** Write Component-preload.js only, over the one reviewed. */
  replace?: Reviewed;
  label: string;
  description?: string;
  tooltip?: string;
  icon?: string;
  command?: string;
  args?: unknown[];
  context?: string;
  root?: string;
  /** BSP-relative path of a file row in Changes to Deploy. */
  file?: string;
  /** Deploy buttons of a preview: the review they deploy. */
  review?: string;
  /** Continue Deployment: the history entry (Entry.id) it continues. */
  journal?: string;
  /** Started by the short way to deploy again (src/repeat.ts). */
  repeat?: boolean;
  children?: Row[];
  expanded?: boolean;
  /** Conflicts and Remote changes: which of them "all" means. */
  group?: "conflicts" | "remote";
  /** The comparison (Preview.id) this row was made from. */
  preview?: string;
  /** What a screen reader says. */
  aria?: string;
  /** Transports: the request a row stands for. */
  request?: { system: string; client: string; number: string };
};
// Records written before the choice existed have no source: source files.
export const SOURCES: Record<
  Source,
  { label: string; short: string; what: string }
> = {
  webapp: {
    label: "Source files (webapp/)",
    short: "source files",
    what: "the files in webapp/ as they are, plus the generated Component-preload.js",
  },
  dist: {
    label: "Build files (output of ui5 build)",
    short: "build files",
    what: "what the project's UI5 build produces: minified files, -dbg.js copies and Component-preload.js",
  },
};
export const preloadName = "Component-preload.js";
export const appName = (root: string) => root.split(/[\\/]/).pop() ?? root;
export const kb = (bytes: number) =>
  bytes < 1024 ? bytes + " B" : (bytes / 1024).toFixed(1) + " KB";
export const plural = (n: number, word: string) =>
  n + " " + word + (n === 1 ? "" : "s");

/** The last eight packages of a connection, `pkg` first, and those dropped. */
export function recentPackages(list: readonly string[], pkg: string) {
  const all = [pkg, ...list.filter((x) => x !== pkg)];
  return { keep: all.slice(0, 8), dropped: all.slice(8) };
}
/** The commands that run the deploy flow, by the name after "fdm.". */
export const DEPLOY_OPS = [
  "deploy",
  "preview",
  "full",
  "incremental",
  "retry",
  "reconcile",
] as const;
export type DeployOp = (typeof DEPLOY_OPS)[number];
export const isDeployOp = (op: string): op is DeployOp =>
  (DEPLOY_OPS as readonly string[]).includes(op);
/**
 * The mode a command runs in, or undefined when the user is asked. A Deploy
 * button of a preview deploys in the preview's mode; a row button with a
 * remembered target deploys without asking.
 */
export function fixedMode(
  op: DeployOp,
  reviewed: string | undefined,
  row: boolean,
  reuse: boolean,
  base: boolean,
  fresh: boolean,
) {
  if (op === "deploy") {
    if (reviewed) return reviewed;
    if (row && reuse && (base || !fresh)) return "Incremental";
    if (row && reuse && fresh) return "Full";
    return undefined;
  }
  return op === "full"
    ? "Full"
    : op === "preview"
      ? "Preview"
      : op === "reconcile"
        ? "Reconcile"
        : "Incremental";
}

/** The choices of "How should … be deployed?". */
export function modeChoices(bsp: string, base: boolean, fresh: boolean) {
  return [
    ...(base || !fresh
      ? [
          {
            label: "Incremental",
            description: base
              ? "upload only files that changed since the last deployment"
              : "upload only files that differ from the ones on SAP",
          },
        ]
      : []),
    {
      label: "Full",
      description: fresh
        ? "create " + bsp + " and upload every file"
        : "upload every file, overwriting the SAP copy",
    },
    {
      label: "Preview",
      description: "show what would be uploaded, change nothing",
    },
  ];
}

/** What a Deploy button of this preview would deploy. */
export function reviewOf(x: {
  root: string;
  conn: string;
  target: { system: string; client: string; user: string };
  bsp: string;
  fresh: boolean;
  pkg: string;
  source: Source;
  build: string;
  config: DeployConfig;
  base: Base | undefined;
  plan: Plan;
  remote: Index;
  mode: string;
  hash: (s: string) => string;
  /** Of a selection: its files, and the staged content. */
  selection?: string[];
  files?: Files;
}): Omit<Review, "id"> {
  return {
    root: x.root,
    conn: x.conn,
    system: x.target.system,
    client: x.target.client,
    user: x.target.user,
    bsp: x.bsp,
    exists: !x.fresh,
    pkg: x.pkg,
    source: x.source,
    build: x.build,
    config: x.hash(JSON.stringify(x.config)),
    base: x.base ? x.hash(JSON.stringify(x.base)) : "",
    local: x.plan.next.index,
    remote: x.remote,
    mode:
      x.mode === "Preview"
        ? x.base || !x.fresh
          ? "Incremental"
          : "Full"
        : x.mode,
    upload: x.plan.upload,
    selection: x.selection ?? [],
    sizes: Object.fromEntries(
      x.selection?.length
        ? x.plan.upload.map((n) => [n, x.files?.get(n)?.length ?? 0])
        : [],
    ),
  };
}

/** Rows, log and warning for files that cannot be uploaded. */
export function unfitReport(
  bad: { name: string; why: string }[],
  root: string,
  bsp: string,
  configFile: string,
) {
  const named = bad.map(
    (b) => (b.name ? printable(b.name) : appName(root)) + " (" + b.why + ")",
  );
  return {
    rows: [
      {
        label: "Cannot deploy",
        description: plural(bad.length, "problem") + " · nothing was sent",
        icon: "error",
        children: [
          ...named.slice(0, 20).map((label) => ({ label, icon: "error" })),
          ...(named.length > 20
            ? [{ label: "and " + (named.length - 20) + " more" }]
            : []),
        ],
        expanded: true,
      },
    ] as Row[],
    log: "Cannot deploy " + bsp + ":\n" + named.map((n) => "  " + n).join("\n"),
    warning: bad.every((b) => !b.name)
      ? "Cannot deploy: " +
        named.join(", ") +
        ". After a deployment FioriOps reads the whole application back, files kept on SAP included. Nothing was sent."
      : "Some files cannot be uploaded: " +
        named.slice(0, 5).join(", ") +
        (named.length > 5 ? " and " + (named.length - 5) + " more" : "") +
        ". Give empty files content or remove them; leave files over 16 MiB out with exclude in " +
        configFile +
        ". Nothing was sent.",
  };
}

/** A collapsible group of rows, or nothing when there are none. */
export function group(
  root: string,
  label: string,
  rows: Row[],
  icon: string,
  expanded: boolean,
  description = "",
  context?: string,
): Row[] {
  return rows.length
    ? [
        {
          label: label + " (" + rows.length + ")",
          description,
          icon,
          children: rows,
          expanded,
          ...(context ? { context, root } : {}),
        },
      ]
    : [];
}

/** Rows of one comparison: its id, and a label that names the group. */
export const stamp = (rows: Row[], preview?: string, group = ""): Row[] =>
  rows.map((r) => ({
    ...r,
    ...(preview && r.root ? { preview } : {}),
    aria: [r.label, group, r.description].filter(Boolean).join(", "),
    ...(r.children
      ? {
          children: stamp(
            r.children,
            preview,
            r.label.replace(/ \(\d+\)$/, ""),
          ),
        }
      : {}),
  }));

/** The first row of Changes to Deploy: what to do next. */
function nextRow(
  p: Plan,
  mode: string,
  where: string,
  x: {
    root: string;
    blocked: boolean;
    fresh: boolean;
    review: string;
    sim?: boolean;
    stale?: string;
    replaceable?: boolean;
  },
): Row {
  const { root } = x;
  if (x.stale)
    return {
      label: x.stale,
      description: "click to preview again and rebuild " + preloadName,
      icon: "refresh",
      command: "fdm.preview",
      args: [{ label: "", root }],
    };
  return mode === "Preview" && p.upload.length && !x.blocked
    ? {
        // Simulation in the label: the description is cut off first.
        label:
          "Deploy " +
          plural(p.upload.length, "file") +
          (x.sim ? " to Simulation" : ""),
        description: (x.sim ? "nothing is sent to SAP · " : "to ") + where,
        icon: "cloud-upload",
        command: "fdm.deploy",
        args: [{ label: "", root, review: x.review }],
      }
    : p.needsFull && !x.fresh
      ? {
          label: "First deployment to an existing BSP",
          description: "choose Full, or Use SAP Version as Baseline",
          icon: "info",
          command: "fdm.full",
          args: [{ label: "", root }],
        }
      : p.conflicts.length
        ? onlyPreload(p)
          ? {
              label: "Component-preload.js changed on SAP",
              description: p.lacking.length
                ? "pull " +
                  plural(p.lacking.length, "new file") +
                  " first, or click to deploy Full"
                : x.replaceable
                  ? "only the generated file · regenerate and replace it below, or click to deploy Full"
                  : "click to deploy Full and replace it",
              icon: "warning",
              command: "fdm.full",
              args: [{ label: "", root }],
            }
          : {
              label: plural(p.conflicts.length, "file") + " changed on SAP",
              description: "Compare, Pull from SAP, or Keep Local below",
              icon: "warning",
            }
        : !p.upload.length && p.remoteChanged.length
          ? {
              label: plural(p.remoteChanged.length, "file") + " changed on SAP",
              description: "nothing to upload · compare or pull them",
              icon: "info",
            }
          : !p.upload.length && !x.blocked
            ? { label: "Up to date", description: where, icon: "pass" }
            : {
                label: mode,
                description: where,
                icon: "info",
                command: "fdm.preview",
                args: [{ label: "", root }],
              };
}

function rowContext(
  onDisk: boolean,
  listed: boolean,
  conflict: boolean,
  pullable: boolean,
  merges: boolean,
) {
  const base = onDisk ? "file open" : listed ? "file" : undefined;
  if (!base) return undefined;
  return (
    base +
    (conflict ? " conflict" : "") +
    (merges ? " merge" : "") +
    (pullable ? " pull" : "")
  );
}

/** The files a user can select for a deployment of their own. */
export const choices = (p: Plan, selected?: { rest: string[] }) =>
  [
    ...p.upload.filter((n) => n !== preloadName),
    ...(selected?.rest ?? []),
  ].sort();
type FileRow = (
  n: string,
  note: string,
  icon: string,
  diff?: boolean,
  pull?: boolean,
  conflict?: boolean,
) => Row;
function uploadRows(p: Plan, file: FileRow, selected: boolean) {
  return p.upload.map((n) => {
    if (n === preloadName)
      return file(
        n,
        selected ? "generated · rebuilt from your selection" : "generated",
        "gear",
      );
    const added = p.added.includes(n);
    return file(
      n,
      added ? "new" : p.modified.includes(n) ? "changed" : "differs from SAP",
      added ? "diff-added" : "diff-modified",
      !added,
    );
  });
}
/** Local changes a selection leaves out. */
const notSelected = (root: string, names: string[]) =>
  group(
    root,
    "Not selected",
    names.map((n) => ({
      label: n,
      description: "changed here, stays as last deployed",
      icon: "circle-slash",
      root,
      file: n,
    })),
    "circle-slash",
    true,
    "not deployed",
  );
const unchangedRows = (root: string, p: Plan, file: FileRow, rest: string[]) =>
  group(
    root,
    "Unchanged",
    p.unchanged
      .filter((n) => !rest.includes(n))
      .map((n) =>
        file(
          n,
          p.states.get(n)?.kind === "converged"
            ? "same here and on SAP"
            : p.added.includes(n) || p.modified.includes(n)
              ? "changed here, already the same on SAP"
              : "",
          "file",
        ),
      ),
    "check",
    false,
  );
/** Changes to Deploy for a plan: the next step first, then the files. */
export function planRows(x: {
  root: string;
  source: Source;
  files: Files;
  remote: Index;
  plan: Plan;
  mode: string;
  where: string;
  fresh: boolean;
  blocked: boolean;
  /** A preview of Simulation: its Deploy button stays in Simulation. */
  sim?: boolean;
  /** Non-empty after a local pull or conflict resolution invalidated the review. */
  stale?: string;
  /** The review id the Deploy button carries. */
  review: string;
  /** The id of this preview. */
  preview: string;
  /** Conflicts with a stored common version. */
  mergeable?: ReadonlySet<string>;
  /** A preview of selected files: these, and the changes left out. */
  selected?: { names: string[]; rest: string[] };
  /** Whether files can be selected: a baseline, and source files. */
  selectable?: boolean;
  /** The demo has no system to preview on. */
  demo?: boolean;
  /** SAP's preload may be replaced on its own: see whyNot(). */
  replaceable?: boolean;
  /** The editor's address of a local file, for "vscode.open". */
  open: (path: string) => unknown;
}) {
  const { root, source, files, remote, plan: p, mode, where } = x;
  const onDisk = (n: string) =>
    source !== "dist" && n !== preloadName && files.has(n);
  const listed = (n: string) => files.has(n) || Object.hasOwn(remote, n);
  const pulls = {
    id: x.preview,
    root,
    source,
    index: remote,
    conflicts: p.conflicts,
    kept: p.deleted,
    remote: remoteNames(p),
  };
  const file = (
    n: string,
    note: string,
    icon: string,
    diff = false,
    pull = false,
    conflict = false,
  ): Row => ({
    label: n,
    description: note,
    icon,
    root,
    file: n,
    context:
      x.replaceable && conflict && n === preloadName
        ? "file preload"
        : rowContext(
            onDisk(n),
            listed(n),
            conflict && keepable(p, n),
            pull && canPull(pulls, n),
            conflict && Boolean(x.mergeable?.has(n)),
          ),
    ...(n === preloadName
      ? { tooltip: "Generated by the UI5 build, not a file in webapp/" }
      : source === "dist" && files.has(n)
        ? { tooltip: "Produced by the UI5 build" }
        : {}),
    ...(diff && listed(n) && isText(n, files.get(n) ?? Buffer.alloc(0))
      ? { command: "fdm.diff" }
      : onDisk(n)
        ? {
            command: "vscode.open",
            args: [x.open(root + "/webapp/" + n)],
          }
        : {}),
  });
  const uploads = uploadRows(p, file, Boolean(x.selected));
  const next = nextRow(p, mode, where, x);
  next.description += " · " + SOURCES[source].short;
  const rows = [
    next,
    ...(x.sim && !x.demo && mode === "Preview"
      ? [
          {
            label: "Preview on SAP",
            description: "this preview was a simulation · choose a system",
            icon: "cloud",
            command: "fdm.preview",
            args: [{ label: "", root }],
          },
        ]
      : []),
    ...syncRows(root, p, file, pulls),
    ...group(
      root,
      "Upload",
      uploads,
      "cloud-upload",
      true,
      kb(p.bytes),
      x.selectable && choices(p, x.selected).length > 1 ? "uploads" : undefined,
    ),
    ...notSelected(root, x.selected?.rest ?? []),
    ...group(
      root,
      "Kept on SAP",
      p.deleted
        .filter((n) => p.full || !p.conflicts.includes(n))
        .map((n) =>
          file(n, "not in your project, never deleted", "lock", true, true),
        ),
      "lock",
      false,
      "not deleted",
    ),
    ...unchangedRows(root, p, file, x.selected?.rest ?? []),
  ];
  return { rows: stamp(rows, x.preview), uploads, pulls };
}

/** A conflict with a local version to keep: not generated, not missing here. */
export const keepable = (p: Pick<Plan, "unbundled">, n: string) =>
  n !== preloadName && !p.unbundled?.includes(n);
/** Without a common baseline: said wherever such a plan is shown. */
export const NO_COMMON =
  "No common baseline. Concurrent edits cannot be identified.";
/**
 * Whether only SAP's side changed in every conflict. The generated preload
 * follows the others; alone it is a conflict of its own.
 */
export function onlyRemote(p: Pick<Plan, "conflicts" | "states">) {
  const own = p.conflicts.filter((n) => n !== preloadName);
  return (
    own.length > 0 && own.every((n) => p.states.get(n)?.state === "remote")
  );
}
/** The preload is the one conflict: nothing below it can settle that. */
export const onlyPreload = (p: Pick<Plan, "conflicts">) =>
  p.conflicts.length === 1 && p.conflicts[0] === preloadName;
const firstFew = (names: readonly string[]) =>
  names
    .slice(0, 3)
    .map((n) => printable(n))
    .join(", ") +
  (names.length > 3 ? " and " + (names.length - 3) + " more" : "");
/** What to do when it is: new modules of others are pulled, else Full. */
export const preloadOnly = ({ lacking }: Pick<Plan, "lacking">) =>
  "Component-preload.js changed on SAP. " +
  (lacking.length
    ? "SAP has " +
      plural(lacking.length, "new file") +
      " your project lacks: " +
      firstFew(lacking) +
      ". Pull " +
      (lacking.length === 1 ? "it" : "them") +
      " or use Git, then preview again."
    : "Compare it, then deploy Full to replace it.");
/** Conflicts and remote changes, counted as the rows group them. */
export const openCounts = (p: Plan) => {
  const remote = remoteNames(p).length;
  const conflicts = p.conflicts.length + p.remoteChanged.length - remote;
  return {
    conflicts,
    remote,
    // Blocked by changes on SAP alone: nothing can be deployed yet.
    ...(p.conflicts.length && !conflicts && !p.full ? { pending: 0 } : {}),
  };
};
/** Listed under Remote changes, whether they block the deployment or not. */
export const remoteNames = (p: Plan) => [
  ...(p.full
    ? []
    : p.conflicts.filter(
        (n) =>
          (p.states.get(n)?.state === "remote" && n !== preloadName) ||
          (n === preloadName && onlyRemote(p)),
      )),
  ...p.remoteChanged,
];
const NOTES: Partial<Record<Kind, string>> = {
  "edit-edit": "changed here and on SAP",
  "delete-edit": "deleted here, changed on SAP",
  "edit-delete": "changed here, deleted on SAP",
  "add-add": "added here and on SAP",
  modify: "changed on SAP, not here",
  remove: "deleted on SAP, not here · not recreated unless you deploy Full",
  add: "on SAP, not in your project · new or changed since your last deployment",
};
/** What kind of difference a row of Conflicts or Remote changes stands for. */
function syncNote(p: Plan, n: string) {
  if (p.unbundled?.includes(n))
    return "new on SAP, not in your project; SAP's Component-preload.js may contain it";
  const kind = p.states.get(n)?.kind;
  return (
    (n !== preloadName && kind && NOTES[kind]) ||
    "changed on SAP since your last deployment"
  );
}
/** No common baseline, Conflicts and Remote changes of Changes to Deploy. */
function syncRows(
  root: string,
  p: Plan,
  file: (
    n: string,
    note: string,
    icon: string,
    diff: boolean,
    pull: boolean,
    conflict: boolean,
  ) => Row,
  pulls: Pullable,
): Row[] {
  const theirs = pulls.remote ?? [];
  const list = (
    label: string,
    names: string[],
    icon: string,
    kind: "conflicts" | "remote",
    description: string,
  ) =>
    group(
      root,
      label,
      names.map((n) =>
        file(n, syncNote(p, n), icon, true, true, p.conflicts.includes(n)),
      ),
      icon,
      true,
      description,
      names.some((n) => canPull(pulls, n))
        ? names.some((n) => p.conflicts.includes(n) && keepable(p, n))
          ? "conflicts"
          : "conflicts-pull"
        : names.some((n) => p.conflicts.includes(n) && keepable(p, n))
          ? "conflicts-keep"
          : undefined,
    ).map((r) => ({ ...r, group: kind }));
  const blocks = theirs.some((n) => p.conflicts.includes(n));
  return [
    ...(p.noCommon
      ? [
          {
            label: "No common baseline",
            description: "concurrent edits cannot be identified",
            icon: "info",
          },
        ]
      : []),
    ...list(
      "Conflicts",
      p.conflicts.filter((n) => !theirs.includes(n)),
      "warning",
      "conflicts",
      "",
    ),
    ...list(
      "Remote changes",
      theirs,
      "cloud",
      "remote",
      blocks ? "pull them first" : "stay as they are on SAP",
    ),
  ];
}

/** The plan in words: the log's heading and the confirmation's detail. */
export function planSummary(x: {
  mode: string;
  where: string;
  configFile: string;
  /** Values fdm.config.json names that this target does not use. */
  off: string[];
  source: Source;
  omitted: number;
  left: number;
  direct: boolean;
  retry: boolean;
  /** Built with the demo's ready-made bundles. */
  sample?: boolean;
  /** Where the application is in the BSP on SAP: "" or a folder of APP_DIRS. */
  folder?: string;
  /** Previous baseline folder when the application moved on SAP. */
  movedFrom?: string;
  bsp?: string;
  /** Changed files that a selection leaves out. */
  rest?: number;
  plan: Plan;
}) {
  const { rest = 0 } = x;
  const p = x.plan;
  const theirs = remoteNames(p).length;
  return (
    (x.mode === "Preview" ? "Preview" : x.mode + " deployment") +
    " · " +
    x.where +
    (x.off.length
      ? "\n" +
        x.configFile +
        " names " +
        x.off.join(", ") +
        ", not this target."
      : "") +
    "\nSource: " +
    SOURCES[x.source].label +
    (x.sample ? " · Simulation · sample build" : "") +
    (x.omitted
      ? "\n" +
        plural(x.omitted, "TypeScript file") +
        " in the build output left out, never uploaded"
      : "") +
    (x.left
      ? "\n" +
        plural(x.left, "file") +
        " left out by name, never uploaded (project files, node_modules, key or .env files; names in the FioriOps output)"
      : "") +
    (x.folder
      ? "\nOn SAP this application is in the folder " +
        x.bsp +
        "/" +
        x.folder +
        ": your webapp/ is compared with it and written there."
      : "") +
    (p.noCommon ? "\n" + NO_COMMON : "") +
    (x.movedFrom !== undefined
      ? "\nThe application on SAP is now in " +
        x.bsp +
        "/" +
        (x.folder ?? "") +
        "; your last deployment wrote " +
        x.bsp +
        "/" +
        x.movedFrom +
        ". Compared directly with the files on SAP."
      : x.direct
        ? "\nCompared directly with the files on SAP (" +
          (x.retry
            ? "continuing the last deployment"
            : "first deployment from this workspace") +
          "). Files that differ are overwritten."
        : "") +
    (p.replaced.length
      ? "\n" +
        p.replaced.join(", ") +
        " changed on SAP since your last deployment and is replaced by the one built from your files."
      : "") +
    "\n" +
    plural(p.upload.length, "file") +
    " to upload (" +
    kb(p.bytes) +
    ") · " +
    (p.unchanged.length - rest) +
    " unchanged · " +
    (rest ? plural(rest, "changed file") + " not selected · " : "") +
    plural(openCounts(p).conflicts, "conflict") +
    " · " +
    (theirs ? theirs + " changed on SAP · " : "") +
    p.deleted.length +
    " kept on SAP"
  );
}

/** The plan in the log: summary, then one line per file. */
export function planLog(
  time: string,
  summary: string,
  uploads: Row[],
  p: Plan,
  left: string[],
) {
  const theirs = remoteNames(p);
  return (
    "\n" +
    time +
    "  " +
    summary +
    uploads
      .map((r) => "\n  upload  " + r.label + "  (" + r.description + ")")
      .join("") +
    p.conflicts
      .filter((n) => !theirs.includes(n))
      .map((n) => "\n  conflict  " + n)
      .join("") +
    theirs.map((n) => "\n  changed on SAP  " + n).join("") +
    (p.deleted.length
      ? "\n" + p.deleted.map((n) => "  kept on SAP  " + n).join("\n")
      : "") +
    (left.length
      ? "\n" + left.map((n) => "  left out by name  " + printable(n)).join("\n")
      : "")
  );
}

/** Changes to Deploy after Cancel: what is on SAP now and what is left. */
export function cancelRows(
  root: string,
  head: string,
  completed: string[],
  left: string[],
  live: boolean,
  journal: string,
  uncertain: readonly string[] = [],
): Row[] {
  return [
    continueRow(root, journal, head),
    ...group(
      root,
      "Uploaded",
      completed.map((n) => ({
        label: n,
        description: "stays on " + (live ? "SAP" : "simulated SAP"),
        icon: "pass",
      })),
      "cloud-upload",
      true,
      "not undone",
    ),
    ...group(
      root,
      "Not uploaded",
      left.map((n) => ({
        label: n,
        description: uncertain.includes(n)
          ? "not confirmed by SAP"
          : "not uploaded",
        icon: "circle-outline",
      })),
      "circle-slash",
      true,
    ),
  ];
}

/** Files outside a verified run that changed on SAP while it wrote. */
export function driftText(names: readonly string[]) {
  const more = names.length - 5;
  return (
    "SAP changed during the deployment: " +
    plural(names.length, "file") +
    " not part of it (" +
    names
      .slice(0, 5)
      .map((n) => printable(n))
      .join(", ") +
    (more > 0 ? " and " + more + " more" : "") +
    ")."
  );
}
/** The modules that keep a teammate's preload a conflict, in a sentence. */
export function unbundledNote({ unbundled }: Pick<Plan, "unbundled">) {
  if (!unbundled.length) return "";
  return (
    " SAP has modules your project does not have: " +
    firstFew(unbundled) +
    ". Its Component-preload.js may contain them."
  );
}
/** Added when the preload is the only file that differs. */
export const ONLY_PRELOAD =
  " Every other file is the same: the row of " +
  preloadName +
  " can regenerate and replace it.";
/** Why a blocked run uploads nothing; files confirmed to overwrite first. */
export function blockedText(
  p: Pick<Plan, "conflicts" | "needsFull" | "states" | "unbundled" | "lacking">,
  approved: readonly string[],
  bsp: string,
) {
  const all = p.conflicts.length,
    again = p.conflicts.filter((n) => approved.includes(n)).length,
    others = all - again;
  const since = " changed on SAP since your last deployment";
  const next =
    ". Nothing was uploaded. Review Changes to Deploy, then choose Full to overwrite ";
  if (again)
    return (
      plural(again, "file") +
      " you confirmed to overwrite changed since that confirmation, on SAP or in your project" +
      (others ? ", and " + plural(others, "other file") + since : "") +
      next +
      (all === 1 ? "it." : "them.")
    );
  if (all && !p.needsFull && onlyRemote(p))
    return (
      plural(all, "file") +
      " changed on SAP, not here. Nothing was uploaded. Pull " +
      (all === 1 ? "it" : "them") +
      " first, or choose Full to overwrite " +
      (all === 1 ? "it." : "them.")
    );
  return all && !p.needsFull
    ? onlyPreload(p)
      ? preloadOnly(p) + " Nothing was uploaded."
      : plural(all, "file") + since + next + (all === 1 ? "it." : "them.")
    : "Nothing was uploaded: " +
        bsp +
        " has no deployment record here. Choose Full, or Use SAP Version as Baseline.";
}

/** The one builder of a Continue Deployment row. */
export const continueRow = (
  root: string,
  journal: string,
  description: string,
): Row => ({
  label: "Continue Deployment",
  description,
  icon: "debug-continue",
  command: "fdm.retry",
  args: [{ label: "", root, journal }],
});

/** What changed in webapp/ since a baseline, read locally: no build, no SAP. */
export function localChanges(files: Files, base: Index) {
  const now = digests(files);
  const added: string[] = [],
    modified: string[] = [],
    deleted: string[] = [];
  for (const [n, d] of Object.entries(now))
    if (n === preloadName) continue;
    else if (!Object.hasOwn(base, n)) added.push(n);
    else if (base[n] !== d) modified.push(n);
  for (const n of Object.keys(base))
    if (n !== preloadName && !Object.hasOwn(now, n)) deleted.push(n);
  return { added, modified, deleted };
}

/**
 * The groups of a comparison on screen for files edited since: a file is
 * listed once, with the actions that still hold. The preload is left out of
 * the changes, because only the next preview builds it.
 */
export function workingRows(
  x: Omit<Parameters<typeof planRows>[0], "review" | "stale">,
  /** Deleted here since the baseline. */
  deleted: readonly string[],
) {
  const { rows, pulls } = planRows({ ...x, review: "", stale: "edited" });
  const shown = rows.flatMap((r): Row[] => {
    if (!r.children) return [];
    if (!r.label.startsWith("Upload ("))
      return [
        {
          ...r,
          children: r.children.map((f) =>
            f.icon === "lock" && deleted.includes(f.label)
              ? { ...f, description: "deleted here, stays on SAP" }
              : f,
          ),
        },
      ];
    const children = r.children.filter((f) => f.file !== preloadName);
    return children.length
      ? [
          {
            ...r,
            label: LOCAL_GROUP + " (" + children.length + ")",
            description: "",
            icon: "edit",
            children,
          },
        ]
      : [];
  });
  return { rows: shown, pulls };
}
/** The same rows when the files here cannot be read: nothing may change one. */
export const readOnlyRows = (rows: Row[]): Row[] =>
  rows.map((r) => ({
    ...r,
    ...(r.context
      ? {
          context: r.context.startsWith("file")
            ? r.context
                .split(" ")
                .slice(0, r.context[5] === "o" ? 2 : 1)
                .join(" ")
            : undefined,
        }
      : {}),
    ...(r.children ? { children: readOnlyRows(r.children) } : {}),
  }));
const LOCAL_GROUP = "Local changes";
/**
 * Changes to Deploy after a local edit: the files changed since the last
 * deployment, or the groups of the preview on screen for the files as they
 * are now. SAP was not asked, so the first row offers a preview, never a
 * deployment.
 */
export function localRows(x: {
  root: string;
  bsp: string;
  /** Compared with the last deployment, or with SAP as the preview read it. */
  since: "deployment" | "baseline" | "preview";
  changes: ReturnType<typeof localChanges>;
  /** A preview was on screen and the local files no longer match it. */
  stale: boolean;
  /** The groups of the preview on screen: workingRows(). */
  working?: Row[];
  /** Compared with SAP in this session, and nothing is left to deploy. */
  checked: boolean;
  /** An unfinished run is listed above: "no local changes" would mislead. */
  incomplete: boolean;
  /** The preview on screen they are derived from. */
  preview?: string;
  open: (path: string) => unknown;
}) {
  const { root, changes: ch } = x;
  const since = {
    deployment: "the last deployment",
    baseline: "the baseline",
    preview: "",
  };
  const n = ch.added.length + ch.modified.length + ch.deleted.length;
  const preview = { command: "fdm.preview", args: [{ label: "", root }] };
  const head: Row = n
    ? {
        label:
          plural(n, "file") +
          (x.since === "preview"
            ? " differ from SAP as the preview read it"
            : " changed since " + since[x.since]),
        description: x.stale
          ? "the preview is out of date · preview again"
          : "not checked with SAP · preview to plan",
        tooltip:
          "Read from webapp/ only. Click to preview: it compares with SAP and rebuilds Component-preload.js.",
        icon: "edit",
        ...preview,
      }
    : {
        label:
          x.since === "preview"
            ? "Same as SAP as the preview read it"
            : "No local changes since " + since[x.since],
        description: x.stale
          ? "the preview is out of date · preview again"
          : x.bsp + " · not checked with SAP",
        icon: x.checked ? "pass" : "circle-outline",
        ...(x.stale ? preview : {}),
      };
  const file = (name: string, note: string, icon: string, open: boolean) => ({
    label: name,
    description: note,
    icon,
    root,
    file: name,
    // Compare with SAP and Open File, on a file that is here.
    ...(open ? { context: "file open" } : {}),
    ...(open
      ? {
          command: "vscode.open",
          args: [x.open(root + "/webapp/" + name)],
        }
      : {}),
  });
  if (x.working) return stamp([head, ...x.working], x.preview);
  return stamp(
    [
      ...(n || !x.incomplete ? [head] : []),
      ...group(
        root,
        LOCAL_GROUP,
        [
          ...ch.modified.map((m) => file(m, "changed", "diff-modified", true)),
          ...ch.added.map((m) => file(m, "new", "diff-added", true)),
          ...ch.deleted.map((m) =>
            file(m, "deleted here, stays on SAP", "diff-removed", false),
          ),
        ].sort((a, b) => a.label.localeCompare(b.label)),
        "edit",
        true,
      ),
    ],
    x.preview,
  );
}

/** The same names and contents, leaving out `skip`. */
export function sameFiles(a: Files, b: Files, skip: string) {
  const x = digests(a),
    y = digests(b);
  delete x[skip];
  delete y[skip];
  const names = Object.keys(x);
  return (
    names.length === Object.keys(y).length &&
    names.every((n) => Object.hasOwn(y, n) && x[n] === y[n])
  );
}
