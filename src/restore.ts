// Restore Previous Version: SAP's files as they were before one run, written
// back as a new, confirmed deployment. It never deletes, never touches the
// project, and writes nothing at all when one file was changed since.
import { randomUUID } from "node:crypto";
import {
  type Ctx,
  type Entry,
  type Tx,
  chooseRequest,
  forgetPreview,
  history,
  indexAfter,
  keepPrevious,
  replace,
  requests,
  saveRun,
  simulated,
  transport,
  uploadAndCheck,
} from "./deployment";
import {
  Files,
  digest,
  digests,
  ensure,
  isText,
  preload as preloadName,
} from "./build";
import { loadConfig } from "./config";
import {
  type Base,
  Index,
  Simulator,
  Target,
  key,
  plan,
  simPace,
} from "./core";
import { remote as readRemote } from "./diff";
import { type Row, driftText, plural } from "./flow";
import { Shown, printable } from "./names";
import { Check, evaluate, firstBlocking, readinessDetail } from "./preflight";
import { RESTORE, connectionOf, openFor } from "./retry";
import { FilestoreRepository } from "./sap";
import { chooseRun } from "./snapshotflow";
import { DAMAGED, NO_KEY, OTHER, SnapshotStore, captures } from "./snapshots";
import { policyFor } from "./demo";
import { forgetEvidence, restoreText, statusKey } from "./status";
import { cancel } from "./ui";

export type Decision = {
  path: string;
  kind: "skip" | "restore" | "reconcile" | "retain";
  why: string;
};
/**
 * What happens to each file of the run `e`, from SAP's files now. One
 * "reconcile" stops the whole restore: a part of it could leave a preload
 * that does not belong to its sources.
 */
export function decide(
  e: Pick<Entry, "files" | "completed">,
  current: Index,
): Decision[] {
  return Object.entries(e.files ?? {}).map(([path, f]) => {
    const is = (kind: Decision["kind"], why: string) => ({ path, kind, why });
    const now = Object.hasOwn(current, path) ? current[path] : undefined;
    if (f.before === null)
      return is("retain", "created by that run; stays on SAP");
    if (now === f.before) return is("skip", "already the earlier version");
    if (now === undefined) return is("reconcile", "missing on SAP");
    if (!e.completed.includes(path))
      return is("reconcile", "that run's write is uncertain");
    return now === f.intended
      ? is("restore", "the version before that run")
      : is("reconcile", "changed on SAP after that run");
  });
}
/** Files whose content a preload is made of. */
const BUNDLED = /\.(js|xml|json|properties)$/i;
/** Files the run created that the restored preload knows nothing about. */
export const unbundled = (all: Decision[]) =>
  all.some((d) => d.path === preloadName && d.kind === "restore")
    ? all
        .filter((d) => d.kind === "retain" && BUNDLED.test(d.path))
        .map((d) => d.path)
    : [];
/**
 * The plan of a restore for deploy(): these files over what SAP holds now,
 * the preload last. `next` names only them, so that somebody else's change to
 * another file is reported as such and does not fail the final check.
 */
export function restorePlan(
  files: Files,
  current: Index,
): ReturnType<typeof plan> {
  const none = {
    added: [],
    unchanged: [],
    deleted: [],
    conflicts: [],
    remoteChanged: [],
    replaced: [],
    unbundled: [],
    lacking: [],
  };
  const upload = [...files.keys()].sort(
    (a, b) =>
      Number(a === preloadName) - Number(b === preloadName) ||
      a.localeCompare(b),
  );
  return {
    ...none,
    states: new Map(),
    noCommon: false,
    needsFull: false,
    full: false,
    upload,
    modified: upload,
    bytes: [...files.values()].reduce((n, b) => n + b.length, 0),
    remote: { ...current },
    next: { index: digests(files), build: "", kept: {} },
  };
}
const list = (names: readonly string[], n = 5) =>
  names
    .slice(0, n)
    .map((x) => printable(x))
    .join(", ") +
  (names.length > n ? " and " + (names.length - n) + " more" : "");
const stays = (names: string[]) =>
  names.length
    ? "\nStays on SAP (created by that run, never deleted): " +
      list(names) +
      ". Review " +
      (names.length === 1 ? "it" : "them") +
      " in SE80."
    : "";
const notInPreload = (names: string[]) =>
  names.length
    ? "\n" +
      list(names) +
      (names.length === 1 ? " is" : " are") +
      " not in the restored " +
      preloadName +
      ". Decide in SE80 whether to keep " +
      (names.length === 1 ? "it" : "them") +
      "."
    : "";
const again = (e: Entry) => ({
  label: "Restore Previous Version",
  command: "fdm.restore",
  arg: { label: "", root: e.root, journal: e.id },
});
const ICON = {
  skip: "check",
  restore: "history",
  reconcile: "warning",
  retain: "archive",
};
const restorable = (e: Entry) => e.snapshot?.state === "complete";

export async function restore(c: Ctx, row?: Row) {
  const { ui } = c;
  const e = await chooseRun(c, row, {
    title: "Restore the version before which run?",
    none: "No run with stored previous versions in this workspace. Turn them on with Configure Recovery Snapshots.",
    of: restorable,
  });
  if (!e) return;
  // Everything that is stored is checked before SAP is asked anything.
  const run = await stored(c, e);
  const live = await connected(c, e);
  const tx: Tx = { made: "", seen: {} };
  const target: Target = {
    ...e.target,
    user: live?.p.user ?? e.target.user,
    request: "",
  };
  const { bsp, pkg } = target;
  const sim = live ? undefined : simulated(c, target, bsp);
  const repo =
    sim ??
    new FilestoreRepository(
      live!.client,
      bsp,
      { pkg },
      "",
      true,
      undefined,
      undefined,
      tx.seen,
    );
  await repo.validate(target);
  const current = await ui.progress(
    { title: "Reading " + bsp + " from SAP", cancellable: true },
    (_, token) => repo.inventory(() => token.isCancellationRequested),
  );
  const decisions = decide(e, current);
  const of = (kind: Decision["kind"]) =>
    decisions.filter((d) => d.kind === kind).map((d) => d.path);
  const blocked = of("reconcile"),
    names = of("restore"),
    retained = of("retain");
  if (blocked.length) return refuse(c, decisions);
  if (!names.length) {
    await finish(c, e, decisions);
    ui.notify(
      "info",
      retained.length === decisions.length
        ? e.bspCreated
          ? "Nothing to restore: that run created the application."
          : "Nothing to restore: that run created every file it uploaded."
        : "Nothing to restore: SAP already holds the earlier version.",
    );
    return;
  }
  const files: Files = new Map();
  for (const n of names) {
    const b = await run.body(n);
    ensure(b, DAMAGED);
    files.set(n, b);
  }
  const p = restorePlan(files, current);
  const folder = ("folder" in repo && repo.folder) || "";
  const x = {
    c,
    live,
    sim,
    tx,
    target,
    bsp,
    pkg,
    p,
    folder,
    root: e.root,
    canon: e.canon ?? e.root,
    remoteIndex: current,
    bundle: { files },
  };
  let j: Entry | undefined;
  try {
    const { writer, where } = await confirmed(x, e, retained, decisions);
    j = restoreEntry(x, e);
    j.snapshot = await keepPrevious(x, j);
    await write(x, e, writer, where, j, decisions);
  } finally {
    if (tx.made && !(j?.completed.length || j?.uncertain.length)) {
      const text =
        "Transport request " +
        tx.made +
        " was created for this restore, but no file was written into it.";
      ui.log(text);
      ui.notify("info", text);
    }
  }
}

/** The run's stored content, for this project and target only. */
async function stored(c: Ctx, e: Entry) {
  ensure(restorable(e) && e.files, "No recovery content for this run.");
  const opened = await SnapshotStore.open(c.storage, c.secrets, false);
  ensure(opened, NO_KEY);
  const root = await c.canonical(e.root).catch(() => "");
  ensure(root && root === (e.canon ?? e.root), OTHER);
  const run = await opened.store.read(e.snapshot?.run ?? "", {
    target: e.target,
    root,
    files: Object.keys(e.files),
  });
  // Every body now: a damaged one must not be found after a request was made.
  for (const f of run.manifest.files)
    ensure(
      (await run.body(f.path)) && e.files[f.path].before === f.digest,
      DAMAGED,
    );
  for (const [n, f] of Object.entries(e.files))
    ensure(
      f.before === null || run.manifest.files.some((x) => x.path === n),
      DAMAGED,
    );
  return run;
}
async function connected(c: Ctx, e: Entry) {
  if (e.target.system === "SIM") return undefined;
  const { system, client } = e.target;
  const p =
    connectionOf(e, c.profiles()) ??
    c.profiles().find((x) => x.url === system && x.client === client);
  ensure(
    p,
    "Add a connection to " +
      new URL(system).host +
      " client " +
      client +
      " to restore this run.",
  );
  return { p, client: await c.session(p) };
}
/** Something is not as that run left it: say what, write nothing. */
function refuse(c: Ctx, decisions: Decision[]) {
  const blocked = decisions.filter((d) => d.kind === "reconcile");
  replace(c, undefined);
  c.ui.changes([
    {
      label: "Nothing was restored",
      description: plural(blocked.length, "file") + " to decide by hand",
      icon: "warning",
    },
    ...[
      ...blocked,
      ...decisions.filter((d) => !blocked.some((b) => b.path === d.path)),
    ].map((d) => ({ label: d.path, description: d.why, icon: ICON[d.kind] })),
  ]);
  c.ui.log(
    "Restore refused:\n" +
      blocked.map((d) => "  " + printable(d.path) + " · " + d.why).join("\n"),
  );
  c.ui.focus();
  c.ui.notify(
    "warn",
    "Nothing was restored. " +
      blocked
        .slice(0, 3)
        .map((d) => printable(d.path) + " · " + d.why)
        .join("; ") +
      (blocked.length > 3 ? "; and " + (blocked.length - 3) + " more" : "") +
      ". If a later deployment of yours changed them, restore that one first; otherwise compare them with SAP and decide by hand.",
    { label: "Show Changes", command: "fdm2.focus" },
  );
}
type Restore = {
  c: Ctx;
  live: Awaited<ReturnType<typeof connected>>;
  sim: Simulator | undefined;
  tx: Tx;
  target: Target;
  bsp: string;
  pkg: string;
  p: ReturnType<typeof restorePlan>;
  folder: string;
  root: string;
  canon: string;
  remoteIndex: Index;
  bundle: { files: Files };
};
/** Request, writing repository, checks and the confirmation. */
async function confirmed(
  x: Restore,
  e: Entry,
  retained: string[],
  decisions: Decision[],
) {
  const skipped = decisions.filter((d) => d.kind === "skip").length;
  const { c, live, sim, tx, target, bsp, pkg, p } = x;
  const { ui } = c;
  if (live)
    target.request = await chooseRequest(
      c,
      tx,
      live.client,
      live.p,
      pkg,
      bsp,
      e.target.request || undefined,
      false,
    );
  else if (pkg !== "$TMP")
    target.request = await transport(c, tx, pkg, e.target.request);
  if (sim) {
    sim.requests = requests(c);
    sim.readOnly = false;
  }
  const writer =
    sim ??
    new FilestoreRepository(
      live!.client,
      bsp,
      { pkg, request: target.request || undefined },
      "",
      false,
      undefined,
      undefined,
      tx.seen,
    );
  await writer.validate(target);
  const checks = await readiness(x);
  const stop = firstBlocking(checks);
  ensure(
    !stop,
    "Not ready to deploy: " + stop?.label + ": " + stop?.explanation + ".",
  );
  const system = live ? live.p.name + " " + live.p.client : "simulation";
  const where = [bsp + " on " + system, pkg, target.request]
    .filter(Boolean)
    .join(" · ");
  const n = p.upload.length;
  const DIFF = "Show Differences";
  const answer = await ui.modal(
    "Restore " +
      plural(n, "file") +
      " on " +
      bsp +
      " (" +
      system +
      ") to " +
      (n === 1 ? "its" : "their") +
      " version before the run of " +
      new Date(e.start).toLocaleString() +
      "?",
    where +
      "\nWrites: " +
      list(p.upload, 8) +
      (skipped
        ? "\n" + plural(skipped, "file") + " already the earlier version"
        : "") +
      stays(retained) +
      notInPreload(unbundled(decisions)) +
      "\n\nThis is a new deployment of earlier content. Nothing is deleted. Files are read back to verify them. Your project is not changed." +
      (target.request
        ? "\n\nTransport request: " +
          target.request +
          ". Check the request in SE09 or SE10 afterwards; FioriOps never releases it."
        : "") +
      readinessDetail(checks),
    "Continue",
    DIFF,
  );
  if (answer === DIFF) await differences(x, e);
  if (answer !== "Continue") throw cancel;
  return { writer, where };
}
/** The checks that say something about a restore. */
async function readiness(x: Restore): Promise<Check[]> {
  const { c, live, tx, target, p } = x;
  const off = captures(policyFor(c, x.canon), c.remote);
  const check = live && (await tx.seen.check?.catch(() => undefined));
  const usable =
    !off &&
    (await SnapshotStore.usable(c.storage, c.secrets).catch(() => false));
  return evaluate(
    {
      live: Boolean(live),
      pkg: x.pkg,
      localPkg: check?.local,
      lockedIn: check?.locked?.number,
      listed: check?.requests.map((r) => r.number),
      made: tx.made || undefined,
      request: target.request || undefined,
      unfit: [],
      excluded: 0,
      base: true,
      fresh: false,
      plan: { ...p, deleted: [] },
      recovery: { off, usable, copies: p.upload.length, creates: 0 },
      index: live ? "requested" : "simulation",
    },
    "execute",
    new Date(),
  ).filter((k) => k.id !== "build" && k.id !== "retained");
}
/**
 * SAP's version now beside the stored one, in memory. The question would
 * stand in front of them, so it ends here and is asked again on request.
 */
async function differences(x: Restore, e: Entry) {
  const { c, live, sim, bsp, p, bundle } = x;
  const { ui } = c;
  const name =
    p.upload.length === 1
      ? p.upload[0]
      : await ui.quickPick(p.upload, { title: "Show which file?" });
  if (!name) return;
  const now = live
    ? await readRemote(live.client, bsp, x.folder + name)
    : sim!.body(name);
  const old = bundle.files.get(name)!;
  if (now && isText(name, now) && isText(name, old))
    await ui.diff(
      { conn: "restore", bsp, ts: Date.now(), name },
      now.toString("utf8"),
      old.toString("utf8"),
      name + " (SAP now ↔ Version to restore)",
    );
  else
    ui.explain(
      name,
      "A binary file is not shown as text.\n\nSAP now: " +
        (now?.length ?? 0) +
        " bytes" +
        (now ? " · SHA-256 " + digest(now) : "") +
        "\nVersion to restore: " +
        old.length +
        " bytes · SHA-256 " +
        digest(old),
    );
  ui.notify("info", "Nothing was restored yet.", again(e));
}
function restoreEntry(x: Restore, e: Entry): Entry {
  const { target, p, live } = x;
  return {
    target,
    root: x.root,
    canon: x.canon,
    id: randomUUID(),
    start: new Date().toISOString(),
    mode: RESTORE,
    parent: e.id,
    source: e.source,
    git: "- -",
    planned: p.upload,
    completed: [],
    uncertain: [],
    failed: [],
    result: "In progress",
    profile: live?.p.id ?? "",
    schema: 2,
    files: Object.fromEntries(
      p.upload.map((n) => [
        n,
        { before: x.remoteIndex[n], intended: p.next.index[n] },
      ]),
    ),
    created: [],
    folders: [],
    bspCreated: false,
    requestCreated: Boolean(target.request) && x.tx.made === target.request,
  };
}
/** The writes, their record and what the user is told. */
async function write(
  x: Restore,
  e: Entry,
  writer: Parameters<typeof uploadAndCheck>[1],
  where: string,
  j: Entry,
  decisions: Decision[],
) {
  const { c, live, sim, p, root, canon, target } = x;
  const { ui } = c;
  // Whatever happens, SAP is no longer what the last preview compared with.
  forgetPreview(c, canon);
  replace(c, undefined);
  const save = () => saveRun(c, j, sim);
  let rows: Row[] = [];
  if (sim) sim.pace = simPace(p.upload.length);
  try {
    await save();
    await uploadAndCheck(x, writer, j, save);
    await finish(c, e, decisions);
    const retained = decisions.filter((d) => d.kind === "retain");
    rows = [
      {
        label: "Restored " + plural(p.upload.length, "file"),
        description:
          "verified on " +
          where +
          (retained.length
            ? " · " + plural(retained.length, "file") + " of that run kept"
            : ""),
        icon: "pass",
      },
    ];
    ui.changes(rows);
    if (j.drift?.length) ui.log(driftText(j.drift));
    ui.notify(
      "info",
      "Restored and verified " +
        plural(p.upload.length, "file") +
        " on " +
        where +
        ". Your project still holds the newer version." +
        (
          stays(retained.map((d) => d.path)) +
          notInPreload(unbundled(decisions))
        ).replaceAll("\n", " "),
    );
  } catch (error) {
    stopped(x, e, j);
    if (["Cancelled", "Unverified"].includes(j.result)) {
      ui.notify("info", restoreText(j) + ".", again(e));
      return;
    }
    // Before the first write the reason stands; afterwards the file does.
    const at = [...j.failed, ...j.uncertain][0];
    if (!at) throw error;
    throw new Shown(
      "Restore interrupted at " +
        printable(at) +
        ". Run Restore Previous Version again from History.",
      { cause: (error as Error).cause },
    );
  } finally {
    j.end = new Date().toISOString();
    if (j.result === "In progress") j.result = "Interrupted";
    forgetEvidence(c.status, statusKey(canon, target, e.source ?? "webapp"));
    await save();
    ui.log("Result: " + j.result);
  }
  await indexAfter(c, j, live?.client, await loadConfig(root), rows);
  await save();
}
/** What is left after a restore that stopped, and the row that goes on. */
function stopped(x: Restore, e: Entry, j: Entry) {
  const { command, arg, label } = again(e);
  if (j.result === "In progress") j.result = "Interrupted";
  x.c.ui.changes([
    {
      label,
      description: restoreText(j),
      icon: "history",
      command,
      args: [arg],
    },
    ...j.planned.map((n) => ({
      label: n,
      description: j.completed.includes(n) ? "restored" : "not restored",
      icon: j.completed.includes(n) ? "pass" : "circle-outline",
    })),
  ]);
}
/**
 * SAP holds the earlier version of every file of `e` again. The last agreed
 * state follows, so that the project's newer files are changes once more,
 * and an earlier attempt that stopped is over.
 */
async function finish(c: Ctx, e: Entry, decisions: Decision[]) {
  const { state } = c;
  const canon = e.canon ?? e.root;
  const k = key(e.target, e.root);
  const base = state.get<Base>(k);
  if (base) {
    const index = { ...base.index },
      kept = { ...base.kept };
    for (const { path, kind } of decisions) {
      if (kind === "retain") continue;
      const before = e.files![path].before!;
      if (Object.hasOwn(kept, path) && !Object.hasOwn(index, path))
        kept[path] = before;
      else index[path] = before;
    }
    await state.update(k, {
      ...base,
      index,
      ...(base.kept ? { kept } : {}),
      build: "",
    });
  }
  const open = openFor(history(c), e.root, canon, e.target);
  if (open?.mode === RESTORE && open.parent === e.id && open.end) {
    const at = new Date().toISOString();
    await state.update(
      "history",
      history(c).map((h) => (h.id === open.id ? { ...h, settled: at } : h)),
    );
  }
}
