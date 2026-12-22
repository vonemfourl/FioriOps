// The text files of a project as they were when it and SAP last agreed: the
// common version a merge needs. Kept only when the user asked for it, outside
// the project, encrypted, for a limited time. A copy that is missing, old,
// damaged or of another application is simply not there.
import * as fs from "node:fs/promises";
import { createHmac, randomBytes } from "node:crypto";
import { join } from "node:path";
import type { Secrets } from "./connections";
import { digest, hash, isText, preload, safe } from "./build";
import { keyOf, seal, unseal } from "./vault";

export const CONTENT_DIR = "content-v1";
export const QUOTA = 100 * 1024 * 1024;
export const DAYS = 90;
export const MAX_FILE = 1024 * 1024;
const KEY = "fioriops.content.key.v1";
const SHA = /^[0-9a-f]{64}$/;

/** The target a copy belongs to; two folders or clients never share one. */
export type Scope = {
  root: string;
  system: string;
  client: string;
  bsp: string;
};
/** Checked beside the scope: a BSP can move or hold another application. */
export type Meta = {
  /** "" when not known, as after an import. */
  pkg: string;
  app: string;
};
type Item = { digest: string; sha: string; size: number; at: number };
type Manifest = Meta & { entries: Record<string, Item> };
const scopeKey = (s: Scope) =>
  hash(JSON.stringify([CONTENT_DIR, s.root, s.system, s.client, s.bsp]));
const fits = (m: Manifest, x: Meta) =>
  m.app === x.app && (!m.pkg || !x.pkg || m.pkg === x.pkg);

export class ContentStore {
  readonly dir: string;
  private opened?: Promise<Buffer>;
  /** One change of the folder after the other. */
  private last: Promise<unknown> = Promise.resolve();
  constructor(
    storage: string,
    private secrets: Secrets,
    private now = () => Date.now(),
  ) {
    this.dir = join(storage, CONTENT_DIR);
  }
  /** Keeps the text files whose digest is the one in `agreed`. */
  record(
    scope: Scope,
    meta: Meta,
    files: Iterable<[string, Buffer]>,
    agreed: Record<string, string>,
  ) {
    return this.turn(async () => {
      const key = await this.key(),
        k = scopeKey(scope);
      const old = await this.manifest(key, k);
      const m: Manifest =
        old && fits(old, meta)
          ? { ...old, pkg: meta.pkg || old.pkg }
          : { ...meta, entries: {} };
      const entries = new Map(Object.entries(m.entries));
      for (const [n, b] of files) {
        if (!keeps(n, b) || !Object.hasOwn(agreed, n)) continue;
        const d = digest(b);
        if (d !== agreed[n]) continue;
        const sha = hash(b);
        await this.put(this.blob(key, sha), seal(key, "b|" + sha, b), true);
        entries.set(n, { digest: d, sha, size: b.length, at: this.now() });
      }
      m.entries = Object.fromEntries(entries);
      await this.save(key, k, m);
      await this.trim(key);
    });
  }
  /** The bytes of this path at this digest, checked; undefined: none. */
  async base(scope: Scope, meta: Meta, path: string, want: string) {
    const key = await this.key(false);
    const m = key && (await this.manifest(key, scopeKey(scope)));
    if (!m || !fits(m, meta) || !Object.hasOwn(m.entries, path))
      return undefined;
    const e = m.entries[path];
    if (e.digest !== want || this.old(e)) return undefined;
    const file = this.blob(key, e.sha);
    try {
      const b = unseal(key, "b|" + e.sha, await read(file));
      return hash(b) === e.sha && digest(b) === want ? b : undefined;
    } catch {
      await fs.rm(file, { force: true }).catch(() => {});
      return undefined;
    }
  }
  /** Which paths have a copy at a digest; the copies are not read. */
  async has(scope: Scope, meta: Meta) {
    const key = await this.key(false);
    const m = key && (await this.manifest(key, scopeKey(scope)));
    return (path: string, want: string | undefined) =>
      !!m &&
      want !== undefined &&
      fits(m, meta) &&
      Object.hasOwn(m.entries, path) &&
      m.entries[path].digest === want &&
      !this.old(m.entries[path]);
  }
  async usage() {
    const all = await Promise.all(
      (await names(join(this.dir, "blobs"))).map((f) =>
        fs.stat(join(this.dir, "blobs", f)).then(
          (s) => s.size,
          () => 0,
        ),
      ),
    );
    return { files: all.length, bytes: all.reduce((x, y) => x + y, 0) };
  }
  /** Drops what is too old, then the oldest over the quota. */
  purge() {
    return this.turn(async () => {
      const key = await this.key(false);
      if (key) await this.trim(key);
    });
  }
  clear() {
    return this.turn(async () => {
      this.opened = undefined;
      await fs.rm(this.dir, { recursive: true, force: true });
    });
  }

  private old = (e: Item) => e.at < this.now() - DAYS * 864e5;
  private turn<T>(work: () => Promise<T>): Promise<T> {
    const run = this.last.then(work);
    this.last = run.catch(() => {});
    return run;
  }
  private key(create: false): Promise<Buffer | undefined>;
  private key(): Promise<Buffer>;
  private async key(create = true) {
    if (!this.opened) {
      const k = await keyOf(this.secrets, KEY, create);
      if (!k) return undefined;
      // What an earlier key sealed cannot be read any more.
      if (k.created) await fs.rm(this.dir, { recursive: true, force: true });
      this.opened = Promise.resolve(k.key);
    }
    return this.opened;
  }
  /** Named by a keyed hash: the plain one would tell which file it is. */
  private blob = (key: Buffer, sha: string) =>
    join(
      this.dir,
      "blobs",
      createHmac("sha256", key).update(sha).digest("hex"),
    );
  private async manifest(key: Buffer, k: string) {
    try {
      const m = JSON.parse(
        unseal(key, "s|" + k, await read(join(this.dir, "scopes", k))).toString(
          "utf8",
        ),
      ) as Manifest;
      return {
        ...m,
        entries: Object.fromEntries(
          Object.entries(m.entries).filter(([, e]) => SHA.test(e.sha)),
        ),
      };
    } catch {
      return undefined;
    }
  }
  private save = (key: Buffer, k: string, m: Manifest) =>
    this.put(
      join(this.dir, "scopes", k),
      seal(key, "s|" + k, Buffer.from(JSON.stringify(m))),
    );
  private async put(file: string, bytes: Buffer, once = false) {
    if (once && (await read(file).catch(() => undefined))) return;
    await fs.mkdir(join(file, ".."), { recursive: true, mode: 0o700 });
    const tmp = file + "." + randomBytes(4).toString("hex") + ".tmp";
    try {
      await fs.writeFile(tmp, bytes, { flag: "wx", mode: 0o600 });
      await fs.rename(tmp, file);
    } finally {
      await fs.rm(tmp, { force: true });
    }
  }
  private async trim(key: Buffer) {
    const scopes = new Map<string, Manifest>();
    for (const k of await names(join(this.dir, "scopes"))) {
      const m = SHA.test(k) ? await this.manifest(key, k) : undefined;
      if (m) scopes.set(k, m);
      else await fs.rm(join(this.dir, "scopes", k), { force: true });
    }
    // Newest first; a blob counts once, however many paths hold it.
    const all = [...scopes]
      .flatMap(([k, m]) =>
        Object.entries(m.entries).map(([n, e]) => ({ k, n, e })),
      )
      .sort((x, y) => y.e.at - x.e.at);
    const used = new Set<string>(),
      changed = new Set<string>();
    let bytes = 0;
    for (const { k, n, e } of all) {
      const more = used.has(e.sha) ? 0 : e.size;
      if (this.old(e) || bytes + more > QUOTA) {
        delete scopes.get(k)!.entries[n];
        changed.add(k);
        continue;
      }
      bytes += more;
      used.add(e.sha);
    }
    for (const k of changed) {
      const m = scopes.get(k)!;
      if (Object.keys(m.entries).length) await this.save(key, k, m);
      else await fs.rm(join(this.dir, "scopes", k), { force: true });
    }
    const keep = new Set([...used].map((sha) => this.blob(key, sha)));
    for (const f of await names(join(this.dir, "blobs")))
      if (!keep.has(join(this.dir, "blobs", f)))
        await fs.rm(join(this.dir, "blobs", f), { force: true });
  }
}
/** Whether a copy of this file is kept at all. */
export function keeps(n: string, b: Buffer) {
  try {
    safe(n);
  } catch {
    return false;
  }
  return n !== preload && b.length <= MAX_FILE && isText(n, b);
}
const names = (dir: string) => fs.readdir(dir).catch(() => [] as string[]);
/** A regular file's bytes; a link in its place is refused. */
async function read(file: string) {
  const h = await fs.open(
    file,
    fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW ?? 0),
  );
  try {
    if (!(await h.stat()).isFile() || (await fs.lstat(file)).isSymbolicLink())
      throw Error("Not a regular file");
    return await h.readFile();
  } finally {
    await h.close();
  }
}
