// The demo's rules. A folder is the demo by its place on this computer,
// inside the extension's own folder, never by what is in it: no project can
// switch these rules on. A demo is deployed to Simulation only, with bundles
// built beforehand for the tutorial's edits.
import { realpathSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { join, sep } from "node:path";
import {
  type Files,
  digest,
  ensure,
  hash,
  preload as PRELOAD,
  snapshot,
} from "./build";
import type { Ctx, Selection } from "./deployment";
import { type Policy, policyOf } from "./snapshots";

export const FOLDER = "playground";
export const DEMO: Selection = {
  profile: "",
  pkg: "$TMP",
  bsp: "ZPURCHASE",
  description: "Purchase order demo",
  source: "webapp",
};
export const SAMPLE_BUILD = "Simulation · sample build";
export const isSample = (build: string) => build.startsWith("sample:");
export const OUTSIDE =
  "This change is outside the demo's guided steps. The sample build covers the tutorial's edits only; use your own project with UI5 tooling for other changes, or reset the demo.";
export const ONLY_DEMO =
  "This command works only in the demo folder. Open it with Try the Interactive Demo.";
export const NO_SYSTEM =
  "The demo uses Simulation only. Use Add SAP Connection in your own project.";

/** Whether this real path is inside the extension's demo folder. */
export function inDemo(c: Pick<Ctx, "storage">, real: string) {
  try {
    return real.startsWith(realpathSync.native(join(c.storage, FOLDER)) + sep);
  } catch {
    return false; // no demo was ever opened
  }
}
/** Whether the applications of this window are demos, and nothing else. */
export async function onlyDemo(c: Ctx, roots?: string[]) {
  const all = roots ?? (await c.roots());
  const demo = await Promise.all(
    all.map(async (r) => inDemo(c, await c.canonical(r))),
  );
  return demo.length > 0 && !demo.includes(false);
}
/** Refuses a command that needs a real system, for a demo or in its window. */
export async function notInDemo(c: Ctx, root?: string) {
  ensure(!(await onlyDemo(c, root ? [root] : undefined)), NO_SYSTEM);
}
/** The policy for one application: a demo never keeps a copy. */
export const policyFor = (c: Ctx, canon: string): Policy =>
  inDemo(c, canon) ? { mode: "metadata", quotaMiB: 0, days: 0 } : policyOf(c.g);
const BUNDLED = /\.(js|xml|json|properties)$/i;
/** Raw bytes of all that a preload is built from. */
export const fingerprint = (files: Files) =>
  hash(
    JSON.stringify(
      [...files]
        .filter(([n]) => BUNDLED.test(n) && n !== PRELOAD)
        .sort(([x], [y]) => (x < y ? -1 : 1))
        .map(([n, b]) => [n, digest(b)]),
    ),
  );
/** Stands in for prepare(): no UI5 tooling, no process, no other edits. */
export async function sampleBuild(root: string, samples: string) {
  const { files, left } = await snapshot(root);
  const id = fingerprint(files);
  const built = await readFile(join(samples, "builds", id + ".js")).catch(
    () => undefined,
  );
  ensure(built, OUTSIDE);
  return {
    files: new Map(files).set(PRELOAD, built),
    build: "sample:" + id,
    source: "webapp" as const,
    rebuild: undefined,
    omitted: [] as string[],
    left,
    verify: async () =>
      ensure(
        fingerprint((await snapshot(root)).files) === id,
        "Local files changed. Preview again.",
      ),
  };
}
