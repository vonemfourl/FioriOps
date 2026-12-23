import {
  Cancelled,
  check,
  Shown,
  ensure,
  hash,
  digest,
  digests,
  isText,
  preload,
  safe,
  Files,
  bundleInput,
} from "./build";
import type { IsCancelled } from "./build";
import { PACKAGE_RE } from "./cts";
import { MAX_NODES, MAX_TOTAL_BYTES } from "./filestore";
import { ConnectionChanged, printable, WriteRefused } from "./names";
import { MAX_BYTES } from "./session";
import { classifyAll } from "./sync";
export type Index = Record<string, string>;
export type Base = {
  index: Index;
  build: string;
  /** SAP's preload digest when the last conflicting source was pulled. */
  preload?: string;
  /**
   * SAP's digests of the conflicts settled with Keep Local since the last
   * deployment: uploading them replaces what someone else wrote.
   */
  yours?: Index;
  /** SAP's digests, then, of its files that were not in the project. */
  kept?: Index;
  /** Where the application lived in the BSP on SAP: "", "webapp/" or "WebContent/". */
  folder?: string;
};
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
/**
 * What an inventory found besides the digests: bytes per file as read, every
 * folder of the application, and how many files and folders the BSP has
 * outside it.
 */
export type Layout = {
  sizes: Record<string, number>;
  folders: string[];
  beyond?: number;
};
export interface RepositoryAdapter {
  /**
   * Where the application is in the BSP after inventory(): "" or "webapp/"
   * (filestore appFolder). Every name here is relative to it.
   */
  readonly folder?: string;
  /** Reject an unsuitable target (package, lock, request, name). */
  validate(t: Target): Promise<void>;
  /**
   * Authoritative path → SHA-256 snapshot; must reject when incomplete.
   * With isCancelled, a cancel between two reads rejects with Cancelled.
   */
  inventory(isCancelled?: IsCancelled): Promise<Index>;
  /** Sizes and folders of the last complete inventory(). */
  layout(): Layout;
  /** SHA-256 of one remote file, undefined when absent. */
  digest(name: string): Promise<string | undefined>;
  /** One conditional write; expected undefined means "must be absent". */
  put(name: string, bytes: Buffer, expected: string | undefined): Promise<void>;
}
/**
 * Whether SAP's changed preload may be replaced, or stays a conflict together
 * with the modules the project lacks. Moves the names in `conflicts`.
 */
function settlePreload(x: {
  files: Files;
  index: Index;
  old: Map<string, string>;
  current: Map<string, string>;
  base: Base | undefined;
  full: boolean;
  approved: readonly string[];
  inBundle: (n: string) => boolean;
  conflicts: string[];
}) {
  const { files, index, old, current, base, conflicts } = x;
  // A teammate's deployment changes the preload too. It is generated: when
  // it is the only conflict and SAP has other sources that equal the
  // project's, or the last conflicting source was just pulled, the one
  // built here replaces it, named in the confirmation.
  const theirPreload =
    !x.full && !x.approved.includes(preload) && conflicts.includes(preload);
  const replaceable =
    theirPreload &&
    conflicts.length === 1 &&
    ((base?.preload && current.get(preload) === base.preload) ||
      Object.entries(index).some(
        ([n, h]) => n !== preload && current.get(n) === h && old.get(n) !== h,
      ));
  // A module that SAP got since the last deployment and the project lacks may
  // be in SAP's preload, and would be missing in the one built here: then the
  // preload stays a conflict, with that module. It is listed beside other
  // conflicting sources too, so that pulling them all is enough.
  const kept = new Map(Object.entries(base?.kept ?? {}));
  const lacking = [...current]
    .filter(
      ([n, h]) =>
        !files.has(n) &&
        !conflicts.includes(n) &&
        x.inBundle(n) &&
        h !== (old.get(n) ?? kept.get(n)),
    )
    .map(([n]) => n)
    .sort();
  const replaced: string[] = [],
    unbundled: string[] = [];
  if (replaceable || (theirPreload && conflicts.length > 1)) {
    unbundled.push(...lacking);
    if (unbundled.length) conflicts.push(...unbundled);
    else if (replaceable) replaced.push(conflicts.pop()!);
  }
  return { replaced, unbundled, lacking };
}
export function plan(
  files: Files,
  build: string,
  remote: Index,
  base?: Base,
  full = false,
  /** Files confirmed to overwrite: an approved preload is never replaced. */
  approved: readonly string[] = [],
  /** Whether a file of this name may be part of a preload. */
  inBundle: (n: string) => boolean = bundleInput(),
  o: {
    /** Compared directly with SAP: `base` is no common history. */
    direct?: boolean;
    /** The build has inputs this cannot tell: any remote change blocks. */
    strict?: boolean;
  } = {},
) {
  const index = digests(files),
    old = new Map(Object.entries(base?.index ?? {})),
    current = new Map(Object.entries(remote));
  const added: string[] = [],
    modified: string[] = [],
    unchanged: string[] = [],
    deleted: string[] = [],
    conflicts: string[] = [],
    remoteChanged: string[] = [],
    upload: string[] = [];
  const common = o.direct ? undefined : base?.index;
  const states = classifyAll({
    local: index,
    remote,
    common,
    kept: base?.kept,
  });
  // SAP's preload changed too: a whole deployment by others, not one file.
  const sapPreload = current.get(preload);
  const strict =
    full ||
    o.strict ||
    (sapPreload !== old.get(preload) && sapPreload !== index[preload]);
  for (const [name, digest] of Object.entries(index)) {
    safe(name);
    const before = old.get(name),
      actual = current.get(name);
    // Changed on SAP since the baseline, and not to the local content.
    const differs = actual !== before && actual !== digest;
    // Confirmed to overwrite once, and changed since: to be reviewed again.
    if (differs && approved.includes(name))
      states.set(name, { state: "conflict", kind: "edit-edit" });
    // Only SAP's changed and it is in no preload: it stays as it is there.
    const theirs =
      differs &&
      !strict &&
      name !== preload &&
      states.get(name)?.state === "remote" &&
      !inBundle(name);
    const conflict = differs && !theirs;
    if (conflict) conflicts.push(name);
    if (name === preload) continue;
    if (theirs) {
      remoteChanged.push(name);
      continue;
    }
    // What changed locally since the baseline.
    if (!before) added.push(name);
    else if (before !== digest) modified.push(name);
    // What SAP holds now: a conflict is neither an upload nor unchanged
    // unless the deployment is Full.
    if (full || (!conflict && actual !== digest)) upload.push(name);
    else if (!conflict) unchanged.push(name);
  }
  for (const [n, h] of old)
    if (!files.has(n) && current.has(n)) {
      deleted.push(n);
      if (current.get(n) !== h) conflicts.push(n);
    }
  for (const n of current.keys())
    if (!files.has(n) && !old.has(n))
      (!full && states.get(n)?.state === "remote"
        ? remoteChanged
        : deleted
      ).push(n);
  check(files.has(preload), "Missing preload");
  const { replaced, unbundled, lacking } = settlePreload({
    files,
    index,
    old,
    current,
    base,
    full,
    approved,
    inBundle,
    conflicts,
  });
  // Any other preload changed on SAP is a conflict: only Full writes it.
  if (!full && conflicts.includes(preload)) return result();
  // The generated preload goes up when SAP's differs from the one built now,
  // or SAP has none, never because of how it came about. Without a baseline
  // the plan needs Full, which uploads everything.
  if (full || !base || current.get(preload) !== index[preload])
    upload.push(preload);
  return result();
  function result() {
    const kept = Object.fromEntries(
      [...current].filter(([n]) => !files.has(n)),
    );
    return {
      added,
      modified,
      unchanged,
      deleted,
      conflicts,
      /** Changed on SAP only; neither uploaded nor in the way. */
      remoteChanged: remoteChanged.filter((n) => !conflicts.includes(n)),
      states,
      /** SAP has files and nothing tells who changed them. */
      noCommon: !common && current.size > 0,
      replaced,
      unbundled,
      /** Modules new or changed on SAP since then that the project lacks. */
      lacking,
      upload,
      bytes: upload.reduce((s, n) => s + files.get(n)!.length, 0),
      next: {
        index,
        build,
        kept,
      },
      remote,
      full,
      needsFull: !base && !full,
    };
  }
}
/** Whether two baselines say the same, files kept on SAP included. */
export const sameBase = (x: Base | undefined, y: Base) =>
  !!x &&
  x.build === y.build &&
  (x.folder ?? "") === (y.folder ?? "") &&
  sameIndex(x.index, y.index) &&
  sameIndex(x.kept ?? {}, y.kept ?? {});
/** SAP's digests of files confirmed to be overwritten; null: not on SAP. */
export type Overwrites = Record<string, string | null>;
/**
 * Per file the user confirmed to overwrite: SAP's digest then (null: absent)
 * and the one to write (null: not in the project).
 */
export type Approved = Record<
  string,
  { before: string | null; intended: string | null }
>;
/** The approvals of a history entry; up to 0.3.6 it held SAP's digests only. */
export function approvals(e: {
  approved?: Approved;
  overwrites?: Overwrites;
}): Approved {
  const text = (v: unknown) => (typeof v === "string" ? v : null);
  return Object.fromEntries(
    e.approved
      ? Object.entries(e.approved).map(([n, x]) => [
          n,
          { before: text(x?.before), intended: text(x?.intended) },
        ])
      : Object.entries(e.overwrites ?? {}).map(([n, h]) => [
          n,
          { before: text(h), intended: null },
        ]),
  );
}
const held = (index: Index, n: string) =>
  Object.hasOwn(index, n) ? index[n] : null;
/** The approval to overwrite `names` as SAP and the project hold them now. */
export const approvedNow = (
  names: readonly string[],
  remote: Index,
  local: Index,
): Approved =>
  Object.fromEntries(
    names.map((n) => [
      n,
      { before: held(remote, n), intended: held(local, n) },
    ]),
  );
/**
 * What a retry plans each approved file against: SAP's version at the
 * approval, or the project's file once that changed. Any other version on
 * SAP is then a conflict.
 */
export const consent = (approved: Approved, local: Index): Overwrites =>
  Object.fromEntries(
    Object.entries(approved).map(([n, x]) => {
      const l = held(local, n);
      return [n, l !== null && l !== x.intended ? l : x.before];
    }),
  );
/** The approved files this plan uploads over the version approved then. */
export const approvedUploads = (
  p: { upload: readonly string[]; remote: Index },
  approved: Approved,
) =>
  Object.keys(approved).filter(
    (n) => p.upload.includes(n) && held(p.remote, n) === approved[n].before,
  );
/**
 * The baseline for continuing a deployment whose overwriting was confirmed:
 * every confirmed file is compared with the value given for it, so any
 * change since is a conflict.
 */
export function confirmed(base: Base, asked: Overwrites): Base {
  const index = new Map(Object.entries(base.index));
  for (const [n, h] of Object.entries(asked))
    if (h === null) index.delete(n);
    else index.set(n, h);
  return { ...base, index: Object.fromEntries(index) };
}
export type FileRecord = {
  before: string | null;
  intended: string;
  observed?: string;
};
export type Journal = {
  writeRefused?: true;
  completed: string[];
  failed: string[];
  uncertain: string[];
  result: string;
  /**
   * Digests of each planned file: on SAP before the run (null: not there),
   * as uploaded, and as read back, or "unknown" when SAP did not answer.
   */
  files?: Record<string, FileRecord>;
  /** Verified, but these files, not part of the run, changed on SAP meanwhile. */
  drift?: string[];
  /** Stopped before the first write: nothing is left to continue. */
  unsent?: true;
};
/** Every file is uploaded and read back, but the final check was cancelled. */
export class Unverified extends Error {
  constructor() {
    super("Unverified");
  }
}
export const unverifiedText = (bsp: string) =>
  "Uploaded, not verified: every file was read back after its upload, but the final check of " +
  bsp +
  " was cancelled. Run Continue Deployment to verify.";
/** Pulled or merged: these files no longer replace someone else's version. */
export const settledWith = (base: Base, names: readonly string[]): Base =>
  base.yours
    ? {
        ...base,
        yours: Object.fromEntries(
          Object.entries(base.yours).filter(([n]) => !names.includes(n)),
        ),
      }
    : base;
/** The files that two inventories do not hold alike. */
const differing = (a: Index, b: Index) =>
  [...new Set([...Object.keys(a), ...Object.keys(b)])]
    .filter((n) => held(a, n) !== held(b, n))
    .sort();
/** Files of this plan whose version on SAP is another's and is replaced. */
export const overwritten = (
  p: Pick<
    ReturnType<typeof plan>,
    "conflicts" | "replaced" | "upload" | "remote"
  >,
  approved: Approved,
  yours: Index = {},
  /** Files of the run being continued: SAP may hold neither version. */
  run: Record<string, FileRecord> = {},
) => [
  ...new Set([
    ...p.conflicts,
    ...p.replaced,
    ...approvedUploads(p, approved),
    ...Object.keys(yours).filter(
      (n) => p.upload.includes(n) && held(p.remote, n) === yours[n],
    ),
    ...Object.keys(run).filter(
      (n) =>
        p.upload.includes(n) &&
        Object.hasOwn(p.remote, n) &&
        ![run[n].before, run[n].intended].includes(p.remote[n]),
    ),
  ]),
];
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
   * read back first. The final verification asks verifyCancelled instead,
   * between two reads.
   */
  isCancelled: IsCancelled = () => false,
  verifyCancelled?: IsCancelled,
) {
  ensure(!p.needsFull, "Missing baseline. Reconcile or select full.");
  ensure(
    !p.conflicts.length || p.full,
    "Remote conflict. Inspect before explicit full deployment.",
  );
  // Saved before it is thrown, so the record is there whatever happens next.
  const observed = (n: string, d = "unknown") => {
    if (j.files?.[n]) j.files[n].observed = d;
  };
  const stop = async () => {
    j.result = "Cancelled";
    await save();
    return new Cancelled();
  };
  await repo.validate(t);
  const before = await repo.inventory(isCancelled).catch(async (e) => {
    throw e instanceof Cancelled ? await stop() : e;
  });
  const moved = differing(before, p.remote);
  if (moved.length) {
    j.unsent = true;
    await save();
    throw new Shown(
      "Remote changed: " +
        printable(moved[0]) +
        (moved.length > 1 ? " and " + (moved.length - 1) + " more" : "") +
        ". Nothing was uploaded. Preview again.",
    );
  }
  await save();
  for (const n of p.upload) {
    if (isCancelled()) throw await stop();
    j.uncertain = [n];
    await save();
    try {
      const b = files.get(n)!;
      ensure(digest(b) === p.next.index[n], "Source changed");
      await repo.put(
        n,
        b,
        Object.hasOwn(p.remote, n) ? p.remote[n] : undefined,
      );
      ensure((await repo.digest(n)) === digest(b), "Readback mismatch");
      observed(n, digest(b));
      j.completed.push(n);
      j.uncertain = [];
    } catch (cause) {
      if (cause instanceof WriteRefused) j.writeRefused = true;
      const actual = await repo.digest(n).catch(() => "unknown");
      observed(n, actual ?? "missing");
      if (actual === p.next.index[n]) {
        j.completed.push(n);
        j.uncertain = [];
      } else if (actual === p.remote[n]) {
        j.failed.push(n);
        j.uncertain = [];
      }
      j.result = "Interrupted";
      await save();
      if (cause instanceof ConnectionChanged) throw cause;
      throw new Shown(
        "Upload interrupted. The run stopped at " +
          printable(n) +
          ". Run Continue Deployment to upload the rest.",
        { cause },
      );
    }
    await save();
  }
  const end = await repo.inventory(verifyCancelled).catch(async (e) => {
    if (!(e instanceof Cancelled)) throw e;
    j.result = "Unverified";
    await save();
    throw new Unverified();
  });
  const theirs = new Set(p.remoteChanged);
  ensure(
    Object.entries(p.next.index).every(
      ([n, h]) => end[n] === (theirs.has(n) ? p.remote[n] : h),
    ),
    "Final verification failed",
  );
  const drift = [...new Set([...Object.keys(before), ...Object.keys(end)])]
    .filter((n) => !Object.hasOwn(p.next.index, n) && before[n] !== end[n])
    .sort();
  if (drift.length) j.drift = drift;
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
  /** Stored size of each simulated upload, kept with the index. */
  sizes: Record<string, number> = {};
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
    /** Preview and planning: reads only, no transport request yet. */
    public readOnly = false,
  ) {}
  async validate(t: Target) {
    check(
      /^Z[A-Z0-9_]{1,14}$/.test(t.bsp) && this.description.trim(),
      "Invalid BSP name or description",
    );
    check(!this.locked, "BSP locked");
    ensure(
      // The simulation has every package: the two it lists and the one a
      // project's fdm.config.json names.
      t.pkg === this.pkg && PACKAGE_RE.test(t.pkg),
      "Package mismatch",
    );
    if (t.pkg !== "$TMP" && !(this.readOnly && !t.request)) {
      const r = this.requests.find((x) => x.label === t.request);
      ensure(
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
  layout() {
    return { sizes: this.sizes, folders: [] };
  }
  async digest(n: string) {
    return Object.hasOwn(this.index, n) ? this.index[n] : undefined;
  }
  async put(n: string, b: Buffer, expected?: string) {
    safe(n);
    ensure(!this.readOnly, "Preview only: nothing is uploaded");
    // As the live writer: SAP stores no empty files.
    ensure(b.length > 0, "Empty files are not supported");
    if (this.pace) await new Promise((done) => setTimeout(done, this.pace));
    ensure(this.index[n] === expected, "Remote conflict");
    this.index[n] = digest(b);
    this.sizes[n] = storedSize(n, b);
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
    ensure(b && digest(b) === this.index[n], NO_SIM_BODY);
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

/**
 * What a preview showed, so that its Deploy button deploys exactly that plan
 * or nothing. No credentials and no file content: names and digests only.
 */
export type Review = {
  id: string;
  /** Real path of the project. */
  root: string;
  /** Profile id, or SIMULATION. */
  conn: string;
  /** Endpoint URL, or SIM. */
  system: string;
  client: string;
  user: string;
  bsp: string;
  exists: boolean;
  pkg: string;
  source: string;
  build: string;
  /** Digest of the project settings the run read. */
  config: string;
  /** Digest of the baseline, "" without one. */
  base: string;
  local: Index;
  remote: Index;
  mode: string;
  upload: string[];
  /** The files the user selected, and the raw size of what goes up then. */
  selection: string[];
  sizes: Record<string, number>;
};
/** Name of the first field in which a run differs from its review. */
export function reviewMismatch(r: Review, now: Omit<Review, "id">) {
  for (const k of Object.keys(now) as (keyof typeof now)[]) {
    const x = r[k],
      y = now[k];
    const same =
      k === "local" || k === "remote"
        ? sameIndex(x as Index, y as Index)
        : k === "upload" || k === "selection" || k === "sizes"
          ? JSON.stringify(x) === JSON.stringify(y)
          : x === y;
    if (!same) return k;
  }
  return undefined;
}
/** Bytes a file takes on SAP: text is stored with CRLF line endings. */
export function storedSize(name: string, b: Buffer) {
  if (!isText(name, b)) return b.length;
  let lf = 0;
  for (let i = 0; i < b.length; i++)
    if (b[i] === 10 && (i === 0 || b[i - 1] !== 13)) lf++;
  return b.length + lf;
}
/** Largest file, as stored, that can be read back to verify it. */
export const MAX_STORED_BYTES = MAX_BYTES;
const mib = (n: number) => (n / 1048576).toFixed(1) + " MiB";
/**
 * Planned files that cannot be uploaded and verified, found before anything
 * is written: empty files, files too large to read back (`names`, the
 * uploads), and an application that the final inventory could not read. That
 * inventory reads what SAP holds after the run: every file kept there, at the
 * size read while planning, every upload as SAP stores it, every folder, the
 * empty ones included, and lists what the BSP has beside the application.
 */
export function unfit(
  files: Files,
  names: string[],
  remote: Index = {},
  layout: Layout = { sizes: {}, folders: [] },
) {
  const bad: { name: string; why: string }[] = [];
  const up = new Set(names),
    after = new Set([...Object.keys(remote), ...names]),
    folders = new Set(layout.folders);
  let local = 0,
    stored = 0,
    kept = 0;
  for (const n of up) {
    const b = files.get(n)!,
      size = storedSize(n, b);
    if (!b.length) bad.push({ name: n, why: "empty" });
    else if (size > MAX_STORED_BYTES)
      bad.push({ name: n, why: "larger than 16 MiB on SAP" });
    local += b.length;
    stored += size;
  }
  for (const n of after) {
    const b = files.get(n);
    if (!up.has(n))
      kept += Object.hasOwn(layout.sizes, n)
        ? layout.sizes[n]
        : b
          ? storedSize(n, b)
          : 0;
    const parts = n.split("/");
    for (let i = 1; i < parts.length; i++)
      folders.add(parts.slice(0, i).join("/"));
  }
  const nodes = after.size + folders.size + (layout.beyond ?? 0);
  const larger = "application larger than FioriOps can read: ";
  if (stored + kept > MAX_TOTAL_BYTES)
    bad.push({
      name: "",
      why:
        larger +
        mib(stored + kept) +
        " on SAP after this deployment, more than " +
        mib(MAX_TOTAL_BYTES) +
        "; " +
        mib(local) +
        " of local files to upload, " +
        mib(stored) +
        " as stored on SAP, " +
        mib(kept) +
        " already on SAP",
    });
  if (nodes > MAX_NODES)
    bad.push({
      name: "",
      why:
        larger +
        nodes +
        " files and folders on SAP after this deployment, more than " +
        MAX_NODES,
    });
  return bad;
}
