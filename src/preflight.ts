// What a deployment knows about its target before it writes: seven checks
// with their status, where the answer comes from and whether it stops the
// run. Pure: it judges what the run already read and never asks SAP.
import type { Plan, Row } from "./flow";
import { plural } from "./flow";
import { printable } from "./names";

export type Status = "Pass" | "Fail" | "Warning" | "Unknown" | "Not applicable";
export type CheckId =
  | "connection"
  | "request"
  | "build"
  | "concurrency"
  | "permissions"
  | "retained"
  | "recovery";
export type Check = {
  id: CheckId;
  label: string;
  status: Status;
  required: boolean;
  /** Stops the run: failed, or not known although required. */
  blocking: boolean;
  /** ISO time of the evaluation. Never shown: it is kept with the result. */
  observedAt: string;
  source: string;
  explanation: string;
  nextAction?: string;
};
export type Phase = "preview" | "execute";
type PlanFacts = Pick<Plan, "needsFull" | "conflicts" | "full" | "deleted">;
export type Evidence = {
  live: boolean;
  /** How many files changed on SAP this deployment replaces. */
  over?: number;
  pkg: string;
  /** SAP confirmed this package is local (no transport recording). */
  localPkg?: boolean;
  /** The request that already holds the BSP, and the chosen one. */
  lockedIn?: string;
  request?: string;
  /** Requests SAP offered for the package. */
  listed?: string[];
  /** The request SAP created during this run. */
  made?: string;
  unfit: { name: string; why: string }[];
  /** sap.app.id of the staged manifest.json. */
  appId?: string;
  /** SAP holds the same manifest.json, so the same application. */
  manifestSame?: boolean;
  /** Files left out by the settings, the build or their type. */
  excluded: number;
  /** A record of what the project and SAP last had in common. */
  base: boolean;
  /** The BSP is not on SAP yet. */
  fresh: boolean;
  plan: PlanFacts;
  /** Whether the application index will be asked to refresh. */
  index: "requested" | "off" | "simulation";
  /** What is done with the files that will be overwritten. */
  recovery?: {
    off?: "policy" | "remote";
    /** The store can be written; known once the run executes. */
    usable?: boolean;
    copies: number;
    creates: number;
  };
  /** SAP refused write access. Nothing sets it before a write. */
  denied?: boolean;
};

export const concurrencyBlocked = (p: PlanFacts) =>
  p.needsFull || (p.conflicts.length > 0 && !p.full);

type Verdict = { status: Status; explanation: string; nextAction?: string };
const is = (
  status: Status,
  explanation: string,
  nextAction?: string,
): Verdict => ({
  status,
  explanation,
  ...(nextAction ? { nextAction } : {}),
});
const SIMULATED = "Simulation";

function request(e: Evidence, phase: Phase): Verdict {
  if (e.localPkg ?? e.pkg === "$TMP")
    return is("Not applicable", "Local package, no transport request");
  if (!e.live) return is("Not applicable", SIMULATED);
  const choose = "Choose a transport request in the deployment";
  if (phase === "preview")
    return is("Unknown", "Chosen when you deploy to " + e.pkg);
  if (!e.request) return is("Unknown", "No transport request chosen", choose);
  if (e.lockedIn === e.request)
    return is("Pass", "The BSP is already recorded in " + e.request);
  if (e.made === e.request)
    return is("Pass", e.request + " was created for this deployment");
  return e.listed?.includes(e.request)
    ? is("Pass", "SAP offers " + e.request + " for " + e.pkg)
    : is(
        "Warning",
        e.request +
          " was entered by hand; SAP did not list it as yours. SAP decides at the first write.",
      );
}
function build(e: Evidence): Verdict {
  const [first, ...more] = e.unfit;
  if (first)
    return is(
      "Fail",
      printable(first.name || "application") +
        ": " +
        first.why +
        (more.length ? " (and " + more.length + " more)" : ""),
      "Fix the files listed in Changes to Deploy",
    );
  const out = e.excluded
    ? " · " + plural(e.excluded, "file") + " excluded"
    : "";
  if (!e.appId)
    return is("Warning", "manifest.json names no application ID" + out);
  return e.fresh || e.manifestSame
    ? is("Pass", "Application " + printable(e.appId) + out)
    : is(
        "Warning",
        "Application ID on SAP not compared (manifest.json differs)" + out,
      );
}
function concurrency(e: Evidence): Verdict {
  const { conflicts } = e.plan;
  if (e.fresh) return is("Not applicable", "The BSP is new");
  if (concurrencyBlocked(e.plan))
    return is(
      "Fail",
      e.plan.needsFull
        ? "The BSP is on SAP and has no deployment record here"
        : plural(conflicts.length, "file") + " changed on SAP",
      "Review the conflicts, pull them, or choose Full",
    );
  if (!e.base)
    return is(
      "Warning",
      "No common baseline. Concurrent edits cannot be identified.",
    );
  const over = Math.max(conflicts.length, e.over ?? 0);
  return over
    ? is(
        "Warning",
        plural(over, "file") +
          " changed on SAP will be overwritten if you confirm",
      )
    : is("Pass", "Nothing to upload was changed on SAP since your deployment");
}
const INDEX = {
  off: "Application index refresh switched off in fdm.config.json",
  requested: "the application index is asked to refresh after verification",
  simulation: "Simulation has no application index",
};
function retained(e: Evidence): Verdict {
  const names = [...e.plan.deleted].sort();
  const n = names.length;
  const kept = n
    ? plural(n, "file") +
      (n === 1 ? " on SAP is" : " on SAP are") +
      " not in your project and " +
      (n === 1 ? "is" : "are") +
      " kept: " +
      names
        .slice(0, 5)
        .map((x) => printable(x))
        .join(", ") +
      (n > 5 ? " and " + (n - 5) + " more" : "")
    : "No other file on SAP";
  return is(
    n || e.index === "off" ? "Warning" : "Pass",
    kept + " · " + INDEX[e.index],
  );
}
function recovery(e: Evidence, phase: Phase): Verdict {
  const r = e.recovery;
  if (!r || r.off === "policy")
    return is("Not applicable", "Recovery snapshots are off");
  if (r.off)
    return is("Warning", "Recovery snapshots are off in this remote window");
  const text =
    plural(r.copies, "file") +
    " copied before " +
    (r.copies === 1 ? "it is" : "they are") +
    " overwritten" +
    (r.creates
      ? " · " +
        plural(r.creates, "new file") +
        (r.creates === 1 ? " has" : " have") +
        " no earlier version"
      : "");
  if (phase === "preview")
    return is("Unknown", text + " · done when you deploy");
  return r.usable
    ? is("Pass", text)
    : is(
        "Fail",
        "The recovery snapshot cannot be stored",
        "Run Configure Recovery Snapshots",
      );
}
/** The seven checks in their fixed order. */
export function evaluate(e: Evidence, phase: Phase, now: Date): Check[] {
  const make = (
    id: CheckId,
    label: string,
    required: boolean,
    source: string,
    v: Verdict,
  ): Check => ({
    id,
    label,
    required,
    source,
    ...v,
    blocking: v.status === "Fail" || (v.status === "Unknown" && required),
    observedAt: now.toISOString(),
  });
  const sim = SIMULATED;
  return [
    make(
      "connection",
      "Connection and target",
      true,
      e.live ? "package lookup and inventory read during planning" : sim,
      is(
        "Pass",
        e.fresh
          ? "BSP not on SAP; it will be created in " + e.pkg
          : "Package and every file of the BSP were read",
      ),
    ),
    make(
      "request",
      "Request and lock",
      phase === "execute",
      e.live ? "transport check" : sim,
      request(e, phase),
    ),
    make("build", "Build and identity", true, "staged files", build(e)),
    make(
      "concurrency",
      "Concurrency",
      true,
      e.base ? "plan against the baseline" : "direct comparison with SAP",
      concurrency(e),
    ),
    make(
      "permissions",
      "Write permission",
      false,
      "no write was made",
      !e.live
        ? is("Not applicable", sim)
        : e.denied
          ? is(
              "Fail",
              "SAP refused write access",
              "Ask your SAP administrator for write access to the package",
            )
          : is("Unknown", "Not tested. SAP decides at the first write."),
    ),
    make(
      "retained",
      "Retained files and index",
      false,
      "inventory read during planning",
      retained(e),
    ),
    make(
      "recovery",
      "Recovery",
      phase === "execute" && e.recovery !== undefined && !e.recovery.off,
      "snapshot policy",
      recovery(e, phase),
    ),
  ];
}
export const firstBlocking = (cs: Check[]) => cs.find((c) => c.blocking);

const ICON: Record<Status, string> = {
  Pass: "pass",
  Fail: "error",
  Warning: "warning",
  Unknown: "question",
  "Not applicable": "circle-slash",
};
const READINESS = "Readiness",
  RECHECK = "Recheck required";
/** One collapsed row; each status is a word, the icon only repeats it. */
export function readinessRow(cs: Check[], root: string): Row {
  const n = (s: Status) => cs.filter((c) => c.status === s).length;
  const counts = [
    [n("Pass"), "passed"],
    [n("Fail"), "failed"],
    [n("Warning"), n("Warning") === 1 ? "warning" : "warnings"],
    [n("Unknown"), "unknown"],
  ] as const;
  return {
    label: READINESS,
    description:
      counts
        .filter(([k]) => k)
        .map((x) => x.join(" "))
        .join(" · ") || "not applicable",

    icon: firstBlocking(cs)
      ? "error"
      : n("Warning")
        ? "warning"
        : n("Unknown")
          ? "info"
          : n("Pass")
            ? "pass"
            : "circle-slash",
    root,
    expanded: false,
    children: cs.map((c) => ({
      label: c.label,
      description: [c.status, c.explanation, c.nextAction]
        .filter(Boolean)
        .join(" · "),
      tooltip: c.explanation + "\nFrom: " + c.source,
      icon: ICON[c.status],
      root,
    })),
  };
}
export const readinessLog = (cs: Check[]) =>
  [
    "Readiness",
    ...cs.map(
      (c) =>
        "  " + c.status.padEnd(14) + "  " + c.label + " · " + c.explanation,
    ),
  ].join("\n");
/** For the confirmation: everything that is not a plain Pass. */
export function readinessDetail(cs: Check[]) {
  const open = cs.filter(
    (c) => c.status !== "Pass" && c.status !== "Not applicable",
  );
  return open.length
    ? "\n\nReadiness:\n" +
        open
          .map((c) => "• " + c.label + ": " + c.status + " · " + c.explanation)
          .join("\n")
    : "";
}
export const isReadiness = (r: Row) => r.label === READINESS;
/**
 * After a change here: what the preview checked stays readable, but nothing
 * in it may be taken for the state now.
 */
export const recheck = (rows: readonly Row[]): Row[] =>
  rows.map((r) =>
    isReadiness(r)
      ? {
          ...r,
          description: RECHECK + " · preview again",
          icon: "question",
          children: r.children?.map((c) => ({
            ...c,
            description: c.description?.startsWith(RECHECK)
              ? c.description
              : RECHECK + " · was: " + c.description,
            icon: "question",
          })),
        }
      : r,
  );
