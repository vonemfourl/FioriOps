// Rules for names and text that SAP supplies, without vscode.
// toolName() decides which remote file names may become local files (import
// and pull). A deployment leaves out less, projectName(): application files
// such as model/app.config.js must reach SAP; a later import or pull of
// that application leaves them on SAP and lists them.
import * as path from "node:path";

/**
 * A message written for the user: the only error text shown or logged as
 * it is (AGENTS rule 6). Anything else is shown through message().
 */
export class Shown extends Error {
  /** The button that goes on from here. */
  next?: { label: string; command: string; arg?: unknown };
}

/** The saved destination changed before dispatch. No request went out. */
export class ConnectionChanged extends Shown {}
/** Only a file-store mutation that SAP explicitly refused. */
export class WriteRefused extends Shown {}

/** One segment of a relative path that names nothing outside its folder. */
export const safeSegment = (s: string) =>
  s !== "" && s !== "." && s !== ".." && !/[\\:%?#\x00-\x1f]/.test(s);

/**
 * Characters that change how a name is displayed without being visible:
 * Unicode format characters (direction marks and overrides, zero-width
 * characters, soft hyphen, BOM), every other character Unicode marks as
 * ignorable in display (combining grapheme joiner, Hangul fillers,
 * variation selectors) and the line and paragraph separators.
 */
export const FORMAT = /[\p{Cf}\p{Zl}\p{Zp}\p{Default_Ignorable_Code_Point}]/u;

/**
 * The form in which names are compared: compatibility forms and letter case
 * removed the way case-insensitive file systems may do it. Upper case first,
 * so that letters such as U+017F (long s) and U+0131 (dotless i), which
 * toLowerCase() keeps, become s and i.
 */
export const fold = (name: string) =>
  name.normalize("NFKC").toUpperCase().toLowerCase();

/**
 * One line of plain text: no control or format characters and no link
 * syntax (no square brackets; "://" is broken up, so that a log view does
 * not turn an address into a link; "$(" cannot name an icon). The input is
 * cut before the expressions run, so a long text costs nothing.
 */
export function plain(text: string, max = 120) {
  return text
    .slice(0, 4 * max + 64)
    .replace(/[\x00-\x1f\x7f-\x9f]+/g, " ")
    .replace(/[\p{Cf}\p{Zl}\p{Zp}\p{Default_Ignorable_Code_Point}]/gu, "")
    .replace(/[[\]]/g, "")
    .replace(/:\/\//g, ": //")
    .replace(/\$\(/g, "$ (")
    .replace(/ {2,}/g, " ")
    .trim()
    .slice(0, max);
}

/**
 * `api` with one change: the text of showInformationMessage,
 * showWarningMessage and showErrorMessage goes through plain(), so that no
 * value in a notification can form a link. Options, buttons and the return
 * value pass unchanged. A function in `ui` replaces the one of `api` (host
 * test); every other member is returned as it is.
 */
export function guard<T extends object>(api: T, ui: Partial<T> = {}): T {
  return new Proxy({} as T, {
    get: (_, k) => {
      const x =
        (ui as Record<PropertyKey, unknown>)[k] ??
        (api as Record<PropertyKey, unknown>)[k];
      return typeof k === "string" &&
        /^show(Information|Warning|Error)Message$/.test(k)
        ? (text: unknown, ...rest: unknown[]) =>
            (x as (...args: unknown[]) => unknown)(
              typeof text === "string" ? plain(text, 1000) : text,
              ...rest,
            )
        : x;
    },
  });
}

/** A name for a message: everything outside printable ASCII is escaped. */
export function printable(name: string, max = 120) {
  return name
    .slice(0, max)
    .replace(
      /[^\x20-\x7e]|[[\]]/gu,
      (c) => "\\u{" + c.codePointAt(0)!.toString(16) + "}",
    );
}

// Modules that editors, linters and formatters look up from an edited file
// and run: eslint.config.js, prettier.config.cjs, vite.config.ts and so on.
// The -dbg copy a UI5 build writes next to such a file is judged like it.
const TOOL_CONFIG = /\.config(-dbg)?\.(js|cjs|mjs|ts|cts|mts)$/;
const UI5_PROJECT = /^ui5[\w.-]*\.ya?ml$/;
const NESTED_APP = /(^|\/)webapp\/manifest\.json$/;
// TypeScript and JavaScript project files: an editor loads the plugins they
// name. No application needs them on SAP.
const TS_PROJECT = /^[jt]sconfig\.json$/;

/**
 * True for a webapp-relative name that tools on a workstation treat as
 * configuration or code without anyone starting the application: a segment
 * that starts with a dot (.git, .npmrc, .vscode, .eslintrc.js), a
 * node_modules segment, a package or UI5 project file (package.json,
 * ui5*.yaml), a TypeScript or JavaScript project file (tsconfig.json,
 * jsconfig.json), a manifest.json directly in a folder named webapp (a
 * second application for the Applications view) and a tool configuration
 * module (*.config.js and its cjs, mjs and TypeScript forms). The name is judged in
 * its fold() form, so neither letter case nor a compatibility letter such as
 * the long s in "node_module\u017f" gets a name past the rule on a file
 * system that treats them as the same name.
 */
export function toolName(rel: string) {
  const low = fold(rel),
    parts = low.split("/"),
    name = parts[parts.length - 1];
  return (
    parts.some((s) => s.startsWith(".") || s === "node_modules") ||
    name === "package.json" ||
    UI5_PROJECT.test(name) ||
    TS_PROJECT.test(name) ||
    TOOL_CONFIG.test(name) ||
    NESTED_APP.test(low)
  );
}

/**
 * The names of toolName() that a deployment leaves out as well, besides dot
 * names: a node_modules segment, a package or UI5 project file
 * (package.json, ui5*.yaml) and a TypeScript or JavaScript project file
 * (tsconfig.json, jsconfig.json), judged in fold() form. No application
 * needs them on SAP. A *.config.js module and a manifest.json in a folder named
 * webapp can be part of the application, so they are deployed.
 */
export function projectName(rel: string) {
  const parts = fold(rel).split("/"),
    name = parts[parts.length - 1];
  return (
    parts.includes("node_modules") ||
    name === "package.json" ||
    UI5_PROJECT.test(name) ||
    TS_PROJECT.test(name)
  );
}

/**
 * Settings files of SAP's own repository tooling at the top of a BSP
 * (.Ui5RepositoryIgnore, .Ui5RepositoryTextFiles, .Ui5RepositoryBinaryFiles,
 * .Ui5RepositoryUploadParameters, ...). An import leaves them on SAP and
 * reports them instead of refusing the application. From SAP's
 * documentation.
 */
export const housekeeping = (rel: string) =>
  /^\.Ui5Repository[A-Za-z]{1,40}$/.test(rel);

export const UNSAFE_NAME = "Unsafe remote file name";
/**
 * Refuses the whole operation when one of the names is a toolName(). The
 * message gives the count and up to three names in escaped form.
 */
export function refuseToolNames(names: readonly string[]) {
  const bad = names.filter(toolName);
  if (!bad.length) return;
  throw new Shown(
    UNSAFE_NAME +
      "s: " +
      bad.length +
      " of " +
      names.length +
      " (dot names, node_modules, project or tool configuration), for example " +
      bad
        .slice(0, 3)
        .map((n) => printable(n, 60))
        .join(", ") +
      ". Nothing was written.",
  );
}

/**
 * The project folders the Applications view lists: a folder that lies inside
 * the webapp/ folder of another listed project is not a project of its own.
 */
export function outermost(roots: readonly string[], sep = path.sep) {
  return roots.filter(
    (r) =>
      !roots.some(
        (o) => o !== r && (r + sep).startsWith(o + sep + "webapp" + sep),
      ),
  );
}
