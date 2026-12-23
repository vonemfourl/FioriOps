// The deploy flow: target, plan, then the preview or the deployment. Headless:
// it reaches the editor only through the Ui of src/ui.ts.
import {
  type Evidence,
  type Reviewed,
  afterPreload,
  onlyPreload as preloadPlan,
  whyNot,
} from "./artifact";
import { prepareSelected } from "./selection";
import {
  type CaptureIn,
  SnapshotStore,
  capture,
  captures,
  snapshotBytes,
} from "./snapshots";
import {
  type Verified,
  configDigest,
  repeatQuestion,
  repeatRoot,
  repeatable,
  reviewText,
  unfinishedText,
  verifiedKey,
} from "./repeat";
import {
  type Check,
  type Phase,
  concurrencyBlocked,
  evaluate,
  firstBlocking,
  readinessDetail,
  readinessLog,
  readinessRow,
  updateRecovery,
} from "./preflight";
import { mergeable, remember as keepCommon } from "./common";
import type { ContentStore, Scope } from "./content";
import type { Merge } from "./mergeflow";
import { randomUUID } from "node:crypto";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import {
  bundleInput,
  prepare,
  appId,
  digest,
  digests,
  ensure,
  hash,
  Files,
  Cancelled,
  Shown,
  preload,
  snapshot,
} from "./build";
import {
  NOT_OPEN,
  isOpen,
  openFor,
  movedText,
  openRuns,
  resolvePin,
  runItem,
  sameApp,
  LAST_WAS_RESTORE,
  RESTORE,
} from "./retry";
import {
  asTarget,
  committed,
  type Facts,
  type Local,
  forgetEvidence,
  incompleteText,
  openRow,
  openRun,
  sawFolder,
  setEvidence,
  statusKey,
  withOpen,
} from "./status";
import {
  CONFIG_FILE,
  DEPLOY_FILE,
  DeployConfig,
  Detected,
  Shared,
  Source,
  byTarget,
  deviations,
  expects,
  hint,
  leading,
  loadConfig,
  matched,
  propose,
  reuses,
  seenAfter,
  settle,
  sourceSwitched,
  stale,
} from "./config";
import { logged, readTarget } from "./ui5deploy";
import { INDEX_NOTE, recalculateAppIndex } from "./appindex";
import { launchOptions } from "./launch";
import {
  APP_DIRS,
  bspName,
  bspPackage,
  list,
  FILESTORE_TERM,
} from "./filestore";
import { FilestoreRepository, Lookups } from "./sap";
import {
  type TransportCheck,
  createTransport as createSapTransport,
  Pending,
  pendingKey,
  pendingNote,
  Unconfirmed,
  packageName,
  REQUEST_RE,
  requestText,
  transportCheck,
  TRANSPORT_DEPLOY,
  gated,
} from "./cts";
import {
  DEMO,
  SAMPLE_BUILD,
  inDemo,
  isSample,
  policyFor,
  sampleBuild,
} from "./demo";
import { Cache, SIMULATION, remote as readRemote } from "./diff";
import {
  stamp,
  ONLY_PRELOAD,
  Plan,
  Row,
  SOURCES,
  appName,
  DeployOp,
  blockedText,
  onlyPreload,
  preloadOnly,
  openCounts,
  onlyRemote,
  cancelRows,
  driftText,
  fixedMode,
  modeChoices,
  planLog,
  planRows,
  planSummary,
  plural,
  preloadName,
  recentPackages,
  reviewOf,
  unfitReport,
  unbundledNote,
} from "./flow";
import { Profile, SapSession, discovery, message, stillSaved } from "./session";
import {
  settledWith,
  sameBase,
  Base,
  Index,
  Target,
  Transport,
  Simulator,
  packages,
  createTransport,
  key,
  plan,
  deploy,
  Journal,
  matches,
  cancelText,
  simPace,
  Unverified,
  unverifiedText,
  Review,
  RepositoryAdapter,
  reviewMismatch,
  unfit,
  Overwrites,
  type Approved,
  approvals,
  approvedNow,
  overwritten,
  confirmed,
  consent,
} from "./core";
import type { Catalogue } from "./importflow";
import type { Secrets } from "./connections";
import { type Head, invalidate, showHeading } from "./surface";
import { Store, Ui, cancel, confirm, input, pick, required } from "./ui";

export type Entry = Journal & {
  target: Target;
  root: string;
  id: string;
  start: string;
  end?: string;
  mode: string;
  source?: Source;
  git: string;
  planned: string[];
  /** Files the user confirmed to overwrite, for every retry of this run. */
  approved?: Approved;
  /** Written up to 0.3.6: SAP's digests only. Read, never written. */
  overwrites?: Overwrites;
  /** Connection id of the run, "" in Simulation. Absent up to 0.3.6. */
  profile?: string;
  /** Real path of the root. Absent up to 0.3.6. */
  canon?: string;
  /** When Use SAP Version as Baseline resolved this run. */
  settled?: string;
  /** The files the user selected; a retry builds the same selection. */
  selection?: string[];
  /** 2: with the fields below; earlier entries have none of them. */
  schema?: 2;
  /** The run whose previous versions this one wrote back (src/restore.ts). */
  parent?: string;
  /** Files, folders and the application that this run created. */
  created?: string[];
  folders?: string[];
  bspCreated?: boolean;
  requestCreated?: boolean;
  /** What became of the application index after a verified live run. */
  index?: {
    state: "recalculated" | "not offered" | "warning" | "off";
    at: string;
    /** Of a warning: our own words. */
    text?: string;
  };
  /** Whether SAP's previous files were stored (src/snapshots.ts). */
  snapshot?: {
    state: "off" | "complete";
    reason?: "policy" | "remote";
    run?: string;
    bytes?: number;
  };
};
/** What the user picked for an application, reused by the row buttons. */
export type Selection = {
  profile: string;
  pkg: string;
  bsp: string;
  description: string;
  request?: string;
  source?: Source;
  /** What fdm.config.json proposed when these choices were made. */
  seen?: Shared;
};
/** What the rows in Changes to Deploy were planned from. */
export type Preview = {
  /** Opaque; every row made from this preview carries it. Memory only. */
  id: string;
  root: string;
  canon: string;
  head: Head;
  ts: number;
  /** Profile id, or SIMULATION. */
  conn: string;
  bsp: string;
  source: Source;
  mode: string;
  where: string;
  fresh: boolean;
  plan: Plan;
  index: Index;
  /** The project's files as last looked at, never the built bundle's own map. */
  files: Files;
  /** Those the rows in `planned` were drawn from. */
  drawn: Files;
  /** The local changes behind the number in Applications, while known. */
  localNames?: ReadonlySet<string>;
  /** Those behind the number of the rows in `planned`. */
  drawnNames?: ReadonlySet<string>;
  /** The plan for other files or a resolved conflict, against the same read of SAP. */
  replan(files: Files, index: Index): Plan;
  /** Workspace state key of the baseline for this target and application. */
  base: string;
  /** statusKey() of the plan. */
  status: string;
  /** Names listed under Conflicts and under Kept on SAP. */
  conflicts: string[];
  kept: string[];
  /** Names listed under Remote changes; those that block are conflicts too. */
  remote?: string[];
  /** Simulation: workspace state keys of the simulated index and content. */
  sim?: { index: string; bodies: string };
  /** Where the application is in the BSP on SAP: "" or "webapp/" or "WebContent/". */
  folder?: string;
  /** Whose stored common versions these files use. */
  scope: Scope;
  /** Conflicts whose common version was stored when this was made. */
  /** SAP's preload may be replaced on its own: see artifact.ts. */
  replaceable: boolean;
  mergeable: ReadonlySet<string>;
  /** Built from these local changes only; `rest` was left out. */
  selected?: { names: string[]; rest: string[] };
  /** Whether files of it can be selected. */
  selectable: boolean;
};
export const STALE_PLAN =
  "The deployment plan changed. Review the files again.";
/** A baseline an import recorded for its folder, by the folder's real path. */
export type Handoff = {
  system: string;
  client: string;
  bsp: string;
  index: Index;
  folder?: string;
  ts: number;
};
/** Days an import's baseline waits for its folder (global state). */
export const HANDOFF_DAYS = 30;
/** An import's record that may be used: well formed and not expired. */
export function validHandoff(h: unknown, now: number): h is Handoff {
  if (!h || typeof h !== "object") return false;
  const { system, client, bsp, index, folder = "", ts } = h as Handoff;
  const age = now - ts;
  return (
    typeof system === "string" &&
    typeof client === "string" &&
    typeof bsp === "string" &&
    /^(\/[A-Z0-9_]{1,10}\/)?[A-Z0-9_]{1,15}$/.test(bsp) &&
    ["", ...APP_DIRS].includes(folder) &&
    typeof ts === "number" &&
    age >= 0 &&
    age <= HANDOFF_DAYS * 864e5 &&
    !!index &&
    typeof index === "object" &&
    !Array.isArray(index) &&
    Object.entries(index).every(
      ([n, d]) => n && typeof d === "string" && /^[0-9a-f]{64}$/.test(d),
    )
  );
}
/**
 * The editor, the stored state and what the commands share, made once by
 * activate(). `preview` is the one plan on screen: the row commands compare
 * against it by identity.
 */
export type Ctx = {
  ui: Ui;
  /** Workspace state, and global state. */
  state: Store;
  g: Store;
  profiles(): Profile[];
  /** Connections deleted or replaced in this window, by id. */
  gone: Set<string>;
  secrets: Secrets;
  session(p: Profile): Promise<SapSession>;
  roots(): Promise<string[]>;
  canonical(root: string): Promise<string>;
  cache: Cache;
  preview?: Preview;
  /** What each application's latest preview showed, by real path. */
  reviews: Map<string, Review>;
  /** The built files of each latest preview, by real path and review id. */
  built?: Map<string, { id: string; bundle: Bundle }>;
  /** The last ordinary previews' builds, by real path: see reusable(). */
  builds?: Map<string, { root: string; bundle: Bundle }>;
  /** What comparisons and local edits of this session found, by statusKey(). */
  status: Map<string, Facts>;
  /** Import handoffs already reported as not matching, this session. */
  told: Set<string>;
  /** Each connection's application list, for the import picker. */
  apps: Catalogue;
  /** The extension's own folder on this computer. */
  storage: string;
  /** The remote host of this window, if it is one. */
  remote?: string;
  /** Common versions of files, and whether they are kept here. */
  content: ContentStore;
  /** For one application, by real path: never for the demo. */
  keep(canon?: string): "on" | "off" | "remote";
  /** The demo application as shipped. */
  samples: string;
  /** The open merges by id. */
  merges: Map<string, Merge>;
  /** Files the last pulls wrote, by path, with the hash of their raw bytes. */
  pulled?: Map<string, string>;
  /** The rows of the preview on screen, for a local edit undone. */
  planned?: {
    root: string;
    rows: Row[];
    local?: Local;
    refreshRecovery?: () => void;
  };
};
/**
 * One run: a transport request created during it, if any, and SAP's
 * answers its repositories share.
 */
export type Tx = { made: string; seen: Lookups };
export const history = (c: Ctx) => c.state.get<Entry[]>("history", []);
/** Entries whose per-file digests are kept, the newest first. */
const DETAILED = 20;
/**
 * The newest 100 entries and every older one that still needs a decision.
 * Digests of each file are heavy: only new entries and those with stored
 * content keep them.
 */
export const trim = (list: Entry[]) =>
  list
    .filter((e, i) => i < 100 || isOpen(e) || e.uncertain.length)
    .map((e, i) =>
      i < DETAILED || e.snapshot?.state === "complete" || !e.files
        ? e
        : { ...e, files: undefined },
    );
/** The simulated BSP of a target, for reading: writing is switched on later. */
export function simulated(c: Ctx, target: Target, description: string) {
  const k = key(target);
  return new Simulator(
    target.pkg,
    description,
    requests(c),
    { ...c.state.get<Index>("remote" + k, {}) },
    false,
    { ...c.state.get<Record<string, string>>("bodies" + k, {}) },
    undefined,
    0,
    true,
  );
}
export const requests = (c: Ctx) => c.state.get<Transport[]>("requests", []);
/** The plan on screen; its comparison content goes with it. */
export function replace(c: Ctx, p: Preview | undefined) {
  if (c.preview) c.cache.clear(c.preview.conn, c.preview.ts);
  c.preview = p;
  if (p) return;
  c.planned = undefined;
  c.ui.heading(undefined);
}
/** Reads with a Cancel, which counts even when the last answer came first. */
const reading = <T>(
  c: Ctx,
  title: string,
  read: (stop: () => boolean) => Promise<T>,
) =>
  c.ui.progress({ title, cancellable: true }, async (_, token) => {
    const found = await read(() => token.isCancellationRequested);
    if (token.isCancellationRequested) throw new Cancelled();
    return found;
  });

export const dropPreview = (c: Ctx) => replace(c, undefined);
async function chooseLiveBsp(
  c: Ctx,
  s: SapSession,
  p: Profile,
  root: string,
  known?: string,
  config?: DeployConfig,
  detected: Detected = {},
) {
  const { ui, state, g } = c;
  // The name used last on this system, or the one fdm.config.json names,
  // or else the one of ui5-deploy.yaml.
  // The file counts as seen only by the choice of that name on this system.
  const imported = g.get<Handoff>("handoff" + hash(await c.canonical(root)));
  const remembered =
    state.get<string>("bsp" + p.id + root) ??
    (imported?.system === p.url && imported.client === p.client
      ? imported.bsp
      : undefined);
  const sel = state.get<Selection>("sel" + root);
  const proposed = settle({
    remembered,
    file: config?.bsp,
    seen:
      sel?.profile === p.id && sel.bsp === remembered
        ? sel.seen?.bsp
        : undefined,
    detected: detected.bsp,
  });
  const sys = p.name + " " + p.client;
  // Existing or new, chosen first and checked on SAP below: a mistyped name
  // never creates a BSP, and a new one never lands in an existing BSP.
  const kind = known
    ? undefined
    : required(
        await ui.quickPick(
          [
            {
              label: EXISTING_BSP,
              description: "deploy into a BSP application already on " + sys,
            },
            {
              label: NEW_BSP,
              description: "create a BSP application on " + sys,
            },
          ],
          { title: "BSP application on " + sys, ignoreFocusOut: true },
        ),
      ).label;
  const name = (
    known ??
    (await input(
      ui,
      (kind === NEW_BSP
        ? "Name of the new BSP application on " +
          sys +
          " (Z…, up to 15 characters)"
        : "Name of the existing BSP application on " + sys) + hint(proposed),
      proposed.value,
    ))
  )
    .trim()
    .toUpperCase();
  bspName(name);
  const advertised = (await s.get(discovery)).includes(FILESTORE_TERM);
  const listing = await reading(
    c,
    "Looking for " + name + " on " + sys,
    (stop) => list(s, name, advertised, stop),
  );

  ensure(
    kind !== EXISTING_BSP || listing,
    "BSP application " +
      name +
      " was not found on " +
      sys +
      ". Check the name, or choose New BSP application to create it.",
  );
  ensure(
    kind !== NEW_BSP || !listing,
    "BSP application " +
      name +
      " already exists on " +
      sys +
      ". Choose Existing BSP application to deploy into it.",
  );
  return { label: name, description: "", pkg: "", exists: Boolean(listing) };
}
const EXISTING_BSP = "Existing BSP application";
const NEW_BSP = "New BSP application";
/** Package for a new BSP: recent ones, $TMP, typed or searched on SAP. */
async function choosePackage(
  c: Ctx,
  s: SapSession,
  p: Profile,
  bsp: string,
  proposed: { value?: string; from: string },
) {
  const { ui, g } = c;
  const ENTER = "$(edit) Enter package name…";
  const SEARCH = "$(search) Search packages on SAP…";
  const recent = g.get<string[]>("pkgs" + p.id, []);
  const choice = required(
    await ui.quickPick(
      [
        ...leading(
          [
            ...recent
              .filter((x) => x !== "$TMP")
              .map((label) => ({ label, description: "used before" })),
            {
              label: "$TMP",
              description: "local objects, never transported",
            },
          ],
          proposed.value,
          (label) => ({ label, description: "" }),
          proposed.from,
        ),
        { label: ENTER, alwaysShow: true },
        { label: SEARCH, alwaysShow: true },
      ],
      {
        title: "Package for the new BSP " + bsp,
        placeHolder: "Pick a package, or enter or search for one",
        ignoreFocusOut: true,
      },
    ),
  ).label;
  if (choice === ENTER)
    return packageName(
      (await input(ui, "Package name, for example ZDEMO")).trim().toUpperCase(),
    );
  if (choice === SEARCH) {
    const prefix = (await input(ui, "Package name starts with"))
      .trim()
      .toUpperCase();
    packageName(prefix);
    const found = await ui.progress(
      {
        title: "Searching packages " + prefix + "*",
        phase: "Searching packages",
      },
      () => s.search(prefix),
    );
    ensure(found.length, "No package found starting with " + prefix);
    return required(
      await ui.quickPick(found, {
        title: "Packages starting with " + prefix,
        ignoreFocusOut: true,
      }),
    );
  }
  return choice;
}
// A retry cannot move just the remaining files to another request.
function checkRetryRequest(c: TransportCheck, bsp: string, previous: string) {
  const lock = c.locked?.number;
  ensure(
    !c.local &&
      (lock
        ? lock === previous
        : c.requests.some((r) => r.number === previous)),
    "Cannot continue " +
      bsp +
      " in transport request " +
      previous +
      (lock
        ? ". SAP now holds the application in " + lock
        : ". SAP no longer offers that request") +
      ". Check the objects in SE09 or SE10 before starting a new deployment.",
  );
}
/** Transport request SAP accepts for the change; "" for local packages. */
export async function chooseRequest(
  ctx: Ctx,
  tx: Tx,
  s: SapSession,
  p: Profile,
  pkg: string,
  bsp: string,
  /** The request this application was last deployed into. */
  previous: string | undefined,
  silent: boolean,
  // From ui5-deploy.yaml: marks a listed request or fills the number box.
  // It never answers the question.
  proposed?: string,
  // The package's last one, of any application and window: marked in the
  // list only. It never answers the question either.
  recent?: string,
  /**
   * `rest`: an interrupted run continues where its first files went. `same`:
   * the state key of the request the user chose again although SAP did not
   * hold the application in it, so it is not asked about twice.
   */
  o: { rest?: boolean; same?: string } = {},
) {
  const { ui } = ctx;
  const c = await ui.progress(
    {
      title: "Checking transport requests for " + pkg,
    },
    // The planning repository's check, made moments ago, answers this.
    () => (tx.seen.check ??= transportCheck(s, pkg, bsp)),
  );
  if (o.rest && previous) checkRetryRequest(c, bsp, previous);
  if (c.local) return "";
  // The release gate refuses before anything is created.
  ensure(TRANSPORT_DEPLOY, gated(pkg));
  // An earlier creation that SAP did not confirm: the user looks first.
  const mark = pendingKey(p.url, p.client, pkg, bsp);
  const pending = ctx.state.get<Pending>(mark);
  if (pending) ui.log(pendingNote(pending) + ".");
  if (o.rest && previous) return previous;
  const { same } = o;
  if (c.locked) {
    if (same && ctx.state.get(same)) await ctx.state.update(same, undefined);
    if (!silent)
      ui.notify(
        "info",
        bsp +
          " is already in transport request " +
          c.locked.number +
          " (" +
          c.locked.text +
          "). Changes are recorded there.",
      );
    return c.locked.number;
  }
  // SAP holds the application in no request: it was taken out of the earlier
  // one, or was never recorded there. Only the user knows where it belongs.
  if (
    silent &&
    same &&
    ctx.state.get(same) === previous &&
    previous &&
    !pending &&
    c.requests.some((r) => r.number === previous)
  )
    return previous;
  const ENTER = "$(edit) Enter transport request number…";
  const CREATE = "$(add) Create new transport request…";
  const choice = required(
    await ui.quickPick(
      [
        ...[...c.requests]
          .sort(
            (a, b) =>
              Number(b.number === previous) - Number(a.number === previous) ||
              Number(b.number === proposed) - Number(a.number === proposed) ||
              Number(b.number === recent) - Number(a.number === recent),
          )
          .map((r) => ({
            label: r.number,
            description: r.text,
            detail: [
              r.owner,
              r.target ? "target " + r.target : "",
              r.number === previous
                ? "used last time"
                : r.number === recent
                  ? "last used in " + pkg
                  : "",
              r.number === proposed ? "from " + DEPLOY_FILE : "",
            ]
              .filter(Boolean)
              .join(" · "),
          })),
        { label: CREATE, alwaysShow: true },
        { label: ENTER, alwaysShow: true },
      ],
      {
        title: "Transport request for " + bsp + " in " + pkg,
        placeHolder:
          (pending
            ? pendingNote(pending) + ": if it was created, it is in this list. "
            : "") +
          (c.requests.length
            ? "Your modifiable requests for this package"
            : "You have no modifiable request for this package. Create a new one, or enter a number.") +
          " · Check the request in SE09 or SE10 afterwards; FioriOps never releases it.",
        matchOnDescription: true,
        matchOnDetail: true,
        ignoreFocusOut: true,
      },
    ),
  ).label;
  if (choice === CREATE)
    return newRequest(ctx, tx, s, p, pkg, bsp, mark, pending);
  const n =
    choice === ENTER
      ? (
          await input(
            ui,
            "Transport request number, for example D01K900123" +
              hint(settle({ detected: proposed })),
            proposed,
          )
        )
          .trim()
          .toUpperCase()
      : choice;
  ensure(REQUEST_RE.test(n), "Invalid transport request number");
  if (pending) await ctx.state.update(mark, undefined);
  if (same) await ctx.state.update(same, n === previous ? n : undefined);
  return n;
}
/**
 * A new transport request, after its own confirmation. The attempt is stored
 * under `mark` before it is sent and stays there while SAP's answer leaves
 * open whether the request exists; it is never sent again by itself.
 */
async function newRequest(
  ctx: Ctx,
  tx: Tx,
  s: SapSession,
  p: Profile,
  pkg: string,
  bsp: string,
  mark: string,
  pending: Pending | undefined,
) {
  const { ui, state } = ctx;
  const text = requestText(
    await input(
      ui,
      "Description of the new transport request (max 60 characters)",
      bsp + ": ",
    ),
  );
  await confirm(
    ui,
    (pending
      ? "Create another transport request on "
      : "Create a transport request on ") +
      p.name +
      " " +
      p.client +
      "?",
    (pending
      ? pendingNote(pending) +
        ". If it was created, choose it from the list instead.\n\n"
      : "") +
      "Package: " +
      pkg +
      "\nDescription: " +
      text +
      "\n\nSAP creates a workbench request with a task for you. It is not released; release it yourself in SE09 when the change is ready.",
  );
  stillSaved(ctx, p);
  let created: string;
  try {
    created = await ui.progress({ title: "Creating transport request" }, () =>
      createSapTransport(s, pkg, bsp, text, TRANSPORT_DEPLOY, () =>
        state.update(mark, { ts: Date.now(), user: p.user, text }),
      ),
    );
  } catch (e) {
    if (e instanceof Unconfirmed)
      ui.log(
        "Transport request creation in " +
          pkg +
          " got no clear answer from SAP (" +
          (e.status ? "HTTP " + e.status : message(e.cause)) +
          "). Nothing was uploaded.",
      );
    else await state.update(mark, pending);
    throw e;
  }
  ui.log("Created transport request " + created + " · " + pkg + " · " + text);
  tx.made = created;
  await state.update(mark, undefined);
  ui.notify(
    "info",
    "Created transport request " + created + " for " + pkg + ".",
  );
  return created;
}
/** System, BSP, package and request for a live deployment. */
async function liveTarget(
  c: Ctx,
  tx: Tx,
  s: SapSession,
  p: Profile,
  root: string,
  reuse: Selection | undefined,
  config: DeployConfig,
  detected: Detected,
) {
  const app = await chooseLiveBsp(c, s, p, root, reuse?.bsp, config, detected);
  const bsp = app.label;
  // An existing BSP keeps its package; only a new one is placed by the user.
  const actual = app.exists
    ? await (tx.seen.pkg ??= bspPackage(s, bsp))
    : undefined;
  ensure(!app.exists || actual, "Cannot verify the BSP package");
  const pkg =
    actual ??
    ((reuse?.bsp === bsp && reuse.pkg) || undefined) ??
    (await choosePackage(
      c,
      s,
      p,
      bsp,
      propose(config.package, detected.package),
    ));
  // The transport request is chosen in run(), once the plan writes.
  return { bsp, pkg, exists: app.exists };
}
export async function transport(c: Ctx, tx: Tx, pkg: string, previous = "") {
  const { ui, state } = c;
  const items = requests(c)
    .filter(
      (x) =>
        x.pkg === pkg && x.status === "Modifiable" && x.task === "Developer",
    )
    .sort((a, b) => Number(b.label === previous) - Number(a.label === previous))
    .map((x) => ({
      ...x,
      detail: [
        x.user,
        x.type,
        x.status,
        x.task,
        x.target,
        x.label === previous ? "Previous" : "",
      ].join(" "),
    }));
  const label = required(
    await ui.quickPick([{ label: "Create simulated request" }, ...items], {
      title: "Simulation • Workbench transport",
      matchOnDescription: true,
      matchOnDetail: true,
    }),
  ).label;
  if (label !== "Create simulated request") return label;
  const r = createTransport(
    await input(ui, "Simulated request description"),
    "Developer",
    pkg,
  );
  await confirm(
    ui,
    "Create simulated transport and task?",
    r.description + " • " + pkg + " • " + r.task,
  );
  await state.update("requests", [r, ...requests(c)]);
  tx.made = r.label;
  return r.label;
}
type Live = { p: Profile; client: SapSession };
type Bundle = Awaited<ReturnType<typeof prepare>> & {
  /** Built from selected files only: these, and the changes left out. */
  selected?: { names: string[]; rest: string[] };
};
type Known = Awaited<ReturnType<typeof remembered>>;
type Before = {
  c: Ctx;
  tx: Tx;
  op: DeployOp;
  root: string;
  canon: string;
} & Known &
  Awaited<ReturnType<typeof chooseSystem>> &
  Awaited<ReturnType<typeof chooseApp>> &
  Awaited<ReturnType<typeof targetKeys>>;
type Planned = Before & NonNullable<Awaited<ReturnType<typeof planStage>>>;
type Displayed = Planned & Awaited<ReturnType<typeof showPlan>>;
/** What planning reads: the target, never the user again. */
type PlanIn = Pick<
  Before,
  | "bodies"
  | "bsp"
  | "c"
  | "canon"
  | "config"
  | "description"
  | "fresh"
  | "k"
  | "live"
  | "op"
  | "pin"
  | "pkg"
  | "remote"
  | "reuse"
  | "root"
  | "source"
  | "target"
  | "tx"
>;
/** What choosing the mode reads. */
type ModeIn = Pick<
  Before,
  "bsp" | "c" | "fresh" | "k" | "op" | "pin" | "reuse" | "source"
>;
/** What the size check reads. */
type FitIn = Pick<
  Planned,
  | "bsp"
  | "bundle"
  | "c"
  | "mode"
  | "p"
  | "remoteIndex"
  | "repo"
  | "root"
  | "sim"
  | "sizes"
  | "sk"
>;
/** What showing the plan reads. */
type ShowIn = Pick<
  Planned,
  | "pin"
  | "approved"
  | "base"
  | "bodies"
  | "bsp"
  | "bundle"
  | "c"
  | "canon"
  | "config"
  | "direct"
  | "fresh"
  | "k"
  | "live"
  | "mode"
  | "movedFrom"
  | "op"
  | "p"
  | "pkg"
  | "remote"
  | "remoteIndex"
  | "replan"
  | "repo"
  | "root"
  | "sim"
  | "sk"
  | "source"
  | "target"
  | "base"
  | "tx"
  | "repeat"
>;
/** What the end of a preview reads. */
type PreviewIn = Pick<
  Displayed,
  | "blocked"
  | "bsp"
  | "bundle"
  | "c"
  | "canon"
  | "id"
  | "k"
  | "now"
  | "p"
  | "replaceable"
  | "root"
  | "source"
  | "switched"
  | "upToDate"
  | "where"
>;
/** What adopting SAP's version reads. */
type AdoptIn = Pick<
  Displayed,
  | "bsp"
  | "bundle"
  | "c"
  | "canon"
  | "fresh"
  | "k"
  | "live"
  | "op"
  | "p"
  | "pkg"
  | "repo"
  | "root"
  | "sk"
  | "source"
  | "summary"
  | "target"
>;
/** What a run with nothing to upload reads. */
type UpToDateIn = Pick<
  Displayed,
  | "bsp"
  | "bundle"
  | "c"
  | "canon"
  | "k"
  | "p"
  | "pkg"
  | "remoteIndex"
  | "repo"
  | "source"
  | "target"
  | "upToDate"
>;
/** What a deployment reads. */
type UploadIn = Pick<
  Displayed,
  | "pin"
  | "alone"
  | "base"
  | "bodies"
  | "bsp"
  | "bundle"
  | "c"
  | "canon"
  | "catalog"
  | "config"
  | "description"
  | "detected"
  | "fresh"
  | "k"
  | "live"
  | "mode"
  | "approved"
  | "p"
  | "pkg"
  | "remote"
  | "remoteIndex"
  | "reuse"
  | "root"
  | "sim"
  | "sizes"
  | "sk"
  | "source"
  | "summary"
  | "target"
  | "tx"
  | "where"
  | "base"
  | "direct"
  | "repeat"
  | "id"
  | "now"
  | "configured"
  | "selection"
  | "checks"
  | "folder"
>;
/** What choosing the request and writer reads. */
type WriterIn = Pick<
  Displayed,
  | "pin"
  | "alone"
  | "bsp"
  | "bundle"
  | "c"
  | "canon"
  | "config"
  | "description"
  | "detected"
  | "fresh"
  | "k"
  | "live"
  | "approved"
  | "p"
  | "pkg"
  | "reuse"
  | "root"
  | "sim"
  | "summary"
  | "target"
  | "tx"
  | "where"
  | "base"
  | "direct"
  | "remoteIndex"
  | "repeat"
  | "id"
  | "now"
  | "source"
  | "folder"
>;
/** What the journal of a deployment reads. */
type JournalIn = Pick<
  Displayed,
  | "bundle"
  | "canon"
  | "live"
  | "mode"
  | "approved"
  | "p"
  | "remoteIndex"
  | "root"
  | "source"
  | "target"
  | "fresh"
  | "tx"
>;
/** What running and recording a deployment reads. */
type RecordIn = Pick<
  Displayed,
  | "alone"
  | "base"
  | "bodies"
  | "bsp"
  | "bundle"
  | "c"
  | "canon"
  | "catalog"
  | "config"
  | "description"
  | "fresh"
  | "k"
  | "live"
  | "p"
  | "pkg"
  | "remote"
  | "remoteIndex"
  | "root"
  | "sim"
  | "sizes"
  | "sk"
  | "source"
  | "target"
  | "repeat"
  | "configured"
  | "selection"
  | "checks"
>;
/** What the end of a deployment reads. */
type DoneIn = Pick<
  Displayed,
  | "base"
  | "bsp"
  | "bundle"
  | "c"
  | "canon"
  | "config"
  | "k"
  | "live"
  | "p"
  | "pkg"
  | "root"
  | "sk"
  | "source"
  | "target"
  | "repeat"
  | "configured"
  | "selection"
  | "checks"
>;
/** What a stopped deployment reads. */
type StoppedIn = Pick<
  Displayed,
  "bsp" | "c" | "live" | "p" | "remoteIndex" | "root"
>;
/** The preview's stored bundle, when it may be deployed without a new build. */
export function keptBuild(c: Pick<Ctx, "built">, canon: string) {
  const k = c.built?.get(canon);
  return k && !k.bundle.rebuild ? k : undefined;
}
/** A preview's Deploy buttons are void: its review and built files go. */
export function forgetPreview(c: Ctx, canon: string) {
  c.reviews.delete(canon);
  c.built?.delete(canon);
}
/** The run a retry continues: the pinned one, or the one the user picks. Undefined: refused, told. */
async function pinRun(
  c: Ctx,
  arg: Row | undefined,
  root: string,
  canon: string,
) {
  const { ui } = c;
  const entries = history(c),
    profiles = c.profiles();
  let id = arg?.journal;
  if (!id) {
    const open = openRuns(entries, root, canon);
    if (!open.length) {
      ui.notify(
        "warn",
        "No interrupted or cancelled deployment for " + appName(root) + ".",
      );
      return undefined;
    }
    id =
      open.length === 1
        ? open[0].id
        : required(
            await ui.quickPick(
              open.map((e) => runItem(e, profiles)),
              {
                title: "Continue which deployment of " + appName(root) + "?",
                ignoreFocusOut: true,
              },
            ),
          ).id;
  }
  const pin = resolvePin(entries, id, root, canon, profiles);
  if ("refused" in pin) {
    const later = pin.later && {
      label: "Continue Latest Deployment",
      command: "fdm.retry",
      arg: { label: "", root, journal: pin.later.id },
    };
    ui.notify("warn", pin.refused, ...(later ? [later] : []));
    return undefined;
  }
  return { entry: pin.entry, profile: pin.profile?.id ?? "" };
}
/**
 * One command on one application: the target, the plan, then either the
 * preview or the deployment. Every stage below reads what the stages
 * before it chose; none asks again. Each stage's input type (PlanIn to
 * StoppedIn above) lists the fields it reads, so tsc rejects a new read.
 */
export async function run(c: Ctx, op: DeployOp, arg?: Row) {
  const { ui, reviews } = c;
  const roots = await c.roots();
  if (!roots.length) {
    ui.notify("warn", "Open a local project with webapp/manifest.json.");
    return;
  }
  // A Deploy button of a preview deploys that plan or nothing.
  if (
    (arg?.review || (op === "retry" && arg?.journal)) &&
    !roots.includes(arg.root ?? "")
  ) {
    ui.notify("warn", arg.review ? STALE_PLAN : NOT_OPEN);
    return;
  }
  const start = await startOf(c, op, arg, roots);
  if (!start) return;
  const { root, because } = start;
  ({ op, arg } = start);
  // A transport request created during this run, if any.
  const tx: Tx = { made: "", seen: {} };
  const canon = await c.canonical(root);
  const review = arg?.review ? reviews.get(canon) : undefined;
  const pin = op === "retry" ? await pinRun(c, arg, root, canon) : undefined;
  if (op === "retry" && !pin) return;
  // The button of a message about an earlier preview: what is on screen now
  // is newer and stays.
  const drawn = c.planned?.root === root ? c.planned.rows : [];
  const newer =
    arg?.review &&
    review?.id !== arg.review &&
    drawn.length > 0 &&
    !drawn.some((r) =>
      r.args?.some((a) => (a as Row | undefined)?.review === arg.review),
    );
  // Whatever this run shows, the rows of an earlier preview no longer apply.
  if (!newer) c.planned = undefined;
  // Any other run of the application makes its last preview's buttons void.
  if (!arg?.review) forgetPreview(c, canon);
  const refuse = (what: string) => {
    if (!newer) forgetPreview(c, canon);
    ui.log(
      "Deploy from the preview refused: the " +
        what +
        " is not what the preview showed. Nothing was sent.",
    );
    if (!newer)
      ui.changes([
        {
          label: "The deployment plan changed",
          description: "preview again",
          icon: "warning",
          command: "fdm.preview",
          args: [{ label: "", root }],
        },
      ]);
    ui.notify("warn", STALE_PLAN, {
      label: "Preview Again",
      command: "fdm.preview",
      arg: { label: "", root },
    });
  };
  if (arg?.review && review?.id !== arg.review) return refuse("preview");
  const r = await remembered(c, op, arg, root, pin);
  if (review && !r.reuse) return refuse("target");
  const sys = await chooseSystem(c, root, r);
  const app = await chooseApp(
    c,
    tx,
    root,
    { ...r, reuse: sys.reuse },
    sys.live,
    sys.source,
  );
  const moved = pin && movedText(pin.entry, app.bsp, app.pkg);
  if (moved) throw new Shown(moved);
  const keys = await targetKeys(c, canon, root, app.target, sys);
  const all = { c, tx, op, root, canon, ...r, ...sys, ...app, ...keys };
  const pl = await committing(c, root, app.selection, () =>
    planStage(all, arg, review),
  );
  if (!pl) return;
  const x: Planned = { ...all, ...pl };
  if (review) {
    const differs = x.switched ? "source" : reviewMismatch(review, x.now);
    if (differs) return refuse(differs);
  }
  // Only the generated file, on the evidence of this run's own reads.
  const kept =
    arg?.replace && x.mode === "Incremental"
      ? refusedPreload(x, arg.replace)
      : undefined;
  if (arg?.replace && x.mode === "Incremental" && !kept) {
    x.p = preloadPlan(x.p, x.bundle.files);
    x.alone = true;
  }
  if (cannotUpload(x)) return;
  const y: Displayed = { ...x, ...(await showPlan(x)) };
  const { mode, p, blocked, bsp, remoteIndex } = y;
  if (mode === "Preview") return previewEnd(y, because);
  if (kept && (p.conflicts.length || p.upload.length)) {
    ui.notify("warn", preload + " was not replaced. " + kept);
    return;
  }
  if (y.repeat && (p.upload.length || blocked)) {
    const why = needsReview(y);
    if (why) return previewEnd(y, why);
  }

  if (mode === "Reconcile" || (op === "retry" && matches(remoteIndex, p.next)))
    return adopt(y);
  if (blocked) {
    ui.notify(
      "warn",
      blockedText(p, Object.keys(y.approved), bsp) +
        unbundledNote(p) +
        (y.replaceable ? ONLY_PRELOAD : ""),
      { label: "Show Changes", command: "fdm2.focus" },
      {
        label: "Deploy All Files (Full)…",
        command: "fdm.full",
        arg: { label: "", root },
      },
    );
    return;
  }
  if (!p.upload.length) return upToDateRun(y);
  const stop = firstBlocking(y.checks);
  if (stop) throw new Shown(stop.explanation + ". " + stop.nextAction);
  return upload(y);
}
/**
 * The application and the run. Deploy Changed Files without a row repeats the
 * last verified deployment while its target is unchanged; what changed since
 * decides how much is asked.
 */
async function startOf(
  c: Ctx,
  op: DeployOp,
  arg: Row | undefined,
  roots: string[],
): Promise<
  | { root: string; op: DeployOp; arg: Row | undefined; because?: string }
  | undefined
> {
  const { ui, state } = c;
  const choose = () => pick(ui, "Choose the application", roots);
  if (arg?.root && roots.includes(arg.root)) return { root: arg.root, op, arg };
  // One application: nothing to choose, and its target is remembered. Deploy…
  // is the way to another target.
  if (!arg && roots.length === 1 && (op === "preview" || op === "full"))
    return { root: roots[0], op, arg: { label: "", root: roots[0] } };
  if (op !== "incremental" || arg) return { root: await choose(), op, arg };
  const real = await Promise.all(
    roots.map(async (root) => ({ root, real: await c.canonical(root) })),
  );
  const active = ui.activeFile();
  const root =
    repeatRoot(real, active && (await c.canonical(active))) ?? (await choose());
  const canon = await c.canonical(root);
  const verified = state.get<Verified>(verifiedKey(root));
  const config = await loadConfig(root);
  const target = committed(verified, c.profiles()).target;
  const open = target && openFor(history(c), root, canon, asTarget(target));
  const answer = repeatable({
    verified,
    profiles: c.profiles(),
    changed: verified ? staleFor(config, verified, verified.client) : [],
    source: config.source,
    config: await configDigest(root),
    open: Boolean(open),
  });
  if (answer === "unfinished") {
    const { command, args, label } = openRow(root, open!, "");
    ui.notify(
      "warn",
      open!.mode === RESTORE
        ? LAST_WAS_RESTORE
        : unfinishedText(open!.target.bsp),
      { label, command: command!, arg: args![0] as Row },
      {
        label: "Preview Deployment",
        command: "fdm.preview",
        arg: { label: "", root },
      },
    );
    return undefined;
  }
  if (answer === "target") return { root, op, arg };
  const again = { label: "", root, repeat: true };
  return answer === "ok"
    ? { root, op, arg: again }
    : {
        root,
        op: "preview",
        arg: again,
        because: CONFIG_FILE + " changed since the last verified deployment",
      };
}
/** Why a repeated deployment ends as a preview; undefined: it need not. */
function needsReview(x: Pick<Displayed, "checks" | "base" | "p">) {
  const c = x.checks.find(
    (c) =>
      ["connection", "build", "concurrency"].includes(c.id) &&
      c.status !== "Pass" &&
      // Files that are overwritten knowingly are named in the question. With
      // a base the run never compares directly with SAP (planBaseline()).
      !(c.id === "concurrency" && x.base && !x.p.conflicts.length),
  );
  return c && c.label + ": " + c.explanation;
}
/** What fdm.config.json has come to name differently since `known`. */
const staleFor = (
  config: Awaited<ReturnType<typeof loadConfig>>,
  known: Selection,
  client: string | undefined,
) =>
  stale(
    config,
    {
      bsp: known.bsp,
      package: known.pkg,
      description: known.description,
      client,
    },
    known.seen,
  );
/**
 * Remembers the choices of a run for the row buttons once it has a plan, so
 * a switch to another target that is dismissed before leaves the previous
 * one. The first choices, and those of a plan that failed (SAP did not
 * answer, say), are kept too: nothing has to be entered again.
 */
async function committing<T>(
  c: Ctx,
  root: string,
  selection: Selection,
  plan: () => Promise<T>,
) {
  const at = "sel" + root,
    keep = () => c.state.update(at, selection);
  if (!c.state.get<Selection>(at)) await keep();
  try {
    const made = await plan();
    if (made) await keep();
    return made;
  } catch (e) {
    if (e !== cancel && !(e instanceof Cancelled)) {
      await keep();
      // The rows stay when they are about the target that was asked for.
      const { profile, bsp } = selection;
      if (
        !invalidate(
          c,
          "another target was chosen",
          (p) =>
            p.root === root &&
            (p.bsp !== bsp ||
              p.conn !== (profile || SIMULATION) ||
              p.source !== (selection.source ?? "webapp")),
        ) &&
        c.preview?.root === root
      )
        showHeading(c, { failed: true });
    }
    throw e;
  }
}
/** fdm.config.json, ui5-deploy.yaml and the target remembered for root. */
async function remembered(
  c: Ctx,
  op: DeployOp,
  arg: Row | undefined,
  root: string,
  pin?: { entry: Entry; profile: string },
) {
  const { state, g } = c;
  // The demo has one target and no question about it.
  const demo = inDemo(c, await c.canonical(root));
  // Read before any SAP request, so an invalid file stops the run here.
  const config: DeployConfig = demo
    ? { exclude: [], preloadExclude: [] }
    : await loadConfig(root);
  // ui5-deploy.yaml only adds proposals where fdm.config.json names nothing
  // and nothing is remembered: it is not part of `config`, so it never
  // makes a remembered choice stale and never changes the target of a run
  // that asks nothing. A file that cannot be used costs one log line.
  const deployFile = demo ? { notes: [] } : await readTarget(root);
  const detected = deployFile.found ?? {};
  // Connections at the address ui5-deploy.yaml names come first, then the
  // ones of the client: the one fdm.config.json names, or else the YAML's.
  const client = config.client ?? detected.client;
  const systems = byTarget(
    (demo ? [] : c.profiles()).sort(
      (a, b) =>
        Number(b.id === g.get("active")) - Number(a.id === g.get("active")),
    ),
    client,
    detected.url,
  );
  const expected = expects(systems, config.client, detected);
  // Row buttons and "Deploy" after a preview reuse the last choices for this
  // application; the confirmation dialog still shows all of them.
  const sel = state.get<Selection>("sel" + root);
  // A retry continues the target of its run; only the description and the
  // file values last seen may come from sel<root>, for the same BSP.
  const same =
    sel?.bsp === pin?.entry.target.bsp && sel?.profile === pin?.profile;
  const saved: Selection | undefined = demo
    ? DEMO
    : pin
      ? {
          profile: pin.profile,
          pkg: pin.entry.target.pkg,
          bsp: pin.entry.target.bsp,
          description: (same && sel?.description) || "",
          request: pin.entry.target.request || undefined,
          source: pin.entry.source ?? "webapp",
          seen: same ? sel?.seen : undefined,
        }
      : arg?.repeat
        ? state.get<Verified>(verifiedKey(root))
        : arg?.root
          ? sel
          : undefined;
  // Not when fdm.config.json has since been changed to name another target:
  // then the dialog asks again and the prompts show both values. A retry
  // keeps the target of the run it continues; the summary names the file's.
  const known =
    saved &&
    (saved.profile === "" || systems.some((x) => x.id === saved.profile))
      ? saved
      : undefined;
  const changed = known
    ? staleFor(
        config,
        known,
        systems.find((x) => x.id === known.profile)?.client,
      )
    : [];
  const reuse = reuses(op === "retry", changed) ? known : undefined;
  // Simulation is a practice run, never the silent target of a row button:
  // only a retry of a simulated run, or the Deploy button of a simulated
  // preview, keeps it without asking for the system again. So do files
  // selected in a simulated preview.
  const ask =
    !demo &&
    reuse?.profile === "" &&
    op !== "retry" &&
    !arg?.review &&
    !arg?.selection &&
    !arg?.replace &&
    !arg?.repeat;
  return {
    /** Started by the short way to deploy again. */
    repeat: Boolean(arg?.repeat),
    configured: await configDigest(root),
    pin,
    ask,
    config,
    deployFile,
    detected,
    systems,
    expected,
    known,
    changed,
    reuse,
  };
}
/** The system (or Simulation) and the source to deploy from. */
async function chooseSystem(c: Ctx, root: string, r: Known) {
  const { ui, state } = c;
  const {
    ask,
    config,
    deployFile,
    detected,
    systems,
    expected,
    known,
    changed,
  } = r;
  let { reuse } = r;
  // A run that reuses the remembered target does not ask for one, so the
  // line that names the proposals is left out there.
  for (const note of logged(deployFile.notes, !reuse)) ui.log(note);
  if (known && !reuse)
    ui.notify(
      "info",
      CONFIG_FILE +
        " now names another " +
        changed.join(", ") +
        " than the one used last (" +
        known.bsp +
        " · " +
        known.pkg +
        "). Choose the target again.",
    );
  const selection =
    reuse && !ask
      ? { id: reuse.profile }
      : required(
          await ui.quickPick(
            [
              ...systems.map((p) => ({
                label: p.name + " " + p.client,
                description: new URL(p.url).host + " · " + p.user,
                detail: matched(p, config.client, detected),
                id: p.id,
              })),
              {
                label: "Simulation",
                description:
                  (ask ? "used last time · " : "") +
                  "practice run in this workspace, nothing is sent to SAP",
                id: "",
              },
            ],
            {
              title: "Deploy to which system?",
              placeHolder: expected,
              ignoreFocusOut: true,
            },
          ),
        );
  // A system other than the remembered Simulation: its choices are asked.
  if (ask && selection.id) reuse = undefined;
  // Set in fdm.config.json: used as it is. Otherwise the row buttons reuse
  // the last answer and the dialog asks.
  const last = state.get<Selection>("sel" + root)?.source;
  const source: Source =
    config.source ??
    (reuse
      ? (reuse.source ?? "webapp")
      : required(
          await ui.quickPick(
            (Object.keys(SOURCES) as Source[]).map((id) => ({
              label: SOURCES[id].label,
              description: id === last ? "used last time" : "",
              detail: SOURCES[id].what,
              id,
            })),
            {
              title: "What should be deployed from " + appName(root) + "?",
              ignoreFocusOut: true,
            },
          ),
        ).id);
  let live: { p: Profile; client: SapSession } | undefined;
  if (selection.id) {
    const p = systems.find((x) => x.id === selection.id)!;
    live = { p, client: await c.session(p) };
  }
  return { live, source, reuse };
}
/** Package, BSP and description, and the choices to remember. */
async function chooseApp(
  c: Ctx,
  tx: Tx,
  root: string,
  r: Known,
  live: Live | undefined,
  source: Source,
) {
  const { ui, state } = c;
  const { config, detected, known, changed, reuse } = r;
  const chosen = live
    ? await liveTarget(
        c,
        tx,
        live.client,
        live.p,
        root,
        reuse,
        config,
        detected,
      )
    : undefined;
  const pkgFile = propose(config.package, detected.package),
    bspFile = propose(config.bsp, detected.bsp);
  const pkg =
    chosen?.pkg ??
    reuse?.pkg ??
    required(
      await ui.quickPick(
        leading(
          packages,
          pkgFile.value,
          (label) => ({
            label,
            description: "",
          }),
          pkgFile.from,
        ),
        { title: "Simulation · package", matchOnDescription: true },
      ),
    ).label;
  const catalog = () =>
    state.get<{ label: string; description: string; pkg: string }[]>(
      "catalog",
      [],
    );
  const liveBsp = chosen
    ? { label: chosen.bsp, description: "", pkg, exists: chosen.exists }
    : undefined;
  const existing =
    liveBsp ??
    (reuse
      ? (catalog().find((x) => x.label === reuse.bsp && x.pkg === pkg) ?? {
          label: "New BSP",
          description: "",
          pkg,
        })
      : undefined) ??
    (await pickSimBsp(c, pkg, bspFile, catalog));
  const fresh = liveBsp ? !liveBsp.exists : existing.label === "New BSP";
  const bsp = liveBsp
    ? liveBsp.label
    : fresh
      ? (
          reuse?.bsp ??
          (await input(
            ui,
            "New BSP name (Z…, up to 15 characters)" +
              hint(settle({ file: config.bsp, detected: detected.bsp })),
            bspFile.value,
          ))
        ).toUpperCase()
      : existing.label;
  ensure(
    live ||
      (/^Z[A-Z0-9_]{1,14}$/.test(bsp) &&
        (!fresh || !catalog().some((x) => x.label === bsp))),
    "Invalid or duplicate BSP",
  );
  const description = fresh
    ? reuse?.description ||
      (await input(
        ui,
        "Description for the new BSP " +
          bsp +
          " (max 60 characters)" +
          hint(
            settle({
              file: config.description,
              detected: detected.description,
            }),
          ),
        config.description ?? detected.description,
      ))
    : existing.description;
  const selection = selectionOf(c, root, {
    live,
    pkg,
    bsp,
    description,
    source,
    seen: seenAfter(config, changed, Boolean(reuse), known?.seen),
  });
  const target = {
    system: live ? live.p.url : "SIM",
    client: live ? live.p.client : "000",
    user: live ? live.p.user : "Developer",
    pkg,
    bsp,
    request: "",
  };
  return { pkg, bsp, fresh, description, target, catalog, selection };
}
/** The Simulation BSP picker: the catalogue of the package, then New BSP. */
async function pickSimBsp(
  c: Ctx,
  pkg: string,
  bspFile: { value?: string; from: string },
  catalog: () => { label: string; description: string; pkg: string }[],
) {
  const { ui } = c;
  return required(
    await ui.quickPick(
      [
        ...leading(
          catalog().filter((x) => x.pkg === pkg),
          bspFile.value,
          undefined,
          bspFile.from,
        ),
        {
          label: "New BSP",
          description: "",
          pkg,
          // The name the next box proposes, unless it is listed above.
          detail:
            bspFile.value &&
            !catalog().some((x) => x.label === bspFile.value && x.pkg === pkg)
              ? bspFile.value + " from " + bspFile.from
              : undefined,
        },
      ],
      { title: "Simulation • BSP", matchOnDescription: true },
    ),
  );
}
/** The choices of this run as remembered for the row buttons. */
function selectionOf(
  c: Ctx,
  root: string,
  s: Pick<Selection, "pkg" | "bsp" | "description" | "source" | "seen"> & {
    live: Live | undefined;
  },
): Selection {
  const { live, ...rest } = s;
  const old = c.state.get<Selection>("sel" + root);
  const profile = live?.p.id ?? "";
  return {
    ...rest,
    profile,
    // Chosen when a run writes: kept for the next run of this target.
    request:
      old?.pkg === s.pkg && old.profile === profile ? old.request : undefined,
  };
}
/** State keys of the target; adopts an import's baseline for it. */
async function targetKeys(
  c: Ctx,
  canon: string,
  root: string,
  target: Target,
  { live, source }: { live: Live | undefined; source: Source },
) {
  const { ui, state, g, told } = c;
  const { bsp } = target;
  const k = key(target, root),
    remote = "remote" + key(target),
    bodies = "bodies" + key(target),
    sizes = "sizes" + key(target);
  // A baseline that an import in another window or workspace recorded for
  // this folder and target. An existing baseline is never replaced.
  const hk = "handoff" + hash(canon),
    raw = g.get(hk),
    handoff = validHandoff(raw, Date.now()) ? raw : undefined;
  if (
    handoff &&
    handoff.system === target.system &&
    handoff.client === target.client &&
    handoff.bsp === bsp
  ) {
    if (!state.get<Base>(k)) {
      await state.update(k, {
        index: handoff.index,
        build: "",
        folder: handoff.folder,
      } satisfies Base);
      ui.log("Baseline from the import of " + bsp + " used.");
    }
    await g.update(hk, undefined);
  } else if (handoff && live && !told.has(hk)) {
    told.add(hk);
    ui.notify(
      "info",
      appName(root) +
        " was imported from " +
        handoff.bsp +
        " (client " +
        handoff.client +
        "). Its baseline applies only to that application on that system, so this run compares directly with SAP.",
    );
  }
  return { k, remote, bodies, sizes, sk: statusKey(canon, target, source) };
}
/**
 * Resolves the effective baseline for planning: when the app on SAP moved
 * between folders (e.g. root -> WebContent/), the old baseline describes a
 * different folder and is ignored so the run compares directly with SAP.
 */
function planBaseline(
  base: Base | undefined,
  fresh: boolean,
  mode: string,
  folder: string,
  last: Entry | undefined,
  remoteIndex: Index,
  local: Index,
) {
  const movedFrom =
    base && !fresh && (base.folder ?? "") !== folder
      ? (base.folder ?? "")
      : undefined;
  const effective = movedFrom !== undefined ? undefined : base;
  const direct = !effective && !fresh && mode !== "Full";
  // A continued deployment plans each file the user confirmed to overwrite
  // against SAP's version then, or against the project's file once that
  // changed. A preview applies no approval.
  const approved = last && mode !== "Preview" ? approvals(last) : {};
  const compared = direct ? { index: remoteIndex, build: "" } : effective;
  const ref = compared && confirmed(compared, consent(approved, local));
  return { effective, movedFrom, direct, approved, ref };
}
/** Applications whose build is held in memory for their next preview. */
const MAX_BUILDS = 3;
/**
 * The build of the application's last preview, for another preview, when
 * every input still has the bytes it was built from. It authorizes nothing:
 * SAP is read again, and only a preview's own Deploy button deploys a build
 * that was not made for that run. A build with inputs FioriOps cannot list
 * is never held.
 */
async function reusable(c: Ctx, canon: string, root: string, source: Source) {
  const held = c.builds?.get(canon);
  if (!held || held.root !== root || held.bundle.source !== source) return;
  try {
    await held.bundle.verify();
    c.ui.log("Built files of the last preview used: no input changed.");
    return held.bundle;
  } catch {
    c.builds?.delete(canon);
  }
}
function hold(c: Ctx, canon: string, root: string, bundle: Bundle) {
  const builds = (c.builds ??= new Map());
  builds.delete(canon);
  if (bundle.rebuild) return;
  builds.set(canon, { root, bundle });
  for (const old of builds.keys())
    if (builds.size > MAX_BUILDS) builds.delete(old);
}
/**
 * The preview's built files when its Deploy button deploys them unchanged,
 * or for another preview of unchanged files; else a fresh build.
 */
async function resolveBundle(
  x: Pick<PlanIn, "c" | "canon" | "root" | "source">,
  review: Review | undefined,
  mode: string,
  /** Selected files, when not every change is deployed. */
  only?: Omit<Parameters<typeof prepareSelected>[3], "signal"> & {
    names: string[];
  },
): Promise<Bundle> {
  const { ui } = x.c;
  const ordinary =
    !review && !only && !inDemo(x.c, x.canon) && mode === "Preview";
  const { canon, root, source } = x;
  const demo = inDemo(x.c, canon);
  ensure(!demo || !only, "The demo deploys all of its changed files together.");
  const kept = review && keptBuild(x.c, canon);
  const reused =
    kept &&
    kept.id === review.id &&
    (await kept.bundle.verify().then(
      () => true,
      () => false,
    ))
      ? kept.bundle
      : ordinary
        ? await reusable(x.c, canon, root, source)
        : undefined;
  if (reused) return reused;
  if (demo)
    return ui.progress({ title: SAMPLE_BUILD }, () =>
      sampleBuild(root, x.c.samples),
    );
  const made = await ui.progress(
    {
      title:
        source === "dist"
          ? "Building the application with UI5 tooling"
          : "Building Component-preload.js with UI5 tooling",
      cancellable: true,
    },
    async (_, token) => {
      const stop = new AbortController();
      token.onCancellationRequested(() => stop.abort());
      const built = only
        ? await prepareSelected(root, source, only.names, {
            ...only,
            signal: stop.signal,
          })
        : await prepare(root, source, true, stop.signal);
      if (token.isCancellationRequested) throw new Cancelled();
      return built;
    },
  );
  if (ordinary) hold(x.c, canon, root, made);
  return made;
}
const inventoryOf = (
  x: Pick<PlanIn, "bsp" | "c" | "live">,
  repo: RepositoryAdapter,
) =>
  x.c.ui.progress(
    {
      title: x.live
        ? "Reading " + x.bsp + " from SAP"
        : "Reading simulated " + x.bsp,
      cancellable: true,
    },
    async (_, token) => {
      const index = await repo.inventory(() => token.isCancellationRequested);
      if (token.isCancellationRequested) throw new Cancelled();
      return index;
    },
  );
/** The stored common versions as a source of deployed content. */
async function storedFor(
  x: Pick<PlanIn, "c" | "canon" | "pkg" | "root" | "target">,
) {
  if (x.c.keep(x.canon) !== "on") return undefined;
  const app = await snapshot(x.root).then(
    (s) => s.id,
    () => undefined,
  );
  return app === undefined
    ? undefined
    : (n: string, want: string) =>
        x.c.content
          .base(scopeOf(x), { pkg: x.pkg, app }, n, want)
          .catch(() => undefined);
}
/** Plans files against one read of SAP, for the run and for later edits. */
const planner =
  (x: {
    fresh: boolean;
    mode: string;
    folder: string;
    build: string;
    input: ReturnType<typeof bundleInput>;
    strict: boolean;
  }) =>
  (
    files: Files,
    index: Index,
    from: Base | undefined,
    run: Entry | undefined,
  ) => {
    const { fresh, mode, folder } = x;
    const b = planBaseline(
      from,
      fresh,
      mode,
      folder,
      run,
      index,
      digests(files),
    );
    const p = plan(
      files,
      x.build,
      index,
      b.ref,
      mode === "Full" || (fresh && !b.effective),
      Object.keys(b.approved),
      x.input,
      { direct: b.direct, strict: x.strict },
    );
    return { ...b, p };
  };
/** Why the reviewed preload may not be replaced on its own, if so. */
function refusedPreload(x: Planned, reviewed: Reviewed) {
  if (x.k !== reviewed.base)
    return "The target is not the one of that comparison. Preview again.";
  if (x.p.conflicts.length && x.remoteIndex[preload] !== reviewed.sap)
    return "It changed on SAP since that comparison. Preview again.";
  return whyNot(evidenceOf(x));
}
const evidenceOf = (
  x: Pick<
    Planned,
    | "base"
    | "bundle"
    | "c"
    | "canon"
    | "direct"
    | "p"
    | "remoteIndex"
    | "root"
    | "source"
  >,
): Evidence => ({
  plan: x.p,
  files: x.bundle.files,
  remote: x.remoteIndex,
  base: x.direct ? undefined : x.base,
  source: x.source,
  rebuild: x.bundle.rebuild,
  partial: Boolean(x.bundle.selected),
  unfinished: Boolean(openRun(x.c, x.root, x.canon)),
});
/** Mode, build, SAP's files and the plan: reads only. */
async function planStage(
  x: PlanIn,
  arg: Row | undefined,
  review: Review | undefined,
) {
  const { state } = x.c;
  const {
    canon,
    config,
    live,
    source,
    pkg,
    bsp,
    fresh,
    description,
    target,
    k,
  } = x;
  const base = state.get<Base>(k);
  const m = await modeOf(x, arg, review, base);
  if (!m) return;
  const { mode, switched, last } = m;
  const sim = live ? undefined : simulated(x.c, target, description);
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
      x.tx.seen,
    );
  await repo.validate(target);
  // Of the run itself, never of a button: the review or the unfinished run.
  const names = x.pin
    ? x.pin.entry.selection
    : review
      ? review.selection
      : x.op === "preview"
        ? arg?.selection
        : undefined;
  let remoteIndex = names?.length ? await inventoryOf(x, repo) : undefined;
  const selFolder = "folder" in repo ? (repo.folder ?? "") : "";
  const selBase =
    base && !fresh && (base.folder ?? "") !== selFolder ? undefined : base;
  const bundle = await resolveBundle(
    x,
    review,
    mode,
    names?.length
      ? {
          names,
          base: selBase,
          remote: remoteIndex!,
          stored: await storedFor(x),
        }
      : undefined,
  );
  remoteIndex ??= await inventoryOf(x, repo);
  const folder = "folder" in repo ? (repo.folder ?? "") : "";
  if (live && !fresh) await sawFolder(x.c, k, folder);
  const make = planner({
    fresh,
    mode,
    folder,
    build: bundle.build,
    input: bundleInput(source, config),
    strict: Boolean(bundle.rebuild),
  });
  const { effective, movedFrom, direct, approved, p } = make(
    bundle.files,
    remoteIndex,
    base,
    last,
  );
  // Baseline and approvals as they are then: Pull and Keep Local change them.
  const replan = (files: Files, index: Index) =>
    make(
      files,
      index,
      state.get<Base>(k),
      last && (history(x.c).find((h) => h.id === last.id) ?? last),
    ).p;
  const now = reviewOf({
    root: canon,
    conn: live ? live.p.id : SIMULATION,
    target,
    bsp,
    fresh,
    pkg,
    source,
    build: bundle.build,
    config,
    base: effective,
    plan: p,
    remote: remoteIndex,
    mode,
    hash,
    selection: bundle.selected?.names,
    files: bundle.files,
  });
  return {
    base: effective,
    movedFrom,
    sim,
    repo,
    bundle,
    remoteIndex,
    direct,
    approved,
    p,
    mode,
    switched,
    now,
    replan,
    /** Writes the preload and nothing else. */
    alone: false,
  };
}
/** The mode of this run, and whether a changed source makes it a preview. */
async function modeOf(
  x: ModeIn,
  arg: Row | undefined,
  review: Review | undefined,
  base: Base | undefined,
) {
  const { ui, state } = x.c;
  const { op, reuse, source, bsp, fresh, k, pin } = x;
  // A retry continues the interrupted or cancelled run, so its source is the
  // reference. Without a baseline it compares directly with SAP, so files
  // that run already uploaded are skipped and none of them is a conflict.
  let planned = state.get<Source>("src" + k);
  let last: Entry | undefined;
  if (pin) {
    last = pin.entry;
    planned = last.source;
  }
  const pickMode = async () => {
    const r = required(
      await ui.quickPick(modeChoices(bsp, Boolean(base), fresh), {
        title: "How should " + bsp + " be deployed?",
        ignoreFocusOut: true,
      }),
    );
    return typeof r === "string" ? r : r.label;
  };
  const wanted =
    fixedMode(
      op,
      review?.mode,
      Boolean(arg?.root),
      Boolean(reuse),
      Boolean(base),
      fresh,
    ) ?? (await pickMode());
  // A target that was last planned from the other source gets a preview
  // first, so the differences are seen before anything is uploaded.
  const switched =
    sourceSwitched(source, planned, !!base || op === "retry") &&
    !["Preview", "Reconcile"].includes(wanted);
  const mode = switched ? "Preview" : wanted;
  return { mode, switched, last };
}
/** Files that cannot be uploaded stop the run before anything is sent. */
function cannotUpload(x: FitIn) {
  const { ui, state } = x.c;
  const { mode, bundle, p, remoteIndex, root, bsp, repo, sim, sizes } = x;
  // Simulated sizes are kept in the workspace; the simulated upload adds its own.
  if (sim) sim.sizes = { ...state.get<Record<string, number>>(sizes, {}) };
  // Every planned file must fit before anything is created or written.
  const bad =
    mode === "Reconcile"
      ? []
      : unfit(bundle.files, p.upload, remoteIndex, repo.layout());
  if (bad.length) {
    setEvidence(x.c.status, x.sk, { pending: p.upload.length, conflicts: 0 });
    const r = unfitReport(bad, root, bsp, CONFIG_FILE);
    ui.changes(r.rows);
    ui.log(r.log);
    ui.notify("warn", r.warning);
    return true;
  }
  return false;
}
/** Changes to Deploy, the log and the status for the plan. */
const scopeOf = (x: { canon: string; target: Target }): Scope => ({
  root: x.canon,
  system: x.target.system,
  client: x.target.client,
  bsp: x.target.bsp,
});
/** Match an actual write to this project and saved SAP identity. */
export function writeEvidence(
  entries: Entry[],
  canon: string,
  profile: string,
  t: Target,
) {
  let differentTarget = false;
  for (const h of entries) {
    if (
      h.canon !== canon ||
      !h.profile ||
      h.unsent ||
      !(h.writeRefused || (h.result === "Verified" && h.completed.length))
    )
      continue;
    if (
      h.profile !== profile ||
      h.target.system !== t.system ||
      h.target.client !== t.client ||
      h.target.user !== t.user ||
      h.target.pkg !== t.pkg ||
      h.target.bsp !== t.bsp
    ) {
      differentTarget = true;
      continue;
    }
    const date = new Date(h.end ?? h.start);
    if (!Number.isFinite(date.getTime())) continue;
    return {
      previousWrite: {
        at: date.toISOString().slice(0, 16).replace("T", " ") + " UTC",
        refused: Boolean(h.writeRefused),
      },
    };
  }
  return { differentTarget };
}

/** The checks of src/preflight.ts, from what this run has read. */
function readiness(
  x: Pick<
    Planned,
    | "approved"
    | "base"
    | "bundle"
    | "c"
    | "canon"
    | "config"
    | "direct"
    | "fresh"
    | "live"
    | "p"
    | "pin"
    | "pkg"
    | "remoteIndex"
    | "target"
    | "tx"
  >,
  phase: Phase,
  check?: TransportCheck,
  usable?: boolean,
) {
  const { bundle, live, p } = x;
  const copies = p.upload.filter((n) => Object.hasOwn(x.remoteIndex, n)).length;
  const manifest = bundle.files.get("manifest.json");
  return evaluate(
    {
      live: Boolean(live),
      over: overwritten(p, x.approved, x.base?.yours, x.pin?.entry.files)
        .length,
      pkg: x.pkg,
      ...(live && !x.fresh
        ? writeEvidence(history(x.c), x.canon, live.p.id, x.target)
        : {}),
      localPkg: check?.local,
      otherOwner: Boolean(
        live &&
        check?.locked?.owner &&
        check.locked.owner.toUpperCase() !== live.p.user.toUpperCase(),
      ),
      lockedIn: check?.locked?.number,
      listed: check?.requests.map((r) => r.number),
      made: x.tx.made || undefined,
      request: x.target.request || undefined,
      // cannotUpload() has stopped the run before this for any other list.
      unfit: [],
      appId: appId(bundle.files),
      manifestSame: Boolean(
        manifest && digest(manifest) === x.remoteIndex["manifest.json"],
      ),
      excluded: bundle.omitted.length + bundle.left.length,
      base: Boolean(x.base) && !x.direct,
      fresh: x.fresh,
      plan: p,
      recovery: {
        off: captures(policyFor(x.c, x.canon), x.c.remote),
        usable,
        copies,
        creates: p.upload.length - copies,
      },
      index: !live
        ? "simulation"
        : x.config.appIndex === false
          ? "off"
          : "requested",
    },
    phase,
    new Date(),
  );
}
/** The Readiness row: below what to do next, above the files. */
function previewChecks(
  x: ShowIn,
  rows: Row[],
  id: string,
  check?: TransportCheck,
) {
  const { c, canon, root, p, remoteIndex, repo } = x;
  const sizes = repo.layout().sizes;
  const names = p.upload.filter((n) => Object.hasOwn(remoteIndex, n));
  const need = snapshotBytes(names.map((n) => sizes[n] ?? 0));
  const base = readiness(x, "preview", check);
  const current = () => {
    const policy = policyFor(c, canon);
    return updateRecovery(base, {
      off: captures(policy, c.remote),
      copies: names.length,
      creates: p.upload.length - names.length,
      tooLarge: need > policy.quotaMiB * 1024 * 1024,
    });
  };
  const checks = current();
  const render = (cs: Check[]) => stamp([readinessRow(cs, root, p)], id)[0];
  const row = render(checks);
  const files = rows.findIndex((r) => r.children);
  rows.splice(files < 0 ? rows.length : files, 0, row);
  return {
    checks,
    refreshRecovery: () => {
      Object.assign(row, render(current()));
    },
  };
}
/** What the rows of this plan offer beside comparing and pulling. */
async function offers(x: ShowIn, scope: Scope) {
  const { bundle, source } = x;
  const base = x.c.state.get<Base>(x.k);
  return {
    mergeable: await mergeable(x.c, {
      scope,
      pkg: x.pkg,
      source,
      files: bundle.files,
      states: x.p.states,
      base,
    }),
    replaceable: !whyNot(evidenceOf(x)),
    selectable:
      source === "webapp" &&
      !bundle.rebuild &&
      Boolean(base) &&
      x.movedFrom === undefined,
  };
}
async function showPlan(x: ShowIn) {
  const { ui } = x.c;
  const {
    op,
    root,
    live,
    source,
    pkg,
    bsp,
    fresh,
    config,
    bundle,
    remoteIndex,
    p,
    mode,
    movedFrom,
    direct,
    sim,
    k,
    remote,
    bodies,
    repo,
  } = x;
  const folder = "folder" in repo ? repo.folder : "";
  const system = live ? live.p.name + " " + live.p.client : "simulation";
  const local = source === "dist" ? "build files" : "local files";
  const where = bsp + " on " + system + " · " + pkg;
  // Never silent: a target other than the one the project file names.
  const off = deviations(config, {
    bsp,
    package: pkg,
    client: live?.p.client,
  });
  const blocked = concurrencyBlocked(p);
  const scope = scopeOf(x);
  const offered = await offers(x, scope);
  // The Deploy buttons of this preview carry its review.
  const id = randomUUID();
  const { rows, uploads, pulls } = planRows({
    root,
    source,
    files: bundle.files,
    remote: remoteIndex,
    plan: p,
    // A repeated deployment that is not confirmed leaves its review.
    mode: x.repeat ? "Preview" : mode,
    where,
    fresh,
    blocked,
    sim: !live,
    demo: isSample(bundle.build),
    review: id,
    preview: id,
    ...offered,
    selected: bundle.selected,
    open: (f) => ui.file(f),
  });
  replace(x.c, {
    ...pulls,
    id,
    canon: x.canon,
    head: {
      system: live?.p.name ?? "Simulation",
      client: live?.p.client,
      bsp,
      pkg,
      source,
      at: Date.now(),
    },
    ts: Date.now(),
    conn: live ? live.p.id : SIMULATION,
    bsp,
    mode,
    where,
    fresh,
    plan: p,
    files: new Map(bundle.files),
    drawn: bundle.files,
    replan: x.replan,
    base: k,
    status: x.sk,
    sim: sim ? { index: remote, bodies } : undefined,
    folder,
    scope,
    ...offered,
    selected: bundle.selected,
  });
  const { checks, refreshRecovery } = previewChecks(
    x,
    rows,
    id,
    await x.tx.seen.check,
  );
  ui.changes(withOpen(x.c, root, x.canon, rows));
  showHeading(x.c);
  const summary = planSummary({
    mode,
    where,
    configFile: CONFIG_FILE,
    off,
    source,
    omitted: bundle.omitted.length,
    left: bundle.left.length,
    direct,
    sample: isSample(bundle.build),
    retry: op === "retry",
    plan: p,
    folder,
    movedFrom,
    bsp,
    rest: bundle.selected?.rest.length,
  });
  ui.log(
    planLog(new Date().toLocaleTimeString(), summary, uploads, p, bundle.left) +
      "\n" +
      readinessLog(checks),
  );
  // A conflict is work left too: never "up to date".
  setEvidence(x.c.status, x.sk, {
    pending: p.upload.length,
    ...openCounts(p),
  });
  x.c.planned = { root, rows, refreshRecovery };
  ui.focus();
  const upToDate = p.remoteChanged.length
    ? "Nothing to upload to " +
      bsp +
      ". " +
      plural(p.remoteChanged.length, "file") +
      " changed on SAP, listed under Remote changes."
    : bsp + " is up to date with your " + local + ".";
  return {
    where,
    summary,
    blocked,
    id,
    upToDate,
    checks,
    folder,
    replaceable: offered.replaceable,
  };
}
/** The review a Deploy button of this plan refers to. */
function keepReview(
  x: Pick<Displayed, "c" | "canon" | "id" | "bundle" | "now">,
) {
  const { ui, reviews } = x.c;
  const { canon, id, bundle, now } = x;
  if (!bundle.rebuild) x.c.built?.set(canon, { id, bundle });
  else
    ui.log(
      "Deploy from this preview builds the application again: " +
        bundle.rebuild +
        ".",
    );
  reviews.set(
    canon,
    Object.freeze({
      id,
      ...now,
      local: Object.freeze({ ...now.local }),
      remote: Object.freeze({ ...now.remote }),
      upload: Object.freeze([...now.upload]) as string[],
      selection: Object.freeze([...now.selection]) as string[],
      sizes: Object.freeze({ ...now.sizes }),
    }),
  );
}
/** A preview ends here; its Deploy buttons carry its review. */
async function previewEnd(x: PreviewIn, because?: string) {
  const { ui, state } = x.c;
  const why = because ? reviewText(because) : "";
  const { root, source, k, p, bsp, blocked, upToDate, id, switched, where } = x;
  await state.update("src" + k, source);
  // Conflicts first: a plan that only has conflicts is not up to date.
  if (blocked) {
    ui.notify(
      "warn",
      why +
        (p.conflicts.length && !p.needsFull
          ? onlyPreload(p)
            ? preloadOnly(p) + (x.replaceable ? ONLY_PRELOAD : "")
            : plural(p.conflicts.length, "file") +
              (onlyRemote(p)
                ? " changed on SAP, not here. Compare or pull " +
                  (p.conflicts.length === 1 ? "it" : "them") +
                  " in Changes to Deploy."
                : " changed on SAP since your last deployment. Review " +
                  (p.conflicts.length === 1 ? "it" : "them") +
                  " in Changes to Deploy.")
          : bsp +
            " already exists on SAP but has no deployment record here. Deploy Full to upload every file, or use SAP's files as the baseline if they match yours."),
      ...(p.needsFull
        ? [
            {
              label: "Deploy All Files (Full)…",
              command: "fdm.full",
              arg: { label: "", root },
            },
            {
              label: "Use SAP Version as Baseline",
              command: "fdm.reconcile",
              arg: { label: "", root },
            },
          ]
        : [
            { label: "Show Changes", command: "fdm2.focus" },
            {
              label: "Deploy All Files (Full)…",
              command: "fdm.full",
              arg: { label: "", root },
            },
          ]),
    );
    return;
  }
  if (!p.upload.length) {
    ui.notify("info", upToDate);
    return;
  }
  keepReview(x);
  ui.notify(
    why ? "warn" : "info",
    why +
      (switched
        ? "The deployment source changed to " +
          SOURCES[source].short +
          ", so this is a preview. "
        : "") +
      "Ready to deploy " +
      plural(p.upload.length, "file") +
      " (" +
      SOURCES[source].short +
      ") to " +
      where +
      ". Nothing has been sent yet.",
    {
      label: "Deploy " + plural(p.upload.length, "file"),
      command: "fdm.deploy",
      arg: { label: "", root, review: id },
    },
    { label: "Show Changes", command: "fdm2.focus" },
  );
}
/** Use SAP Version as Baseline, or a retry that finds every file there. */
async function adopt(x: AdoptIn) {
  const { ui, state } = x.c;
  const { root, fresh, repo, p, bsp, summary, bundle, k, source } = x;
  const now = fresh
    ? {}
    : await reading(x.c, "Reading " + bsp + " again", (stop) =>
        repo.inventory(stop),
      );
  if (fresh || !matches(now, p.next)) {
    ui.notify(
      "warn",
      "SAP's files differ from yours, so they cannot be used as the baseline. See Changes to Deploy.",
    );
    return;
  }
  await confirm(ui, "Use the files on " + bsp + " as the baseline?", summary);
  await bundle.verify();
  await state.update(k, {
    ...p.next,
    folder: "folder" in repo ? (repo.folder ?? "") : "",
  });
  await state.update("src" + k, source);
  await agreed(x, p.next.index);
  if (x.live) await state.update("bsp" + x.live.p.id + root, bsp);
  // SAP holds these files: the unfinished runs of this target are over.
  const at = new Date().toISOString();
  // A run that only lacked its final check has it now.
  const last = openFor(history(x.c), root, x.canon, x.target);
  const checked =
    x.op === "retry" &&
    last?.result === "Unverified" &&
    // Of that run, not of the project as it is now.
    Object.entries(last.files ?? {}).every(([n, f]) => now[n] === f.intended)
      ? last
      : undefined;
  await state.update(
    "history",
    history(x.c).map((h) =>
      isOpen(h) && sameApp(h, root, x.canon) && key(h.target) === key(x.target)
        ? h.id === checked?.id
          ? { ...h, result: "Verified", end: at }
          : { ...h, settled: at }
        : h,
    ),
  );
  if (checked) ui.log("Verified by Continue Deployment.");
  setEvidence(x.c.status, x.sk, { pending: 0, conflicts: 0 });
  // The plan stays on screen, without the row of a run that is over.
  if (x.c.planned) ui.changes(x.c.planned.rows);
}
/**
 * Nothing to upload: SAP holds every local file. A baseline that differs
 * from what SAP and the project now agree on moves to it, as after a
 * deployment (a preview never gets here). Nothing is written on SAP.
 */
async function upToDateRun(x: UpToDateIn) {
  const { ui, state } = x.c;
  const { bsp, k, p, repo, source } = x;
  const next = {
    ...p.next,
    folder: "folder" in repo ? (repo.folder ?? "") : "",
  };
  if (matches(x.remoteIndex, next) && !sameBase(state.get<Base>(k), next)) {
    await state.update(k, next);
    ui.log(
      bsp +
        " already holds every local file: baseline updated, nothing was uploaded.",
    );
  }
  await agreed(x, p.next.index);
  await state.update("src" + k, source);
  ui.notify("info", x.upToDate);
}
/**
 * Only now, with a plan that writes, is a transport request chosen or
 * created, and the repository that writes made for it.
 */
async function upload(x: UploadIn) {
  const { ui } = x.c;
  let journal: Journal | undefined;
  try {
    const { writer, where, checks } = await chooseWriter(x);
    await remember(x);
    const j = await newJournal(x);
    journal = j;
    j.snapshot = await keepPrevious(x, j);
    await record({ ...x, checks }, writer, where, j);
  } finally {
    // Whatever ended the run: a request made for it and never written to.
    // A failed file may still have created the BSP in the request.
    if (
      x.tx.made &&
      !journal?.completed.length &&
      !journal?.uncertain.length &&
      !journal?.failed.length
    ) {
      const text =
        "Transport request " +
        x.tx.made +
        " was created for this deployment, but no file was uploaded into it.";
      ui.log(text);
      ui.notify("info", text);
    }
  }
}
/** Copies of what the run overwrites, when the user keeps them. */
export async function keepPrevious(
  x: Pick<
    Displayed,
    | "bsp"
    | "c"
    | "canon"
    | "folder"
    | "live"
    | "p"
    | "remoteIndex"
    | "sim"
    | "target"
  >,
  j: Entry,
) {
  const { ui, storage, remote, secrets } = x.c;
  const { live, sim } = x;
  const policy = policyFor(x.c, x.canon);
  const take = (o: Pick<CaptureIn, "isCancelled" | "report">) =>
    capture({
      policy,
      remote,
      storage,
      secrets,
      runId: j.id,
      target: x.target,
      root: x.canon,
      upload: x.p.upload,
      index: x.remoteIndex,
      read: async (n) =>
        live
          ? readRemote(live.client, x.bsp, (x.folder ?? "") + n)
          : sim!.body(n),
      now: Date.now(),
      log: (s) => ui.log(s),
      ...o,
    });
  if (captures(policy, remote)) return take({});
  try {
    return await ui.progress(
      {
        title: "Storing SAP's previous versions of " + x.bsp,
        cancellable: true,
      },
      (progress, token) =>
        take({
          isCancelled: () => token.isCancellationRequested,
          report: (done, all) => progress.report({ message: done + "/" + all }),
        }),
    );
  } catch (e) {
    if (!(e instanceof Shown)) throw e;
    ui.fail(e);
    ui.notify("info", "Recovery snapshots are on for this editor.", {
      label: "Configure Recovery Snapshots",
      command: "fdm.snapshots",
    });
    throw cancel;
  }
}
/** Request, writing repository and the user's confirmation. */
async function chooseWriter(x: WriterIn) {
  const { ui, state, g } = x.c;
  const {
    root,
    canon,
    live,
    target,
    pkg,
    bsp,
    reuse,
    detected,
    k,
    sim,
    fresh,
    description,
    p,
    summary,
    config,
    bundle,
  } = x;
  let where = x.where;
  if (live)
    target.request = await chooseRequest(
      x.c,
      x.tx,
      live.client,
      live.p,
      pkg,
      bsp,
      x.pin
        ? x.pin.entry.target.request
        : reuse?.pkg === pkg && reuse.bsp === bsp
          ? reuse.request
          : undefined,
      Boolean(reuse),
      detected.transport,
      g.get<string>("req" + live.p.id + pkg),
      { rest: Boolean(x.pin), same: "last:same" + k },
    );
  else if (pkg !== "$TMP")
    target.request = await transport(
      x.c,
      x.tx,
      pkg,
      state.get<string>("last" + k),
    );
  if (sim) {
    sim.requests = requests(x.c);
    sim.readOnly = false;
  }
  const writer =
    sim ??
    new FilestoreRepository(
      live!.client,
      bsp,
      { pkg, request: target.request || undefined },
      fresh ? description : "",
      false,
      undefined,
      undefined,
      x.tx.seen,
    );
  const held = Boolean(
    live && (await x.tx.seen.check?.catch(() => undefined))?.locked,
  );
  await writer.validate(target);
  const checks = readiness(
    x,
    "execute",
    live && (await x.tx.seen.check?.catch(() => undefined)),
    captures(policyFor(x.c, x.canon), x.c.remote) === undefined &&
      (await SnapshotStore.usable(x.c.storage, x.c.secrets).catch(() => false)),
  );
  const stop = firstBlocking(checks);
  // Before the question: nothing is confirmed that cannot be done. A full
  // deployment confirms its conflicts below.
  ensure(
    !stop,
    "Not ready to deploy: " + stop?.label + ": " + stop?.explanation + ".",
  );
  if (target.request) {
    where += " · " + target.request;
    const sel = state.get<Selection>("sel" + root);
    if (sel)
      await state.update("sel" + root, { ...sel, request: target.request });
  }
  const over = overwritten(
    p,
    x.approved,
    x.base?.yours,
    x.pin?.entry.files,
  ).length;
  const question = x.alone
      ? "Replace " + preload + (live ? " on SAP?" : " on simulated SAP?")
      : over
        ? "Overwrite " +
          plural(over, "file") +
          (live ? " that changed on SAP?" : " that changed on simulated SAP?")
        : live
          ? "Deploy " +
            plural(p.upload.length, "file") +
            " to " +
            bsp +
            (target.request ? " in transport request " + target.request : "") +
            "?"
          : "Run the simulated deployment?",
    detail =
      (x.alone
        ? "Only this generated file is written. Every other file of your project is the same on SAP.\n\nSystem: " +
          (live ? live.p.name + " · client " + live.p.client : "Simulation") +
          "\nBSP application: " +
          bsp +
          "\nPackage: " +
          pkg +
          "\nFile: " +
          preload +
          "\n\n"
        : "") +
      summary +
      "\n\nFiles are uploaded one by one and read back to verify them. Files on SAP that are not in your project are kept." +
      (target.request
        ? "\n\nTransport request: " +
          target.request +
          "." +
          (held
            ? " SAP already holds " + bsp + " in it, so no other can be used."
            : "") +
          " Check the request in SE09 or SE10 afterwards; FioriOps never releases it."
        : "") +
      (live && config.appIndex !== false ? "\n\n" + INDEX_NOTE : "") +
      copiesNote(x.c, canon, p, x.remoteIndex) +
      readinessDetail(checks);
  if (x.repeat) await confirmRepeat(x, checks);
  else if (p.conflicts.length) {
    // The first button is the default one: Enter does not overwrite.
    const c = await ui.modal(question, detail, "Review Conflicts", "Continue");
    // Nothing has been written yet: the rows are there to compare.
    if (c === "Review Conflicts") ui.focus();
    if (c !== "Continue") throw cancel;
  } else await confirm(ui, question, detail);
  await bundle.verify();
  stillSaved(x.c, live?.p);
  // Deployed from its preview: that review is used up.
  forgetPreview(x.c, canon);
  return { writer, where, checks };
}
/** What a confirmation says about recovery snapshots that are on. */
function copiesNote(c: Ctx, canon: string, p: Plan, index: Index) {
  if (captures(policyFor(c, canon), c.remote)) return "";
  const n = p.upload.filter((f) => Object.hasOwn(index, f)).length;
  return n
    ? "\n\nSAP's current version of " +
        plural(n, "file") +
        " is stored on this computer first (recovery snapshot)."
    : "";
}
const warned = (checks: Check[]) =>
  checks.filter((c) => c.status === "Warning");
/** The only question of a repeated deployment. */
async function confirmRepeat(
  x: Pick<
    Displayed,
    | "approved"
    | "base"
    | "bsp"
    | "bundle"
    | "c"
    | "canon"
    | "config"
    | "folder"
    | "id"
    | "live"
    | "now"
    | "p"
    | "pin"
    | "pkg"
    | "source"
    | "target"
    | "remoteIndex"
  >,
  checks: Check[],
) {
  const { ui } = x.c;
  const { live, bundle, p } = x;
  const over = overwritten(p, x.approved, x.base?.yours, x.pin?.entry.files);
  const { title, detail } = repeatQuestion({
    over,
    system: live ? live.p.name + " " + live.p.client : "Simulation",
    bsp: x.bsp,
    pkg: x.pkg,
    request: x.target.request,
    source: x.source,
    upload: p.upload,
    preload: preloadName,
    bytes: p.upload.reduce((n, f) => n + (bundle.files.get(f)?.length ?? 0), 0),
    folder: x.folder,
    copies: captures(policyFor(x.c, x.canon), x.c.remote)
      ? undefined
      : p.upload.filter((n) => Object.hasOwn(x.remoteIndex, n)).length,
    index: !live
      ? "simulation"
      : x.config.appIndex === false
        ? "off"
        : "requested",
  });
  // Not confirmed: the plan is on screen and its Deploy button works.
  keepReview(x);
  const answer = await ui.modal(
    title,
    detail + readinessDetail(warned(checks)),
    // As in the other confirmation: Enter does not overwrite.
    ...(over.length ? ["Compare", "Deploy"] : ["Deploy", "Compare"]),
  );
  if (answer === "Compare") ui.focus();
  if (answer !== "Deploy") throw cancel;
}
/** The folders of `created` that hold none of the files already there. */
export function newFolders(created: string[], there: string[]) {
  const of = (names: string[]) =>
    names.flatMap((n) => {
      const parts = n.split("/").slice(0, -1);
      return parts.map((_, i) => parts.slice(0, i + 1).join("/"));
    });
  const old = new Set(of(there));
  return [...new Set(of(created))].filter((d) => !old.has(d)).sort();
}
/** The history entry of this deployment, before its first write. */
async function newJournal(x: JournalIn) {
  const { root, target, mode, source, p } = x;
  // A hanging git (a lock, a network file system) must not hold the run.
  const git = async (arg: string) =>
    promisify(execFile)("git", ["rev-parse", arg, "HEAD"], {
      cwd: root,
      timeout: 5000,
    }).then(
      (r) => r.stdout.trim().split("\n")[0],
      () => "-",
    );
  const held = (n: string) => Object.hasOwn(x.remoteIndex, n);
  const created = p.upload.filter((n) => !held(n));
  const j: Entry = {
    target,
    root,
    id: randomUUID(),
    start: new Date().toISOString(),
    mode,
    source,
    git: (await Promise.all([git("--abbrev-ref"), git("--verify")])).join(" "),
    planned: p.upload,
    approved: {
      ...x.approved,
      ...approvedNow(
        [...p.conflicts, ...p.replaced],
        x.remoteIndex,
        p.next.index,
      ),
    },
    completed: [],
    uncertain: [],
    failed: [],
    result: "In progress",
    profile: x.live?.p.id ?? "",
    canon: x.canon,
    ...(x.bundle.selected ? { selection: x.bundle.selected.names } : {}),
    schema: 2,
    files: Object.fromEntries(
      p.upload.map((n) => [
        n,
        {
          before: held(n) ? x.remoteIndex[n] : null,
          intended: p.next.index[n],
        },
      ]),
    ),
    created,
    folders: newFolders(created, Object.keys(x.remoteIndex)),
    bspCreated: x.fresh,
    requestCreated: Boolean(target.request) && x.tx.made === target.request,
  };
  return j;
}
/** Uploads the files, then checks the whole application, each cancellable. */
export async function uploadAndCheck(
  x: Pick<RecordIn, "bsp" | "c" | "live" | "target"> & {
    bundle: { files: Files };
    p: ReturnType<typeof plan>;
    /** Component-preload.js and nothing else. */
    alone?: boolean;
  },
  writer: RepositoryAdapter,
  j: Entry,
  save: () => Promise<void>,
): Promise<Base> {
  const { bsp, bundle, live, p, target } = x;
  const { ui } = x.c;
  stillSaved(x.c, live?.p);
  let uploaded = () => {};
  const uploading = new Promise<boolean>(
    (done) => (uploaded = () => done(false)),
  );
  let running!: Promise<Base>;
  let stopCheck = false;
  ensure(
    !x.alone || (p.upload.length === 1 && p.upload[0] === preload),
    "Only Component-preload.js may be written by this run. Nothing was sent.",
  );
  const settled = await ui.progress(
    {
      title: live ? "Deploying to " + bsp : "Simulating deployment",
      cancellable: true,
    },
    (progress, token) => {
      const report = () =>
        progress.report({
          message:
            j.completed.length +
            "/" +
            p.upload.length +
            (token.isCancellationRequested
              ? " · stopping after the current file"
              : ""),
        });
      token.onCancellationRequested(report);
      running = deploy(
        writer,
        target,
        bundle.files,
        p,
        j,
        async () => {
          report();
          await save();
          if (j.completed.length === p.upload.length) uploaded();
        },
        () => token.isCancellationRequested,
        () => stopCheck,
      );
      return Promise.race([
        running.then(
          () => true,
          () => true,
        ),
        uploading,
      ]);
    },
  );
  // Every file is on SAP now: a cancel only leaves them unverified.
  return settled
    ? await running
    : await ui.progress(
        {
          title: live
            ? "Verifying " + bsp + " on SAP"
            : "Verifying simulated " + bsp,
          cancellable: true,
        },
        (_, token) => {
          token.onCancellationRequested(() => (stopCheck = true));
          return running;
        },
      );
}
/** The journal of a run and, in Simulation, what its BSP holds now. */
export async function saveRun(c: Ctx, j: Entry, sim?: Simulator) {
  const { state } = c;
  if (sim) {
    const k = key(j.target);
    await state.update("remote" + k, await sim.inventory());
    // Simulated data, not SAP source: kept so it can be compared later.
    await state.update("bodies" + k, sim.bodies);
    await state.update("sizes" + k, sim.sizes);
  }
  await state.update(
    "history",
    trim([j, ...history(c).filter((x) => x.id !== j.id)]),
  );
}
/** The upload with progress and Cancel; the journal saved after each file. */
async function record(
  x: RecordIn,
  writer: RepositoryAdapter,
  where: string,
  j: Entry,
) {
  const { ui, state } = x.c;
  const { sim, fresh, bsp, description, pkg, catalog, p } = x;
  const save = () => saveRun(x.c, j, sim);
  try {
    await save();
    if (fresh && sim)
      await state.update("catalog", [
        ...catalog(),
        { label: bsp, description, pkg },
      ]);
    // Practice runs are paced so that progress and Cancel can be seen.
    if (sim) sim.pace = simPace(p.upload.length);
    const verified = await uploadAndCheck(x, writer, j, save);
    await deployed(
      x,
      where,
      {
        ...(x.alone && x.base
          ? afterPreload(x.base, verified.index[preload])
          : verified),
        folder: writer.folder ?? "",
      },
      j,
    );
  } catch (e) {
    if (e instanceof Unverified) unverified(x, j);
    else if (e instanceof Cancelled) stopped(x, j);
    else throw broken(x, j, e);
  } finally {
    j.end = new Date().toISOString();
    if (j.result === "In progress") j.result = "Interrupted";
    if (j.result !== "Verified") forgetEvidence(x.c.status, x.sk);
    await save();
    ui.log("Result: " + j.result);
  }
}
/**
 * The BSP, package and request of a confirmed deployment, remembered before
 * its first write: an interrupted or failed run proposes them again.
 */
async function remember(x: UploadIn) {
  const { state, g } = x.c;
  const { root, k, target, live, bsp, pkg } = x;
  await state.update("last" + k, target.request);
  if (!live) return;
  await state.update("bsp" + live.p.id + root, bsp);
  if (target.request) await g.update("req" + live.p.id + pkg, target.request);
  const { keep, dropped } = recentPackages(
    g.get<string[]>("pkgs" + live.p.id, []),
    pkg,
  );
  await g.update("pkgs" + live.p.id, keep);
  // A package that drops off the list takes its request with it.
  for (const old of dropped) await g.update("req" + live.p.id + old, undefined);
}
/** Verified: baseline, remembered choices, the result and the app index. */
/** The project and SAP hold the same files now: kept as their common version. */
const agreed = (
  x: Pick<Displayed, "bundle" | "c" | "canon" | "pkg" | "source" | "target">,
  index: Index,
) =>
  keepCommon(
    x.c,
    {
      scope: scopeOf(x),
      pkg: x.pkg,
      source: x.source,
      files: x.bundle.files,
    },
    index,
  );
async function deployed(x: DoneIn, where: string, verified: Base, j: Entry) {
  const { ui, state } = x.c;
  const drift = j.drift ?? [];
  const { k, source, live, bsp, p, bundle, config } = x;
  const left = bundle.selected?.rest.length ?? 0;
  // The next deployment builds the preload again, with the files left out.
  setEvidence(x.c.status, x.sk, {
    pending: left && left + Number(p.upload.includes(preloadName)),
    conflicts: 0,
  });
  // A file kept local but not selected still replaces another's version later.
  const yours = x.base?.yours && settledWith(x.base, p.upload).yours;
  await state.update(k, { ...verified, ...(left && yours ? { yours } : {}) });
  if (live) await sawFolder(x.c, k, verified.folder ?? "");
  await state.update("src" + k, source);
  await state.update(verifiedKey(x.root), {
    ...x.selection,
    request: x.target.request || undefined,
    url: live?.p.url ?? "",
    client: live?.p.client ?? "000",
    config: x.configured,
  } satisfies Verified);
  replace(x.c, undefined);
  const rows: Row[] = [
    {
      label: "Deployed " + plural(p.upload.length, "file"),
      description:
        "verified on " +
        where +
        (left ? " · " + plural(left, "local change") + " not deployed" : ""),
      icon: "pass",
    },
  ];
  ui.changes(rows);
  // Only the ways to open the app that apply to it; none in Simulation.
  const links = live
    ? launchOptions(bundle.files, config, {
        url: live.p.url,
        client: live.p.client,
        bsp,
      })
    : [];
  const others = drift.length ? driftText(drift) : "";
  if (others) ui.log(others);
  ui.notify(
    "info",
    "Deployed and verified " +
      plural(p.upload.length, "file") +
      " on " +
      where +
      (x.repeat
        ? " in " + ((Date.now() - Date.parse(j.start)) / 1000).toFixed(1) + " s"
        : "") +
      "." +
      (others && " " + others + " Preview to review it."),
    ...links,
  );
  // Files kept on SAP are the rule, not a warning.
  const open = warned(x.checks).filter(
    (c) => c.id !== "retained" && c.id !== "permissions",
  );
  if (x.repeat && open.length)
    ui.notify(
      "warn",
      "Deployed with warnings: " + open.map((c) => c.label).join(", ") + ".",
      { label: "View Log", command: "fdm.logs" },
    );
  await agreed(x, verified.index);
  await indexAfter(x.c, j, live?.client, config, rows);
}
/**
 * The run is verified and recorded, and the user was told: whatever SAP
 * answers here goes to the log and changes nothing.
 */
export async function indexAfter(
  c: Ctx,
  j: Entry,
  client: SapSession | undefined,
  config: Pick<DeployConfig, "appIndex">,
  /** Those of the finished run on screen; a warning is added below them. */
  rows: Row[],
) {
  // Simulation has no index.
  if (!client) return;
  const at = () => new Date().toISOString();
  if (config.appIndex === false) {
    j.index = { state: "off", at: at() };
    return;
  }
  const { bsp } = j.target;
  const index = await c.ui.progress(
    {
      title: "Updating the application index for " + bsp,
    },
    () => recalculateAppIndex(client, bsp),
  );
  const { state, text } = index;
  c.ui.log((state === "warning" ? "Warning: " : "") + text + ".");
  j.index = { state, at: at(), ...(state === "warning" ? { text } : {}) };
  if (state !== "warning") return;
  c.ui.notify("warn", "Application index for " + bsp + ": " + text + ".");
  c.ui.changes([
    ...rows,
    {
      label: "Application index",
      description: "Warning · " + text,
      icon: "warning",
    },
  ]);
}
/** The final check was cancelled: only that check is left. */
function unverified(x: StoppedIn, j: Entry) {
  const { ui } = x.c;
  const again = {
    command: "fdm.retry",
    arg: { label: "", root: x.root, journal: j.id },
  };
  const text = unverifiedText(x.bsp);
  replace(x.c, undefined);
  ui.changes([
    {
      label: "Uploaded, not verified",
      description: "continue to verify · nothing left to upload",
      icon: "warning",
      command: again.command,
      args: [again.arg],
    },
  ]);
  ui.log(text);
  ui.notify(
    "warn",
    text,
    { label: "Continue Deployment", ...again },
    { label: "Show Changes", command: "fdm2.focus" },
  );
}
/** What is on SAP and what is left. The baseline stays as it was. */
function unfinishedRows(x: StoppedIn, j: Entry) {
  const { root, live, bsp, p } = x;
  const left = p.upload.filter((n) => !j.completed.includes(n));
  replace(x.c, undefined);
  const head =
    incompleteText(j) +
    " · " +
    bsp +
    " on " +
    (live ? live.p.name + " " + live.p.client : "simulation");
  x.c.ui.changes(
    cancelRows(root, head, j.completed, left, Boolean(live), j.id, j.uncertain),
  );
}
/** A run that failed: the rows and the message lead on from there. */
function broken(x: StoppedIn, j: Entry, e: unknown) {
  const { root } = x;
  // Only what follows a verified run failed: nothing is left to continue.
  if (j.result === "Verified") return e;
  if (j.unsent) {
    const again = { command: "fdm.preview", arg: { label: "", root } };
    replace(x.c, undefined);
    x.c.ui.changes([
      {
        label: "SAP changed before the upload",
        description: "nothing was uploaded · click to preview again",
        icon: "warning",
        command: again.command,
        args: [again.arg],
      },
    ]);
    if (e instanceof Shown) e.next = { label: "Preview Again", ...again };
  } else {
    unfinishedRows(x, j);
    if (e instanceof Shown)
      e.next = {
        label: "Continue Deployment",
        command: "fdm.retry",
        arg: { label: "", root, journal: j.id },
      };
  }
  return e;
}
/** Cancelled between two files. */
function stopped(x: StoppedIn, j: Entry) {
  const { ui } = x.c;
  const { root, bsp, p, remoteIndex } = x;
  unfinishedRows(x, j);
  const text = cancelText(
    j.completed.length,
    p.upload.length,
    bsp,
    Object.hasOwn(remoteIndex, preloadName),
  );
  ui.log(text);
  ui.notify(
    "info",
    text,
    {
      label: "Continue Deployment",
      command: "fdm.retry",
      arg: { label: "", root, journal: j.id },
    },
    { label: "Show Changes", command: "fdm2.focus" },
  );
}
