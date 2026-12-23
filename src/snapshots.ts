// SAP's version of every file a deployment is about to overwrite, kept
// encrypted on this computer when the user asked for it, for a limited time.
// One folder per run, written before the run's first write or not at all.
// Reaches SAP only through the reader it is given.
import * as fs from "node:fs/promises";
import { join } from "node:path";
import type { Secrets } from "./connections";
import type { Index } from "./core";
import type { Entry } from "./deployment";
import type { Store } from "./ui";
import { Cancelled, digest, ensure, hash, safe } from "./build";
import { Shown, printable } from "./names";
import { keyOf, readRegular, seal, unseal } from "./vault";

export type Policy = {
  mode: "metadata" | "content";
  quotaMiB: number;
  days: number;
  /** The remote host the user allowed to hold copies. */
  remote?: string;
};
export const QUOTAS = [256, 64, 1024],
  DAYS = [30, 7, 90];
const POLICY = "snapshotPolicy",
  KEY = "fioriops.snapshots.key.v1",
  RUN = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/,
  /** A folder this young may be a capture in progress, here or elsewhere. */
  YOUNG = 10 * 60 * 1000,
  MIB = 1024 * 1024;
/** Kept in this editor's global state only: no project file can set it. */
export const policyOf = (g: Store): Policy => {
  const p = g.get<Policy>(POLICY);
  // Switched off, copies already stored keep the time they were promised.
  return p && QUOTAS.includes(p.quotaMiB) && DAYS.includes(p.days)
    ? { ...p, mode: p.mode === "content" ? "content" : "metadata" }
    : { mode: "metadata", quotaMiB: QUOTAS[0], days: DAYS[0] };
};
export const setPolicy = (g: Store, p: Policy) => g.update(POLICY, p);
/** Whether copies are kept in this window. */
export const captures = (p: Policy, remote: string | undefined) =>
  p.mode !== "content"
    ? ("policy" as const)
    : remote && remote !== p.remote
      ? ("remote" as const)
      : undefined;

export type SnapshotTarget = {
  system: string;
  client: string;
  bsp: string;
  pkg: string;
};
export type Kept = {
  path: string;
  /** Number of the body's file. */
  blob: number;
  /** SHA-256 and length of the exact bytes, and the digest plans compare. */
  raw: string;
  size: number;
  digest: string;
};
export type Manifest = {
  schema: 1;
  runId: string;
  target: SnapshotTarget;
  /** Real path of the project. */
  root: string;
  createdAt: string;
  files: Kept[];
  /** Files of the run that were not on SAP before it. */
  absent: string[];
};
export const DAMAGED = "The recovery content of this run is damaged.",
  GONE = "The recovery content of this run is no longer stored.",
  NO_KEY =
    "The recovery content cannot be read: its key is no longer in secret storage.",
  OTHER = "This recovery content belongs to another target.",
  STORE_FAILED =
    "The recovery snapshot could not be stored. Nothing was uploaded.";

const isFolder = async (path: string) => {
  const s = await fs.lstat(path).catch(() => undefined);
  return s?.isDirectory() ? s : undefined;
};
export class SnapshotStore {
  private constructor(
    readonly root: string,
    private key: Buffer,
  ) {}
  static folder = (storage: string) => join(storage, "snapshots", "v1");
  /**
   * The store; undefined without its key when not `create`. A new key drops
   * the folders sealed with the lost one, which nothing can read any more.
   */
  static async open(storage: string, secrets: Secrets, create: boolean) {
    const root = SnapshotStore.folder(storage);
    // Nothing was ever kept: the secret storage is not even asked.
    if (!create && !(await fs.lstat(root).catch(() => undefined)))
      return undefined;
    const held = await keyOf(secrets, KEY, create);
    if (!held) return undefined;
    if (create) await fs.mkdir(root, { recursive: true, mode: 0o700 });
    for (const d of [join(root, ".."), root])
      if (create || (await fs.lstat(d).catch(() => undefined)))
        ensure(await isFolder(d), STORE_FAILED);
    const store = new SnapshotStore(root, held.key);
    return { store, cleared: held.created ? await store.clear() : 0 };
  }
  /**
   * Whether copies could be stored now. Asked before a confirmation, so it
   * makes no key and removes nothing.
   */
  static async usable(storage: string, secrets: Secrets) {
    await secrets.get(KEY);
    const root = SnapshotStore.folder(storage);
    await fs.mkdir(root, { recursive: true, mode: 0o700 });
    return Boolean(
      (await isFolder(join(root, ".."))) && (await isFolder(root)),
    );
  }
  /** Removes every run; their number. Local files only. */
  static async clear(storage: string) {
    const root = SnapshotStore.folder(storage);
    if (!(await isFolder(join(root, ".."))) || !(await isFolder(root)))
      return 0;
    const all = await fs.readdir(root);
    for (const n of all)
      await fs.rm(join(root, n), { recursive: true, force: true });
    return all.length;
  }
  clear = () => SnapshotStore.clear(join(this.root, "..", ".."));
  /** Drops old runs, then the oldest until `need` bytes fit. Bytes free. */
  async purge(p: Policy, now: number, need = 0) {
    const all: { path: string; at: number; bytes: number }[] = [];
    for (const n of await fs.readdir(this.root).catch(() => [] as string[])) {
      const path = join(this.root, n);
      const s = await isFolder(path);
      const at = s?.mtimeMs ?? 0;
      const old =
        !s || (RUN.test(n) ? at < now - p.days * 864e5 : at < now - YOUNG);
      if (old) await fs.rm(path, { recursive: true, force: true });
      else all.push({ path, at, bytes: await size(path) });
    }
    all.sort((a, b) => a.at - b.at);
    const quota = p.quotaMiB * MIB;
    let used = all.reduce((n, x) => n + x.bytes, 0);
    // Not even an empty store could hold it: nothing is dropped for it.
    if (need > quota) return quota - used;
    for (const x of all) {
      if (used + need <= quota || x.at >= now - YOUNG) break;
      await fs.rm(x.path, { recursive: true, force: true });
      used -= x.bytes;
    }
    return quota - used;
  }
  /** All of it or nothing: the folder gets its name when it is complete. */
  async write(m: Manifest, bodies: Buffer[]) {
    const { runId } = m;
    ensure(RUN.test(runId), STORE_FAILED);
    const tmp = join(this.root, runId + ".tmp");
    let bytes = 0;
    const put = async (entry: string, plain: Buffer) => {
      const b = seal(this.key, aad(runId, entry), plain);
      bytes += b.length;
      await fs.writeFile(join(tmp, entry + ".bin"), b, {
        mode: 0o600,
        flag: "wx",
      });
    };
    try {
      await fs.mkdir(tmp, { mode: 0o700 });
      for (const [i, b] of bodies.entries()) await put(String(i), b);
      await put("m", Buffer.from(JSON.stringify(m)));
      await fs.rename(tmp, join(this.root, runId));
    } catch (cause) {
      await fs.rm(tmp, { recursive: true, force: true }).catch(() => {});
      throw new Shown(STORE_FAILED, { cause });
    }
    return bytes;
  }
  /**
   * The manifest of a run, checked against the target, project and files the
   * caller expects, and a reader for its bodies that checks every byte.
   */
  async read(
    runId: string,
    want: { target: SnapshotTarget; root: string; files: readonly string[] },
  ) {
    ensure(RUN.test(runId), GONE);
    const dir = join(this.root, runId);
    ensure(await fs.lstat(dir).catch(() => undefined), GONE);
    ensure(await isFolder(dir), DAMAGED);
    const open = async (entry: string) =>
      unseal(
        this.key,
        aad(runId, entry),
        await readRegular(join(dir, entry + ".bin")),
      );
    let m: Manifest;
    try {
      m = JSON.parse((await open("m")).toString("utf8"));
      for (const n of [...m.files.map((f) => f.path), ...m.absent]) {
        safe(n);
        ensure(want.files.includes(n), DAMAGED);
      }
      ensure(m.schema === 1 && m.runId === runId, DAMAGED);
    } catch (cause) {
      throw new Shown(DAMAGED, { cause });
    }
    const { target } = want;
    ensure(
      m.root === want.root &&
        (["system", "client", "bsp", "pkg"] as const).every(
          (k) => m.target[k] === target[k],
        ),
      OTHER,
    );
    const body = async (path: string) => {
      const f = m.files.find((x) => x.path === path);
      if (!f) return undefined;
      const b = await open(String(f.blob)).catch(() => undefined);
      ensure(
        b && b.length === f.size && hash(b) === f.raw && digest(b) === f.digest,
        DAMAGED,
      );
      return b;
    };
    return { manifest: m, body };
  }
}
const aad = (runId: string, entry: string) => ["FOS1", runId, entry].join("|");
async function size(dir: string) {
  let n = 0;
  for (const f of await fs.readdir(dir).catch(() => [] as string[]))
    n += (await fs.lstat(join(dir, f)).catch(() => undefined))?.size ?? 0;
  return n;
}

export type CaptureIn = {
  policy: Policy;
  remote?: string;
  /** The extension's own folder. */
  storage: string;
  secrets: Secrets;
  runId: string;
  target: SnapshotTarget;
  root: string;
  upload: readonly string[];
  /** SAP's files as planned. */
  index: Index;
  /** SAP's bytes of one of them. */
  read(name: string): Promise<Buffer | undefined>;
  isCancelled?(): boolean;
  report?(done: number, all: number): void;
  now: number;
  log(line: string): void;
};
/**
 * Copies what the run will overwrite, before its first write. Throws, with
 * nothing uploaded, when a file cannot be read, is no longer the one that
 * was planned with, does not fit or cannot be stored.
 */
export async function capture(
  o: CaptureIn,
): Promise<NonNullable<Entry["snapshot"]>> {
  const { policy, index } = o;
  const off = captures(policy, o.remote);
  if (off) return { state: "off", reason: off };
  const opened = await SnapshotStore.open(o.storage, o.secrets, true).catch(
    (cause) => {
      throw new Shown(STORE_FAILED, { cause });
    },
  );
  ensure(opened, STORE_FAILED);
  const { store, cleared } = opened;
  if (cleared)
    o.log(
      "Recovery snapshots: the key was gone; " +
        cleared +
        " stored " +
        (cleared === 1 ? "run was" : "runs were") +
        " removed.",
    );
  const names = o.upload.filter((n) => Object.hasOwn(index, n));
  const files: Kept[] = [],
    bodies: Buffer[] = [];
  const quota = policy.quotaMiB * MIB;
  let need = snapshotBytes([]);
  const tooBig = (free: number) =>
    "The recovery snapshot does not fit the quota (" +
    Math.ceil(need / MIB) +
    (need > quota ? " MiB or more needed, " : " MiB needed, ") +
    Math.max(0, Math.floor(free / MIB)) +
    " MiB free). Nothing was uploaded.";
  for (const n of names) {
    if (o.isCancelled?.()) throw new Cancelled();
    o.report?.(bodies.length, names.length);
    const b = await o.read(n).catch((cause) => {
      throw new Shown(unreadable(n), { cause });
    });
    ensure(b, unreadable(n));
    ensure(
      digest(b) === index[n],
      "SAP changed since the preview (" +
        printable(n) +
        "). Nothing was uploaded. Preview again.",
    );
    // Magic, IV and tag of each stored file.
    need += b.length + FILE_OVERHEAD;
    files.push({
      path: n,
      blob: bodies.length,
      raw: hash(b),
      size: b.length,
      digest: index[n],
    });
    bodies.push(b);
    if (need > quota) break;
  }
  const free = await store.purge(policy, o.now, need);
  ensure(need <= free, tooBig(free));
  const { system, client, bsp, pkg } = o.target;
  const bytes = await store.write(
    {
      schema: 1,
      runId: o.runId,
      target: { system, client, bsp, pkg },
      root: o.root,
      createdAt: new Date(o.now).toISOString(),
      files,
      absent: o.upload.filter((n) => !Object.hasOwn(index, n)),
    },
    bodies,
  );
  return { state: "complete", run: o.runId, bytes };
}
const unreadable = (n: string) =>
  "The previous version of " +
  printable(n) +
  " could not be read for the recovery snapshot. Nothing was uploaded.";

/** A history entry without anything that names a system, person or project. */
export function redact(e: Entry) {
  const [, commit = ""] = e.git.split(" ");
  return {
    ...(e.schema ? { schema: e.schema } : {}),
    mode: e.mode,
    source: e.source ?? "webapp",
    result: e.result,
    start: e.start,
    ...(e.end ? { end: e.end } : {}),
    target: {
      system: e.target.system === "SIM" ? "simulation" : "<system>",
      client: "<client>",
      user: "<user>",
      bsp: "<bsp>",
      pkg: "<package>",
      request: e.target.request ? "<request>" : "",
    },
    project: "<project>",
    git: {
      branch: "<branch>",
      commit: /^[0-9a-f]{40}$/.test(commit) ? commit : "",
    },
    planned: e.planned,
    completed: e.completed,
    failed: e.failed,
    uncertain: e.uncertain,
    ...(e.drift ? { changedByOthers: e.drift } : {}),
    ...(e.files ? { files: e.files } : {}),
    ...(e.created ? { created: e.created } : {}),
    ...(e.folders ? { folders: e.folders } : {}),
    ...(e.bspCreated === undefined ? {} : { applicationCreated: e.bspCreated }),
    snapshot: e.snapshot?.state ?? "off",
  };
}
/** The same report to read. */
export function reportText(r: ReturnType<typeof redact>) {
  const list = (title: string, names: readonly string[]) =>
    names.length
      ? ["", "## " + title, "", ...names.map((n) => "- `" + printable(n) + "`")]
      : [];
  return [
    "# Deployment report",
    "",
    "- Mode: " + r.mode,
    "- Source: " + r.source,
    "- Result: " + r.result,
    "- Started: " + r.start,
    ...(r.end ? ["- Ended: " + r.end] : []),
    "- Target: " +
      [
        r.target.system,
        r.target.client,
        r.target.bsp,
        r.target.pkg,
        r.target.request,
      ]
        .filter(Boolean)
        .join(" · "),
    "- Project: " +
      r.project +
      (r.git.commit ? ", commit " + r.git.commit : ""),
    "- Files: " + r.completed.length + " of " + r.planned.length + " uploaded",
    "- Recovery content: " + (r.snapshot === "complete" ? "stored" : "none"),
    ...list("Failed", r.failed),
    ...list("Uncertain", r.uncertain),
    ...list("Changed by others meanwhile", r.changedByOthers ?? []),
    ...(r.files
      ? [
          "",
          "## Files",
          "",
          "| File | Before | Intended | Observed |",
          "| --- | --- | --- | --- |",
          ...Object.entries(r.files).map(
            ([n, f]) =>
              "| `" +
              [
                printable(n) + "`",
                short(f.before),
                short(f.intended),
                f.observed === undefined ? "" : short(f.observed),
              ].join(" | ") +
              " |",
          ),
        ]
      : list("Planned", r.planned)),
    "",
  ].join("\n");
}
export const short = (d: string | null) =>
  d === null ? "not on SAP" : /^[0-9a-f]{64}$/.test(d) ? d.slice(0, 12) : d;

// Reserve metadata space and the magic, IV and tag per stored file.
const FILE_OVERHEAD = 32;
export function snapshotBytes(sizes: number[]) {
  return sizes.reduce((total, size) => total + size + FILE_OVERHEAD, 4096);
}
