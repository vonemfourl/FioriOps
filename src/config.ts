// Per-application deployment configuration: <app root>/fdm.config.json
//   { "exclude": [...], "preloadExclude": [...] }
// Patterns are relative to webapp/ and use "/" separators:
//   *   any characters except "/"      ?  one character except "/"
//   **  any number of path segments    trailing "/" = whole folder
//   a pattern without "/" (e.g. "*.md") matches at any depth.
// exclude:        never deployed and never bundled into the preload.
// preloadExclude: deployed as individual files, kept out of the preload.
// source:         "webapp" (source files, the default) or "dist" (the output
//                 of the project's ui5 build). In "dist" mode patterns are
//                 matched against the build output.
// includeDebugSources, includeSourceMaps: "dist" mode only; -dbg.js copies
//                 are deployed unless false, .map files only when true.
// flpIntent:      "SemanticObject-action", the Fiori Launchpad target opened
//                 after a deployment in place of the manifest's first inbound.
import * as fs from "node:fs/promises";
import * as path from "node:path";
import { check } from "./build";

export const CONFIG_FILE = "fdm.config.json";
const MAX_PATTERNS = 200;
export const SOURCES = ["webapp", "dist"] as const;
export type Source = (typeof SOURCES)[number];
/** The optional keys are absent unless the file sets them. */
export type DeployConfig = {
  exclude: string[];
  preloadExclude: string[];
  source?: Source;
  includeDebugSources?: boolean;
  includeSourceMaps?: boolean;
  flpIntent?: string;
};
const KEYS = [
  "exclude",
  "preloadExclude",
  "source",
  "includeDebugSources",
  "includeSourceMaps",
  "flpIntent",
];
/** Semantic object, hyphen, action: letters, digits and underscores only. */
export const FLP_INTENT = /^[A-Za-z0-9_]{1,30}-[A-Za-z0-9_]{1,60}$/;

/**
 * True when a deployment has to be shown as a preview first: the target has
 * a deployment record and its last plan came from the other source. For a
 * retry, `planned` is the source of the interrupted run. Records written
 * before the choice existed have no source: source files.
 */
export function sourceSwitched(
  source: Source,
  planned: Source | undefined,
  record: boolean,
) {
  return record && source !== (planned ?? "webapp");
}
function normalize(pattern: string) {
  check(
    typeof pattern === "string" &&
      pattern.length > 0 &&
      pattern.length <= 200 &&
      !/[\\\x00-\x1f]/.test(pattern) &&
      !pattern.startsWith("/") &&
      !pattern.split("/").some((s) => s === ".." || s === "."),
    "Invalid pattern in " + CONFIG_FILE,
  );
  const p = pattern.endsWith("/") ? pattern + "**" : pattern;
  return p.includes("/") ? p : "**/" + p;
}
/** Anchored regular expression for one normalized glob. */
export function globToRegExp(pattern: string) {
  const p = normalize(pattern);
  let out = "";
  for (let i = 0; i < p.length; i++) {
    const c = p[i];
    if (c === "*" && p[i + 1] === "*") {
      const slash = p[i + 2] === "/";
      out += slash ? "(?:[^/]*/)*" : ".*";
      i += slash ? 2 : 1;
    } else if (c === "*") out += "[^/]*";
    else if (c === "?") out += "[^/]";
    else out += c.replace(/[.+^${}()|[\]\\]/g, "\\$&");
  }
  return new RegExp("^" + out + "$");
}
export function matcher(patterns: string[]) {
  const res = patterns.map(globToRegExp);
  return (rel: string) => res.some((r) => r.test(rel));
}
/** UI5 resource-path form of a webapp-relative pattern for ui5.yaml excludes. */
export function ui5Pattern(namespace: string, pattern: string) {
  return namespace + "/" + normalize(pattern);
}
export async function loadConfig(root: string): Promise<DeployConfig> {
  let text: string;
  try {
    text = await fs.readFile(path.join(root, CONFIG_FILE), "utf8");
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT")
      return { exclude: [], preloadExclude: [] };
    throw e;
  }
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw Error("Invalid JSON in " + CONFIG_FILE);
  }
  const list = (k: string) => {
    const v = (raw as Record<string, unknown>)[k] ?? [];
    check(
      Array.isArray(v) &&
        v.length <= MAX_PATTERNS &&
        v.every((x) => typeof x === "string"),
      "Invalid " + k + " in " + CONFIG_FILE,
    );
    v.forEach(normalize);
    return v as string[];
  };
  check(
    raw !== null &&
      typeof raw === "object" &&
      !Array.isArray(raw) &&
      Object.keys(raw).every((k) => KEYS.includes(k)),
    "Unknown keys in " + CONFIG_FILE,
  );
  const config: DeployConfig = {
    exclude: list("exclude"),
    preloadExclude: list("preloadExclude"),
  };
  const o = raw as Record<string, unknown>;
  if (o.source !== undefined) {
    check(
      SOURCES.includes(o.source as Source),
      "Invalid source in " + CONFIG_FILE + '. Use "webapp" or "dist".',
    );
    config.source = o.source as Source;
  }
  for (const k of ["includeDebugSources", "includeSourceMaps"] as const)
    if (o[k] !== undefined) {
      check(typeof o[k] === "boolean", "Invalid " + k + " in " + CONFIG_FILE);
      config[k] = o[k] as boolean;
    }
  if (o.flpIntent !== undefined) {
    check(
      typeof o.flpIntent === "string" && FLP_INTENT.test(o.flpIntent),
      "Invalid flpIntent in " + CONFIG_FILE + ". Use SemanticObject-action.",
    );
    config.flpIntent = o.flpIntent;
  }
  return config;
}
