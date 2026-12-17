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
// appIndex:       false switches off the request to SAP to recalculate the
//                 application index after a verified deployment.
// bsp, package, description, client: the target the team shares. The wizard
//                 proposes them; they never answer a prompt or a confirmation.
// language:       validated and kept; nothing reads it yet.
// Credentials never belong here: a file with one of FORBIDDEN is rejected.
import * as fs from "node:fs/promises";
import * as path from "node:path";
import { check, Shown, ensure } from "./build";
import { packageName } from "./cts";
import { bspDescription, bspName } from "./filestore";
import { FORMAT } from "./names";
import { CLIENT_RE } from "./session";

export const CONFIG_FILE = "fdm.config.json";
/** Written by the SAP Fiori generator; read by src/ui5deploy.ts. */
export const DEPLOY_FILE = "ui5-deploy.yaml";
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
  appIndex?: boolean;
  /** Upper case, as the wizard turns a typed name. */
  bsp?: string;
  package?: string;
  description?: string;
  client?: string;
  language?: string;
};
const KEYS = [
  "exclude",
  "preloadExclude",
  "source",
  "includeDebugSources",
  "includeSourceMaps",
  "flpIntent",
  "appIndex",
  "bsp",
  "package",
  "description",
  "client",
  "language",
];
/** Top-level keys that would hold a secret, compared in lower case. */
export const FORBIDDEN = [
  "password",
  "passphrase",
  "secret",
  "token",
  "user",
  "username",
  "auth",
  "credentials",
];
export const NO_CREDENTIALS =
  "Credentials must not be placed in " +
  CONFIG_FILE +
  "; use Add SAP Connection (SecretStorage)";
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
  ensure(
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
type Glob = { k: "lit"; c: string } | { k: "one" | "star" | "any" | "dirs" };
/**
 * Matcher for one glob: `*` and `?` stay inside a path segment, `**` followed
 * by a slash stands for any number of folders, any other `**` for anything.
 * The pattern is run as a state machine, one step per character of the name,
 * so the time is at most pattern length times name length. A regular
 * expression built from the pattern could take seconds (audit note SA-11).
 */
export function glob(pattern: string) {
  const p = normalize(pattern);
  const toks: Glob[] = [];
  for (let i = 0; i < p.length; i++) {
    const c = p[i];
    if (c === "*" && p[i + 1] === "*") {
      const slash = p[i + 2] === "/";
      toks.push({ k: slash ? "dirs" : "any" });
      i += slash ? 2 : 1;
    } else if (c === "*") toks.push({ k: "star" });
    else if (c === "?") toks.push({ k: "one" });
    else toks.push({ k: "lit", c });
  }
  const n = toks.length;
  // at[s]: token s comes next. mid[s]: inside a folder name of "dirs" s.
  // A token that can match nothing is passed at once.
  const pass = (at: Uint8Array) => {
    for (let s = 0; s < n; s++)
      if (at[s] && toks[s].k !== "lit" && toks[s].k !== "one") at[s + 1] = 1;
  };
  return (rel: string) => {
    let at = new Uint8Array(n + 1),
      mid = new Uint8Array(n);
    at[0] = 1;
    pass(at);
    for (let i = 0; i < rel.length; i++) {
      const c = rel[i],
        slash = c === "/",
        next = new Uint8Array(n + 1),
        inside = new Uint8Array(n);
      for (let s = 0; s < n; s++) {
        const t = toks[s];
        if (at[s]) {
          if (t.k === "lit") next[s + 1] |= Number(t.c === c);
          else if (t.k === "one") next[s + 1] |= Number(!slash);
          else if (t.k === "star") next[s] |= Number(!slash);
          else if (t.k === "any") next[s] = 1;
          else if (slash) next[s] = 1;
          else inside[s] = 1;
        }
        if (mid[s]) {
          if (slash) next[s] = 1;
          else inside[s] = 1;
        }
      }
      pass(next);
      at = next;
      mid = inside;
    }
    return at[n] === 1;
  };
}
export function matcher(patterns: string[]) {
  const globs = patterns.map(glob);
  return (rel: string) => globs.some((g) => g(rel));
}
/** UI5 resource-path form of a webapp-relative pattern for ui5.yaml excludes. */
export function ui5Pattern(namespace: string, pattern: string) {
  return namespace + "/" + normalize(pattern);
}
/**
 * The rules for the target values of a project file: each one throws for a
 * value the wizard would not accept when typed. `bsp` and `package` are
 * judged, and used, in upper case.
 */
export const RULES = {
  bsp: (x: string) => void bspName(x.toUpperCase()),
  package: (x: string) => void packageName(x.toUpperCase()),
  // A typed description cannot hold control or direction characters. Nor
  // what FORMAT names (not displayed) or half of a surrogate pair. The joiners,
  // the soft hyphen and the variation selectors stay: Persian text and emoji
  // sequences are written with them.
  description: (x: string) =>
    check(
      !/[\u0000-\u001f\u007f-\u009f\u200e\u200f\u202a-\u202e\u2066-\u2069]/.test(
        bspDescription(x),
      ) &&
        !FORMAT.test(x.replace(/[\u00ad\u200c\u200d\ufe00-\ufe0f]/g, "")) &&
        !/\p{Cs}/u.test(x),
      "",
    ),
  client: (x: string) => check(CLIENT_RE.test(x), ""),
};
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
    throw new Shown("Invalid JSON in " + CONFIG_FILE);
  }
  const plain = raw !== null && typeof raw === "object" && !Array.isArray(raw);
  const o = (plain ? raw : {}) as Record<string, unknown>;
  // Before anything else, and by name only: the value is never looked at.
  ensure(
    !Object.keys(o).some((k) => FORBIDDEN.includes(k.toLowerCase())),
    NO_CREDENTIALS,
  );
  ensure(plain, "Unknown keys in " + CONFIG_FILE);
  const list = (k: string) => {
    const v = o[k] ?? [];
    ensure(
      Array.isArray(v) &&
        v.length <= MAX_PATTERNS &&
        v.every((x) => typeof x === "string"),
      "Invalid " + k + " in " + CONFIG_FILE,
    );
    v.forEach(normalize);
    return v as string[];
  };
  ensure(
    Object.keys(o).every((k) => KEYS.includes(k)),
    "Unknown keys in " + CONFIG_FILE,
  );
  const config: DeployConfig = {
    exclude: list("exclude"),
    preloadExclude: list("preloadExclude"),
  };
  if (o.source !== undefined) {
    ensure(
      SOURCES.includes(o.source as Source),
      "Invalid source in " + CONFIG_FILE + '. Use "webapp" or "dist".',
    );
    config.source = o.source as Source;
  }
  for (const k of [
    "includeDebugSources",
    "includeSourceMaps",
    "appIndex",
  ] as const)
    if (o[k] !== undefined) {
      ensure(typeof o[k] === "boolean", "Invalid " + k + " in " + CONFIG_FILE);
      config[k] = o[k] as boolean;
    }
  if (o.flpIntent !== undefined) {
    ensure(
      typeof o.flpIntent === "string" && FLP_INTENT.test(o.flpIntent),
      "Invalid flpIntent in " + CONFIG_FILE + ". Use SemanticObject-action.",
    );
    config.flpIntent = o.flpIntent;
  }
  // The rules of the wizard and of the requests to SAP, so a value from the
  // file and a typed one are judged alike. The message never holds the value.
  const named = (k: string, use: string, rule: (x: string) => unknown) => {
    const x = o[k];
    let ok = typeof x === "string";
    try {
      if (ok) rule(x as string);
    } catch {
      ok = false;
    }
    ensure(ok, "Invalid " + k + " in " + CONFIG_FILE + ". " + use);
    return x as string;
  };
  if (o.bsp !== undefined)
    config.bsp = named(
      "bsp",
      "Use a BSP application name of up to 15 letters, digits and underscores, for example ZFIORI_TRAVEL.",
      RULES.bsp,
    ).toUpperCase();
  if (o.package !== undefined)
    config.package = named(
      "package",
      "Use an ABAP package name, for example ZFIORI_PKG or $TMP.",
      RULES.package,
    ).toUpperCase();
  if (o.description !== undefined)
    config.description = named(
      "description",
      "Use 1 to 60 characters on one line.",
      RULES.description,
    );
  if (o.client !== undefined)
    config.client = named(
      "client",
      'Use three digits in quotes, for example "100".',
      RULES.client,
    );
  if (o.language !== undefined)
    config.language = named(
      "language",
      'Use a two-letter language key, for example "EN".',
      (x) => check(/^[A-Za-z]{2}$/.test(x), ""),
    ).toUpperCase();
  return config;
}

/** The target values of the file that the wizard proposes. */
export type Shared = Pick<
  DeployConfig,
  "bsp" | "package" | "description" | "client"
>;
const SHARED = ["bsp", "package", "description", "client"] as const;
/** The file's target values, to store next to the choices made with them. */
export function shared(config: DeployConfig): Shared | undefined {
  const s: Shared = {};
  for (const k of SHARED) if (config[k] !== undefined) s[k] = config[k];
  return Object.keys(s).length ? s : undefined;
}
/**
 * What ui5-deploy.yaml names. Proposals of the lowest rank: they are never
 * part of DeployConfig or Shared, so they never make a remembered choice
 * stale and never appear as the file's target in a summary.
 */
export type Detected = {
  /** HTTPS origin of the system, compared with the saved connections. */
  url?: string;
  client?: string;
  bsp?: string;
  package?: string;
  description?: string;
  transport?: string;
};
export type Choice = {
  value: string;
  from: "typed" | "remembered" | "file" | "yaml" | "default";
  /** The candidate that lost, when the remembered and the file's differ. */
  other?: string;
};
/**
 * One target value by precedence: what the user types or picks now, the
 * choice remembered for this application, the file, ui5-deploy.yaml
 * (`detected`), the default. A
 * remembered choice only wins over the file while the file still says what
 * it said when the choice was made (`seen`): once the file names something
 * else, its value comes first and the remembered one is named next to it.
 * A detected value has no such rule: it only fills a prompt nothing else fills.
 */
export function settle(c: {
  typed?: string;
  remembered?: string;
  file?: string;
  seen?: string;
  detected?: string;
  fallback?: string;
}): Choice {
  if (c.typed) return { value: c.typed, from: "typed" };
  if (c.remembered && c.file && c.remembered !== c.file)
    return c.file !== c.seen
      ? { value: c.file, from: "file", other: c.remembered }
      : { value: c.remembered, from: "remembered", other: c.file };
  if (c.remembered) return { value: c.remembered, from: "remembered" };
  if (c.file) return { value: c.file, from: "file" };
  if (c.detected) return { value: c.detected, from: "yaml" };
  return { value: c.fallback ?? "", from: "default" };
}
/** Addition to a prompt that says where its proposed value comes from. */
export function hint(c: Choice) {
  return c.from === "file"
    ? c.other
      ? ". " +
        CONFIG_FILE +
        " now names " +
        c.value +
        "; last used here: " +
        c.other
      : ". Proposed by " + CONFIG_FILE
    : c.from === "remembered" && c.other
      ? ". Used last time; " + CONFIG_FILE + " names " + c.other
      : c.from === "yaml"
        ? ". Proposed by " + DEPLOY_FILE
        : "";
}
/**
 * Keys whose value in the file changed since the remembered choices were made
 * and now differs from them. Such choices are not reused without asking.
 */
export function stale(config: DeployConfig, remembered: Shared, seen?: Shared) {
  return SHARED.filter(
    (k) =>
      settle({ remembered: remembered[k], file: config[k], seen: seen?.[k] })
        .other !== undefined && config[k] !== seen?.[k],
  );
}
/**
 * True when the remembered choices are used without asking. A changed file
 * (`changed` from `stale`) makes the dialog ask again, except for a retry:
 * that continues the interrupted run, so its target is that run's target.
 */
export function reuses(retry: boolean, changed: readonly string[]) {
  return retry || !changed.length;
}
/**
 * The file values to store with the choices of a run. A run that kept the
 * remembered target although the file changed (a retry) asked nothing, so the
 * change is not seen yet: what was stored before stays, also when that is
 * nothing, and the next row button still asks.
 */
export function seenAfter(
  config: DeployConfig,
  changed: readonly string[],
  kept: boolean,
  before?: Shared,
) {
  return kept && changed.length ? before : shared(config);
}
/** What the file names that the target of this run is not, for the summary. */
export function deviations(
  config: DeployConfig,
  target: { bsp: string; package: string; client?: string },
) {
  return (["bsp", "package", "client"] as const)
    .filter(
      (k) =>
        config[k] !== undefined &&
        target[k] !== undefined &&
        config[k] !== target[k],
    )
    .map((k) => k + " " + config[k]);
}
/** Connections of the project's client first, otherwise in their order. */
export function byClient<T extends { client: string }>(
  list: T[],
  client?: string,
) {
  return [
    ...list.filter((x) => x.client === client),
    ...list.filter((x) => x.client !== client),
  ];
}
/**
 * Connections that ui5-deploy.yaml points at first: the ones at its address
 * (`url`), with `client` when one is named. Then as byClient() orders them.
 * `client` is the one of fdm.config.json when that names one.
 */
export function byTarget<T extends { client: string; url: string }>(
  list: T[],
  client?: string,
  url?: string,
) {
  const exact = (x: T) =>
    url !== undefined &&
    x.url === url &&
    (client === undefined || x.client === client);
  return [
    ...list.filter(exact),
    ...byClient(
      list.filter((x) => !exact(x)),
      client,
    ),
  ];
}
/** Why a connection is listed first, for its detail line. */
export function matched(
  p: { client: string; url: string },
  file: string | undefined,
  detected: Detected,
) {
  const client = file ?? detected.client,
    address = detected.url !== undefined && p.url === detected.url;
  if (client === undefined)
    return address ? "address from " + DEPLOY_FILE : undefined;
  if (p.client !== client) return undefined;
  if (file !== undefined)
    return (
      "client " +
      client +
      " from " +
      CONFIG_FILE +
      (address ? " · address from " + DEPLOY_FILE : "")
    );
  return (
    (address ? "address and client " : "client ") +
    client +
    " from " +
    DEPLOY_FILE
  );
}
/**
 * Note for the connection list when no saved connection is the one a project
 * file names. The client of fdm.config.json (`file`) comes first.
 */
export function expects(
  list: { client: string; url: string }[],
  file: string | undefined,
  detected: Detected,
) {
  if (file !== undefined)
    return list.some((x) => x.client === file)
      ? undefined
      : CONFIG_FILE +
          " expects client " +
          file +
          "; no saved connection has it";
  const { url, client } = detected;
  if (url === undefined && client === undefined) return undefined;
  if (
    list.some(
      (x) =>
        (url === undefined || x.url === url) &&
        (client === undefined || x.client === client),
    )
  )
    return undefined;
  return (
    DEPLOY_FILE +
    " names " +
    [
      url === undefined ? "" : new URL(url).host,
      client ? "client " + client : "",
    ]
      .filter(Boolean)
      .join(" ") +
    "; no saved connection matches it"
  );
}
/** A value to propose and the file it comes from: fdm.config.json first. */
export function propose(file?: string, detected?: string) {
  return file !== undefined
    ? { value: file, from: CONFIG_FILE }
    : { value: detected, from: DEPLOY_FILE };
}
/**
 * Quick pick items with the file's value first and marked. A value that is
 * not listed is added when `add` builds its item. `from` names the file.
 */
export function leading<T extends { label: string }>(
  items: T[],
  label: string | undefined,
  add?: (label: string) => T,
  from = CONFIG_FILE,
): (T & { detail?: string })[] {
  const hit = items.find((x) => x.label === label) ?? (label && add?.(label));
  return hit
    ? [{ ...hit, detail: "from " + from }, ...items.filter((x) => x !== hit)]
    : items;
}
