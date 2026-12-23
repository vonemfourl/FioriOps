import { FOLDER, inDemo } from "./demo";
import { playground, reset, teammate, welcome } from "./playground";
import * as v from "vscode";
import {
  compareVersions,
  configure,
  exportReport,
  purgeSnapshots,
} from "./snapshotflow";
import { restore } from "./restore";
import { health } from "./health";
import { Transports, checkLock } from "./transports";
import { basename, dirname, isAbsolute, join, relative } from "node:path";
import { layout } from "./ui5project";
import { realpath } from "node:fs/promises";
import { check, Shown, Cancelled } from "./build";
import { guard, outermost, plain } from "./names";
import { BASE, Cache, GONE, LOCAL, Ref, SAP, parse, uri } from "./diff";
import { ContentStore } from "./content";
import {
  acceptMerge,
  commonVersions,
  discardMerge,
  dropOldDrafts,
  merge,
} from "./mergeflow";
import { Row, SOURCES, appName, driftText, isDeployOp, plural } from "./flow";
import { Profile, message } from "./session";
import { Review } from "./core";
import {
  Ctx,
  HANDOFF_DAYS,
  Handoff,
  history as entries,
  type Entry,
  run as deployRun,
} from "./deployment";
import { Activity } from "./activity";
import { Ui, cancel } from "./ui";
import {
  diff,
  echo,
  keepLocal,
  openLocal,
  pull,
  replacePreload,
  selectFiles,
} from "./rowcommands";
import type { Secrets } from "./connections";

import { Kept } from "./kept";
import { importApp } from "./importflow";
import { startFresh } from "./fresh";
import { appStatus } from "./status";
import { invalidate } from "./surface";
import { RESTORE, connectionOf } from "./retry";
import { localEdit } from "./local";
import {
  choose,
  NO_PASSWORD,
  deepDiagnostics,
  diagnose,
  manage,
  session,
} from "./connections";
// Every notification text passes plain(): see guard() in src/names.ts.
let w = guard(v.window);
/** User-facing text: a Shown message as one plain line, everything else generic. */
function shown(e: unknown) {
  return e instanceof Shown ? plain(e.message, 300) : message(e);
}
/** A tree row. `root` lets inline buttons know which application they act on. */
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
    item.accessibilityInformation = {
      label: r.aria ?? [r.label, r.description].filter(Boolean).join(", "),
    };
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
const when = (iso: string) =>
  new Date(iso).toLocaleString(undefined, {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
const CHOICE = "Waiting for your choice";
/** An imported baseline waits this long for its folder to be opened. */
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
let openFolder = (path: string): PromiseLike<unknown> =>
  v.commands.executeCommand("vscode.openFolder", v.Uri.file(path), {
    forceNewWindow: true,
  });
/** Progress in a notification; its title and counts are the phase too. */
const showProgress =
  (activity: Activity): Ui["progress"] =>
  ({ phase, ...o }, task) => {
    const at = phase ?? o.title;
    return activity.during(at, o.cancellable ? "cancel" : "wait", () =>
      w.withProgress(
        { location: v.ProgressLocation.Notification, ...o },
        (progress, token) => {
          let count = "";
          const show = () =>
            activity.step(
              at + count,
              o.cancellable && !token.isCancellationRequested
                ? "cancel"
                : "wait",
            );
          if (o.cancellable) token.onCancellationRequested(show);
          return task(
            {
              report(m) {
                progress.report(m);
                // Counts only: a message may name a file.
                count = /^\d+\/\d+/.exec(m.message)?.[0] ?? "";
                if (count) {
                  count = " " + count;
                  show();
                }
              },
            },
            token,
          );
        },
      ),
    );
  };
// The editor for the headless flows. It reads `w` at each call: tests
// replace it with inject().
function editorUi(o: {
  ctx: v.ExtensionContext;
  output: v.OutputChannel;
  views: View[];
  changes: v.TreeView<Row>;
  cache: Cache;
  docs: v.EventEmitter<v.Uri>;
  refOf: (u: v.Uri) => Ref | undefined;
  fail: (e: unknown) => void;
  activity: Activity;
}): Ui {
  const { ctx, output, views, changes, cache, docs, refOf, fail, activity } = o;
  return {
    quickPick: (items, o) =>
      activity.during(CHOICE, "answer", () =>
        w.showQuickPick(items as never, o),
      ) as never,
    pickMany: (items, o) =>
      activity.during(CHOICE, "answer", () =>
        w.showQuickPick(items, {
          ...o,
          canPickMany: true,
          ignoreFocusOut: true,
        }),
      ),
    inputBox: (o) => activity.during(CHOICE, "answer", () => w.showInputBox(o)),
    modal: (title, detail, ...actions) =>
      activity.during("Waiting for your confirmation", "answer", () =>
        w.showWarningMessage(title, { modal: true, detail }, ...actions),
      ),
    notify(kind, text, ...actions) {
      void (kind === "warn" ? w.showWarningMessage : w.showInformationMessage)(
        text,
        ...actions.map((a) => a.label),
      ).then((label) => {
        const a = actions.find((x) => x.label === label);
        if (a?.url) return v.env.openExternal(v.Uri.parse(a.url));
        if (a?.command)
          return a.arg
            ? v.commands.executeCommand(a.command, a.arg)
            : v.commands.executeCommand(a.command);
      });
    },
    progress: showProgress(activity),
    changes: (rows) => views[2].set(rows),
    heading(h) {
      changes.description = h?.description;
      changes.message = h?.message;
    },
    focus: () => void v.commands.executeCommand("fdm2.focus"),
    log: (line) => output.appendLine(line),
    file: (f) => v.Uri.file(f),
    activeFile: () => {
      const uri = w.activeTextEditor?.document.uri;
      return uri?.scheme === "file" ? uri.fsPath : undefined;
    },
    explain: (title, detail) =>
      void w.showInformationMessage(title, { modal: true, detail }),
    open: (f) => v.commands.executeCommand("vscode.open", v.Uri.file(f)),
    openFolder: (f) => openFolder(f),
    diff(ref, sap, local, title, as = {}) {
      const doc = (scheme: string, text: string) => {
        cache.set(scheme, ref, text);
        const u = v.Uri.from({ scheme, ...uri(ref) });
        docs.fire(u);
        return u;
      };
      return v.commands.executeCommand(
        "vscode.diff",
        doc(as.left ?? SAP, sap),
        typeof local === "string"
          ? doc(as.right ?? LOCAL, local)
          : v.Uri.file(local.path),
        title,
      );
    },
    document(f) {
      const d = v.workspace.textDocuments.find(
        (x) => x.uri.scheme === "file" && x.uri.fsPath === f,
      );
      return d && { dirty: d.isDirty, version: d.version };
    },
    separator: v.QuickPickItemKind.Separator,
    chooseFolder: async (o) =>
      (
        await w.showOpenDialog({
          canSelectFolders: true,
          canSelectFiles: false,
          canSelectMany: false,
          ...o,
        })
      )?.map((u) => u.fsPath),
    reveal: () => output.show(true),
    closeComparisons: (conn) =>
      v.window.tabGroups.close(
        v.window.tabGroups.all
          .flatMap((group) => group.tabs)
          .filter(
            (t) =>
              t.input instanceof v.TabInputTextDiff &&
              [SAP, BASE].includes(t.input.original.scheme) &&
              refOf(t.input.original)?.conn === conn,
          ),
      ),
    async saveReport(name, text) {
      const dir = v.Uri.joinPath(ctx.globalStorageUri, "diagnostics");
      await v.workspace.fs.createDirectory(dir);
      const file = v.Uri.joinPath(dir, name);
      await v.workspace.fs.writeFile(file, Buffer.from(text));
      return file.fsPath;
    },
    copy: (text) => v.env.clipboard.writeText(text),
    showView: (id) => void v.commands.executeCommand(id + ".focus"),
    showDocument: (f) => w.showTextDocument(v.Uri.file(f)),
    async offerFolder(text, f) {
      const folder = v.Uri.file(f);
      const next = await w.showInformationMessage(
        text,
        "Add to Workspace",
        "Open in New Window",
      );
      if (next === "Add to Workspace")
        v.workspace.updateWorkspaceFolders(
          v.workspace.workspaceFolders?.length ?? 0,
          0,
          { uri: folder },
        );
      else if (next === "Open in New Window") await openFolder(f);
    },
    fail: (e, prefix) =>
      fail(prefix ? new Shown(prefix + shown(e), { cause: e }) : e),
  };
}
/**
 * Watches each listed application's UI5 source folder other than webapp/,
 * as its ui5.yaml names it, and follows changes of ui5.yaml. The list is
 * replaced in one step; one refresh runs at a time.
 */
function sourceFolders(edit: (u: v.Uri) => void) {
  let dirs = new Map<string, string>(),
    watchers: v.FileSystemWatcher[] = [],
    ready: Promise<void> = Promise.resolve(),
    disposed = false;
  const drop = () => watchers.forEach((w) => w.dispose());
  async function read() {
    const next = new Map<string, string>();
    for (const root of await projects()) {
      // An unsafe folder is refused by the build; here it is not watched.
      const { web } = await layout(root).catch(() => ({ web: undefined }));
      if (web && web !== "webapp")
        next.set(root, join(root, ...web.split("/")));
    }
    if (disposed) return;
    drop();
    dirs = next;
    watchers = [...next.values()].map((d) => {
      const w = v.workspace.createFileSystemWatcher(
        new v.RelativePattern(v.Uri.file(d), "**/*"),
      );
      w.onDidCreate(edit);
      w.onDidChange(edit);
      w.onDidDelete(edit);
      return w;
    });
  }
  const refresh = () => {
    ready = ready.then(read).catch(() => undefined);
  };
  const changed = (u: v.Uri) => {
    if (
      u.scheme === "file" &&
      basename(u.fsPath) === "ui5.yaml" &&
      !/[\\/](node_modules|\.git)[\\/]/.test(u.fsPath)
    )
      refresh();
  };
  const yaml = v.workspace.createFileSystemWatcher("**/ui5.yaml");
  yaml.onDidCreate(changed);
  yaml.onDidChange(changed);
  yaml.onDidDelete(changed);
  refresh();
  return {
    ready: () => ready,
    of: (root: string) => dirs.get(root),
    dispose() {
      disposed = true;
      yaml.dispose();
      drop();
    },
  };
}
/**
 * Files created, changed or deleted in an application's sources update
 * Changes to Deploy from local files alone, after a short pause. While a
 * command runs it owns the view: the update waits for its end.
 */
function watchEdits(
  ctx: v.ExtensionContext,
  cx: Ctx,
  views: View[],
  busy: () => boolean,
  runs: () => number,
) {
  const edited = new Set<string>();
  let timer: ReturnType<typeof setTimeout> | undefined,
    last: Promise<void> = Promise.resolve(),
    flushing = false;
  const folders = sourceFolders((u) => edit(u));
  const inside = (root: string, f: string) =>
    [join(root, "webapp"), folders.of(root)].some((d) => {
      const r = d ? relative(d, f) : "";
      return r !== "" && !r.startsWith("..") && !isAbsolute(r);
    });
  async function apply() {
    await folders.ready();
    while (edited.size && !busy()) {
      const all = [...edited];
      edited.clear();
      const same = await Promise.all(all.map((f) => echo(cx, f)));
      const paths = all.filter((_, i) => !same[i]);
      const at = runs();
      invalidate(cx, "project settings changed", (p) =>
        paths.some((f) => SETTINGS.includes(relative(p.root, f))),
      );
      for (const root of await projects())
        if (
          paths.some((f) => inside(root, f)) &&
          !(await localEdit(cx, root, () => !busy() && at === runs()))
        ) {
          // A command started: shown at its end.
          for (const f of paths) edited.add(f);
          return;
        }
    }
    if (!busy()) await showRows(cx, views);
  }
  const flush = () => {
    if (flushing || busy() || !v.workspace.isTrusted || !edited.size)
      return last;
    flushing = true;
    last = apply()
      .catch(() => undefined)
      .finally(() => {
        flushing = false;
        // Edits that arrived during the last step.
        if (edited.size) timer = setTimeout(() => void flush(), 400);
      });
    return last;
  };
  const edit = (u: v.Uri) => {
    if (u.scheme !== "file" || /[\\/](node_modules|\.git)[\\/]/.test(u.fsPath))
      return;
    edited.add(u.fsPath);
    clearTimeout(timer);
    timer = setTimeout(() => void flush(), 400);
  };
  const watchers = ["**/webapp/**", "**/{" + SETTINGS.join(",") + "}"].map(
    (x) => v.workspace.createFileSystemWatcher(x),
  );
  ctx.subscriptions.push(
    folders,
    ...watchers.flatMap((x) => [
      x,
      x.onDidCreate(edit),
      x.onDidChange(edit),
      x.onDidDelete(edit),
    ]),
    // A folder that left the workspace takes its comparison with it.
    v.workspace.onDidChangeWorkspaceFolders(() => {
      const root = cx.preview?.root;
      if (root && !v.workspace.getWorkspaceFolder(v.Uri.file(root))) {
        invalidate(cx, "folder closed", () => true);
        cx.ui.changes([]);
      }
    }),
    { dispose: () => clearTimeout(timer) },
  );
  return { flush, settled: () => last };
}
/** The Applications, Connections and History views. */
async function showRows(c: Ctx, views: View[]) {
  const { g } = c;
  const profiles = c.profiles,
    history = () => entries(c);
  const apps = await projects();
  const status = await Promise.all(apps.map((a) => appStatus(c, a)));
  views[0].set(
    apps.map((a, i) => {
      const h = history().find((x) => x.root === a);
      const { description, icon, journal, also } = status[i];
      return {
        label: appName(a),
        description,
        tooltip: [
          a,
          ...(h
            ? [
                "Last deployment: " +
                  [h.target.bsp, h.result, when(h.start)].join(" · "),
              ]
            : []),
          ...also,
          "Click to preview. Use the buttons to preview or deploy.",
        ].join("\n"),
        icon,
        command: "fdm.preview",
        context: "app",
        root: a,
        journal,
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
        (h.mode === RESTORE ? "Restore · " : "") +
        (h.unsent ? "Stopped before the upload" : h.result) +
        (h.settled ? " · resolved" : "") +
        " · " +
        (h.result === "Verified" ? "" : h.completed.length + " of ") +
        plural(
          h.result === "Verified" ? h.completed.length : h.planned.length,
          "file",
        ) +
        " · " +
        systemOf(h, list) +
        (h.source === "dist" ? " · build files" : "") +
        (h.target.request ? " · " + h.target.request : "") +
        " · " +
        when(h.start),
      tooltip:
        h.mode +
        " deployment of " +
        SOURCES[h.source ?? "webapp"].short +
        " from " +
        h.root +
        "\nPackage: " +
        h.target.pkg +
        (h.target.request ? "\nTransport request: " + h.target.request : "") +
        (h.failed.length ? "\nFailed: " + h.failed.join(", ") : "") +
        (h.drift?.length ? "\n" + driftText(h.drift) : "") +
        (h.index
          ? "\nApplication index: " +
            h.index.state +
            (h.index.text ? " · " + h.index.text : "")
          : "") +
        (h.snapshot?.state === "complete"
          ? "\nRecovery content stored"
          : "\nNo recovery content"),
      root: h.root,
      journal: h.id,
      context: h.snapshot?.state === "complete" ? "run restorable" : "run",
      icon:
        h.result === "Verified"
          ? "pass"
          : h.result === "In progress"
            ? "loading~spin"
            : h.result === "Cancelled"
              ? "circle-slash"
              : h.result === "Unverified"
                ? "warning"
                : "error",
      command: "fdm.logs",
      args: [],
    })),
  );
}
/** Imports' baselines that waited too long for their folder are dropped. */
function dropOldHandoffs(g: v.Memento) {
  return Promise.all(
    g
      .keys()
      .filter(
        (k) =>
          k.startsWith("handoff") &&
          Date.now() - (g.get<Handoff>(k)?.ts ?? 0) > HANDOFF_DAYS * 864e5,
      )
      .map((k) => g.update(k, undefined)),
  );
}
/** SAP's and the local side of a comparison, served from `cache` only. */
function comparisons(ctx: v.ExtensionContext, cache: Cache) {
  const docs = new v.EventEmitter<v.Uri>();
  const refOf = (u: v.Uri) => {
    try {
      return parse(u);
    } catch {
      return undefined;
    }
  };
  for (const scheme of [SAP, LOCAL, BASE])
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
  return { docs, refOf };
}
/**
 * Every command but the row actions, by the name after "fdm.". The deploy
 * flow's names are DEPLOY_OPS; anything else is logged, never taken for
 * the wizard.
 */
function dispatch(
  cx: Ctx,
  output: v.OutputChannel,
  refresh: () => Promise<void>,
  redrawChanges: () => void,
) {
  const commands: Record<string, (arg?: Row) => unknown> = {
    logs: () => output.show(),
    refresh,
    history: () => {
      output.show();
      output.appendLine(JSON.stringify(entries(cx), null, 2));
    },
    add: () => manage(cx, "add"),
    manage: () => manage(cx, "manage"),
    test: async () => diagnose(cx, await choose(cx)),
    diagnostics: async () => deepDiagnostics(cx, await choose(cx)),
    import: async () => importApp(cx, await choose(cx)),
    commonVersions: () => commonVersions(cx),
    snapshots: async () => {
      await configure(cx);
      cx.planned?.refreshRecovery?.();
      redrawChanges();
    },
    exportReport: (row) => exportReport(cx, row),
    restore: (row) => restore(cx, row),
    playground: () => playground(cx),
    playgroundTeammate: () => teammate(cx),
    playgroundReset: () => reset(cx),
    health: (row) => health(cx, row),
    compareVersions: (row) => compareVersions(cx, row),
    fresh: async () => {
      await startFresh(cx);
      await refresh();
    },
  };
  return async (op: string, arg?: Row) => {
    if (Object.hasOwn(commands, op)) return void (await commands[op](arg));
    if (isDeployOp(op)) return deployRun(cx, op, arg);
    output.appendLine("Unknown command: fdm." + op);
  };
}
/** An error code or class name, or nothing when it is not a plain word. */
function errorKind(e: unknown) {
  const code = (e as { code?: unknown })?.code;
  const k = typeof code === "string" ? code : e instanceof Error ? e.name : "";
  return /^[A-Za-z0-9_]{1,40}$/.test(k) ? k : undefined;
}
/** Transports: read from SAP when the view is first looked at, not before. */
class TransportView extends View {
  model?: Transports;
  // @ts-expect-error The editor awaits what a provider returns.
  override async getChildren(r?: Row): Promise<Row[]> {
    if (r) return r.children ?? [];
    return v.workspace.isTrusted ? ((await this.model?.rows()) ?? []) : [];
  }
}
/** How a command that ended with an error tells the user. */
/** The system of a run, as its connection is called now. */
const systemOf = (h: Entry, profiles: readonly Profile[]) =>
  h.target.system === "SIM"
    ? "Simulation"
    : (connectionOf(h, profiles)?.name ?? "deleted connection") +
      " " +
      h.target.client;
const MANAGE = {
  label: "Manage SAP Connections",
  command: "fdm.manage",
};
/** What to do about an error that a connection can cure. */
const REMEDY: Record<
  string,
  { label: string; command: string; arg?: unknown; hint?: string } | undefined
> = {
  "Authentication failed or expired": {
    ...MANAGE,
    hint: ". SAP refused the user or the password. Choose Reauthenticate to enter the password again.",
  },
  [NO_PASSWORD]: MANAGE,
  "Check TLS and corporate CA": {
    ...MANAGE,
    hint: ". The certificate is not trusted: edit the connection and name your company's CA file.",
  },
  "Add a connection first": { label: "Add SAP Connection", command: "fdm.add" },
};
function failure(output: v.OutputChannel) {
  return (e: unknown) => {
    if (e === cancel) return;
    // Stopped by the user before the first write: not an error.
    if (e instanceof Cancelled) {
      output.appendLine("Cancelled. Nothing was uploaded.");
      return;
    }
    const msg = shown(e);
    output.appendLine(msg);
    const cause = e instanceof Error ? e.cause : undefined;
    const why = cause ? shown(cause) : "";
    // Of a cause without a known message only its kind is logged (an
    // error code such as ETIMEDOUT, or the class name): never its text.
    const kind = !cause
      ? undefined
      : why !== message(undefined)
        ? why
        : errorKind(cause);
    if (kind) output.appendLine("Cause • " + kind);
    // Only a known cause helps the user, and only once.
    const next = (e instanceof Shown && e.next) || REMEDY[msg];
    void w
      .showErrorMessage(
        (why && why !== message(undefined) && !msg.includes(why)
          ? msg + " Cause: " + why
          : msg) + (REMEDY[msg]?.hint ?? ""),
        ...(next ? [next.label] : []),
      )
      .then((label) => {
        if (next && label === next.label)
          void v.commands.executeCommand(
            next.command,
            ...(next.arg ? [next.arg] : []),
          );
      });
  };
}
/** Applications, Connections, Changes to Deploy and History. */
function treeViews(ctx: v.ExtensionContext) {
  const views = [0, 1, 2, 3].map(() => new View());
  // Changes to Deploy has a heading, and several of its rows can be pulled.
  const changes = w.createTreeView("fdm2", {
    treeDataProvider: views[2],
    canSelectMany: true,
    showCollapseAll: true,
  });
  ctx.subscriptions.push(
    changes,
    ...views.map((x) => x.event),
    ...[0, 1, 3].map((i) => w.registerTreeDataProvider("fdm" + i, views[i])),
  );
  const transports = new TransportView();
  ctx.subscriptions.push(
    transports.event,
    w.registerTreeDataProvider("fdm4", transports),
  );
  return { views, changes, transports };
}
/** Settings that say what a comparison is made with. */
const SETTINGS = ["fdm.config.json", "ui5-deploy.yaml"];
/** The row actions of Changes to Deploy, and its Refresh. */
function registerRowCommands(o: {
  ctx: v.ExtensionContext;
  cx: Ctx;
  requests: Transports;
  activity: Activity;
  label: (command: string) => string;
  locked: (command: string, action: () => Promise<unknown>) => Promise<void>;
  fail: (e: unknown) => void;
}) {
  const { ctx, cx, requests, activity, label, locked, fail } = o;
  type Handler = (r?: Row, selected?: Row[]) => Promise<unknown>;
  const open: Handler = (r) => openLocal(cx, r);
  const locking: Record<string, Handler> = {
    "fdm.pullFile": (r, selected) => pull(cx, false, r, selected),
    "fdm.pullConflicts": (r) => pull(cx, true, r),
    "fdm.keepLocal": (r) => keepLocal(cx, false, r),
    "fdm.keepAllLocal": (r) => keepLocal(cx, true, r),
    "fdm.merge": (r) => merge(cx, r),
    "fdm.replacePreload": (r) => replacePreload(cx, r),
    "fdm.previewSelected": (r, selected) => selectFiles(cx, r, selected),
    // From a button, the draft's editor or the Command Palette.
    "fdm.acceptMerge": (r) => acceptMerge(cx, r),
    "fdm.discardMerge": (r) => discardMerge(cx, r),
  };
  // Reads with a session of their own: they run beside an operation.
  const free: Record<string, Handler> = {
    "fdm.open": open,
    "fdm.transports": () => requests.refresh(),
    "fdm.inspectRequest": (r) => requests.inspect(r),
    "fdm.copyRequest": (r) => requests.copy(r),
    "fdm.requestHistory": (r) => requests.history(r),
    "fdm.checkLock": () => checkLock(cx),
  };
  const all: Record<string, Handler> = {
    ...free,
    "fdm.diff": (r) => diff(cx, r),
    ...locking,
    // The folder on screen, previewed again; without one, Preview asks.
    "fdm.refreshChanges": async () => {
      const root = cx.preview?.root ?? cx.planned?.root;
      await v.commands.executeCommand(
        "fdm.preview",
        ...(root ? [{ label: "", root }] : []),
      );
    },
  };
  for (const [command, action] of Object.entries(all))
    ctx.subscriptions.push(
      v.commands.registerCommand(command, async (arg?: Row, sel?: Row[]) => {
        if (!v.workspace.isTrusted || (activity.busy && !(command in free))) {
          void w.showWarningMessage(
            v.workspace.isTrusted
              ? activity.blocked(label(command))
              : "FioriOps needs a trusted workspace.",
          );
          return;
        }
        const work = () => action(arg, Array.isArray(sel) ? sel : undefined);
        if (command in locking) await locked(command, work);
        else await work().catch(fail);
      }),
    );
  return all;
}
/** Every other contributed command: one operation at a time. */
function registerPalette(o: {
  ctx: v.ExtensionContext;
  names: string[];
  activity: Activity;
  label: (command: string) => string;
  locked: (command: string, action: () => Promise<unknown>) => Promise<void>;
  run: ReturnType<typeof dispatch>;
  fail: (e: unknown) => void;
}) {
  const { ctx, activity, label, locked, run, fail } = o;
  for (const command of o.names) {
    // Show Log and History read local state only: they run during an
    // operation, without its lock (and without releasing it).
    const free = command === "fdm.logs" || command === "fdm.history";
    ctx.subscriptions.push(
      v.commands.registerCommand(command, async (arg?: Row) => {
        if (free && v.workspace.isTrusted)
          return run(command.slice(4)).catch(fail);
        if (!v.workspace.isTrusted || activity.busy) {
          void w.showWarningMessage(
            activity.busy
              ? activity.blocked(label(command))
              : "FioriOps needs a trusted workspace.",
          );
          return;
        }
        await locked(command, () =>
          run(command.slice(4), arg?.root ? arg : undefined),
        );
      }),
    );
  }
}
/** The title of a contributed command, without "…". */
const commandLabel = (
  commands: { command: string; title?: string }[],
  command: string,
) => commands.find((c) => c.command === command)?.title?.replace(/…$/, "");
/** The one status bar item: shown while an operation runs, opens the log. */
function statusItem(ctx: v.ExtensionContext) {
  const item = v.window.createStatusBarItem(
    "fdm.activity",
    v.StatusBarAlignment.Left,
  );
  item.name = "FioriOps activity";
  item.tooltip = "Show FioriOps Log";
  item.command = "fdm.logs";
  ctx.subscriptions.push(item);
  return (text: string) => {
    if (!text) return item.hide();
    // A name from SAP cannot add an icon of its own.
    item.text = "$(sync~spin) FioriOps: " + text.replaceAll("$(", "$ (");
    item.accessibilityInformation = { label: "FioriOps: " + text };
    item.show();
  };
}
export function activate(ctx: v.ExtensionContext) {
  const output = w.createOutputChannel("FioriOps");
  ctx.subscriptions.push(output);
  const { views, changes, transports } = treeViews(ctx);
  const state = ctx.workspaceState,
    g = new Kept(ctx.globalState);
  ctx.subscriptions.push(g);
  const gone = new Set<string>();
  const profiles = () =>
    g.get<Profile[]>("connections", []).filter((p) => !gone.has(p.id));
  const history = () => entries(cx);
  const activity = new Activity(statusItem(ctx));
  // Comparison documents live here only: never in state, history or the log.
  const cache = new Cache();
  // What each application's latest preview showed, by real path. In memory
  // only: after a reload the Deploy buttons of a preview do nothing.
  const reviews = new Map<string, Review>();
  const canonical = (root: string) => realpath(root).catch(() => root);
  // Import handoffs already reported as not matching, this session.
  const told = new Set<string>();
  // Every refresh, the first included, comes after the cleanup.
  const cleaned = dropOldHandoffs(g);
  const { docs, refOf } = comparisons(ctx, cache);
  // The editor for the headless flows.
  const ui = editorUi({
    ctx,
    output,
    views,
    changes,
    cache,
    docs,
    refOf,
    fail: (e) => fail(e),
    activity,
  });
  const storage = ctx.globalStorageUri.fsPath;
  const { secrets, asked } = secretsOf(ctx);
  const cx: Ctx = {
    ui,
    state,
    g,
    profiles,
    gone,
    secrets,
    session: (p) => session(cx, p),
    roots: projects,
    canonical,
    cache,
    reviews,
    built: new Map(),
    status: new Map(),
    told,
    apps: new Map(),
    storage,
    samples: join(ctx.extensionPath, "samples", FOLDER),
    remote: v.env.remoteName,
    content: new ContentStore(storage, secrets),
    // Read at each use: a change of the setting counts at once.
    keep: (canon) =>
      canon && inDemo({ storage }, canon)
        ? "off"
        : v.env.remoteName !== undefined
          ? "remote"
          : v.workspace
                .getConfiguration("fdm")
                .get<boolean>("keepCommonVersions", false)
            ? "on"
            : "off",
    merges: new Map(),
  };
  const requests = new Transports(cx, () => transports.event.fire());
  transports.model = requests;
  void cx.content.purge().catch(() => undefined);
  void purgeSnapshots(cx).catch(() =>
    output.appendLine("Recovery snapshots: cleanup failed"),
  );
  void dropOldDrafts(storage).catch(() => undefined);
  if (v.workspace.isTrusted) void welcome(cx).catch(() => undefined);
  const refresh = () =>
    cleaned
      .then(() => showRows(cx, views))
      // Its rows also show History and the active connection.
      .then(() => transports.event.fire());
  // A folder added to or taken from an open workspace.
  ctx.subscriptions.push(
    v.workspace.onDidChangeWorkspaceFolders(() => void refresh()),
  );
  const edits = watchEdits(
    ctx,
    cx,
    views,
    () => activity.busy,
    () => activity.count,
  );
  const run = dispatch(cx, output, refresh, () => views[2].event.fire());
  const fail = failure(output);
  const done = async () => {
    await refresh();
    void edits.flush();
  };
  const { commands } = ctx.extension.packageJSON.contributes;
  const label = (command: string) =>
    commandLabel(commands, command) ?? "The command";
  /** Runs a command as the one operation. */
  const locked = async (command: string, action: () => Promise<unknown>) => {
    await activity.run(label(command), () => action().catch(fail));
    await done();
  };
  const rowCommands = registerRowCommands({
    ctx,
    cx,
    requests,
    activity,
    label,
    locked,
    fail,
  });
  registerPalette({
    ctx,
    names: commands
      .map((c: { command: string }) => c.command)
      .filter((c: string) => !(c in rowCommands)),
    activity,
    label,
    locked,
    run,
    fail,
  });
  return {
    views,
    refresh: refresh(),
    ...testApi(ctx, {
      inject: (ui: Partial<typeof v.window>) => {
        w = guard(v.window, ui);
      },
      /** Takes the place of opening a folder in a new window. */
      openWith: (f: typeof openFolder) => {
        openFolder = f;
      },
      secrets: asked,
      profiles,
      history,
      edits: edits.settled,
    }),
  };
}
/** The secret storage; an editor started for tests also counts its calls. */
function secretsOf(ctx: v.ExtensionContext) {
  const { secrets: s } = ctx;
  const asked: string[] = [];
  if (ctx.extensionMode !== v.ExtensionMode.Test) return { secrets: s, asked };
  const secrets: Secrets = {
    get: (k) => (asked.push("get"), s.get(k)),
    store: (k, x) => (asked.push("store"), s.store(k, x)),
    delete: (k) => (asked.push("delete"), s.delete(k)),
  };
  return { secrets, asked };
}
/** What the tests may reach, only in an editor started for tests. */
function testApi<T extends object>(ctx: v.ExtensionContext, api: T) {
  if (ctx.extensionMode !== v.ExtensionMode.Test) return {};
  return {
    ...api,
    /** How many connections the editor holds, read past the views. */
    stored: () => ctx.globalState.get<unknown[]>("connections")?.length ?? 0,
  };
}
