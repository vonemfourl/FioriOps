// What a deployment knows about its target before it writes: checks
// with their status, where the answer comes from and whether it stops the
// run. Pure: it judges what the run already read and never asks SAP.
import type { Plan, Row } from "./flow";
import { kb, plural } from "./flow";
import { printable } from "./names";

export type Status =
  "Info" | "Pass" | "Fail" | "Warning" | "Unknown" | "Not applicable";
export type CheckId =
  | "connection"
  | "request"
  | "build"
  | "concurrency"
  | "permissions"
  | "index"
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
  otherOwner?: boolean;
  previousWrite?: { at: string; refused: boolean };
  differentTarget?: boolean;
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
    tooLarge?: boolean;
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
  if (phase === "preview") {
    if (e.lockedIn)
      return e.otherOwner
        ? is(
            "Warning",
            e.lockedIn + " · another owner",
            "Check your task in SE09 or SE10",
          )
        : is("Pass", e.lockedIn + " · SAP reports a lock");
    return e.listed
      ? is("Info", "No lock reported · select or confirm at deploy")
      : is("Unknown", "SAP transport check unavailable", "Preview again");
  }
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
function permission(e: Evidence): Verdict {
  if (!e.live) return is("Not applicable", SIMULATED);
  if (e.denied)
    return is(
      "Fail",
      "SAP refused write access",
      "Ask your SAP administrator for write access to the package",
    );
  const last = e.previousWrite;
  if (last?.refused)
    return is(
      "Warning",
      "Last write refused (403) · " + last.at,
      "Check authorization with your SAP administrator",
    );
  if (last) return is("Info", "Previously verified · " + last.at);
  return is(
    "Info",
    e.differentTarget
      ? "Revalidation required for this target"
      : "Not yet tested · checked at first write",
  );
}
function indexStatus(index: Evidence["index"]): Verdict {
  if (index === "simulation") return is("Not applicable", SIMULATED);
  return index === "off"
    ? is("Warning", "Refresh disabled in fdm.config.json")
    : is("Info", "Refresh requested after verification");
}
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
  return is(n ? "Info" : "Pass", kept);
}
function recovery(r: Evidence["recovery"], phase: Phase): Verdict {
  if (!r || !r.copies)
    return is("Not applicable", "No existing files to back up");
  if (r.off === "policy") return is("Info", "Disabled · enable snapshots");
  if (r.off)
    return is("Warning", "Recovery snapshots are off in this remote window");
  if (r.tooLarge)
    return is(
      "Fail",
      "Insufficient snapshot quota",
      "Run Configure Recovery Snapshots",
    );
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
    return is("Info", "Enabled · " + plural(r.copies, "file") + " to back up");
  return r.usable
    ? is("Pass", text)
    : is(
        "Fail",
        "The recovery snapshot cannot be stored",
        "Run Configure Recovery Snapshots",
      );
}
/** The checks in their fixed order. */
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
      "Write access",
      false,
      e.denied
        ? "SAP"
        : e.previousWrite
          ? "Deployment history. SAP checks current authorization on every write."
          : "No test write. SAP checks authorization on every write.",
      permission(e),
    ),
    make("retained", "Retained files", false, "SAP inventory", retained(e)),
    make(
      "index",
      "Application index",
      false,
      "Deployment settings",
      indexStatus(e.index),
    ),
    make(
      "recovery",
      "Recovery",
      phase === "execute" && Boolean(e.recovery?.copies) && !e.recovery?.off,
      "snapshot policy",
      recovery(e.recovery, phase),
    ),
  ];
}
/** Settings may change while the user is looking at this same comparison. */
export function updateRecovery(cs: Check[], facts: Evidence["recovery"]) {
  const v = recovery(facts, "preview");
  return cs.map((c) =>
    c.id === "recovery"
      ? {
          ...c,
          ...v,
          blocking: v.status === "Fail",
          nextAction: v.nextAction,
          observedAt: new Date().toISOString(),
        }
      : c,
  );
}
export const firstBlocking = (cs: Check[]) => cs.find((c) => c.blocking);

const ICON: Record<Status, string> = {
  Info: "info",
  Pass: "pass",
  Fail: "error",
  Warning: "warning",
  Unknown: "question",
  "Not applicable": "circle-slash",
};
const READINESS = "Readiness",
  RECHECK = "Recheck required";
/** One collapsed row; each status is a word, the icon only repeats it. */
export function readinessRow(
  cs: Check[],
  root: string,
  plan?: Pick<Plan, "upload" | "bytes">,
): Row {
  const visible = cs.filter((c) => c.status !== "Not applicable");
  const blocked = firstBlocking(visible);
  const review = visible.some(
    (c) => c.status === "Warning" || c.status === "Unknown",
  );
  const empty = plan && !plan.upload.length;
  const summary = blocked
    ? "Deployment blocked"
    : review
      ? "Review required"
      : empty
        ? "Nothing to upload"
        : "Ready to deploy";
  return {
    label: READINESS,
    description:
      summary +
      (plan && !empty && !blocked
        ? " · " + plural(plan.upload.length, "file") + " · " + kb(plan.bytes)
        : ""),
    icon: blocked ? "error" : review ? "warning" : "pass",
    root,
    expanded: false,
    children: visible.map((c) => ({
      label: c.label,
      description: [
        c.status === "Info" ? "" : c.status,
        c.explanation,
        c.nextAction,
      ]
        .filter(Boolean)
        .join(" · "),
      tooltip: [c.explanation, c.nextAction, "From: " + c.source]
        .filter(Boolean)
        .join("\n"),
      icon: ICON[c.status],
      ...(c.id === "recovery" ? { command: "fdm.snapshots" } : {}),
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
/** Surface unresolved issues in the confirmation. */
export function readinessDetail(cs: Check[]) {
  const open = cs.filter(
    (c) =>
      c.status !== "Pass" &&
      c.status !== "Not applicable" &&
      c.status !== "Info",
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
