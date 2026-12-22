// Deploying some of the local changes: the preload is built from a temporary
// copy of the project in which every other changed file has the content of
// the last deployment. Content that cannot be proven to be that one stops
// the selection; nothing is guessed and nothing is read from SAP.
import { execFile } from "node:child_process";
import * as fs from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, posix } from "node:path";
import {
  type Files,
  bundleInput,
  digest,
  digests,
  ensure,
  hash,
  prepare,
  preload,
  snapshot,
  toolState,
} from "./build";
import type { Base, Index } from "./core";
import { CONFIG_FILE, loadConfig, matcher } from "./config";
import { printable } from "./names";
import { classifyAll } from "./sync";
import { layout } from "./ui5project";

const NO = "Cannot deploy a selection: ";
export const SOURCES_ONLY =
  "Selected files can only be deployed from source files with the standard UI5 build.";
export const CHANGED_ONLY = "Select changed or new files only.";
export const NO_RECORD =
  "Cannot deploy a selection without a deployment record here.";
/** The deployed content of a file, when it is held anywhere on this computer. */
export type Reference = (
  name: string,
  digest: string,
) => Promise<Buffer | undefined>;

/** Names the project files a text refers to, as far as `added` has them. */
export function refersTo(
  name: string,
  text: string,
  ns: string,
  added: readonly string[],
) {
  const stem = (n: string) =>
    n.replace(
      /\.(controller\.js|(view|fragment)\.(xml|js|json|html)|js)$/i,
      "",
    );
  const dotted = ns.replaceAll("/", ".") + ".";
  const seen = new Set<string>();
  // Every word a path or a module name can be: in define(), require(),
  // an XML attribute, a descriptor or a string.
  for (const [w] of text.matchAll(/[\w$.@/-]{3,300}/g)) {
    const at = /^\.\.?\//.test(w)
      ? posix.join(posix.dirname(name), w)
      : w.startsWith(ns + "/")
        ? w.slice(ns.length + 1)
        : w.startsWith(dotted)
          ? w.slice(dotted.length).replaceAll(".", "/")
          : undefined;
    if (at) seen.add(at).add(stem(at));
  }
  // "ns.controller.C" and "ns/controller/C.controller" both name C.
  return added.find((n) =>
    [n, n.replace(/\.js$/i, ""), stem(n)].some((x) => seen.has(x)),
  );
}
/**
 * The tree to build: the selected files as they are here, every other file as
 * last deployed. `rest`: the local changes that are left out.
 */
export async function isolate(x: {
  /** The project's files, without the preload. */
  local: Files;
  base: Base;
  remote: Index;
  selected: readonly string[];
  /** The application id with "/" for ".". */
  ns: string;
  /** Whether a file of this name may be part of a preload. */
  inBundle: (n: string) => boolean;
  /** Whether fdm.config.json leaves this path out. */
  excluded: (n: string) => boolean;
  reference: Reference;
}): Promise<{ tree: Files; rest: string[] }> {
  const { local, base, selected } = x;
  const here = digests(local);
  ensure(
    selected.length &&
      selected.every(
        (n) =>
          n !== preload &&
          local.has(n) &&
          !(Object.hasOwn(base.index, n) && base.index[n] === here[n]),
      ),
    CHANGED_ONLY,
  );
  const states = classifyAll({
    local: here,
    remote: x.remote,
    common: base.index,
    kept: base.kept,
  });
  const chosen = new Set(selected);
  for (const [n, { state }] of states)
    ensure(
      chosen.has(n) ||
        !x.inBundle(n) ||
        !["remote", "conflict", "unknown"].includes(state),
      NO +
        "SAP changed " +
        printable(n) +
        " since your last deployment. Preview all changes first.",
    );
  const added = [...local.keys()].filter(
    (n) => !Object.hasOwn(base.index, n) && !chosen.has(n),
  );
  for (const n of selected) {
    const needs = refersTo(n, local.get(n)!.toString("utf8"), x.ns, added);
    ensure(
      !needs,
      NO +
        printable(n) +
        " needs " +
        printable(needs ?? "") +
        ", which is new and not selected.",
    );
  }
  const tree: Files = new Map();
  const rest = [...added];
  for (const n of Object.keys(base.index).sort()) {
    if (n === preload || chosen.has(n) || x.excluded(n)) continue;
    const bytes = local.get(n);
    if (bytes && here[n] === base.index[n]) {
      tree.set(n, bytes);
      continue;
    }
    rest.push(n);
    const old = await x.reference(n, base.index[n]);
    ensure(
      old && digest(old) === base.index[n],
      NO +
        "the deployed version of " +
        printable(n) +
        " is not available here. Commit it in Git or deploy all changes.",
    );
    tree.set(n, old);
  }
  for (const n of selected) tree.set(n, local.get(n)!);
  return {
    tree: new Map([...tree].sort(([p], [q]) => (p < q ? -1 : 1))),
    rest: rest.sort(),
  };
}
/** The committed content of a file, or nothing: Git decides nothing here. */
export const fromGit = (root: string, name: string) =>
  new Promise<Buffer | undefined>((done) => {
    execFile(
      "git",
      ["cat-file", "blob", "HEAD:./webapp/" + name],
      {
        cwd: root,
        timeout: 10000,
        maxBuffer: 16 * 1024 * 1024,
        encoding: "buffer",
      },
      (e, out) => done(e ? undefined : out),
    );
  });
const PROJECT = [
  "ui5.yaml",
  "package.json",
  "package-lock.json",
  "npm-shrinkwrap.json",
  "yarn.lock",
  "pnpm-lock.yaml",
  CONFIG_FILE,
];
/** Writes the tree as a project beside the real one's tools; its folder. */
export async function stageTree(root: string, tree: Files) {
  const tmp = await fs.mkdtemp(join(tmpdir(), "fiori-sel-"));
  try {
    for (const [n, b] of tree) {
      const f = join(tmp, "webapp", ...n.split("/"));
      await fs.mkdir(dirname(f), { recursive: true });
      await fs.writeFile(f, b, { flag: "wx" });
    }
    for (const n of PROJECT) {
      const from = join(root, n);
      if (
        (await fs.lstat(from).catch(() => undefined))?.isFile() // never a link
      )
        await fs.copyFile(from, join(tmp, n));
    }
    await fs.symlink(
      await fs.realpath(join(root, "node_modules")).catch(() =>
        // The build then says that the UI5 CLI is missing.
        join(root, "node_modules"),
      ),
      join(tmp, "node_modules"),
      process.platform === "win32" ? "junction" : "dir",
    );
    return tmp;
  } catch (e) {
    await fs.rm(tmp, { recursive: true, force: true });
    throw e;
  }
}
/** Refuses a project whose build inputs cannot be isolated. */
async function standard(root: string, source: string) {
  ensure(source === "webapp", SOURCES_ONLY);
  const lay = await layout(root);
  const ts = (await fs.readdir(root)).some((n) =>
    /^tsconfig(\..*)?\.json$/i.test(n),
  );
  ensure(lay.web === "webapp" && !lay.rebuild && !ts, SOURCES_ONLY);
}
/** prepare() for a selection of the local changes. */
export async function prepareSelected(
  root: string,
  source: string,
  selected: readonly string[],
  o: {
    base: Base | undefined;
    remote: Index;
    /** Another place that may hold the deployed content (src/content.ts). */
    stored?: Reference;
    signal?: AbortSignal;
  },
) {
  await standard(root, source);
  const { base } = o;
  ensure(base, NO_RECORD);
  const read = async () => {
    const { files, id } = await snapshot(root);
    ensure(![...files.keys()].some((n) => /\.ts$/i.test(n)), SOURCES_ONLY);
    const config = await loadConfig(root);
    ensure((config.source ?? "webapp") === "webapp", SOURCES_ONLY);
    return isolate({
      local: files,
      base,
      remote: o.remote,
      selected,
      ns: id.replaceAll(".", "/"),
      inBundle: bundleInput("webapp", config),
      excluded: matcher(config.exclude),
      reference: async (n, want) => {
        const held = await o.stored?.(n, want);
        if (held && digest(held) === want) return held;
        const old = await fromGit(root, n);
        return old && digest(old) === want ? old : undefined;
      },
    });
  };
  const tools = await toolState(root);
  const { tree, rest } = await read();
  const raw = (t: Files) =>
    JSON.stringify([...t].map(([n, b]) => [n, hash(b), b.length]));
  const verify = async () =>
    ensure(
      (await toolState(root)) === tools &&
        raw((await read()).tree) === raw(tree),
      "Sources or tooling changed. Preview again.",
    );
  const tmp = await stageTree(root, tree);
  try {
    const bundle = await prepare(tmp, "webapp", true, o.signal);
    const more = [...bundle.files.keys()].find(
      (n) =>
        n !== preload &&
        !selected.includes(n) &&
        digest(bundle.files.get(n)!) !== base.index[n],
    );
    ensure(
      !more,
      NO +
        "the build also changed " +
        printable(more ?? "") +
        ". Preview all changes.",
    );
    await verify();
    const names = [...selected].sort();
    return {
      ...bundle,
      build: hash(JSON.stringify([tools, names])),
      verify,
      selected: { names, rest },
    };
  } finally {
    // The link inside goes, not what it points to.
    await fs.rm(tmp, { recursive: true, force: true });
  }
}
