// Rules for names and text that SAP supplies, without vscode.
// One rule decides which remote file names may become local files (import
// and pull) and which local files are never deployed, so the two directions
// agree: what this extension would not write to disk it does not upload.
import * as path from "node:path";

/**
 * Characters that change how a name is displayed without being visible:
 * Unicode format characters (direction marks and overrides, zero-width
 * characters, soft hyphen, BOM) and the line and paragraph separators.
 */
export const FORMAT = /[\p{Cf}\p{Zl}\p{Zp}]/u;

/** One line of plain text: no control or format characters, no link syntax. */
export function plain(text: string, max = 120) {
  return text
    .replace(/[\x00-\x1f\x7f-\x9f]+/g, " ")
    .replace(/[\p{Cf}\p{Zl}\p{Zp}]/gu, "")
    .replace(/[[\]]/g, "")
    .replace(/ {2,}/g, " ")
    .trim()
    .slice(0, max);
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
const TOOL_CONFIG = /\.config\.(js|cjs|mjs|ts|cts|mts)$/;
const UI5_PROJECT = /^ui5[\w.-]*\.ya?ml$/;
const NESTED_APP = /(^|\/)webapp\/manifest\.json$/;

/**
 * True for a webapp-relative name that tools on a workstation treat as
 * configuration or code without anyone starting the application: a segment
 * that starts with a dot (.git, .npmrc, .vscode, .eslintrc.js), a
 * node_modules segment, a package or UI5 project file (package.json,
 * ui5*.yaml), a manifest.json directly in a folder named webapp (a second
 * application for the Applications view) and a tool configuration module
 * (*.config.js and its cjs, mjs and TypeScript forms). Letter case is
 * ignored, as Windows and macOS do.
 */
export function toolName(rel: string) {
  const low = rel.toLowerCase(),
    parts = low.split("/"),
    name = parts[parts.length - 1];
  return (
    parts.some((s) => s.startsWith(".") || s === "node_modules") ||
    name === "package.json" ||
    UI5_PROJECT.test(name) ||
    TOOL_CONFIG.test(name) ||
    NESTED_APP.test(low)
  );
}

/**
 * Settings files of SAP's own repository tooling at the top of a BSP
 * (.Ui5RepositoryIgnore, .Ui5RepositoryTextFiles, .Ui5RepositoryBinaryFiles,
 * .Ui5RepositoryUploadParameters, ...). An import leaves them on SAP and
 * reports them instead of refusing the application. Assumed from SAP's
 * documentation; no listing of a real system with such a file is recorded.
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
  throw new Error(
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
