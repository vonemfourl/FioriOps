// The deployment flow's decisions and texts, without the editor: which mode a
// run uses, the review record of a preview, the rows of Changes to Deploy and
// what the log and the dialogs say. src/extension.ts asks and shows; this
// module only computes, so every branch runs under node --test.
import { Files, isText } from "./build";
import type { DeployConfig, Source } from "./config";
import { Base, Index, Review, plan } from "./core";
import { printable } from "./names";
import { canPull } from "./pull";

export type Plan = ReturnType<typeof plan>;
export type Row = {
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
  children?: Row[];
  expanded?: boolean;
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

/**
 * The mode a command runs in, or undefined when the user is asked. A Deploy
 * button of a preview deploys in the preview's mode; a row button with a
 * remembered target deploys without asking.
 */
export function fixedMode(
  op: string,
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
    warning:
      "Some files cannot be uploaded: " +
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

/** The first row of Changes to Deploy: what to do next. */
function nextRow(
  p: Plan,
  mode: string,
  where: string,
  x: { root: string; blocked: boolean; fresh: boolean; review: string },
): Row {
  const { root } = x;
  return mode === "Preview" && p.upload.length && !x.blocked
    ? {
        label: "Deploy " + plural(p.upload.length, "file"),
        description: "to " + where,
        icon: "cloud-upload",
        command: "fdm.deploy",
        args: [{ label: "", root, review: x.review }],
      }
    : mode === "Preview" && p.needsFull && !x.fresh
      ? {
          label: "First deployment to an existing BSP",
          description: "choose Full, or Use SAP Version as Baseline",
          icon: "info",
          command: "fdm.deploy",
          args: [],
        }
      : p.conflicts.length && !p.full
        ? {
            label: plural(p.conflicts.length, "file") + " changed on SAP",
            description: "review below, then deploy Full to overwrite",
            icon: "warning",
          }
        : !p.upload.length
          ? { label: "Up to date", description: where, icon: "pass" }
          : { label: mode, description: where, icon: "info" };
}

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
  /** The review id the Deploy button carries. */
  review: string;
  /** The editor's address of a local file, for "vscode.open". */
  open: (path: string) => unknown;
}) {
  const { root, source, files, remote, plan: p, mode, where } = x;
  // Build files exist only in the temporary build output: nothing to open.
  const onDisk = (n: string) =>
    source !== "dist" && n !== preloadName && files.has(n);
  // In the baseline only (gone locally and on SAP): nothing to compare.
  const listed = (n: string) => files.has(n) || Object.hasOwn(remote, n);
  // What the pull commands accept; the same record becomes the preview.
  const pulls = {
    root,
    source,
    index: remote,
    conflicts: p.conflicts,
    kept: p.deleted,
  };
  // `diff`: a click compares with SAP. Binary files never open as text.
  // `pull`: a row under Conflicts or Kept on SAP, offered Pull File from SAP.
  const file = (
    n: string,
    note: string,
    icon: string,
    diff = false,
    pull = false,
  ): Row => ({
    label: n,
    description: note,
    icon,
    root,
    file: n,
    context: onDisk(n)
      ? "file open" + (pull && canPull(pulls, n) ? " pull" : "")
      : listed(n)
        ? "file" + (pull && canPull(pulls, n) ? " pull" : "")
        : undefined,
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
  const uploads = p.upload.map((n) =>
    file(
      n,
      n === preloadName
        ? "generated"
        : p.added.includes(n)
          ? "new"
          : p.modified.includes(n)
            ? "changed"
            : "differs from SAP",
      n === preloadName
        ? "gear"
        : p.added.includes(n)
          ? "diff-added"
          : "diff-modified",
      n !== preloadName && !p.added.includes(n),
    ),
  );
  const next = nextRow(p, mode, where, x);
  next.description += " · " + SOURCES[source].short;
  const rows = [
    next,
    ...group(
      root,
      "Conflicts",
      p.conflicts.map((n) =>
        file(
          n,
          "changed on SAP since your last deployment",
          "warning",
          true,
          true,
        ),
      ),
      "warning",
      true,
      "",
      p.conflicts.some((n) => canPull(pulls, n)) ? "conflicts" : undefined,
    ),
    ...group(root, "Upload", uploads, "cloud-upload", true, kb(p.bytes)),
    ...group(
      root,
      "Kept on SAP",
      p.deleted.map((n) =>
        file(n, "not in your project, never deleted", "lock", true, true),
      ),
      "lock",
      false,
      "not deleted",
    ),
    ...group(
      root,
      "Unchanged",
      p.unchanged.map((n) =>
        file(
          n,
          p.added.includes(n) || p.modified.includes(n)
            ? "changed here, already the same on SAP"
            : "",
          "file",
        ),
      ),
      "check",
      false,
    ),
  ];
  return { rows, uploads, pulls };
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
  plan: Plan;
}) {
  const p = x.plan;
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
    (x.direct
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
    p.unchanged.length +
    " unchanged · " +
    p.conflicts.length +
    " conflicts · " +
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
  return (
    "\n" +
    time +
    "  " +
    summary +
    "\n" +
    uploads
      .map((r) => "  upload  " + r.label + "  (" + r.description + ")")
      .join("\n") +
    (p.conflicts.length
      ? "\n" + p.conflicts.map((n) => "  conflict  " + n).join("\n")
      : "") +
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
  where: string,
  completed: string[],
  left: string[],
  live: boolean,
): Row[] {
  return [
    {
      label: "Continue Deployment",
      description: plural(left.length, "file") + " not uploaded yet · " + where,
      icon: "debug-continue",
      command: "fdm.retry",
      args: [{ label: "", root }],
    },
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
      left.map((n) => ({ label: n, icon: "circle-outline" })),
      "circle-slash",
      true,
    ),
  ];
}
