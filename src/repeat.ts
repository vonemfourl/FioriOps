// The short way to deploy again: the target of the last verified deployment,
// used without a question while nothing about it has changed. Pure.
import { readFile } from "node:fs/promises";
import { join, sep } from "node:path";
import { hash } from "./build";
import { CONFIG_FILE, type Source } from "./config";
import type { Selection } from "./deployment";
import { SOURCES, kb, plural } from "./flow";
import { printable } from "./names";
import type { Profile } from "./session";

/** A target after a Verified deployment. Holds no secret. */
export type Verified = Selection & {
  url: string;
  client: string;
  /** Digest of fdm.config.json at that time; "" without one. */
  config?: string;
};
export const verifiedKey = (root: string) => "ver" + root;
export async function configDigest(root: string) {
  try {
    return hash((await readFile(join(root, CONFIG_FILE))).toString("base64"));
  } catch {
    // No file; one that cannot be read has already stopped the run.
    return "";
  }
}
/** The only application, or the one the active editor's file belongs to. */
export function repeatRoot(
  roots: readonly { root: string; real: string }[],
  active: string | undefined,
) {
  if (roots.length === 1) return roots[0].root;
  if (!active) return undefined;
  return roots
    .filter((r) => active === r.real || active.startsWith(r.real + sep))
    .sort((a, b) => b.real.length - a.real.length)[0]?.root;
}
/**
 * Whether a deployment may be repeated without asking for its target.
 * "unfinished": its last run did not end Verified. "target": there is none,
 * or it is no longer what was verified. "settings": the same target, other
 * settings.
 */
export function repeatable(o: {
  verified?: Verified;
  profiles: readonly Pick<Profile, "id" | "url" | "client">[];
  /** What fdm.config.json names differently since. */
  changed: readonly string[];
  source?: Source;
  config: string;
  open: boolean;
}): "ok" | "unfinished" | "target" | "settings" {
  const v = o.verified;
  if (o.open) return "unfinished";
  if (!v || o.changed.length) return "target";
  const known =
    v.profile === "" ||
    o.profiles.some(
      (p) => p.id === v.profile && p.url === v.url && p.client === v.client,
    );
  if (!known || (o.source && o.source !== (v.source ?? "webapp")))
    return "target";
  return (v.config ?? "") === o.config ? "ok" : "settings";
}
/** The one question of a repeated deployment. */
export function repeatQuestion(o: {
  /** Name and client of the system. */
  system: string;
  bsp: string;
  pkg: string;
  request?: string;
  source: Source;
  upload: readonly string[];
  preload: string;
  bytes: number;
  /** Files that someone else changed on SAP and this replaces. */
  over?: readonly string[];
  /** Folder of the BSP that holds the application. */
  folder?: string;
  index: "requested" | "off" | "simulation";
  /** Files copied before they are overwritten; undefined: not kept. */
  copies?: number;
}) {
  const n = o.upload.length;
  const { over = [] } = o;
  const built = o.upload.includes(o.preload);
  return {
    title: "Deploy to " + o.system + "?",
    detail: [
      [
        o.bsp + (o.folder ? "/" + o.folder.replace(/\/$/, "") : ""),
        o.pkg,
        o.request,
        SOURCES[o.source].short,
      ]
        .filter(Boolean)
        .join(" · "),
      plural(n, "file") +
        (built && n > 1
          ? " (" + (n - 1) + " changed + " + o.preload + ")"
          : "") +
        " · " +
        kb(o.bytes) +
        (over.length ? "" : " · 0 conflicts"),
      ...(over.length
        ? [
            "Overwrites " +
              plural(over.length, "file") +
              " changed on SAP: " +
              over
                .slice(0, 5)
                .map((n) => printable(n))
                .join(", ") +
              (over.length > 5 ? " and " + (over.length - 5) + " more" : ""),
          ]
        : []),
      (o.index === "simulation"
        ? "Nothing is sent to SAP"
        : "Application index refresh " +
          (o.index === "off" ? "switched off" : "after verification")) +
        " · Recovery snapshots " +
        (o.copies === undefined
          ? "off"
          : "on (" + plural(o.copies, "file") + ")"),
    ].join("\n"),
  };
}
export const unfinishedText = (bsp: string) =>
  bsp + " has an unfinished deployment. Continue it or preview first.";
export const reviewText = (why: string) =>
  "Repeat deployment needs a review: " + why.replace(/\.$/, "") + ". ";
