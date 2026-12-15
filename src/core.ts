import {
  Cancelled,
  check,
  hash,
  digest,
  digests,
  preload,
  safe,
  Files,
} from "./build";
import type { IsCancelled } from "./build";
import { PACKAGE_RE } from "./cts";
export type Index = Record<string, string>;
export type Base = { index: Index; build: string };
export type Target = {
  system: string;
  client: string;
  bsp: string;
  pkg: string;
  request: string;
  user: string;
};
export const key = (t: Target, root = "") =>
  hash(JSON.stringify([t.system, t.client, t.bsp, root]));
export interface RepositoryAdapter {
  /** Reject an unsuitable target (package, lock, request, name). */
  validate(t: Target): Promise<void>;
  /**
   * Authoritative path → SHA-256 snapshot; must reject when incomplete.
   * With isCancelled, a cancel between two reads rejects with Cancelled.
   */
  inventory(isCancelled?: IsCancelled): Promise<Index>;
  /** SHA-256 of one remote file, undefined when absent. */
  digest(name: string): Promise<string | undefined>;
  /** One conditional write; expected undefined means "must be absent". */
  put(name: string, bytes: Buffer, expected: string | undefined): Promise<void>;
}
export function plan(
  files: Files,
  build: string,
  remote: Index,
  base?: Base,
  full = false,
) {
  const index = digests(files),
    old = new Map(Object.entries(base?.index ?? {})),
    current = new Map(Object.entries(remote));
  const added: string[] = [],
    modified: string[] = [],
    unchanged: string[] = [],
    deleted: string[] = [],
    conflicts: string[] = [],
    upload: string[] = [];
  for (const [name, digest] of Object.entries(index)) {
    safe(name);
    const before = old.get(name),
      actual = current.get(name);
    if (actual !== before && actual !== digest) conflicts.push(name);
    if (name === preload) continue;
    (!before ? added : before !== digest ? modified : unchanged).push(name);
    if (full || actual !== digest) upload.push(name);
  }
  for (const [n, h] of old)
    if (!files.has(n)) {
      deleted.push(n);
      if (current.has(n) && current.get(n) !== h) conflicts.push(n);
    }
  for (const n of current.keys())
    if (!files.has(n) && !old.has(n)) deleted.push(n);
  check(files.has(preload), "Missing preload");
  if (
    full ||
    upload.length ||
    build !== base?.build ||
    [...old.keys()].some((n) => !files.has(n)) ||
    current.get(preload) !== index[preload] ||
    added.length ||
    modified.length
  )
    upload.push(preload);
  return {
    added,
    modified,
    unchanged,
    deleted,
    conflicts,
    upload,
    bytes: upload.reduce((s, n) => s + files.get(n)!.length, 0),
    next: { index, build },
    remote,
    full,
    needsFull: !base && !full,
  };
}
export type Journal = {
  completed: string[];
  failed: string[];
  uncertain: string[];
  result: string;
};
export async function deploy(
  repo: RepositoryAdapter,
  t: Target,
  files: Files,
  p: ReturnType<typeof plan>,
  j: Journal,
  save: () => Promise<void>,
  /**
   * Asked before the reads that precede the first write and between two
   * files. A write in progress is never aborted: that file is uploaded and
   * read back first. Not asked during the final verification.
   */
  isCancelled: IsCancelled = () => false,
) {
  check(!p.needsFull, "Missing baseline. Reconcile or select full.");
  check(
    !p.conflicts.length || p.full,
    "Remote conflict. Inspect before explicit full deployment.",
  );
  // Saved before it is thrown, so the record is there whatever happens next.
  const stop = async () => {
    j.result = "Cancelled";
    await save();
    return new Cancelled();
  };
  await repo.validate(t);
  const before = await repo.inventory(isCancelled).catch(async (e) => {
    throw e instanceof Cancelled ? await stop() : e;
  });
  check(sameIndex(before, p.remote), "Remote changed. Preview again.");
  await save();
  for (const n of p.upload) {
    if (isCancelled()) throw await stop();
    j.uncertain = [n];
    await save();
    try {
      const b = files.get(n)!;
      check(digest(b) === p.next.index[n], "Source changed");
      await repo.put(
        n,
        b,
        Object.hasOwn(p.remote, n) ? p.remote[n] : undefined,
      );
      check((await repo.digest(n)) === digest(b), "Readback mismatch");
      j.completed.push(n);
      j.uncertain = [];
    } catch (cause) {
      const actual = await repo.digest(n).catch(() => "unknown");
      if (actual === p.next.index[n]) {
        j.completed.push(n);
        j.uncertain = [];
      } else if (actual === p.remote[n]) {
        j.failed.push(n);
        j.uncertain = [];
      }
      j.result = "Interrupted";
      await save();
      throw Error("Upload interrupted. Reconcile before retry.", { cause });
    }
    await save();
  }
  const end = await repo.inventory();
  check(
    Object.entries(p.next.index).every(([n, h]) => end[n] === h),
    "Final verification failed",
  );
  j.result = "Verified";
  await save();
  return p.next;
}
/**
 * What the user is told after a cancel. Component-preload.js is uploaded
 * last, so a cancelled run has never replaced it.
 */
export function cancelText(
  done: number,
  total: number,
  bsp: string,
  hadPreload: boolean,
) {
  const count =
    "Cancelled. " +
    done +
    " of " +
    total +
    (total === 1 ? " file" : " files") +
    (done === 1 ? " was" : " were") +
    " uploaded to " +
    bsp;
  if (!done) return count + ". Nothing was changed there.";
  return (
    count +
    (done === 1 ? " and stays" : " and stay") +
    " there: cancelling does not undo uploads. " +
    (hadPreload
      ? "The app may still run the previous " + preload
      : "The app has no " + preload + " yet and is incomplete") +
    " until you finish the deployment."
  );
}
/**
 * Milliseconds one simulated upload takes, so that the progress and Cancel
 * of a practice run can be seen: about ten seconds for the whole run, at most
 * 0.8 s per file. Simulation only; nothing paces a live deployment.
 */
export const simPace = (uploads: number) =>
  Math.round(Math.min(800, Math.max(20, 10000 / Math.max(uploads, 1))));
export const packages = [
  { label: "ZFIORI", description: "Gateway applications" },
  { label: "$TMP", description: "Local objects" },
];
export function createTransport(
  description: string,
  user: string,
  pkg: string,
) {
  check(description.trim() && pkg !== "$TMP", "Invalid transport");
  return {
    label: "SIMK" + Date.now(),
    description,
    user,
    pkg,
    status: "Modifiable",
    type: "Workbench",
    task: user,
    target: "SIM-QA",
  };
}
export type Transport = ReturnType<typeof createTransport>;
/** Cap on the simulated file content kept per BSP (base64 characters). */
export const SIM_BODY_CHARS = 4 * 1024 * 1024;
export const NO_SIM_BODY =
  "No simulated content for this file. Deploy it again in Simulation.";
export class Simulator implements RepositoryAdapter {
  constructor(
    public pkg: string,
    public description: string,
    public requests: Transport[],
    public index: Index = {},
    public locked = false,
    /** Received file content, base64 by path, so it can be compared later. */
    public bodies: Record<string, string> = {},
    private cap = SIM_BODY_CHARS,
    /** Milliseconds one simulated upload takes (see simPace). */
    public pace = 0,
  ) {}
  async validate(t: Target) {
    check(
      /^Z[A-Z0-9_]{1,14}$/.test(t.bsp) && this.description.trim(),
      "Invalid BSP name or description",
    );
    check(!this.locked, "BSP locked");
    check(
      // The simulation has every package: the two it lists and the one a
      // project's fdm.config.json names.
      t.pkg === this.pkg && PACKAGE_RE.test(t.pkg),
      "Package mismatch",
    );
    if (t.pkg !== "$TMP") {
      const r = this.requests.find((x) => x.label === t.request);
      check(
        r?.status === "Modifiable" &&
          r.type === "Workbench" &&
          r.task === t.user &&
          r.pkg === t.pkg,
        "Released or unsuitable transport. Check task and package.",
      );
    }
  }
  async inventory() {
    return { ...this.index };
  }
  async digest(n: string) {
    return Object.hasOwn(this.index, n) ? this.index[n] : undefined;
  }
  async put(n: string, b: Buffer, expected?: string) {
    safe(n);
    if (this.pace) await new Promise((done) => setTimeout(done, this.pace));
    check(this.index[n] === expected, "Remote conflict");
    this.index[n] = digest(b);
    delete this.bodies[n];
    const body = b.toString("base64");
    if (
      Object.values(this.bodies).reduce((s, x) => s + x.length, body.length) <=
      this.cap
    )
      this.bodies[n] = body;
  }
  /**
   * Content of one simulated file, undefined when the BSP has no such file.
   * Rejects when the content was not kept (over the cap, or deployed before
   * content was stored) or no longer matches the index.
   */
  body(n: string) {
    if (!Object.hasOwn(this.index, n)) return undefined;
    const s = Object.hasOwn(this.bodies, n) ? this.bodies[n] : undefined;
    const b = typeof s === "string" ? Buffer.from(s, "base64") : undefined;
    check(b && digest(b) === this.index[n], NO_SIM_BODY);
    return b;
  }
}

export function matches(remote: Index, next: Base) {
  return Object.entries(next.index).every(
    ([name, digest]) => remote[name] === digest,
  );
}

/** Order-independent equality of two indexes. */
export function sameIndex(a: Index, b: Index) {
  const ka = Object.keys(a),
    kb = Object.keys(b);
  return (
    ka.length === kb.length &&
    ka.every((k) => Object.hasOwn(b, k) && a[k] === b[k])
  );
}
