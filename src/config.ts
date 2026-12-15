// Per-application deployment configuration: <app root>/fdm.config.json
//   { "exclude": [...], "preloadExclude": [...] }
// Patterns are relative to webapp/ and use "/" separators:
//   *   any characters except "/"      ?  one character except "/"
//   **  any number of path segments    trailing "/" = whole folder
//   a pattern without "/" (e.g. "*.md") matches at any depth.
// exclude:        never deployed and never bundled into the preload.
// preloadExclude: deployed as individual files, kept out of the preload.
import * as fs from "node:fs/promises";
import * as path from "node:path";
import { check } from "./build";

export const CONFIG_FILE = "fdm.config.json";
const MAX_PATTERNS = 200;
export type DeployConfig = { exclude: string[]; preloadExclude: string[] };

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
      Object.keys(raw).every((k) => k === "exclude" || k === "preloadExclude"),
    "Unknown keys in " + CONFIG_FILE,
  );
  return { exclude: list("exclude"), preloadExclude: list("preloadExclude") };
}
