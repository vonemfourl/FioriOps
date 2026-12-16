import * as v from "vscode";
import { dirname } from "node:path";
import { realpath } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import {
  prepare,
  check,
  hash,
  isText,
  snapshot,
  Files,
  Cancelled,
} from "./build";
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
import { diagnose as report } from "./diagnostics";
import {
  bspName,
  bspPackage,
  list,
  listApps,
  AppEntry,
  FILESTORE_TERM,
} from "./filestore";
import { FilestoreRepository } from "./sap";
import {
  createTransport as createSapTransport,
  packageName,
  REQUEST_RE,
  requestText,
  transportCheck,
  TRANSPORT_DEPLOY,
  gated,
} from "./cts";
import { importBsp } from "./importer";
import { guard, outermost, plain, printable } from "./names";
import {
  Cache,
  GONE,
  LOCAL,
  Ref,
  SAP,
  SIMULATION,
  STALE,
  compare,
  parse,
  remote as readRemote,
  rowFile,
  uri,
} from "./diff";
import { collect, canPull, listing, patched, pullRows, write } from "./pull";
import {
  Profile,
  SapSession,
  validate,
  message,
  discovery,
  fieldError,
} from "./session";
import {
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
  Review,
  reviewMismatch,
  unfit,
} from "./core";
// Every notification text passes plain(): see guard() in src/names.ts.
let w = guard(v.window);
const SHOWN =
  /^(Invalid or duplicate BSP|Add a connection first|Reauthenticate|Preload build or source validation failed\.|Upload interrupted\.|Released or unsuitable transport\.|Use HTTPS origin|Remote conflict|Remote changed\. Preview again\.|Missing baseline|Readback mismatch|Final verification failed|Remote file is stored in text mode|Transport request|Transportable deployment is switched off|Transport check failed|Unexpected transport check answer|Package \S+ (was not found|is local)|Invalid package name|Invalid prefix|No package found|Invalid transport request number|Invalid transport request description|Transport request was not created|Preview only|BSP [A-Z0-9_/]+ is (locked|already in)|Target BSP mismatch|No simulated content for this file|Package mismatch|BSP description required|Invalid description|Empty files are not supported|Missing ETag|Source changed|BSP [A-Z0-9_/]+ belongs to package|Cannot verify the BSP package|UI5 CLI not found in the project|This is a TypeScript application\.|BSP application not found|BSP application has no files|Unsafe remote file name|Case-colliding remote files|Target folder is not empty|Target is not a folder|Preload exclusion|Invalid pattern in|Invalid JSON in|Unknown keys in|Invalid exclude in|Invalid preloadExclude in|Invalid source in|Invalid includeDebugSources in|Invalid includeSourceMaps in|Invalid appIndex in|Invalid flpIntent in|Invalid (bsp|package|client|language) in|Credentials must not be placed in fdm\.config\.json|Linked local path|Not a folder|Not a regular local file|Local name differs only in case|Local files changed since the confirmation|Could not (read|write) webapp\/|No longer on SAP|Too many files to pull at once|Too large to pull at once|Save or revert your changes first|Pulled \d+ of \d+ files?\.|Build output|Deployment source changed in|HTTP \d{3}\b)/;
/**
 * User-facing text: known messages as one plain line (SHOWN matches by
 * prefix, so what follows may hold a value), everything else generic.
 */
function shown(e: unknown) {
  return e instanceof Error && SHOWN.test(e.message)
    ? plain(e.message, 300)
    : message(e);
}
const cancel = Symbol();
function required<T>(value: T | undefined) {
  if (value === undefined) throw cancel;
  return value;
}
async function input(prompt: string, value = "", password = false) {
  return required(
    await w.showInputBox({
      prompt,
      value,
      password,
      ignoreFocusOut: true,
      validateInput: (x) => (x.trim() ? undefined : "Required"),
    }),
  );
}
async function pick(title: string, items: string[]) {
  return required(
    await w.showQuickPick(items, { title, ignoreFocusOut: true }),
  );
}
async function confirm(title: string, detail: string) {
  if (
    (await w.showWarningMessage(title, { modal: true, detail }, "Continue")) !==
    "Continue"
  )
    throw cancel;
}
type Entry = Journal & {
  target: Target;
  root: string;
  id: string;
  start: string;
  end?: string;
  mode: string;
  source?: Source;
  git: string;
  planned: string[];
};
/** A tree row. `root` lets inline buttons know which application they act on. */
type Row = {
  label: string;
  description?: string;
  tooltip?: string;
  icon?: string;
  command?: string;
  args?: unknown[];
  context?: string;
  root?: string;
  /** BSP-relative path of a file row in Changes to Deploy. */
  file?: string;
  /** Deploy buttons of a preview: the review they deploy. */
  review?: string;
  children?: Row[];
  expanded?: boolean;
};
class View implements v.TreeDataProvider<Row> {
  event = new v.EventEmitter<void>();
  onDidChangeTreeData = this.event.event;
  rows: Row[] = [];
  getTreeItem(r: Row) {
    const item = new v.TreeItem(
      r.label,
      r.children
        ? r.expanded
          ? v.TreeItemCollapsibleState.Expanded
          : v.TreeItemCollapsibleState.Collapsed
        : v.TreeItemCollapsibleState.None,
    );
    item.description = r.description;
    item.tooltip = r.tooltip;
    item.contextValue = r.context;
    if (r.icon) item.iconPath = new v.ThemeIcon(r.icon);
    if (r.command)
      item.command = {
        command: r.command,
        title: r.label,
        arguments: r.args ?? [r],
      };
    return item;
  }
  getChildren(r?: Row) {
    return r ? (r.children ?? []) : this.rows;
  }
  set(rows: Row[]) {
    this.rows = rows;
    this.event.fire();
  }
}
/** What the user picked for an application, reused by the row buttons. */
type Selection = {
  profile: string;
  pkg: string;
  bsp: string;
  description: string;
  request?: string;
  source?: Source;
  /** What fdm.config.json proposed when these choices were made. */
  seen?: Shared;
};
// Records written before the choice existed have no source: source files.
const SOURCES: Record<Source, { label: string; short: string; what: string }> =
  {
    webapp: {
      label: "Source files (webapp/)",
      short: "source files",
      what: "the files in webapp/ as they are, plus the generated Component-preload.js",
    },
    dist: {
      label: "Build files (output of ui5 build)",
      short: "build files",
      what: "what the project's UI5 build produces: minified files, -dbg.js copies and Component-preload.js",
    },
  };
/** What the rows in Changes to Deploy were planned from. */
type Preview = {
  root: string;
  ts: number;
  /** Profile id, or SIMULATION. */
  conn: string;
  bsp: string;
  source: Source;
  index: Index;
  files: Files;
  /** Workspace state key of the baseline for this target and application. */
  base: string;
  /** Names listed under Conflicts and under Kept on SAP. */
  conflicts: string[];
  kept: string[];
  /** Simulation: workspace state keys of the simulated index and content. */
  sim?: { index: string; bodies: string };
};
const appName = (root: string) => root.split(/[\\/]/).pop() ?? root;
const when = (iso: string) =>
  new Date(iso).toLocaleString(undefined, {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
const preloadName = "Component-preload.js";
const STALE_PLAN = "The deployment plan changed. Review the files again.";
/** An imported baseline waits this long for its folder to be opened. */
const HANDOFF_DAYS = 30;
type Handoff = {
  system: string;
  client: string;
  bsp: string;
  index: Index;
  ts: number;
};
const kb = (bytes: number) =>
  bytes < 1024 ? bytes + " B" : (bytes / 1024).toFixed(1) + " KB";
const plural = (n: number, word: string) =>
  n + " " + word + (n === 1 ? "" : "s");
export async function projects() {
  // A manifest inside another application's webapp/ is not an application.
  return outermost(
    (
      await v.workspace.findFiles(
        "**/webapp/manifest.json",
        "**/{node_modules,dist,.git,coverage}/**",
      )
    )
      .filter((u) => u.scheme === "file")
      .map((u) => dirname(dirname(u.fsPath)))
      .sort(),
  );
}
export function activate(ctx: v.ExtensionContext) {
  const output = w.createOutputChannel("FioriOps");
  ctx.subscriptions.push(output);
  const views = ["Applications", "Connections", "Changes", "History"].map(
    (_, i) => {
      const view = new View();
      ctx.subscriptions.push(
        view.event,
        w.registerTreeDataProvider("fdm" + i, view),
      );
      return view;
    },
  );
  const state = ctx.workspaceState,
    g = ctx.globalState;
  const profiles = () => g.get<Profile[]>("connections", []);
  const history = () => state.get<Entry[]>("history", []);
  const requests = () => state.get<Transport[]>("requests", []);
  let busy = false;
  // Comparison documents live here only: never in state, history or the log.
  const cache = new Cache();
  let preview: Preview | undefined;
  // What each application's latest preview showed, by real path. In memory
  // only: after a reload the Deploy buttons of a preview do nothing.
  const reviews = new Map<string, Review>();
  const canonical = (root: string) => realpath(root).catch(() => root);
  // A transport request created during the current run, if any.
  let made = "";
  for (const k of g.keys())
    if (
      k.startsWith("handoff") &&
      Date.now() - (g.get<Handoff>(k)?.ts ?? 0) > HANDOFF_DAYS * 864e5
    )
      void g.update(k, undefined);
  const docs = new v.EventEmitter<v.Uri>();
  const refOf = (u: v.Uri) => {
    try {
      return parse(u);
    } catch {
      return undefined;
    }
  };
  for (const scheme of [SAP, LOCAL])
    ctx.subscriptions.push(
      v.workspace.registerTextDocumentContentProvider(scheme, {
        onDidChange: docs.event,
        provideTextDocumentContent(u) {
          const ref = refOf(u),
            text = ref && cache.get(scheme, ref);
          // Never an empty document for content that is not here.
          check(text !== undefined, GONE);
          return text;
        },
      }),
    );
  ctx.subscriptions.push(docs);
  /** Drop one connection's comparison content and close its comparisons. */
  async function forget(conn: string) {
    cache.clear(conn);
    if (preview?.conn === conn) preview = undefined;
    for (const [k, r] of reviews) if (r.conn === conn) reviews.delete(k);
    await v.window.tabGroups.close(
      v.window.tabGroups.all
        .flatMap((group) => group.tabs)
        .filter(
          (t) =>
            t.input instanceof v.TabInputTextDiff &&
            t.input.original.scheme === SAP &&
            refOf(t.input.original)?.conn === conn,
        ),
    );
  }
  const counts = new Map<string, number>();
  // Applications whose last plan has conflicts.
  const conflicted = new Set<string>();
  const systemName = (sel?: Selection) =>
    !sel
      ? ""
      : sel.profile
        ? (() => {
            const p = profiles().find((x) => x.id === sel.profile);
            return p ? p.name + " " + p.client : "removed connection";
          })()
        : "simulation";
  async function refresh() {
    const apps = await projects();
    views[0].set(
      apps.map((a) => {
        const h = history().find((x) => x.root === a);
        const sel = state.get<Selection>("sel" + a);
        const pending = counts.get(a);
        const where = sel ? sel.bsp + " on " + systemName(sel) : "";
        const status =
          h && h.result === "Cancelled" && pending !== 0
            ? "Cancelled · " +
              h.completed.length +
              " of " +
              plural(h.planned.length, "file") +
              " uploaded · Retry to continue"
            : h && h.result !== "Verified" && pending !== 0
              ? "last deployment " + h.result.toLowerCase() + " · Retry"
              : pending === undefined
                ? sel
                  ? where
                  : "not previewed yet · click to preview"
                : pending === 0
                  ? "up to date · " + where
                  : conflicted.has(a)
                    ? plural(pending, "file") + " to review · " + where
                    : plural(pending, "file") + " to deploy · " + where;
        return {
          label: appName(a),
          description: status,
          tooltip:
            a +
            (h
              ? "\nLast deployment: " +
                h.target.bsp +
                " · " +
                h.result +
                " · " +
                when(h.start)
              : "") +
            (sel ? "\nDeploys: " + SOURCES[sel.source ?? "webapp"].label : "") +
            "\nClick to preview. Use the buttons to preview or deploy.",
          icon:
            h && h.result === "Cancelled" && pending !== 0
              ? "circle-slash"
              : h && h.result !== "Verified" && pending !== 0
                ? "warning"
                : pending === 0
                  ? "pass"
                  : "package",
          command: "fdm.preview",
          context: "app",
          root: a,
        };
      }),
    );
    const list = profiles();
    views[1].set(
      list.map((p) => {
        const active = p.id === g.get("active");
        return {
          label: p.name + " " + p.client,
          description: (active ? "default · " : "") + new URL(p.url).host,
          tooltip: p.url + " · client " + p.client + " · " + p.user,
          icon: active ? "pass-filled" : "server",
          command: "fdm.manage",
          args: [],
        };
      }),
    );
    views[3].set(
      history().map((h) => ({
        label: h.target.bsp,
        description:
          h.result +
          " · " +
          (h.result === "Cancelled" ? h.completed.length + " of " : "") +
          plural(
            h.result === "Cancelled" ? h.planned.length : h.completed.length,
            "file",
          ) +
          (h.source === "dist" ? " · build files" : "") +
          " · " +
          (h.target.system === "SIM" ? "simulation" : h.target.client) +
          " · " +
          when(h.start),
        tooltip:
          h.mode +
          " deployment of " +
          SOURCES[h.source ?? "webapp"].short +
          " from " +
          h.root +
          (h.failed.length ? "\nFailed: " + h.failed.join(", ") : ""),
        icon:
          h.result === "Verified"
            ? "pass"
            : h.result === "In progress"
              ? "loading~spin"
              : h.result === "Cancelled"
                ? "circle-slash"
                : "error",
        command: "fdm.logs",
        args: [],
      })),
    );
  }
  async function choose() {
    const items = profiles().map((p) => ({
      label: p.name + " " + p.client,
      description: new URL(p.url).host + " · " + p.user,
      p,
    }));
    check(items.length, "Add a connection first");
    return required(
      await w.showQuickPick(items, { title: "Choose SAP connection" }),
    ).p;
  }
  async function manage(op: string) {
    const p = op === "add" ? undefined : await choose();
    const action = p
      ? await pick(p.name, [
          "Select active",
          "Edit",
          "Reauthenticate",
          "Delete",
          "Refresh capabilities",
        ])
      : "Add";
    if (p) {
      if (action === "Select active") return g.update("active", p.id);
      if (action === "Delete") {
        await confirm("Remove profile?", p.name);
        await forget(p.id);
        await ctx.secrets.delete(p.id);
        return g.update(
          "connections",
          profiles().filter((x) => x.id !== p.id),
        );
      }
      if (action === "Reauthenticate") {
        const password = await input("SAP password", "", true);
        await forget(p.id);
        return ctx.secrets.store(p.id, password);
      }
      if (action === "Refresh capabilities") return diagnose(p);
    }
    // One box per field, numbered, with an example and a check while typing.
    const title = (n: number) =>
      (p ? "Edit SAP Connection" : "Add SAP Connection") + " (" + n + "/8)";
    const step = async (
      n: number,
      field: keyof Profile,
      prompt: string,
      placeHolder: string,
      value = "",
      optional = false,
      password = false,
    ) => {
      const x = required(
        await w.showInputBox({
          title: title(n),
          prompt,
          placeHolder,
          value,
          password,
          ignoreFocusOut: true,
          validateInput: (x) =>
            optional && !x.trim() ? undefined : fieldError(field, x),
        }),
      );
      return password ? x : x.trim(); // a password is taken as typed
    };
    const next: Profile = {
      id: randomUUID(),
      name: await step(
        1,
        "name",
        "A name for this system, shown in the list. Sign-in is by user name and password only; SSO and client certificates are not supported yet.",
        "DEV 100 (development)",
        p?.name,
      ),
      url: await step(
        2,
        "url",
        "The system's HTTPS address, as in the browser for SAP GUI for HTML or the Launchpad, without the path.",
        "https://sap.example.com:44300",
        p?.url,
      ),
      client: await step(
        3,
        "client",
        "The SAP client you log on to.",
        "100",
        p?.client,
      ),
      sid: await step(
        4,
        "sid",
        "Optional: the system ID, shown in the list only. Leave empty to skip.",
        "DEV",
        p?.sid,
        true,
      ),
      user: await step(5, "user", "Your SAP user name.", "DEVELOPER", p?.user),
      timeout: Number(
        await step(
          6,
          "timeout",
          "How long to wait for one answer from SAP, in milliseconds.",
          "15000",
          String(p?.timeout ?? 15000),
        ),
      ),
      ca: await step(
        7,
        "ca",
        "Optional: a PEM file with your company's root certificate, if the system's certificate is not trusted by default. Leave empty to skip.",
        "C:\\certs\\company-root.pem",
        p?.ca,
        true,
      ),
    };
    validate(next);
    await ctx.secrets.store(
      next.id,
      await step(
        8,
        "name",
        "Password for " +
          next.user +
          " on " +
          next.url +
          ". Kept in VS Code secret storage, never in a file. Nothing is sent to SAP until you preview, deploy or import.",
        "",
        "",
        false,
        true,
      ),
    );
    await g.update("connections", [
      next,
      ...profiles().filter((x) => x.id !== p?.id),
    ]);
    await g.update("active", next.id);
    if (p) {
      await forget(p.id);
      await ctx.secrets.delete(p.id);
    }
  }
  async function session(p: Profile) {
    const secret = await ctx.secrets.get(p.id);
    check(secret, "Reauthenticate");
    return new SapSession(p, secret);
  }
  async function diagnose(p: Profile) {
    output.show(true);
    for (const line of await (await session(p)).probe())
      output.appendLine(line);
  }
  async function deepDiagnostics(p: Profile) {
    const bsp = (
      required(
        await w.showInputBox({
          prompt:
            "Existing BSP application to inspect read-only (blank to skip)",
          ignoreFocusOut: true,
        }),
      ) ?? ""
    )
      .trim()
      .toUpperCase();
    if (bsp) bspName(bsp);
    let local: Files | undefined;
    if (bsp) {
      const roots = await projects();
      const root = required(
        await w.showQuickPick(["No local comparison", ...roots], {
          title: "Compare remote bytes with local project",
          ignoreFocusOut: true,
        }),
      );
      if (root !== "No local comparison") local = (await snapshot(root)).files;
    }
    const s = await session(p);
    const result = await w.withProgress(
      {
        location: v.ProgressLocation.Notification,
        title: "Read-only SAP diagnostics",
      },
      () =>
        report(s, {
          bsp: bsp || undefined,
          local,
          secrets: [
            p.url,
            new URL(p.url).host,
            new URL(p.url).hostname,
            p.user,
          ],
        }),
    );
    const dir = v.Uri.joinPath(ctx.globalStorageUri, "diagnostics");
    await v.workspace.fs.createDirectory(dir);
    const file = v.Uri.joinPath(
      dir,
      "fdm-diagnostics-" + result.generated.replace(/[:.]/g, "-") + ".json",
    );
    await v.workspace.fs.writeFile(
      file,
      Buffer.from(
        JSON.stringify({ client: p.client, sid: p.sid, ...result }, null, 2),
      ),
    );
    output.show(true);
    output.appendLine("Diagnostic report • " + file.fsPath);
    await w.showTextDocument(file);
  }
  const appCache = new Map<string, { at: number; apps: AppEntry[] }>();
  const APP_CACHE_MS = 10 * 60 * 1000;
  async function catalogue(s: SapSession, p: Profile, reload: boolean) {
    const hit = appCache.get(p.id);
    if (hit && !reload && Date.now() - hit.at < APP_CACHE_MS) return hit.apps;
    const apps = await listApps(s);
    appCache.set(p.id, { at: Date.now(), apps });
    return apps;
  }
  /** Web IDE-style picker: searchable list of the system's BSP applications. */
  async function chooseRemoteApp(s: SapSession, p: Profile) {
    const RELOAD = "$(refresh) Reload application list";
    const BY_NAME = "$(edit) Enter a BSP name…";
    for (let reload = false; ; reload = true) {
      const items = catalogue(s, p, reload).then((apps) => [
        { label: RELOAD, alwaysShow: true },
        { label: BY_NAME, alwaysShow: true },
        { label: "", kind: v.QuickPickItemKind.Separator },
        ...apps.map((a) => ({ label: a.name, detail: a.description })),
      ]);
      const choice = required(
        await w.showQuickPick(items, {
          title:
            "Import application from SAPUI5 ABAP Repository • " +
            p.name +
            " " +
            p.client,
          placeHolder: "Search by BSP name or description",
          matchOnDetail: true,
          ignoreFocusOut: true,
        }),
      );
      if (choice.label === RELOAD) continue;
      if (choice.label === BY_NAME)
        return (await input("BSP application name")).trim().toUpperCase();
      return choice.label;
    }
  }
  async function importApp(p: Profile) {
    const s = await session(p);
    const bsp = await chooseRemoteApp(s, p);
    bspName(bsp);
    const parent = required(
      await w.showOpenDialog({
        canSelectFolders: true,
        canSelectFiles: false,
        canSelectMany: false,
        openLabel: "Import into this folder",
        title: "Parent folder for the imported application",
      }),
    )[0];
    check(parent, "Choose a folder");
    const folder = v.Uri.joinPath(
      parent,
      bsp.replace(/\//g, "_").toLowerCase(),
    );
    await confirm(
      "Import " + bsp + "?",
      "Reads every file of " +
        bsp +
        " from " +
        p.name +
        " (read-only) into a new folder:\n" +
        folder.fsPath +
        "\nNothing on SAP is changed. Existing local files are never overwritten.",
    );
    const advertised = (await s.get(discovery)).includes(FILESTORE_TERM);
    const r = await Promise.resolve(
      w.withProgress(
        {
          location: v.ProgressLocation.Notification,
          title: "Importing " + bsp,
          cancellable: true,
        },
        (progress, token) =>
          importBsp(
            s,
            bsp,
            advertised,
            folder.fsPath,
            (done, total) => progress.report({ message: done + "/" + total }),
            undefined,
            () => token.isCancellationRequested,
          ),
      ),
    ).catch((e) => {
      if (!(e instanceof Cancelled)) throw e;
      output.appendLine(
        "Import of " + bsp + " cancelled. What was written was removed.",
      );
      throw cancel;
    });
    // The imported bytes are exactly the remote state: record them as the
    // baseline so the first Incremental deployment sends only real changes.
    const target = {
      system: p.url,
      client: p.client,
      user: p.user,
      pkg: "",
      bsp,
      request: "",
    };
    await state.update(key(target, folder.fsPath), {
      index: r.index,
      build: "",
    } satisfies Base);
    await state.update("bsp" + p.id + folder.fsPath, bsp);
    // The folder may open in another window or workspace, with another
    // workspace state: the baseline waits there for it (see run()).
    await g.update("handoff" + hash(await canonical(folder.fsPath)), {
      system: p.url,
      client: p.client,
      bsp,
      index: r.index,
      ts: Date.now(),
    } satisfies Handoff);
    output.show(true);
    output.appendLine(
      [
        "Imported " + bsp + " • " + r.files + " files • " + r.bytes + " bytes",
        "Folder • " + folder.fsPath,
        r.generated.length
          ? "Generated • " + r.generated.join(", ") + " (run npm install)"
          : "No manifest.json with sap.app.id: add ui5.yaml and package.json yourself",
        r.skipped.length
          ? "Not imported • " +
            r.skipped.map((n) => printable(n, 60)).join(", ") +
            " (settings files of SAP's repository tooling; they stay on SAP)"
          : "",
        r.built
          ? "Note • The BSP contains build output (-dbg.js files). Its JS files are likely minified; originals are not stored on SAP."
          : "",
      ]
        .filter(Boolean)
        .join("\n"),
    );
    const next = await w.showInformationMessage(
      "Imported " + bsp + " • " + r.files + " files",
      "Add to Workspace",
      "Open in New Window",
    );
    if (next === "Add to Workspace")
      v.workspace.updateWorkspaceFolders(
        v.workspace.workspaceFolders?.length ?? 0,
        0,
        { uri: folder },
      );
    else if (next === "Open in New Window")
      await v.commands.executeCommand("vscode.openFolder", folder, {
        forceNewWindow: true,
      });
  }
  async function chooseLiveBsp(
    s: SapSession,
    p: Profile,
    root: string,
    known?: string,
    config?: DeployConfig,
    detected: Detected = {},
  ) {
    // The name used last on this system, or the one fdm.config.json names,
    // or else the one of ui5-deploy.yaml.
    // The file counts as seen only by the choice of that name on this system.
    const imported = g.get<Handoff>("handoff" + hash(await canonical(root)));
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
    const name = (
      known ??
      (await input(
        "BSP application name on " +
          p.name +
          " " +
          p.client +
          " (an existing one, or a new Z name to create)" +
          hint(proposed),
        proposed.value,
      ))
    )
      .trim()
      .toUpperCase();
    bspName(name);
    const advertised = (await s.get(discovery)).includes(FILESTORE_TERM);
    const listing = await list(s, name, advertised);
    return { label: name, description: "", pkg: "", exists: Boolean(listing) };
  }
  /** Package for a new BSP: recent ones, $TMP, typed or searched on SAP. */
  async function choosePackage(
    s: SapSession,
    p: Profile,
    bsp: string,
    proposed: { value?: string; from: string },
  ) {
    const ENTER = "$(edit) Enter package name…";
    const SEARCH = "$(search) Search packages on SAP…";
    const recent = g.get<string[]>("pkgs" + p.id, []);
    const choice = required(
      await w.showQuickPick<v.QuickPickItem>(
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
        (await input("Package name, for example ZDEMO")).trim().toUpperCase(),
      );
    if (choice === SEARCH) {
      const prefix = (await input("Package name starts with"))
        .trim()
        .toUpperCase();
      packageName(prefix);
      const found = await w.withProgress(
        {
          location: v.ProgressLocation.Notification,
          title: "Searching packages " + prefix + "*",
        },
        () => s.search(prefix),
      );
      check(found.length, "No package found starting with " + prefix);
      return required(
        await w.showQuickPick(found, {
          title: "Packages starting with " + prefix,
          ignoreFocusOut: true,
        }),
      );
    }
    return choice;
  }
  /** Transport request SAP accepts for the change; "" for local packages. */
  async function chooseRequest(
    s: SapSession,
    p: Profile,
    pkg: string,
    bsp: string,
    previous: string | undefined,
    silent: boolean,
    // From ui5-deploy.yaml: marks a listed request or fills the number box.
    // It never answers the question.
    proposed?: string,
  ) {
    const c = await w.withProgress(
      {
        location: v.ProgressLocation.Notification,
        title: "Checking transport requests for " + pkg,
      },
      () => transportCheck(s, pkg, bsp),
    );
    if (c.local) return "";
    // The release gate refuses before anything is created.
    check(TRANSPORT_DEPLOY, gated(pkg));
    if (c.locked) {
      if (!silent)
        void w.showInformationMessage(
          bsp +
            " is already in transport request " +
            c.locked.number +
            " (" +
            c.locked.text +
            "). Changes are recorded there.",
        );
      return c.locked.number;
    }
    if (silent && previous && c.requests.some((r) => r.number === previous))
      return previous;
    const ENTER = "$(edit) Enter transport request number…";
    const CREATE = "$(add) Create new transport request…";
    const choice = required(
      await w.showQuickPick(
        [
          ...[...c.requests]
            .sort(
              (a, b) =>
                Number(b.number === previous) - Number(a.number === previous) ||
                Number(b.number === proposed) - Number(a.number === proposed),
            )
            .map((r) => ({
              label: r.number,
              description: r.text,
              detail: [
                r.owner,
                r.target ? "target " + r.target : "",
                r.number === previous ? "used last time" : "",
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
            (c.requests.length
              ? "Your modifiable requests for this package"
              : "You have no modifiable request for this package. Create a new one, or enter a number.") +
            " · Transport deployment is experimental: check the request in SE09 or SE10 afterwards.",
          matchOnDescription: true,
          matchOnDetail: true,
          ignoreFocusOut: true,
        },
      ),
    ).label;
    if (choice === CREATE) {
      const text = requestText(
        await input(
          "Description of the new transport request (max 60 characters)",
          bsp + ": ",
        ),
      );
      await confirm(
        "Create a transport request on " + p.name + " " + p.client + "?",
        "Package: " +
          pkg +
          "\nDescription: " +
          text +
          "\n\nSAP creates a workbench request with a task for you. It is not released; release it yourself in SE09 when the change is ready.",
      );
      const created = await w.withProgress(
        {
          location: v.ProgressLocation.Notification,
          title: "Creating transport request",
        },
        () => createSapTransport(s, pkg, bsp, text),
      );
      output.appendLine(
        "Created transport request " + created + " · " + pkg + " · " + text,
      );
      made = created;
      void w.showInformationMessage(
        "Created transport request " + created + " for " + pkg + ".",
      );
      return created;
    }
    const n =
      choice === ENTER
        ? (
            await input(
              "Transport request number, for example D01K900123" +
                hint(settle({ detected: proposed })),
              proposed,
            )
          )
            .trim()
            .toUpperCase()
        : choice;
    check(REQUEST_RE.test(n), "Invalid transport request number");
    return n;
  }
  /** System, BSP, package and request for a live deployment. */
  async function liveTarget(
    s: SapSession,
    p: Profile,
    root: string,
    reuse: Selection | undefined,
    needsRequest: boolean,
    config: DeployConfig,
    detected: Detected,
  ) {
    const app = await chooseLiveBsp(s, p, root, reuse?.bsp, config, detected);
    const bsp = app.label;
    // An existing BSP keeps its package; only a new one is placed by the user.
    const actual = app.exists ? await bspPackage(s, bsp) : undefined;
    check(!app.exists || actual, "Cannot verify the BSP package");
    const pkg =
      actual ??
      ((reuse?.bsp === bsp && reuse.pkg) || undefined) ??
      (await choosePackage(
        s,
        p,
        bsp,
        propose(config.package, detected.package),
      ));
    // Preview and baseline adoption write nothing, so they need no request;
    // the request is chosen when deploying.
    const request = needsRequest
      ? await chooseRequest(
          s,
          p,
          pkg,
          bsp,
          (reuse?.pkg === pkg && reuse.request) ||
            g.get<string>("req" + p.id + pkg),
          Boolean(reuse),
          detected.transport,
        )
      : "";
    return { bsp, pkg, request, exists: app.exists };
  }
  async function transport(pkg: string, previous = "") {
    const items = requests()
      .filter(
        (x) =>
          x.pkg === pkg && x.status === "Modifiable" && x.task === "Developer",
      )
      .sort(
        (a, b) => Number(b.label === previous) - Number(a.label === previous),
      )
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
      await w.showQuickPick([{ label: "Create simulated request" }, ...items], {
        title: "Simulation • Workbench transport",
        matchOnDescription: true,
        matchOnDetail: true,
      }),
    ).label;
    if (label !== "Create simulated request") return label;
    const r = createTransport(
      await input("Simulated request description"),
      "Developer",
      pkg,
    );
    await confirm(
      "Create simulated transport and task?",
      r.description + " • " + pkg + " • " + r.task,
    );
    await state.update("requests", [r, ...requests()]);
    return r.label;
  }
  async function run(op: string, arg?: Row) {
    if (op === "logs") return output.show();
    if (op === "refresh") return refresh();
    if (op === "history") {
      output.show();
      output.appendLine(JSON.stringify(history(), null, 2));
      return;
    }
    if (["add", "manage"].includes(op)) return manage(op);
    if (op === "test") return diagnose(await choose());
    if (op === "diagnostics") return deepDiagnostics(await choose());
    if (op === "import") return importApp(await choose());
    const roots = await projects();
    if (!roots.length) {
      void w.showWarningMessage(
        "Open a local project with webapp/manifest.json.",
      );
      return;
    }
    // A Deploy button of a preview deploys that plan or nothing.
    if (arg?.review && !roots.includes(arg.root ?? "")) {
      void w.showWarningMessage(STALE_PLAN);
      return;
    }
    const root =
      arg?.root && roots.includes(arg.root)
        ? arg.root
        : await pick("Choose the application", roots);
    made = "";
    const canon = await canonical(root);
    const review = arg?.review ? reviews.get(canon) : undefined;
    // Any other run of the application makes its last preview's buttons void.
    if (!arg?.review) reviews.delete(canon);
    const refuse = (what: string) => {
      reviews.delete(canon);
      output.appendLine(
        "Deploy from the preview refused: the " +
          what +
          " is not what the preview showed. Nothing was sent.",
      );
      views[2].set([
        {
          label: "The deployment plan changed",
          description: "preview again",
          icon: "warning",
          command: "fdm.preview",
          args: [{ label: "", root }],
        },
      ]);
      void w
        .showWarningMessage(STALE_PLAN, "Preview Again")
        .then((c) =>
          c
            ? v.commands.executeCommand("fdm.preview", { label: "", root })
            : undefined,
        );
    };
    if (arg?.review && review?.id !== arg.review) return refuse("preview");
    // Read before any SAP request, so an invalid file stops the run here.
    const config = await loadConfig(root);
    // ui5-deploy.yaml only adds proposals where fdm.config.json names nothing
    // and nothing is remembered: it is not part of `config`, so it never
    // makes a remembered choice stale and never changes the target of a run
    // that asks nothing. A file that cannot be used costs one log line.
    const deployFile = await readTarget(root);
    const detected = deployFile.found ?? {};
    // Connections at the address ui5-deploy.yaml names come first, then the
    // ones of the client: the one fdm.config.json names, or else the YAML's.
    const client = config.client ?? detected.client;
    const systems = byTarget(
      profiles().sort(
        (a, b) =>
          Number(b.id === g.get("active")) - Number(a.id === g.get("active")),
      ),
      client,
      detected.url,
    );
    const expected = expects(systems, config.client, detected);
    // Row buttons and "Deploy" after a preview reuse the last choices for this
    // application; the confirmation dialog still shows all of them.
    const saved = arg?.root ? state.get<Selection>("sel" + root) : undefined;
    // Not when fdm.config.json has since been changed to name another target:
    // then the dialog asks again and the prompts show both values. A retry
    // keeps the target of the run it continues; the summary names the file's.
    const known =
      saved &&
      (saved.profile === "" || systems.some((x) => x.id === saved.profile))
        ? saved
        : undefined;
    const changed = known
      ? stale(
          config,
          {
            bsp: known.bsp,
            package: known.pkg,
            description: known.description,
            client: systems.find((x) => x.id === known.profile)?.client,
          },
          known.seen,
        )
      : [];
    const reuse = reuses(op === "retry", changed) ? known : undefined;
    if (review && !reuse) return refuse("target");
    // A run that reuses the remembered target does not ask for one, so the
    // line that names the proposals is left out there.
    for (const note of logged(deployFile.notes, !reuse))
      output.appendLine(note);
    if (known && !reuse)
      void w.showInformationMessage(
        CONFIG_FILE +
          " now names another " +
          changed.join(", ") +
          " than the one used last (" +
          known.bsp +
          " · " +
          known.pkg +
          "). Choose the target again.",
      );
    const selection = reuse
      ? { id: reuse.profile }
      : required(
          await w.showQuickPick(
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
    // Set in fdm.config.json: used as it is. Otherwise the row buttons reuse
    // the last answer and the dialog asks.
    const last = state.get<Selection>("sel" + root)?.source;
    const source: Source =
      config.source ??
      (reuse
        ? (reuse.source ?? "webapp")
        : required(
            await w.showQuickPick(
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
      live = { p, client: await session(p) };
    }
    const chosen = live
      ? await liveTarget(
          live.client,
          live.p,
          root,
          reuse,
          // Chosen once the plan is known and something is to be written.
          false,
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
        await w.showQuickPick(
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
      required(
        await w.showQuickPick(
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
                !catalog().some(
                  (x) => x.label === bspFile.value && x.pkg === pkg,
                )
                  ? bspFile.value + " from " + bspFile.from
                  : undefined,
            },
          ],
          { title: "Simulation • BSP", matchOnDescription: true },
        ),
      );
    const fresh = liveBsp ? !liveBsp.exists : existing.label === "New BSP";
    const bsp = liveBsp
      ? liveBsp.label
      : fresh
        ? (
            reuse?.bsp ??
            (await input(
              "New BSP name (Z…, up to 15 characters)" +
                hint(settle({ file: config.bsp, detected: detected.bsp })),
              bspFile.value,
            ))
          ).toUpperCase()
        : existing.label;
    check(
      live ||
        (/^Z[A-Z0-9_]{1,14}$/.test(bsp) &&
          (!fresh || !catalog().some((x) => x.label === bsp))),
      "Invalid or duplicate BSP",
    );
    const description = fresh
      ? reuse?.description ||
        (await input(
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
    await state.update("sel" + root, {
      profile: live?.p.id ?? "",
      pkg,
      bsp,
      description,
      // Chosen when a run writes: kept for the next run of this target.
      request:
        state.get<Selection>("sel" + root)?.pkg === pkg
          ? state.get<Selection>("sel" + root)?.request
          : undefined,
      source,
      seen: seenAfter(config, changed, Boolean(reuse), known?.seen),
    } satisfies Selection);
    const target = {
      system: live ? live.p.url : "SIM",
      client: live ? live.p.client : "000",
      user: live ? live.p.user : "Developer",
      pkg,
      bsp,
      request: "",
    };
    const k = key(target, root),
      remote = "remote" + key(target),
      bodies = "bodies" + key(target);
    // A baseline that an import in another window or workspace recorded for
    // this folder and target. An existing baseline is never replaced.
    const hk = "handoff" + hash(canon),
      handoff = g.get<Handoff>(hk);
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
        } satisfies Base);
        output.appendLine("Baseline from the import of " + bsp + " used.");
      }
      await g.update(hk, undefined);
    } else if (handoff && live)
      void w.showInformationMessage(
        appName(root) +
          " was imported from " +
          handoff.bsp +
          " (client " +
          handoff.client +
          "). Its baseline applies only to that application on that system, so this run compares directly with SAP.",
      );
    const base = state.get<Base>(k);
    // A retry continues the interrupted or cancelled run, so its source is the
    // reference. Without a baseline it compares directly with SAP, so files
    // that run already uploaded are skipped and none of them is a conflict.
    let planned = state.get<Source>("src" + k);
    if (op === "retry") {
      const last = history().find(
        (h) => h.root === root && key(h.target) === key(target),
      );
      if (!last || last.result === "Verified") {
        void w.showWarningMessage(
          "No interrupted or cancelled deployment for this target.",
        );
        return;
      }
      planned = last.source;
    }
    const pickMode = async () => {
      const r = required(
        await w.showQuickPick(
          [
            ...(base || !fresh
              ? [
                  {
                    label: "Incremental",
                    description: base
                      ? "upload only files that changed since the last deployment"
                      : "upload only files that differ from the ones on SAP",
                  },
                ]
              : []),
            {
              label: "Full",
              description: fresh
                ? "create " + bsp + " and upload every file"
                : "upload every file, overwriting the SAP copy",
            },
            {
              label: "Preview",
              description: "show what would be uploaded, change nothing",
            },
          ],
          {
            title: "How should " + bsp + " be deployed?",
            ignoreFocusOut: true,
          },
        ),
      );
      return typeof r === "string" ? r : r.label;
    };
    const wanted =
      op === "deploy" && review
        ? review.mode
        : op === "deploy"
          ? arg?.root && reuse && (base || !fresh)
            ? "Incremental"
            : arg?.root && reuse && fresh
              ? "Full"
              : await pickMode()
          : op === "full"
            ? "Full"
            : op === "preview"
              ? "Preview"
              : op === "reconcile"
                ? "Reconcile"
                : "Incremental";
    // A target that was last planned from the other source gets a preview
    // first, so the differences are seen before anything is uploaded.
    const switched =
      sourceSwitched(source, planned, !!base || op === "retry") &&
      !["Preview", "Reconcile"].includes(wanted);
    const mode = switched ? "Preview" : wanted;
    const sim = live
      ? undefined
      : new Simulator(
          pkg,
          description,
          requests(),
          { ...state.get<Index>(remote, {}) },
          false,
          { ...state.get<Record<string, string>>(bodies, {}) },
          undefined,
          0,
          true,
        );
    const repo =
      sim ??
      // Reads only: the plan comes first, the transport request and the
      // writing repository after it.
      new FilestoreRepository(live!.client, bsp, { pkg }, "", true);
    await repo.validate(target);
    const bundle = await w.withProgress(
      {
        location: v.ProgressLocation.Notification,
        title:
          source === "dist"
            ? "Building the application with UI5 tooling"
            : "Building Component-preload.js with UI5 tooling",
        cancellable: true,
      },
      // Pinned: the configuration is read again there and must still agree.
      // Nothing has been written yet: a cancel stops the build at once.
      async (_, token) => {
        const stop = new AbortController();
        token.onCancellationRequested(() => stop.abort());
        const built = await prepare(root, source, true, stop.signal);
        if (token.isCancellationRequested) throw new Cancelled();
        return built;
      },
    );
    const remoteIndex = await w.withProgress(
      {
        location: v.ProgressLocation.Notification,
        title: live
          ? "Reading " + bsp + " from SAP"
          : "Reading simulated " + bsp,
        cancellable: true,
      },
      async (_, token) => {
        const index = await repo.inventory(() => token.isCancellationRequested);
        if (token.isCancellationRequested) throw new Cancelled();
        return index;
      },
    );
    // Like Eclipse's team provider: with no earlier deployment from this
    // workspace, compare directly with the files on SAP and upload only the
    // ones that differ. Later runs also detect changes made by others.
    const direct = !base && !fresh && mode !== "Full";
    const p = plan(
      bundle.files,
      bundle.build,
      remoteIndex,
      direct ? { index: remoteIndex, build: "" } : base,
      // A new BSP is empty on SAP: every file is an upload, nothing to compare.
      mode === "Full" || (fresh && !base),
    );
    // What a Deploy button of this preview would deploy, and the check that
    // such a button deploys exactly that: before anything below changes the
    // tree, the counts or the log.
    const now = {
      root: canon,
      conn: live ? live.p.id : SIMULATION,
      system: target.system,
      client: target.client,
      user: target.user,
      bsp,
      exists: !fresh,
      pkg,
      source,
      build: bundle.build,
      config: hash(JSON.stringify(config)),
      base: base ? hash(JSON.stringify(base)) : "",
      local: p.next.index,
      remote: remoteIndex,
      mode:
        mode === "Preview" ? (base || !fresh ? "Incremental" : "Full") : mode,
      upload: p.upload,
    };
    if (review) {
      const differs = switched ? "source" : reviewMismatch(review, now);
      if (differs) return refuse(differs);
    }
    // Every planned file must fit before anything is created or written.
    const bad =
      mode === "Reconcile" ? [] : unfit(bundle.files, p.upload, remoteIndex);
    if (bad.length) {
      counts.set(root, p.upload.length);
      const named = bad.map(
        (b) =>
          (b.name ? printable(b.name) : appName(root)) + " (" + b.why + ")",
      );
      views[2].set([
        {
          label: "Cannot deploy",
          description: plural(bad.length, "problem") + " · nothing was sent",
          icon: "error",
          children: [
            ...named.slice(0, 20).map((label) => ({ label, icon: "error" })),
            ...(named.length > 20
              ? [{ label: "and " + (named.length - 20) + " more" }]
              : []),
          ],
          expanded: true,
        },
      ]);
      output.appendLine(
        "Cannot deploy " + bsp + ":\n" + named.map((n) => "  " + n).join("\n"),
      );
      void w.showWarningMessage(
        "Some files cannot be uploaded: " +
          named.slice(0, 5).join(", ") +
          (named.length > 5 ? " and " + (named.length - 5) + " more" : "") +
          ". Give empty files content or remove them; leave files over 16 MiB out with exclude in " +
          CONFIG_FILE +
          ". Nothing was sent.",
      );
      return;
    }
    const system = live ? live.p.name + " " + live.p.client : "simulation";
    const local = source === "dist" ? "build files" : "local files";
    let where = bsp + " on " + system + " · " + pkg;
    // Never silent: a target other than the one the project file names.
    const off = deviations(config, {
      bsp,
      package: pkg,
      client: live?.p.client,
    });
    // Build files exist only in the temporary build output: nothing to open.
    const onDisk = (n: string) =>
      source !== "dist" && n !== preloadName && bundle.files.has(n);
    // In the baseline only (gone locally and on SAP): nothing to compare.
    const listed = (n: string) =>
      bundle.files.has(n) || Object.hasOwn(remoteIndex, n);
    // `diff`: a click compares with SAP. Binary files never open as text.
    // What the pull commands accept; the same record becomes the preview.
    const pulls = {
      root,
      source,
      index: remoteIndex,
      conflicts: p.conflicts,
      kept: p.deleted,
    };
    // `pull`: a row under Conflicts or Kept on SAP, offered Pull File from SAP.
    const file = (
      n: string,
      note: string,
      icon: string,
      diff = false,
      pull = false,
    ): Row => ({
      label: n,
      description: note,
      icon,
      root,
      file: n,
      context: onDisk(n)
        ? "file open" + (pull && canPull(pulls, n) ? " pull" : "")
        : listed(n)
          ? "file" + (pull && canPull(pulls, n) ? " pull" : "")
          : undefined,
      ...(n === preloadName
        ? { tooltip: "Generated by the UI5 build, not a file in webapp/" }
        : source === "dist" && bundle.files.has(n)
          ? { tooltip: "Produced by the UI5 build" }
          : {}),
      ...(diff && listed(n) && isText(n, bundle.files.get(n) ?? Buffer.alloc(0))
        ? { command: "fdm.diff" }
        : onDisk(n)
          ? {
              command: "vscode.open",
              args: [v.Uri.file(root + "/webapp/" + n)],
            }
          : {}),
    });
    const uploads = p.upload.map((n) =>
      file(
        n,
        n === preloadName
          ? "generated"
          : p.added.includes(n)
            ? "new"
            : p.modified.includes(n)
              ? "changed"
              : "differs from SAP",
        n === preloadName
          ? "gear"
          : p.added.includes(n)
            ? "diff-added"
            : "diff-modified",
        n !== preloadName && !p.added.includes(n),
      ),
    );
    const blocked = p.needsFull || (p.conflicts.length > 0 && !p.full);
    // The Deploy buttons of this preview carry its review.
    const id = randomUUID();
    const next: Row =
      mode === "Preview" && p.upload.length && !blocked
        ? {
            label: "Deploy " + plural(p.upload.length, "file"),
            description: "to " + where,
            icon: "cloud-upload",
            command: "fdm.deploy",
            args: [{ label: "", root, review: id }],
          }
        : mode === "Preview" && p.needsFull && !fresh
          ? {
              label: "First deployment to an existing BSP",
              description: "choose Full, or Use SAP Version as Baseline",
              icon: "info",
              command: "fdm.deploy",
              args: [],
            }
          : p.conflicts.length && !p.full
            ? {
                label: plural(p.conflicts.length, "file") + " changed on SAP",
                description: "review below, then deploy Full to overwrite",
                icon: "warning",
              }
            : !p.upload.length
              ? { label: "Up to date", description: where, icon: "pass" }
              : { label: mode, description: where, icon: "info" };
    next.description += " · " + SOURCES[source].short;
    const group = (
      label: string,
      rows: Row[],
      icon: string,
      expanded: boolean,
      description = "",
      context?: string,
    ): Row[] =>
      rows.length
        ? [
            {
              label: label + " (" + rows.length + ")",
              description,
              icon,
              children: rows,
              expanded,
              ...(context ? { context, root } : {}),
            },
          ]
        : [];
    if (preview) cache.clear(preview.conn, preview.ts);
    preview = {
      ...pulls,
      ts: Date.now(),
      conn: live ? live.p.id : SIMULATION,
      bsp,
      files: bundle.files,
      base: k,
      sim: sim ? { index: remote, bodies } : undefined,
    };
    views[2].set([
      next,
      ...group(
        "Conflicts",
        p.conflicts.map((n) =>
          file(
            n,
            "changed on SAP since your last deployment",
            "warning",
            true,
            true,
          ),
        ),
        "warning",
        true,
        "",
        p.conflicts.some((n) => canPull(pulls, n)) ? "conflicts" : undefined,
      ),
      ...group("Upload", uploads, "cloud-upload", true, kb(p.bytes)),
      ...group(
        "Kept on SAP",
        p.deleted.map((n) =>
          file(n, "not in your project, never deleted", "lock", true, true),
        ),
        "lock",
        false,
        "not deleted",
      ),
      ...group(
        "Unchanged",
        p.unchanged.map((n) =>
          file(
            n,
            p.added.includes(n) || p.modified.includes(n)
              ? "changed here, already the same on SAP"
              : "",
            "file",
          ),
        ),
        "check",
        false,
      ),
    ]);
    const summary =
      (mode === "Preview" ? "Preview" : mode + " deployment") +
      " · " +
      where +
      (off.length
        ? "\n" + CONFIG_FILE + " names " + off.join(", ") + ", not this target."
        : "") +
      "\nSource: " +
      SOURCES[source].label +
      (bundle.omitted.length
        ? "\n" +
          plural(bundle.omitted.length, "TypeScript file") +
          " in the build output left out, never uploaded"
        : "") +
      (bundle.left.length
        ? "\n" +
          plural(bundle.left.length, "file") +
          " left out by name, never uploaded (project files, node_modules, key or .env files; names in the FioriOps output)"
        : "") +
      (direct
        ? "\nCompared directly with the files on SAP (" +
          (op === "retry"
            ? "continuing the last deployment"
            : "first deployment from this workspace") +
          "). Files that differ are overwritten."
        : "") +
      "\n" +
      plural(p.upload.length, "file") +
      " to upload (" +
      kb(p.bytes) +
      ") · " +
      p.unchanged.length +
      " unchanged · " +
      p.conflicts.length +
      " conflicts · " +
      p.deleted.length +
      " kept on SAP";
    output.appendLine(
      "\n" +
        new Date().toLocaleTimeString() +
        "  " +
        summary +
        "\n" +
        uploads
          .map((r) => "  upload  " + r.label + "  (" + r.description + ")")
          .join("\n") +
        (p.conflicts.length
          ? "\n" + p.conflicts.map((n) => "  conflict  " + n).join("\n")
          : "") +
        (p.deleted.length
          ? "\n" + p.deleted.map((n) => "  kept on SAP  " + n).join("\n")
          : "") +
        (bundle.left.length
          ? "\n" +
            bundle.left
              .map((n) => "  left out by name  " + printable(n))
              .join("\n")
          : ""),
    );
    // A conflict is work left too: never "up to date".
    counts.set(root, p.upload.length + (p.full ? 0 : p.conflicts.length));
    if (p.conflicts.length && !p.full) conflicted.add(root);
    else conflicted.delete(root);
    void v.commands.executeCommand("fdm2.focus");
    const upToDate = bsp + " is up to date with your " + local + ".";
    if (mode === "Preview") {
      await state.update("src" + k, source);
      // Conflicts first: a plan that only has conflicts is not up to date.
      if (blocked) {
        void w
          .showWarningMessage(
            p.conflicts.length && !p.needsFull
              ? plural(p.conflicts.length, "file") +
                  " changed on SAP since your last deployment. Review them in Changes to Deploy."
              : bsp +
                  " already exists on SAP but has no deployment record here. Deploy Full to upload every file, or use SAP's files as the baseline if they match yours.",
            "Deploy…",
            "Use SAP Version as Baseline",
          )
          .then((c) =>
            c === "Deploy…"
              ? v.commands.executeCommand("fdm.deploy")
              : c === "Use SAP Version as Baseline"
                ? v.commands.executeCommand("fdm.reconcile")
                : undefined,
          );
        return;
      }
      if (!p.upload.length) {
        void w.showInformationMessage(upToDate);
        return;
      }
      reviews.set(
        canon,
        Object.freeze({
          id,
          ...now,
          local: Object.freeze({ ...now.local }),
          remote: Object.freeze({ ...now.remote }),
          upload: Object.freeze([...now.upload]) as string[],
        }),
      );
      const go = "Deploy " + plural(p.upload.length, "file");
      void w
        .showInformationMessage(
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
          go,
          "Show Changes",
        )
        .then((c) =>
          c === go
            ? v.commands.executeCommand("fdm.deploy", {
                label: "",
                root,
                review: id,
              })
            : c === "Show Changes"
              ? v.commands.executeCommand("fdm2.focus")
              : undefined,
        );
      return;
    }
    if (
      mode === "Reconcile" ||
      (op === "retry" && matches(remoteIndex, p.next))
    ) {
      if (fresh || !matches(await repo.inventory(), p.next)) {
        void w.showWarningMessage(
          "SAP's files differ from yours, so they cannot be used as the baseline. See Changes to Deploy.",
        );
        return;
      }
      await confirm("Use the files on " + bsp + " as the baseline?", summary);
      await bundle.verify();
      counts.set(root, 0);
      await state.update(k, p.next);
      await state.update("src" + k, source);
      return;
    }
    if (blocked) {
      void w.showWarningMessage(
        p.conflicts.length && !p.needsFull
          ? plural(p.conflicts.length, "file") +
              " changed on SAP since your last deployment. Nothing was uploaded. Review Changes to Deploy, then choose Full to overwrite them."
          : "Nothing was uploaded: " +
              bsp +
              " has no deployment record here. Choose Full, or Use SAP Version as Baseline.",
      );
      return;
    }
    if (!p.upload.length) {
      void w.showInformationMessage(upToDate);
      return;
    }
    // Only now, with a plan that writes, is a transport request chosen or
    // created, and the repository that writes made for it.
    let journal: Journal | undefined;
    try {
      if (live)
        target.request = await chooseRequest(
          live.client,
          live.p,
          pkg,
          bsp,
          (reuse?.pkg === pkg && reuse.request) ||
            g.get<string>("req" + live.p.id + pkg),
          Boolean(reuse),
          detected.transport,
        );
      else if (pkg !== "$TMP")
        target.request = await transport(pkg, state.get<string>("last" + k));
      if (sim) {
        sim.requests = requests();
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
        );
      await writer.validate(target);
      if (target.request) {
        where += " · " + target.request;
        const sel = state.get<Selection>("sel" + root);
        if (sel)
          await state.update("sel" + root, { ...sel, request: target.request });
      }
      const question = p.conflicts.length
          ? "Overwrite " +
            plural(p.conflicts.length, "file") +
            (live ? " that changed on SAP?" : " that changed on simulated SAP?")
          : live
            ? "Deploy " + plural(p.upload.length, "file") + " to " + bsp + "?"
            : "Run the simulated deployment?",
        detail =
          summary +
          "\n\nFiles are uploaded one by one and read back to verify them. Files on SAP that are not in your project are kept." +
          (target.request
            ? "\n\nTransport request: " +
              target.request +
              ". Transport deployment is experimental: check the request in SE09 or SE10 afterwards."
            : "") +
          (live && config.appIndex !== false ? "\n\n" + INDEX_NOTE : "");
      if (p.conflicts.length) {
        const c = await w.showWarningMessage(
          question,
          { modal: true, detail },
          "Continue",
          "Review Conflicts",
        );
        // Nothing has been written yet: the rows are there to compare.
        if (c === "Review Conflicts")
          void v.commands.executeCommand("fdm2.focus");
        if (c !== "Continue") throw cancel;
      } else await confirm(question, detail);
      await bundle.verify();
      // Deployed from its preview: that review is used up.
      reviews.delete(canon);
      const git = async (arg: string) =>
        promisify(execFile)("git", ["rev-parse", arg, "HEAD"], {
          cwd: root,
        }).then(
          (r) => r.stdout.trim().split("\n")[0],
          () => "-",
        );
      const j: Entry = {
        target,
        root,
        id: randomUUID(),
        start: new Date().toISOString(),
        mode,
        source,
        git: (await git("--abbrev-ref")) + " " + (await git("--verify")),
        planned: p.upload,
        completed: [],
        uncertain: [],
        failed: [],
        result: "In progress",
      };
      journal = j;
      const save = async () => {
        if (sim) {
          await state.update(remote, await sim.inventory());
          // Simulated data, not SAP source: kept so it can be compared later.
          await state.update(bodies, sim.bodies);
        }
        await state.update(
          "history",
          [j, ...history().filter((x) => x.id !== j.id)].slice(0, 100),
        );
      };
      try {
        await save();
        if (fresh && sim)
          await state.update("catalog", [
            ...catalog(),
            { label: bsp, description, pkg },
          ]);
        // Practice runs are paced so that progress and Cancel can be seen.
        if (sim) sim.pace = simPace(p.upload.length);
        let uploaded = () => {};
        const uploading = new Promise<boolean>(
          (done) => (uploaded = () => done(false)),
        );
        let running!: Promise<Base>;
        const settled = await w.withProgress(
          {
            location: v.ProgressLocation.Notification,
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
        // Every file is on SAP now, so the verification offers no Cancel.
        const verified = settled
          ? await running
          : await w.withProgress(
              {
                location: v.ProgressLocation.Notification,
                title: live
                  ? "Verifying " + bsp + " on SAP"
                  : "Verifying simulated " + bsp,
              },
              () => running,
            );
        counts.set(root, 0);
        await state.update(k, verified);
        await state.update("src" + k, source);
        await state.update("last" + k, target.request);
        if (live) {
          await state.update("bsp" + live.p.id + root, bsp);
          if (target.request)
            await g.update("req" + live.p.id + pkg, target.request);
          await g.update(
            "pkgs" + live.p.id,
            [
              pkg,
              ...g
                .get<string[]>("pkgs" + live.p.id, [])
                .filter((x) => x !== pkg),
            ].slice(0, 8),
          );
        }
        if (preview) cache.clear(preview.conn, preview.ts);
        preview = undefined;
        views[2].set([
          {
            label: "Deployed " + plural(p.upload.length, "file"),
            description: "verified on " + where,
            icon: "pass",
          },
        ]);
        // Only the ways to open the app that apply to it; none in Simulation.
        const links = live
          ? launchOptions(bundle.files, config, {
              url: live.p.url,
              client: live.p.client,
              bsp,
            })
          : [];
        void w
          .showInformationMessage(
            "Deployed and verified " +
              plural(p.upload.length, "file") +
              " on " +
              where +
              ".",
            ...links.map((l) => l.label),
          )
          .then((c) => {
            const link = links.find((l) => l.label === c);
            return link ? v.env.openExternal(v.Uri.parse(link.url)) : undefined;
          });
        // The deployment is verified and recorded, and the user was told:
        // whatever SAP answers here goes to the log and changes nothing.
        if (live && config.appIndex !== false) {
          const { client } = live;
          const index = await w.withProgress(
            {
              location: v.ProgressLocation.Notification,
              title: "Updating the application index for " + bsp,
            },
            () => recalculateAppIndex(client, bsp),
          );
          output.appendLine(
            (index.state === "warning" ? "Warning: " : "") + index.text + ".",
          );
        }
      } catch (e) {
        if (!(e instanceof Cancelled)) throw e;
        // Stopped between two files: every file is either uploaded and read
        // back or untouched. The baseline stays as it was.
        const left = p.upload.filter((n) => !j.completed.includes(n));
        counts.set(root, left.length);
        if (preview) cache.clear(preview.conn, preview.ts);
        preview = undefined;
        views[2].set([
          {
            label: "Continue Deployment",
            description:
              plural(left.length, "file") + " not uploaded yet · " + where,
            icon: "debug-continue",
            command: "fdm.retry",
            args: [{ label: "", root }],
          },
          ...group(
            "Uploaded",
            j.completed.map((n) => ({
              label: n,
              description: "stays on " + (live ? "SAP" : "simulated SAP"),
              icon: "pass",
            })),
            "cloud-upload",
            true,
            "not undone",
          ),
          ...group(
            "Not uploaded",
            left.map((n) => ({ label: n, icon: "circle-outline" })),
            "circle-slash",
            true,
          ),
        ]);
        const text = cancelText(
          j.completed.length,
          p.upload.length,
          bsp,
          Object.hasOwn(remoteIndex, preloadName),
        );
        output.appendLine(text);
        const go = "Continue Deployment";
        void w
          .showInformationMessage(text, go, "Show Changes")
          .then((c) =>
            c === go
              ? v.commands.executeCommand("fdm.retry", { label: "", root })
              : c === "Show Changes"
                ? v.commands.executeCommand("fdm2.focus")
                : undefined,
          );
      } finally {
        j.end = new Date().toISOString();
        if (j.result === "In progress") j.result = "Interrupted";
        await save();
        output.appendLine("Result: " + j.result);
      }
    } finally {
      // Whatever ended the run: a request made for it and never written to.
      if (made && !journal?.completed.length && !journal?.uncertain.length) {
        const text =
          "Transport request " +
          made +
          " was created for this deployment, but no file was uploaded into it.";
        output.appendLine(text);
        void w.showInformationMessage(text);
      }
    }
  }
  /** SAP side of one previewed file, read now; undefined when not on SAP. */
  async function sapSide(pv: Preview, name: string) {
    if (pv.sim)
      return new Simulator(
        "",
        "",
        [],
        state.get<Index>(pv.sim.index, {}),
        false,
        state.get<Record<string, string>>(pv.sim.bodies, {}),
      ).body(name);
    const p = profiles().find((x) => x.id === pv.conn);
    check(p, "Add a connection first");
    return readRemote(await session(p), pv.bsp, name);
  }
  const outdated = () =>
    void w.showWarningMessage("Run Preview again to compare files with SAP.");
  /** Compare one file row with SAP. Reads only; nothing is stored. */
  async function diff(r?: Row) {
    const pv = preview,
      f = rowFile(pv, r);
    if (!pv || !f) return outdated();
    const name = f.name;
    const sap = await w.withProgress(
      {
        location: v.ProgressLocation.Notification,
        title: "Reading " + name + (pv.sim ? " from simulation" : " from SAP"),
      },
      () => sapSide(pv, name),
    );
    const disk = f.onDisk ? v.Uri.file(pv.root + "/webapp/" + name) : undefined;
    const local = disk
      ? Buffer.from(await v.workspace.fs.readFile(disk))
      : pv.files.get(name);
    // After the last await: a preview that ran meanwhile, or a connection
    // that was forgotten, must not get this content cached or shown.
    if (preview !== pv) return;
    const c = compare(
      name,
      local,
      sap,
      Object.hasOwn(pv.index, name) ? pv.index[name] : undefined,
    );
    if (c.kind === "stale") {
      const again = "Preview Again";
      void w.showWarningMessage(STALE, again).then((x) =>
        x === again
          ? v.commands.executeCommand("fdm.preview", {
              label: "",
              root: pv.root,
            })
          : undefined,
      );
      return;
    }
    if (c.kind === "binary") {
      void w.showInformationMessage(
        name + " is a binary file, so it is not shown as text.",
        { modal: true, detail: c.summary },
      );
      return;
    }
    const ref: Ref = { conn: pv.conn, bsp: pv.bsp, ts: pv.ts, name };
    const doc = (scheme: string, text: string) => {
      cache.set(scheme, ref, text);
      const u = v.Uri.from({ scheme, ...uri(ref) });
      docs.fire(u);
      return u;
    };
    await v.commands.executeCommand(
      "vscode.diff",
      doc(SAP, c.sap),
      disk ?? doc(LOCAL, c.local),
      appName(pv.root) +
        " · " +
        pv.bsp +
        ": " +
        name +
        (pv.sim ? " (Simulated SAP ↔ " : " (SAP ↔ ") +
        (disk ? "Local)" : local ? "Local build output)" : "Not in project)"),
    );
  }
  async function openLocal(r?: Row) {
    const f = rowFile(preview, r);
    if (!preview || !f?.onDisk) return outdated();
    await v.commands.executeCommand(
      "vscode.open",
      v.Uri.file(preview.root + "/webapp/" + f.name),
    );
  }
  /**
   * Pull one row, or every conflict, from SAP into webapp/. Reads from SAP
   * and writes local files only, after one confirmation that lists them.
   */
  async function pull(all: boolean, r?: Row) {
    const pv = preview,
      names = pullRows(pv, r, all);
    if (!pv || !names) {
      void w.showWarningMessage("Run Preview again to pull files from SAP.");
      return;
    }
    const sys = profiles().find((x) => x.id === pv.conn);
    const from =
      pv.bsp +
      (pv.sim
        ? " in Simulation"
        : sys
          ? " on " + sys.name + " " + sys.client
          : "");
    const items = await w.withProgress(
      {
        location: v.ProgressLocation.Notification,
        title:
          "Reading " +
          plural(names.length, "file") +
          (pv.sim ? " from simulation" : " from SAP"),
      },
      () => collect(pv.root, names, pv.index, (n) => sapSide(pv, n)),
    );
    // A connection that was forgotten meanwhile: its content is not used.
    if (preview !== pv) return;
    // Unsaved changes would be lost, or written back over the pulled file.
    const dirty = items.find((i) =>
      v.workspace.textDocuments.some(
        (d) => d.isDirty && d.uri.scheme === "file" && d.uri.fsPath === i.file,
      ),
    );
    check(
      !dirty,
      "Save or revert your changes first: webapp/" +
        printable(dirty?.name ?? ""),
    );
    const changed = items.filter((i) => i.changed).map((i) => i.name);
    // Generated, or deleted on SAP: nothing there to pull.
    const left = all ? pv.conflicts.length - names.length : 0;
    output.appendLine("\nPull from " + from + " · " + listing(items));
    await confirm(
      "Pull " +
        (items.length === 1
          ? printable(items[0].name)
          : plural(items.length, "file")) +
        " from " +
        (pv.sim ? "simulated SAP" : "SAP") +
        "?",
      "From " +
        from +
        ". Nothing on SAP is changed.\n\n" +
        listing(items) +
        "\n\nEach file is written exactly as it is stored on SAP, line endings included." +
        (changed.length
          ? "\n\nSAP changed again since this preview: " +
            changed
              .slice(0, 5)
              .map((n) => printable(n))
              .join(", ") +
            (changed.length > 5
              ? " and " + (changed.length - 5) + " more"
              : "") +
            ". The current SAP version is written."
          : "") +
        (left
          ? "\n\n" +
            plural(left, "conflicting file") +
            " cannot be pulled (generated, or no longer on SAP) and " +
            (left === 1 ? "stays a conflict." : "stay conflicts.")
          : ""),
    );
    const done = await write(pv.root, items);
    const n = done.written.length;
    if (n) {
      // Read again: only the entries of the written files are replaced.
      const base = state.get<Base>(pv.base);
      if (base) {
        // What a deployment would take now. Unreadable: existing entries only.
        const staged = await snapshot(pv.root).then(
          (x) => x.files,
          () => new Map(),
        );
        await state.update(pv.base, patched(base, items, done.written, staged));
      }
      // The plan on screen is no longer true. It goes before the new preview
      // runs, so a preview that fails or is dismissed leaves no stale rows.
      cache.clear(pv.conn, pv.ts);
      preview = undefined;
      counts.delete(pv.root);
      views[2].set([
        {
          label: "Pulled " + plural(n, "file") + " from " + from,
          description: "run Preview to see the current state",
          icon: "cloud-download",
          command: "fdm.preview",
          args: [{ label: "", root: pv.root }],
        },
      ]);
      output.appendLine(
        "Pulled " + plural(n, "file") + " · " + done.written.join(", "),
      );
    }
    if (done.error)
      fail(
        new Error(
          "Pulled " +
            n +
            " of " +
            plural(items.length, "file") +
            ". " +
            shown(done.error),
          { cause: done.error },
        ),
      );
    else
      void w.showInformationMessage(
        "Pulled " +
          plural(n, "file") +
          " from " +
          from +
          " into " +
          appName(pv.root) +
          ". Nothing on SAP was changed.",
      );
    // Local files changed: the buttons of the earlier preview are void.
    reviews.delete(await canonical(pv.root));
    if (n) await run("preview", { label: "", root: pv.root });
  }
  const pullFile = (r?: Row) => pull(false, r),
    pullConflicts = (r?: Row) => pull(true, r);
  const fail = (e: unknown) => {
    if (e === cancel) return;
    // Stopped by the user before the first write: not an error.
    if (e instanceof Cancelled) {
      output.appendLine("Cancelled. Nothing was uploaded.");
      return;
    }
    const msg = shown(e);
    output.appendLine(msg);
    const cause = e instanceof Error ? e.cause : undefined;
    if (cause) output.appendLine("Cause • " + shown(cause));
    void w.showErrorMessage(msg);
  };
  // Row actions: they act on the row they get, not on the wizard in run(),
  // so they are registered on their own. A comparison waits for a running
  // operation: its preview is being replaced. A pull writes local files and
  // previews again, so it also holds the lock.
  const rowCommands: Record<string, (r?: Row) => Promise<void>> = {
    "fdm.diff": diff,
    "fdm.open": openLocal,
    "fdm.pullFile": pullFile,
    "fdm.pullConflicts": pullConflicts,
  };
  const locking = [pullFile, pullConflicts];
  for (const [command, action] of Object.entries(rowCommands))
    ctx.subscriptions.push(
      v.commands.registerCommand(command, async (arg?: Row) => {
        if (!v.workspace.isTrusted || (busy && action !== openLocal)) {
          void w.showWarningMessage(
            v.workspace.isTrusted
              ? "Another FioriOps operation is still running."
              : "FioriOps needs a trusted workspace.",
          );
          return;
        }
        const lock = locking.includes(action);
        if (lock) busy = true;
        try {
          await action(arg);
        } catch (e) {
          fail(e);
        } finally {
          if (lock) {
            busy = false;
            await refresh();
          }
        }
      }),
    );
  for (const { command } of ctx.extension.packageJSON.contributes.commands) {
    if (command in rowCommands) continue;
    ctx.subscriptions.push(
      v.commands.registerCommand(command, async (arg?: Row) => {
        if (!v.workspace.isTrusted || busy) {
          void w.showWarningMessage(
            busy
              ? "Another FioriOps operation is still running."
              : "FioriOps needs a trusted workspace.",
          );
          return;
        }
        busy = true;
        try {
          await run(command.slice(4), arg?.root ? arg : undefined);
        } catch (e) {
          fail(e);
        } finally {
          busy = false;
          await refresh();
        }
      }),
    );
  }
  return {
    views,
    refresh: refresh(),
    ...(ctx.extensionMode === v.ExtensionMode.Test
      ? {
          inject: (ui: Partial<typeof v.window>) => {
            w = guard(v.window, ui);
          },
          profiles,
          history,
        }
      : {}),
  };
}
