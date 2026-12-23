// When only the generated Component-preload.js differs on SAP: whether this
// project proves that the one built here may replace it. Pure; every fact
// comes from the reads of the run that asks, never from a row or a flag.
import { type Files, bundleInput, digest, preload } from "./build";
import type { Base, Index } from "./core";
import type { Source } from "./config";
import type { Plan } from "./flow";
import { printable } from "./names";

/** A reviewed preload: SAP's digest then, and the baseline of its target. */
export type Reviewed = { sap: string; base: string };
export type Evidence = {
  plan: Plan;
  files: Files;
  /** SAP's files as this run read them. */
  remote: Index;
  /** The last deployment, when it describes this folder on SAP. */
  base: Base | undefined;
  source: Source;
  /** Why the build has inputs FioriOps cannot list, if it does. */
  rebuild?: string;
  /** Built from selected files only. */
  partial: boolean;
  /** An interrupted or cancelled deployment of this application is open. */
  unfinished: boolean;
};
const some = (names: string[]) =>
  names
    .slice(0, 3)
    .map((n) => printable(n))
    .join(", ") +
  (names.length > 3 ? " and " + (names.length - 3) + " more" : "");
/**
 * Why the preload on SAP may not be replaced on its own; undefined: it may.
 * Names are compared in both directions: a module that is only on SAP may be
 * in SAP's preload, also one excluded here or left over from long ago.
 */
export function whyNot(x: Evidence): string | undefined {
  const { plan: p, files, remote } = x;
  if (x.unfinished)
    return "A deployment of this application is not finished. Continue it first.";
  if (!x.base || p.noCommon || p.full)
    return "There is no deployment record to compare with.";
  if (x.source !== "webapp" || x.rebuild)
    return "The build of this project has inputs FioriOps cannot check.";
  if (x.partial) return "The preview was made for selected files only.";
  const bundles = bundleInput();
  const lacking = Object.keys(remote).filter(
    (n) => bundles(n) && !files.has(n),
  );
  if (lacking.length)
    return (
      "SAP has modules your project does not have, or keeps out of the deployment: " +
      some(lacking) +
      "."
    );
  const other = [...files]
    .filter(([n, b]) => n !== preload && remote[n] !== digest(b))
    .map(([n]) => n);
  if (other.length)
    return "Your files and SAP's are not the same: " + some(other) + ".";
  if (!remote[preload]) return "Component-preload.js is not on SAP.";
  if (p.conflicts.length !== 1 || p.conflicts[0] !== preload)
    return "Component-preload.js is not the only file that differs.";
}
/** The plan that writes the preload and nothing else. */
export const onlyPreload = (p: Plan, files: Files): Plan => ({
  ...p,
  conflicts: [],
  replaced: [preload],
  upload: [preload],
  bytes: files.get(preload)!.length,
});
/** The record after it: the entry of the preload moves, no source's does. */
export const afterPreload = (base: Base, built: string): Base => ({
  ...base,
  index: { ...base.index, [preload]: built },
  preload: undefined,
  // Every other file is the same here and on SAP.
  yours: undefined,
});
