import * as fs from "node:fs/promises";
import * as path from "node:path";
import { tmpdir } from "node:os";
import { createHash } from "node:crypto";
import { execFile, spawn } from "node:child_process";
import { promisify } from "node:util";
import { createRequire } from "node:module";
import { Script } from "node:vm";
import {
  CONFIG_FILE,
  DeployConfig,
  Source,
  loadConfig,
  matcher,
  ui5Pattern,
} from "./config";
import { projectName, safeSegment, Shown } from "./names";
import { layout } from "./ui5project";
export const hash = (b: string | Buffer) =>
  createHash("sha256").update(b).digest("hex");
export const preload = "Component-preload.js";
// Like the standard deployers (ui5-nwabap-deployer: isbinaryfile), text files
// are stored on SAP as text, so SE80 lists them as page fragments and opens
// them in the editor; SAP then keeps them with CRLF line endings. Images,
// fonts and other binaries are stored byte for byte.
const BINARY_NAME =
  /\.(png|jpe?g|gif|ico|bmp|webp|tiff?|woff2?|ttf|eot|otf|pdf|zip|gz|jar|mp3|mp4|wav|ogg)$/i;
const utf8 = new TextDecoder("utf-8", { fatal: true });
function textContent(b: Buffer) {
  if (b.includes(0)) return false;
  try {
    utf8.decode(b);
    return true;
  } catch {
    return false;
  }
}
export function isText(name: string, b: Buffer) {
  return !BINARY_NAME.test(name) && textContent(b);
}
/** SHA-256 of the content; text compares regardless of LF or CRLF. */
export function digest(b: Buffer) {
  return hash(
    textContent(b) ? Buffer.from(b.toString("utf8").replace(/\r\n/g, "\n")) : b,
  );
}
export function check(ok: unknown, message: string): asserts ok {
  if (!ok) throw new Error(message);
}
export { Shown };
/** check() for a message written for the user (see Shown). */
export function ensure(ok: unknown, message: string): asserts ok {
  if (!ok) throw new Shown(message);
}
/** The user stopped the run. Not a failure: nothing is left half done. */
export class Cancelled extends Error {
  constructor() {
    super("Cancelled");
  }
}
export type IsCancelled = () => boolean;
export function safe(p: string) {
  check(p.split("/").every(safeSegment), "Unsafe file path");
}
export type Files = Map<string, Buffer>;
export function digests(files: Files) {
  return Object.fromEntries([...files].map(([n, b]) => [n, digest(b)]));
}
// Key, certificate and environment files: never deployed, from either source.
const SECRET = /\.(pem|key|p12|pfx)$|\.env(\.|$)/i;
// Folder and file names that are never deployed, from either source.
const SKIPPED = ["node_modules", "dist", "coverage", "test", "localService"];
async function regular(p: string) {
  ensure((await fs.lstat(p)).isFile(), "Expected regular file");
}
/** Why one file or folder of webapp/ is not deployed; undefined: it is. */
function leftOut(
  rel: string,
  folder: boolean,
  excluded: (rel: string) => boolean,
) {
  const name = rel.slice(rel.lastIndexOf("/") + 1);
  if (
    name.startsWith(".") ||
    SKIPPED.includes(name) ||
    /(-dbg\.js|\.map|Component-preload\.js)$/i.test(name)
  )
    return "generated" as const;
  // Project files (package.json, ui5*.yaml) and secret-type files. A
  // *.config.js module or a nested webapp/manifest.json is deployed.
  if (projectName(rel) || SECRET.test(name)) return "never" as const;
  if (excluded(rel) || (folder && excluded(rel + "/")))
    return "excluded" as const;
}
/** Whether snapshot() would take this file of webapp/, from its name alone. */
export function includedSource(rel: string, exclude: string[]) {
  safe(rel);
  const excluded = matcher(exclude),
    parts = rel.split("/");
  return parts.every(
    (_, i) =>
      !leftOut(parts.slice(0, i + 1).join("/"), i < parts.length - 1, excluded),
  );
}
export async function snapshot(root: string) {
  const files: Files = new Map();
  const config = await loadConfig(root);
  const excluded = matcher(config.exclude);
  const skipped: string[] = [],
    left: string[] = [];
  const web = path.join(root, "webapp");
  async function walk(dir: string, prefix = "") {
    ensure((await fs.lstat(dir)).isDirectory(), "Linked source directory");
    for (const name of (await fs.readdir(dir)).sort()) {
      const p = path.join(dir, name),
        n = prefix + name;
      safe(n);
      const st = await fs.lstat(p);
      ensure(!st.isSymbolicLink(), "Linked source file");
      const why = leftOut(n, st.isDirectory(), excluded);
      if (why) {
        const list = { never: left, excluded: skipped, generated: undefined };
        list[why]?.push(st.isDirectory() ? n + "/" : n);
        continue;
      }
      if (st.isDirectory()) await walk(p, n + "/");
      else {
        ensure(st.isFile(), "Invalid source type");
        files.set(n, await fs.readFile(p));
      }
    }
  }
  await walk(web);
  ensure(
    files.has("Component.js") || !files.has("Component.ts"),
    "This is a TypeScript application. Choose Build files (output of ui5 build) instead of source files.",
  );
  const id = JSON.parse(files.get("manifest.json")?.toString() || "{}")[
    "sap.app"
  ]?.id;
  check(
    typeof id === "string" && /^[\w.-]+$/.test(id) && files.has("Component.js"),
    "Invalid manifest or missing Component.js",
  );
  return { files, id, config, skipped, left };
}
/** The application id in the manifest, when it is a plain one. */
export const appId = (files: Files) => {
  let id: unknown;
  try {
    id = JSON.parse(files.get("manifest.json")?.toString() || "{}")["sap.app"]
      ?.id;
  } catch {}
  return typeof id === "string" && /^[\w.-]+$/.test(id) ? id : undefined;
};
/** Every regular file below dir that `keep` lets through; links stop the run. */
async function walk(
  dir: string,
  what: string,
  keep: (name: string, rel: string, folder: boolean) => boolean,
  files: Files,
  prefix = "",
) {
  ensure((await fs.lstat(dir)).isDirectory(), "Linked " + what + " directory");
  for (const name of (await fs.readdir(dir)).sort()) {
    const p = path.join(dir, name),
      n = prefix + name;
    safe(n);
    const st = await fs.lstat(p);
    ensure(!st.isSymbolicLink(), "Linked " + what + " file");
    if (!keep(name, n, st.isDirectory())) continue;
    if (st.isDirectory()) await walk(p, what, keep, files, n + "/");
    else {
      ensure(st.isFile(), "Invalid " + what + " type");
      files.set(n, await fs.readFile(p));
    }
  }
}
/** Build inputs for build files: every file under the UI5 source folder, unfiltered. */
async function sources(root: string, web: string) {
  const files: Files = new Map();
  await walk(path.join(root, ...web.split("/")), "source", () => true, files);
  const id = appId(files);
  ensure(id, "Invalid manifest");
  return { files, id };
}
// Debug copies written by the UI5 build: X-dbg.js, X-dbg.controller.js.
const DEBUG = /-dbg(\.[a-z]+)?\.js$/i;
/**
 * Files to deploy from a UI5 build output folder ("dist" mode), under the
 * same rules as snapshot(): unsafe paths and links stop the run; dot names
 * are never staged; the user's exclude patterns apply. The names of
 * projectName() (node_modules at every level, package.json, ui5*.yaml) and
 * secret-type files are never staged either; `left` lists them. The rest of
 * what an import or a pull refuses (toolName(): *.config.js modules, a
 * manifest.json in a folder named webapp) is staged, because it can be part
 * of the application. The other SKIPPED names (test, localService, dist,
 * coverage) are left out at the top level only, because a build that bundles
 * npm modules writes paths such as thirdparty/<package>/dist/x.js.
 * TypeScript files are never staged; `omitted` lists them.
 */
export async function stage(dest: string, config: DeployConfig) {
  const all: Files = new Map(),
    omitted: string[] = [],
    left: string[] = [];
  await walk(
    dest,
    "build output",
    (name, n, folder) => {
      if (name.startsWith(".") || (n === name && SKIPPED.includes(name)))
        return false;
      if (projectName(n) || SECRET.test(name)) {
        left.push(folder ? n + "/" : n);
        return false;
      }
      if (folder) return true;
      if (/\.(ts|tsx|mts|cts)$/i.test(name)) {
        omitted.push(n);
        return false;
      }
      return (
        (config.includeSourceMaps === true || !/\.map$/i.test(name)) &&
        (config.includeDebugSources !== false || !DEBUG.test(name))
      );
    },
    all,
  );
  const excluded = matcher(config.exclude);
  const out = (n: string) => {
    const parts = n.split("/");
    return parts.some((_, i) => {
      const d = parts.slice(0, i + 1).join("/");
      return excluded(d) || (i < parts.length - 1 && excluded(d + "/"));
    });
  };
  const files: Files = new Map(),
    skipped: string[] = [];
  for (const [n, b] of all) out(n) ? skipped.push(n) : files.set(n, b);
  ensure(
    ["manifest.json", "Component.js", preload].every((n) => files.has(n)),
    "Build output is missing manifest.json, Component.js or " + preload,
  );
  return { files, skipped, omitted, left };
}
/** Extensions of the resources UI5 puts into a component preload. */
const BUNDLE_NAME = /\.(js|xml|json|properties)$/i;
/**
 * Whether a file of this name could be bundled into Component-preload.js by
 * a deployment from `source` under `config`, by the rules of snapshot() and
 * stage(); without them, by the name alone.
 */
export function bundleInput(source?: Source, config?: DeployConfig) {
  const out = [config?.exclude, config?.preloadExclude].map((x) =>
    matcher(x ?? []),
  );
  return (n: string) => {
    const parts = n.split("/");
    if (
      !BUNDLE_NAME.test(n) ||
      n === preload ||
      DEBUG.test(n) ||
      parts.some((s) => s.startsWith("."))
    )
      return false;
    if (!source || !config) return true;
    const dist = source === "dist";
    const paths = parts.map((_, i) => parts.slice(0, i + 1).join("/"));
    return !(
      // Source files never stage a nested preload; build files do.
      (!dist && n.endsWith(preload)) ||
      (dist ? parts.slice(0, 1) : parts).some((s) => SKIPPED.includes(s)) ||
      parts.some((s) => SECRET.test(s)) ||
      paths.some(
        (d, i) =>
          projectName(d) ||
          out.some((m) => m(d) || (i < parts.length - 1 && m(d + "/"))),
      )
    );
  };
}
async function nodeBinary() {
  if (!process.versions.electron) return process.execPath;
  for (const dir of (process.env.PATH ?? "").split(path.delimiter)) {
    if (!path.isAbsolute(dir)) continue;
    const exe = path.join(
      dir,
      process.platform === "win32" ? "node.exe" : "node",
    );
    try {
      await fs.access(exe, fs.constants.X_OK);
      return exe;
    } catch {
      continue;
    }
  }
  throw Error("Install Node on PATH");
}
/**
 * What a failed build becomes: Cancelled after an abort, a Shown message as
 * it is, anything else the generic message with the error as its cause
 * (never shown or logged as text).
 */
export function buildFailure(e: unknown, aborted?: boolean) {
  if (aborted) return new Cancelled();
  if (e instanceof Shown) return e;
  return new Shown(
    "Preload build or source validation failed. Check local UI5 CLI, namespace and configuration.",
    { cause: e },
  );
}
/** The root tsconfig files besides tsconfig.json, which one may extend. */
const tsconfigs = async (root: string) =>
  (await fs.readdir(root))
    .filter((n) => /^tsconfig.+\.json$/i.test(n))
    .sort()
    .map((n) => path.join(root, n));
/** The regular files, and what exists but is none; a missing one is dropped. */
async function sortOut(paths: string[]) {
  const files: string[] = [],
    others: string[] = [];
  for (const p of paths) {
    const st = await fs.lstat(p).catch((e: NodeJS.ErrnoException) => {
      if (e.code !== "ENOENT") throw e;
    });
    if (st) (st.isFile() ? files : others).push(p);
  }
  return [files, others];
}
/** File contents byte for byte, unlike digests(): line ends count. */
const raw = (files: Files) =>
  JSON.stringify([...files].map(([n, b]) => [n, hash(b), b.length]));
/** The build fingerprint: Node version, deployment source, and the files that steer the build. */
async function fingerprint(
  root: string,
  dist: boolean,
  from: Source,
  version: string,
  tool: string[],
  web: string,
) {
  const [files, others] = await sortOut([
    ...(dist ? await tsconfigs(root) : []),
    path.join(root, "ui5-workspace.yaml"),
  ]);
  const keys = [
    ...tool,
    ...[
      "ui5.yaml",
      "ui5-local.yaml",
      ...(dist ? ["tsconfig.json"] : []),
      CONFIG_FILE,
      "package.json",
      "package-lock.json",
      "npm-shrinkwrap.json",
      "yarn.lock",
      "pnpm-lock.yaml",
    ].map((n) => path.join(root, n)),
    ...files,
  ];
  const values = dist ? [version, from] : [version];
  if (web !== "webapp") values.push("web", web);
  for (const k of others) values.push(k, "not a regular file");
  for (const k of keys) {
    try {
      await regular(k);
      values.push(k, hash(await fs.readFile(k)));
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== "ENOENT") throw e;
    }
  }
  return hash(JSON.stringify(values));
}
/** The project's own UI5 CLI and the Node.js that runs it. */
async function tools(root: string) {
  const req = createRequire(path.resolve(root, "package.json"));
  let pkg: string;
  try {
    pkg = req.resolve("@ui5/cli/package.json");
  } catch {
    throw new Shown(
      "UI5 CLI not found in the project. Run npm install (needs @ui5/cli in devDependencies).",
    );
  }
  const cli = path.join(
    path.dirname(pkg),
    JSON.parse(await fs.readFile(pkg, "utf8")).bin.ui5,
  );
  await regular(path.join(root, "ui5.yaml"));
  const node = await nodeBinary();
  const version = (
    await promisify(execFile)(node, ["--version"])
  ).stdout.trim();
  return { pkg, cli, node, version };
}
/** The build fingerprint of source files in webapp/, without a build. */
export async function toolState(root: string) {
  const { pkg, cli, version } = await tools(root);
  return fingerprint(root, false, "webapp", version, [pkg, cli], "webapp");
}
/** The finished build's preload, checked; for build files also the staged files. */
async function output(
  dest: string,
  dist: boolean,
  id: string,
  config: DeployConfig,
  files: Files,
  skipped: string[],
) {
  const ns = id.replaceAll(".", "/");
  const built = dist ? await stage(dest, config) : undefined;
  ensure(
    !built || appId(built.files) === id,
    "Build output has another application id",
  );
  const file = path.join(dest, preload);
  await regular(file);
  const data = built?.files.get(preload) ?? (await fs.readFile(file));
  new Script(data.toString());
  ensure(
    data.includes(id.replaceAll(".", "/") + "/Component"),
    "Invalid preload: " + preload + " does not define the component",
  );
  const keptOut = matcher(config.preloadExclude);
  const leaked = [...(built ?? { files }).files.keys()]
    .filter((n) => keptOut(n))
    .concat((built?.skipped ?? skipped).filter((n) => !n.endsWith("/")))
    .filter((n) => /\.(js|xml|json|properties)$/.test(n))
    .filter((n) => bundled(data, ns + "/" + n));
  ensure(
    !leaked.length,
    "Preload exclusion not applied: " + leaked.slice(0, 5).join(", "),
  );
  return { built, data };
}
/**
 * Stages the files to deploy. `source` is the caller's choice and applies
 * when fdm.config.json does not set one. "webapp": the source files plus the
 * built preload. "dist": the output of the project's own UI5 build.
 * With `pinned`, the caller has already told the user which source is used:
 * a configuration that now says otherwise stops the run.
 */
export async function prepare(
  root: string,
  source: Source = "webapp",
  pinned = false,
  /** Aborting stops the UI5 build at once; the run rejects with Cancelled. */
  signal?: AbortSignal,
) {
  check((await fs.lstat(root)).isDirectory(), "Invalid project");
  const config = await loadConfig(root);
  const from = config.source ?? source;
  check(from === "webapp" || from === "dist", "Invalid deployment source");
  ensure(
    !pinned || from === source,
    "Deployment source changed in " + CONFIG_FILE + ". Preview again.",
  );
  const dist = from === "dist";
  const lay = await layout(root);
  const web = lay.web ?? "webapp";
  ensure(
    dist || web === "webapp",
    "The UI5 sources of this project are not in webapp/ (see resources.configuration.paths.webapp in ui5.yaml). Choose Build files (output of ui5 build) instead of source files.",
  );
  const read = async (): Promise<{
    files: Files;
    id: string;
    skipped?: string[];
    left?: string[];
  }> => (dist ? sources(root, web) : snapshot(root));
  const { files, id, skipped = [], left = [] } = await read();
  const { pkg, cli, node, version } = await tools(root);
  const inputs = () => fingerprint(root, dist, from, version, [pkg, cli], web);
  const build = await inputs();
  const verify = async () =>
    ensure(
      build === (await inputs()) && raw(files) === raw((await read()).files),
      "Sources or tooling changed. Preview again.",
    );
  const dir = await fs.mkdtemp(path.join(tmpdir(), "fiori-"));
  try {
    const dest = path.join(dir, "output");
    const ns = id.replaceAll(".", "/");
    const outOfPreload = [...config.exclude, ...config.preloadExclude];
    const args = [cli, "build", "--dest", dest];
    if (outOfPreload.length)
      args.push(
        "--config",
        await preloadConfig(
          node,
          root,
          pkg,
          dir,
          outOfPreload.map((x) => ui5Pattern(ns, x)),
        ),
      );
    try {
      await promisify(execFile)(node, args, {
        cwd: root,
        timeout: 180000,
        env: { ...process.env, UI5_CLI_NO_LOCAL: "1" },
        signal,
      });
      const { built, data } = await output(
        dest,
        dist,
        id,
        config,
        files,
        skipped,
      );
      await verify();
      return {
        files: built?.files ?? new Map(files).set(preload, data),
        build,
        verify,
        source: from,
        /** Why this build must not be reused later; absent when it may be. */
        rebuild: lay.rebuild,
        omitted: built?.omitted ?? [],
        /** Left out by the name rule or as secret-type files. */
        left: built?.left ?? left,
      };
    } catch (e) {
      throw buildFailure(e, signal?.aborted);
    }
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
}

/**
 * Temporary copy of the project's ui5.yaml with
 * builder.componentPreload.excludes extended; the project file is never
 * modified. Uses the js-yaml that ships with the project's own UI5 CLI.
 */
async function preloadConfig(
  node: string,
  root: string,
  cliPackage: string,
  dir: string,
  excludes: string[],
) {
  const file = path.join(dir, "ui5-fdm.yaml");
  const job = JSON.stringify([
    cliPackage,
    path.join(root, "ui5.yaml"),
    file,
    excludes,
  ]);
  const code = await new Promise<number | null>((resolve, reject) => {
    const child = spawn(node, ["-", job], {
      cwd: root,
      stdio: ["pipe", "ignore", "ignore"],
      timeout: 30000,
    });
    child.on("error", reject);
    child.stdin.on("error", () => {});
    child.on("close", resolve);
    child.stdin.end(REWRITE);
  });
  ensure(code !== 3, "Preload exclusion requires an application ui5.yaml");
  ensure(
    code !== 4,
    "Preload exclusion requires ui5.yaml specVersion 2.3 or later",
  );
  check(code === 0, "ui5.yaml rewrite failed");
  return file;
}
/**
 * The rewrite of ui5.yaml for preload exclusions, run in a child Node
 * process: js-yaml comes from the project's UI5 CLI, and project code never
 * runs in the extension host. Exit 3: no application, 4: specVersion < 2.3.
 */
const REWRITE = `
const fs = require("node:fs");
const [cli, from, to, excludes] = JSON.parse(process.argv[2]);
const yaml = require("node:module").createRequire(cli)("js-yaml");
const docs = yaml.loadAll(fs.readFileSync(from, "utf8"));
const app = docs.find((d) => d && d.type === "application");
if (!app) process.exit(3);
if (!(Number(app.specVersion) >= 2.3)) process.exit(4);
app.builder = app.builder || {};
app.builder.componentPreload = app.builder.componentPreload || {};
const current = app.builder.componentPreload.excludes || [];
app.builder.componentPreload.excludes = [...new Set([...current, ...excludes])];
fs.writeFileSync(to, docs.map((d) => yaml.dump(d)).join("---\\n"));
`;

/** True if a module or resource appears in the preload, in either form. */
export function bundled(data: Buffer, resource: string) {
  const names = ['"' + resource + '"'];
  if (resource.endsWith(".js")) names.push('"' + resource.slice(0, -3) + '"');
  return names.some((n) => data.includes(n));
}
