// Which deployment a Continue Deployment action continues. Pure: History and
// connections in, a decision out.
import { key, type Target } from "./core";
import type { Entry } from "./deployment";
import { printable } from "./names";
import type { Profile } from "./session";

export const NOT_OPEN =
  "This deployment belongs to a folder that is not open in this workspace. Nothing was sent.";
export const sameApp = (e: Entry, root: string, canon: string) =>
  e.canon !== undefined ? e.canon === canon : e.root === root;
/** Neither verified nor resolved with Use SAP Version as Baseline. */
export const isOpen = (e: Entry) =>
  e.result !== "Verified" && !e.settled && !e.unsent;
/** The newest entry of an application and target. */
export const newestFor = (
  entries: readonly Entry[],
  root: string,
  canon: string,
  target: Target,
) =>
  entries.find(
    (h) =>
      !h.unsent && sameApp(h, root, canon) && key(h.target) === key(target),
  );
/** The open run of an application and target, if there is one. */
/** The transport request the application last went into, at that target. */
export const lastRequest = (
  entries: readonly Entry[],
  root: string,
  canon: string,
  target: Target,
) =>
  entries.find(
    (h) =>
      h.target.request &&
      h.completed.length > 0 &&
      sameApp(h, root, canon) &&
      key(h.target) === key(target),
  )?.target.request;
export function openFor(
  entries: readonly Entry[],
  root: string,
  canon: string,
  target: Target,
) {
  const e = newestFor(entries, root, canon, target);
  return e && isOpen(e) ? e : undefined;
}
/** The open run of every target of an application, newest first. */
export function openRuns(
  entries: readonly Entry[],
  root: string,
  canon: string,
) {
  const seen = new Set<string>();
  const open: Entry[] = [];
  for (const h of entries) {
    if (h.unsent || !sameApp(h, root, canon) || seen.has(key(h.target)))
      continue;
    seen.add(key(h.target));
    const e = openFor(entries, root, canon, h.target);
    if (e) open.push(e);
  }
  return open;
}
/** The saved connection a run deploys with: by id, else by address, client and user. */
export function connectionOf(e: Entry, profiles: readonly Profile[]) {
  if (e.target.system === "SIM") return undefined;
  const same = (p: Profile) =>
    p.url === e.target.system && p.client === e.target.client;
  return (
    profiles.find((p) => p.id === e.profile && same(p)) ??
    profiles.find((p) => same(p) && p.user === e.target.user)
  );
}
export const RESTORE = "Restore";
export const LAST_WAS_RESTORE =
  "The last run was a restore. Run Restore Previous Version again from History.";
export type Pin =
  | { entry: Entry; profile: Profile | undefined }
  | { refused: string; later?: Entry };
export function resolvePin(
  entries: readonly Entry[],
  id: string,
  root: string,
  canon: string,
  profiles: readonly Profile[],
): Pin {
  const e = entries.find((h) => h.id === id);
  if (!e)
    return {
      refused: "This deployment is no longer in History. Nothing was sent.",
    };
  if (!sameApp(e, root, canon))
    return {
      refused:
        "This deployment belongs to another application. Nothing was sent.",
    };
  if (e.settled)
    return {
      refused:
        "This deployment was resolved with Use SAP Version as Baseline. Nothing was sent.",
    };
  if (e.unsent)
    return {
      refused:
        "This deployment stopped before anything was uploaded. Nothing was sent.",
    };
  const n = newestFor(entries, root, canon, e.target);
  if (!n)
    return {
      refused: "This deployment is no longer in History. Nothing was sent.",
    };
  // What it wrote is not the project's: only a restore can finish it.
  if (n.mode === RESTORE && isOpen(n)) return { refused: LAST_WAS_RESTORE };
  if (n.id !== e.id)
    return isOpen(n)
      ? {
          refused:
            "A later deployment of " +
            runName(e) +
            " is the one to continue. Nothing was sent.",
          later: n,
        }
      : {
          refused:
            "A later deployment of " +
            runName(e) +
            " was completed. Nothing was sent.",
        };
  if (!isOpen(e))
    return {
      refused: "This deployment was already completed. Nothing was sent.",
    };
  if (e.target.system === "SIM") return { entry: e, profile: undefined };
  const p = connectionOf(e, profiles);
  return p
    ? { entry: e, profile: p }
    : {
        refused:
          "The connection used by this deployment was removed or now points to another system, client or user. Nothing was sent.",
      };
}
export const runName = (e: Entry) =>
  printable(e.target.bsp) +
  (e.target.system === "SIM"
    ? " on simulation"
    : " on client " + e.target.client);
export function runItem(e: Entry, profiles: readonly Profile[]) {
  return {
    label: printable(e.target.bsp),
    description:
      (e.target.system === "SIM"
        ? "simulation"
        : (connectionOf(e, profiles)?.name ?? "removed connection") +
          " " +
          e.target.client) +
      " · " +
      e.mode,
    detail: e.result + " · started " + new Date(e.start).toLocaleString(),
    id: e.id,
  };
}
/** Set when SAP now holds the pinned BSP in another package. */
export const movedText = (e: Entry, bsp: string, pkg: string) =>
  pkg === e.target.pkg
    ? undefined
    : printable(bsp) +
      " is now in package " +
      printable(pkg) +
      ", not in " +
      printable(e.target.pkg) +
      " as when the deployment started. Nothing was uploaded.";
