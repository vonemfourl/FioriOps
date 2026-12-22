// Pull single files from SAP into an existing project, without vscode.
// SAP side: the caller's read callback only (GET requests).
// Local side: writes only below <root>/webapp, never through a symbolic link
// or junction, and replaces a file as a whole (temporary file, then rename).
import { settledWith } from "./core";
import * as fs from "node:fs/promises";
import * as path from "node:path";
import { randomBytes } from "node:crypto";
import { Shown, ensure, digest, hash, preload } from "./build";
import type { Base } from "./core";
import { localSafe } from "./importer";
import {
  UNSAFE_NAME,
  fold,
  printable,
  refuseToolNames,
  toolName,
} from "./names";

/**
 * Files in one pull: as many as the confirmation shows in full. More are
 * refused before anything is read.
 */
export const MAX_PULL_FILES = 20;
/** Bytes one pull holds in memory between the reads and the confirmation. */
export const MAX_PULL_BYTES = 64 * 1024 * 1024;

/** Project-relative name for messages: never an absolute path. */
const shown = (rel: string) => "webapp/" + printable(rel);
const code = (e: unknown) => (e as NodeJS.ErrnoException)?.code;
/** OS errors carry absolute paths: a fixed text instead, the error as cause. */
const wrap = (what: string, rel: string, e: unknown) =>
  typeof code(e) === "string"
    ? new Shown("Could not " + what + " " + shown(rel), { cause: e })
    : e;

/** Local file of a BSP-relative path: <root>/webapp/<rel>, or it throws. */
export function localPath(root: string, rel: string) {
  localSafe(rel);
  ensure(!toolName(rel), UNSAFE_NAME + ": " + printable(rel));
  const web = path.join(path.resolve(root), "webapp"),
    file = path.join(web, ...rel.split("/"));
  ensure(
    file.startsWith(web + path.sep) &&
      path.relative(web, file).split(path.sep).join("/") === rel,
    UNSAFE_NAME + ": " + printable(rel),
  );
  return file;
}

export type Local = {
  /** BSP-relative path. */
  name: string;
  /** Absolute local path. */
  file: string;
  /** False: the file, and maybe folders above it, would be created. */
  exists: boolean;
};
/**
 * Where a remote file would be written, after every check; reads only.
 * Rejects an unsafe name, a name that local tools read as configuration or
 * code (src/names.ts), a symbolic link or junction at the project folder,
 * webapp/, any existing folder on the way or the file itself, a folder that
 * is a file, a file that is a folder, and a name that differs from an
 * existing one only in case (the same file on Windows and macOS).
 */
export async function inspect(root: string, rel: string): Promise<Local> {
  const file = localPath(root, rel),
    parts = ["webapp", ...rel.split("/")];
  try {
    let dir = path.resolve(root),
      st = await fs.lstat(dir);
    ensure(!st.isSymbolicLink(), "Linked local path: project folder");
    ensure(st.isDirectory(), "Not a folder: project folder");
    const top = await fs.realpath(dir);
    for (let i = 0; i < parts.length; i++) {
      const at = shown(parts.slice(1, i + 1).join("/")).replace(/\/$/, ""),
        low = fold(parts[i]);
      ensure(
        !(await fs.readdir(dir)).some((n) => n !== parts[i] && fold(n) === low),
        "Local name differs only in case: " + at,
      );
      const next = path.join(dir, parts[i]);
      try {
        st = await fs.lstat(next);
      } catch (e) {
        if (code(e) !== "ENOENT") throw e;
        ensure(i > 0, "Not a folder: webapp");
        return { name: rel, file, exists: false };
      }
      ensure(!st.isSymbolicLink(), "Linked local path: " + at);
      if (i === parts.length - 1)
        ensure(st.isFile(), "Not a regular local file: " + at);
      else {
        ensure(st.isDirectory(), "Not a folder: " + at);
        // Second opinion on links: the resolved folder is where it seems.
        ensure(
          (await fs.realpath(next)) ===
            path.join(top, ...parts.slice(0, i + 1)),
          "Linked local path: " + at,
        );
      }
      dir = next;
    }
  } catch (e) {
    throw wrap("read", rel, e);
  }
  return { name: rel, file, exists: true };
}

/**
 * A local file changed, or got unsaved changes in an editor, after the
 * confirmation listed it: it is not overwritten.
 */
export class LocalChanged extends Shown {}
/**
 * The raw bytes of a local file when it was listed for the confirmation:
 * SHA-256 and length. Not digest(), which reads CRLF as LF and would miss a
 * save that only changed line endings.
 */
export type Held = { sha: string; size: number };
export async function held(file: string): Promise<Held> {
  // inspect() refused a link just before; O_NOFOLLOW, where there is one,
  // refuses one placed since.
  const h = await fs.open(
    file,
    fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW ?? 0),
  );
  try {
    const b = await h.readFile();
    return { sha: hash(b), size: b.length };
  } finally {
    await h.close();
  }
}
/**
 * Whether the file is as the user confirmed it: present or absent as then
 * and, when it existed, with the same raw bytes, and not held by an editor
 * (`busy`).
 */
async function unchanged(
  t: Local,
  rel: string,
  expected: boolean | { exists: boolean; held?: Held } | undefined,
  busy?: Busy,
) {
  if (expected === undefined) return;
  const want = typeof expected === "boolean" ? { exists: expected } : expected;
  const changed = "Local files changed since the confirmation: " + shown(rel);
  if (t.exists !== want.exists) throw new LocalChanged(changed);
  if (want.held && t.exists) {
    const now = await held(t.file).catch((e) => {
      // Deleted since inspect() looked: changed too.
      throw code(e) === "ENOENT" ? new LocalChanged(changed) : e;
    });
    if (now.sha !== want.held.sha || now.size !== want.held.size)
      throw new LocalChanged(changed);
  }
  const b = busy?.(t.file);
  if (b === "unsaved")
    throw new LocalChanged("Save or revert your changes first: " + shown(rel));
  if (b) throw new LocalChanged(changed);
}

/**
 * An editor's hold on a local file: "unsaved" changes, "edited" since the
 * confirmation listed it (saved or undone), or undefined: none.
 */
export type Busy = (file: string) => "unsaved" | "edited" | undefined;
/** The file system calls of a write; replaced in tests to make one fail. */
export type Io = Pick<typeof fs, "mkdir" | "writeFile" | "rename"> &
  Partial<Pick<typeof fs, "chmod">>;
/**
 * Writes one file as a whole: missing folders one level at a time, then a
 * temporary file next to the target (created exclusively, so nothing is
 * followed or overwritten), every check again, then a rename over the
 * target. On a failure the temporary file and the folders created here are
 * removed, and the target keeps its previous content. `expected`: whether
 * the file existed when the user confirmed, and then its raw bytes; anything
 * else, or an editor with unsaved changes of it (`busy`), stops the write.
 * Checked first and again just before the rename; what remains is the short
 * time between that last read and the rename itself.
 */
export async function replace(
  root: string,
  rel: string,
  bytes: Buffer,
  expected?: boolean | { exists: boolean; held?: Held },
  io: Io = fs,
  busy?: Busy,
) {
  const t = await inspect(root, rel);
  try {
    await unchanged(t, rel, expected, busy);
  } catch (e) {
    throw wrap("read", rel, e);
  }
  const made: string[] = [];
  // A leftover is skipped by the planner like every other dot file.
  const tmp = path.join(
    path.dirname(t.file),
    ".fdm-pull-" + randomBytes(6).toString("hex") + ".tmp",
  );
  let wrote = false;
  try {
    const mode = t.exists ? (await fs.lstat(t.file)).mode & 0o777 : 0o666;
    let dir = path.join(path.resolve(root), "webapp");
    for (const s of rel.split("/").slice(0, -1)) {
      dir = path.join(dir, s);
      try {
        await io.mkdir(dir);
        made.push(dir);
      } catch (e) {
        if (code(e) !== "EEXIST") throw e;
      }
    }
    // Again after the folders exist: a link placed meanwhile is refused.
    await inspect(root, rel);
    wrote = true;
    await io.writeFile(tmp, bytes, { flag: "wx", mode });
    // The umask narrows the mode of a new file: a replaced file keeps its own.
    if (t.exists && process.platform !== "win32")
      await (io.chmod ?? fs.chmod)(tmp, mode);
    await unchanged(await inspect(root, rel), rel, expected ?? t.exists, busy);
    await io.rename(tmp, t.file);
  } catch (e) {
    if (wrote) await fs.rm(tmp, { force: true }).catch(() => {});
    for (const d of made.reverse()) await fs.rmdir(d).catch(() => {});
    throw wrap("write", rel, e);
  }
}

/** The parts of a preview that say which rows can be pulled. */
export type Pullable = {
  /** The preview its rows carry. */
  id: string;
  root: string;
  source: string;
  /** Digests of the files on SAP at the preview. */
  index: Record<string, string>;
  /** Names listed under Conflicts and under Kept on SAP. */
  conflicts: string[];
  kept: string[];
  /** Listed under Remote changes; those that block are in conflicts too. */
  remote?: string[];
};
const offered = (pv: Pullable, name: string) =>
  pv.source !== "dist" && name !== preload && Object.hasOwn(pv.index, name);
/**
 * A file that can be pulled: it was on SAP at the preview, is not generated,
 * the preview was made from the source files, so the file in webapp/ is the
 * one that is deployed, and its name is not one that local tools read as
 * configuration or code.
 */
export const canPull = (pv: Pullable, name: string) =>
  offered(pv, name) && !toolName(name);
/** The files of the group a row heads; without one, every conflict. */
export function listedIn(pv: Pullable, r: unknown) {
  const { group } = (r ?? {}) as { group?: unknown };
  return group === "remote"
    ? (pv.remote ?? [])
    : group === "conflicts"
      ? pv.conflicts.filter((n) => !pv.remote?.includes(n))
      : pv.conflicts;
}
/** Conflicts a pull of all of them leaves out as tool files. */
export const toolConflicts = (pv: Pullable, r?: unknown) =>
  listedIn(pv, r).filter((n) => offered(pv, n) && toolName(n));
/**
 * The files a row argument stands for, undefined when there is nothing to
 * pull: a row of another application or an earlier preview, a row outside
 * Conflicts and Kept on SAP, a generated file, or a preview of build files.
 * `all`: every file of the group the row heads, or every conflict, that is on SAP, not generated and not a toolName()
 * (those are listed by toolConflicts()); a name that is refused all the same
 * stops that pull as a whole in collect(). The names always come from the
 * preview, never from the argument.
 */
export function pullRows(pv: Pullable | undefined, r: unknown, all = false) {
  const { root, file, preview: id } = (r ?? {}) as Record<string, unknown>;
  if (!pv || root !== pv.root || id !== pv.id) return undefined;
  const names = all
    ? listedIn(pv, r).filter((n) => canPull(pv, n))
    : typeof file === "string" &&
        [pv.conflicts, pv.kept, pv.remote ?? []].some((l) =>
          l.includes(file),
        ) &&
        canPull(pv, file)
      ? [file]
      : [];
  return names.length ? names : undefined;
}

/**
 * The files of several selected rows, and how many of them cannot be pulled;
 * undefined when a row belongs to another comparison.
 */
export function pullMany(pv: Pullable | undefined, rows: unknown[]) {
  const all = rows as { root?: unknown; file?: unknown; preview?: unknown }[];
  if (!pv || all.some((r) => r.root !== pv.root || r.preview !== pv.id))
    return undefined;
  const listed = [
    ...new Set(all.map((r) => r.file).filter((f) => typeof f === "string")),
  ];
  const names = listed.filter((f) => pullRows(pv, { ...all[0], file: f }));
  return names.length
    ? { names, left: listed.length - names.length }
    : undefined;
}

export type Pulled = Local & {
  /** The local file's raw bytes when it was listed; undefined: absent. */
  held?: Held;
  body: Buffer;
  digest: string;
  /** SAP no longer has the content the preview saw. */
  changed: boolean;
};
/**
 * Checks the count and every path, then reads every file from SAP. Writes
 * nothing. More than MAX_PULL_FILES names, one rejected path, one failed
 * read, one file that SAP no longer has or more than MAX_PULL_BYTES in total
 * rejects the whole pull.
 */
export async function collect(
  root: string,
  names: string[],
  index: Record<string, string>,
  read: (name: string) => Promise<Buffer | undefined>,
): Promise<Pulled[]> {
  ensure(
    names.length <= MAX_PULL_FILES,
    "Too many files to pull at once: " +
      names.length +
      ". At most " +
      MAX_PULL_FILES +
      " are pulled together, so that the confirmation shows every path. Pull the files one by one.",
  );
  refuseToolNames(names);
  const lower = new Set<string>();
  for (const n of names) {
    ensure(!lower.has(fold(n)), "Case-colliding remote files: " + printable(n));
    lower.add(fold(n));
  }
  const locals: (Local & { held?: Held })[] = [];
  for (const n of names) {
    const l = await inspect(root, n);
    try {
      locals.push(l.exists ? { ...l, held: await held(l.file) } : l);
    } catch (e) {
      throw wrap("read", n, e);
    }
  }
  const items: Pulled[] = [];
  let bytes = 0;
  for (const l of locals) {
    const body = await read(l.name);
    ensure(body, "No longer on SAP: " + printable(l.name));
    bytes += body.length;
    ensure(bytes <= MAX_PULL_BYTES, "Too large to pull at once");
    const d = digest(body);
    items.push({
      ...l,
      body,
      digest: d,
      changed: !Object.hasOwn(index, l.name) || index[l.name] !== d,
    });
  }
  return items;
}

/** Every exact local path for the confirmation; nothing is left out. */
export function listing(items: Local[]) {
  const part = (rows: Local[], verb: string) =>
    rows.length
      ? [
          rows.length +
            (rows.length === 1 ? " file" : " files") +
            " will be " +
            verb +
            ":\n" +
            rows.map((r) => r.file).join("\n"),
        ]
      : [];
  return [
    ...part(
      items.filter((i) => i.exists),
      "overwritten",
    ),
    ...part(
      items.filter((i) => !i.exists),
      "created",
    ),
  ].join("\n\n");
}

/**
 * Writes the confirmed files in order and stops at the first failure,
 * including a file that changed locally since collect() read it. Files
 * written before it stay; `written` names exactly those.
 */
export async function write(
  root: string,
  items: Pulled[],
  io: Io = fs,
  busy?: Busy,
) {
  const written: string[] = [];
  for (const i of items)
    try {
      await replace(root, i.name, i.body, i, io, busy);
      written.push(i.name);
    } catch (error) {
      return { written, error };
    }
  return { written, error: undefined };
}

/**
 * The baseline with the entries of the written files replaced, no others.
 * A written file gets an entry only when it had one or is among `staged`,
 * the files a deployment takes: an entry for a file that is never deployed
 * (excluded, a dot name, a -dbg.js copy) would make every later plan upload
 * the preload again.
 */
export function patched(
  base: Base,
  items: Pulled[],
  written: string[],
  staged: { has(name: string): boolean },
): Base {
  const done = new Set(
    written.filter((n) => Object.hasOwn(base.index, n) || staged.has(n)),
  );
  return {
    ...settledWith(base, written),
    index: Object.fromEntries([
      ...Object.entries(base.index).filter(([n]) => !done.has(n)),
      ...items.filter((i) => done.has(i.name)).map((i) => [i.name, i.digest]),
    ]),
  };
}
