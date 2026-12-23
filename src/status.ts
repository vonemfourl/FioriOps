// The one status of an application, shown by Applications and Changes to
// Deploy: from the target its last plan was made for, History, and what this
// session's comparisons and local edits found. Headless; asks SAP nothing.
import { inDemo } from "./demo";
import type { Source } from "./config";
import { Base, Target, key } from "./core";
import type { Ctx, Entry, Selection } from "./deployment";
import { type Row, SOURCES, continueRow, plural } from "./flow";
import {
  lastRequest,
  RESTORE,
  openFor,
  openRuns,
  runName,
  sameApp,
} from "./retry";
import type { Profile } from "./session";

/** What the last comparison with SAP found, or a verified deployment left. */
export type Evidence = {
  at: number;
  pending: number;
  conflicts: number;
  /** Files changed on SAP only, which a deployment leaves as they are. */
  remote?: number;
};
/** Source files changed here since, or why they were not counted. */
export type Local = number | "dist" | "unreadable" | "unknown";
export type Facts = { evidence?: Evidence; local?: Local };
export type At = Pick<Target, "system" | "client" | "bsp">;
export type Status =
  | { kind: "incomplete"; entry: Entry }
  | {
      kind: "compare";
      why: "dist" | "unreadable" | "unknown" | "unchecked" | "connection";
    }
  | { kind: "conflicts" | "local" | "deploy" | "remote"; n: number }
  | { kind: "current" | "none" };

export const asTarget = (t: At): Target => ({
  system: t.system,
  client: t.client,
  bsp: t.bsp,
  user: "",
  pkg: "",
  request: "",
});
/** An application's files of one source against one target. */
export const statusKey = (canon: string, t: At, source: Source) =>
  JSON.stringify([canon, key(asTarget(t)), source]);

/** A comparison is made from the current files: it clears any local mark. */
export const setEvidence = (
  m: Map<string, Facts>,
  k: string,
  e: Omit<Evidence, "at">,
) => void m.set(k, { evidence: { ...e, at: Date.now() }, local: 0 });
export function forgetEvidence(m: Map<string, Facts>, k: string) {
  const f = m.get(k);
  if (f) m.set(k, f.local === undefined ? {} : { local: f.local });
}
export const setLocal = (m: Map<string, Facts>, k: string, local: Local) =>
  void m.set(k, { ...m.get(k), local });

/** Where the last complete read of SAP found the application of baseline `k`. */
export const folderSeen = (c: Pick<Ctx, "state">, k: string) =>
  c.state.get<string>("folder" + k);
/** Notes that folder; the baseline itself is left as the last run wrote it. */
export async function sawFolder(c: Ctx, k: string, folder: string) {
  if (folderSeen(c, k) !== folder) await c.state.update("folder" + k, folder);
}
/**
 * The baseline `k`, unless the application on SAP is in another folder than
 * the one it was recorded for: it then says nothing about these files, and
 * planning ignores it too.
 */
export function baseAt(
  c: Pick<Ctx, "state">,
  k: string,
  folder = folderSeen(c, k),
) {
  const base = c.state.get<Base>(k);
  return base && (folder === undefined || (base.folder ?? "") === folder)
    ? base
    : undefined;
}

/** The target of the remembered choices; none when its connection is gone. */
export function committed(
  sel: Selection | undefined,
  profiles: readonly Profile[],
): { target?: At; where: string } {
  if (!sel) return { target: undefined, where: "" };
  const { bsp } = sel;
  if (!sel.profile)
    return {
      target: { system: "SIM", client: "000", bsp },
      where: bsp + " on simulation",
    };
  const p = profiles.find((x) => x.id === sel.profile);
  return p
    ? {
        target: { system: p.url, client: p.client, bsp },
        where: bsp + " on " + p.name + " " + p.client,
      }
    : { target: undefined, where: bsp + " on removed connection" };
}

/**
 * The baseline key of `root` without a deployment in History: the target of
 * its last choices, or of an import into it, when a baseline is saved there
 * (Use SAP Version as Baseline and Import record none in History).
 */
export function savedBase(c: Ctx, root: string) {
  const { state } = c;
  const sel = state.get<Selection>("sel" + root);
  const at = (system: string, client: string, bsp: string, name = "") => ({
    k: key({ system, client, user: "", pkg: "", bsp, request: "" }, root),
    bsp,
    system,
    client,
    user: "",
    where: bsp + " on " + name + " " + client,
  });
  const keys = [
    ...(sel?.profile === "" ? [at("SIM", "000", sel.bsp)] : []),
    ...c
      .profiles()
      .flatMap((p) =>
        [
          p.id === sel?.profile ? sel.bsp : undefined,
          state.get<string>("bsp" + p.id + root),
        ].flatMap((b) => (b ? [at(p.url, p.client, b, p.name)] : [])),
      ),
  ];
  return keys.find((x) => state.get<Base>(x.k));
}

/**
 * The target an application's status is about: its remembered choices, else,
 * before any deployment from here, the one its saved baseline belongs to.
 */
export function targetOf(
  c: Ctx,
  root: string,
  canon: string,
): { target?: At; where: string } {
  const sel = c.state.get<Selection>("sel" + root);
  const runs = c.state.get<Entry[]>("history", []);
  const saved =
    sel || runs.some((e) => sameApp(e, root, canon))
      ? undefined
      : savedBase(c, root);
  return saved
    ? { target: saved, where: saved.where }
    : committed(sel, c.profiles());
}

/** The first that applies, in both views. */
export function statusOf(x: {
  target?: At;
  entry?: Entry;
  facts?: Facts;
  removed?: boolean;
}): Status {
  if (x.entry) return { kind: "incomplete", entry: x.entry };
  if (x.removed) return { kind: "compare", why: "connection" };
  if (!x.target) return { kind: "none" };
  const { evidence: e, local: l = 0 } = x.facts ?? {};
  if (typeof l !== "number") return { kind: "compare", why: l };
  if (e?.conflicts) return { kind: "conflicts", n: e.conflicts };
  if (l) return { kind: "local", n: l };
  if (!e) return { kind: "compare", why: "unchecked" };
  if (e.pending) return { kind: "deploy", n: e.pending };
  return e.remote ? { kind: "remote", n: e.remote } : { kind: "current" };
}
/** A restore that stopped: said the same in every place. */
export const restoreText = (
  e: Pick<Entry, "completed" | "planned" | "result">,
) =>
  (e.result === "Unverified"
    ? "Restored, not verified"
    : "Restore stopped · " +
      e.completed.length +
      " of " +
      plural(e.planned.length, "file") +
      " restored") + " · run Restore Previous Version again";
export const incompleteText = (
  e: Pick<Entry, "completed" | "planned" | "uncertain" | "result"> & {
    mode?: string;
  },
) =>
  e.mode === RESTORE
    ? restoreText(e)
    : e.result === "Unverified"
      ? "Uploaded, not verified · continue to verify"
      : "Deployment incomplete · " +
        e.completed.length +
        " of " +
        plural(e.planned.length, "file") +
        " uploaded" +
        (e.uncertain.length
          ? " · " + plural(e.uncertain.length, "file") + " not confirmed"
          : "");
const WHY = {
  dist: "local files changed · preview to build and compare",
  unreadable: "local files unreadable · preview to see why",
  unknown: "local files changed · preview to compare with SAP",
  unchecked: "click to preview",
  connection: "connection removed · preview to choose another",
};
function words(s: Exclude<Status, { kind: "none" }>): [string, string] {
  switch (s.kind) {
    case "incomplete":
      return [
        incompleteText(s.entry),
        s.entry.result === "Cancelled" ? "circle-slash" : "warning",
      ];
    case "compare":
      return [
        WHY[s.why],
        s.why === "unchecked"
          ? "package"
          : s.why === "connection" || s.why === "unreadable"
            ? "warning"
            : "edit",
      ];
    case "conflicts":
      return [plural(s.n, "conflict") + " to review", "warning"];
    case "local":
      return [
        plural(s.n, "local file") + " changed · not checked with SAP",
        "edit",
      ];
    case "deploy":
      return [plural(s.n, "file") + " to deploy", "package"];
    case "remote":
      return [plural(s.n, "file") + " changed on SAP, not here", "cloud"];
    default:
      return ["up to date", "pass"];
  }
}
/** `others`: unfinished deployments of the application to other targets. */
export function statusText(s: Status, where: string, others: number) {
  if (s.kind === "none")
    return {
      description: "not previewed yet · click to preview",
      icon: "package",
    };
  const [text, icon] = words(s);
  return {
    description:
      text +
      " · " +
      where +
      (others
        ? " · " + plural(others, "other deployment") + " incomplete"
        : ""),
    icon,
  };
}

/**
 * The unfinished run of the application's target. Without remembered
 * choices: its newest unfinished run, whatever the target.
 */
export function openRun(c: Ctx, root: string, canon: string) {
  const entries = c.state.get<Entry[]>("history", []);
  const sel = c.state.get<Selection>("sel" + root);
  const { target, where } = committed(sel, c.profiles());
  const entry = target
    ? openFor(entries, root, canon, asTarget(target))
    : sel
      ? undefined
      : openRuns(entries, root, canon)[0];
  return entry && { entry, where: where || runName(entry) };
}
/** What finishes an unfinished run: Continue Deployment, or the restore. */
export const openRow = (root: string, e: Entry, description: string): Row =>
  e.mode === RESTORE
    ? {
        label: "Restore Previous Version",
        description,
        icon: "history",
        command: "fdm.restore",
        args: [{ label: "", root, journal: e.parent }],
      }
    : continueRow(root, e.id, description);
/** `rows` below the Continue Deployment row of an unfinished run, if any. */
export function withOpen(c: Ctx, root: string, canon: string, rows: Row[]) {
  const open = openRun(c, root, canon);
  return open
    ? [
        openRow(
          root,
          open.entry,
          incompleteText(open.entry) + " · " + open.where,
        ),
        ...rows,
      ]
    : rows;
}
export const previewRow = (root: string): Row => ({
  label: "Preview Deployment",
  description: "compare with SAP before continuing",
  icon: "eye",
  command: "fdm.preview",
  args: [{ label: "", root }],
});

/** One row of Applications: its status, and what its tooltip adds. */
export async function appStatus(c: Ctx, root: string) {
  const canon = await c.canonical(root);
  const sel = c.state.get<Selection>("sel" + root);
  const source = sel?.source ?? "webapp";
  const { target, where } = targetOf(c, root, canon);
  const open = openRun(c, root, canon);
  const others = openRuns(
    c.state.get<Entry[]>("history", []),
    root,
    canon,
  ).filter((e) => e.id !== open?.entry.id);
  const s = statusOf({
    target,
    entry: open?.entry,
    facts: target && c.status.get(statusKey(canon, target, source)),
    removed: Boolean(sel) && !target,
  });
  const request =
    target &&
    lastRequest(
      c.state.get<Entry[]>("history", []),
      root,
      canon,
      asTarget(target),
    );
  const text = statusText(s, open?.where ?? where, others.length);
  if (inDemo(c, canon) && !text.description.includes("Simulation"))
    text.description = "Simulation · sample · " + text.description;
  // From History, not from SAP: it may have been taken out of it since.
  if (request) text.description += " · last sent to " + request;
  return {
    ...text,
    // Retry on the row: this run, or the only other one.
    // A stopped restore has no Retry: its row in Changes to Deploy finishes it.
    journal: [
      open?.entry ?? (others.length === 1 ? others[0] : undefined),
    ].find((e) => e?.mode !== RESTORE)?.id,
    also: [
      ...(sel ? ["Deploys: " + SOURCES[source].label] : []),
      ...(request
        ? [
            "Last transport request: " +
              request +
              " (from History; what SAP holds now is under Transports)",
          ]
        : []),
      ...others.map(
        (e) =>
          "Also incomplete: " +
          runName(e) +
          " · " +
          e.result +
          " · started " +
          new Date(e.start).toLocaleString(),
      ),
    ],
  };
}
