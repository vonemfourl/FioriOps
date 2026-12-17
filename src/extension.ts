import * as v from "vscode";
import { dirname, isAbsolute, join, relative } from "node:path";
import { realpath } from "node:fs/promises";
import { check, Cancelled } from "./build";
import { guard, outermost, plain } from "./names";
import { Cache, GONE, LOCAL, Ref, SAP, parse, uri } from "./diff";
import { Row, SOURCES, appName, plural } from "./flow";
import { Profile, message } from "./session";
import { Review } from "./core";
import {
  Ctx,
  Handoff,
  Selection,
  history as entries,
  run as deployRun,
} from "./deployment";
import { Ui, cancel } from "./ui";
import { diff, openLocal, pull } from "./rowcommands";
import { importApp } from "./importflow";
import { localEdit } from "./local";
import {
  choose,
  deepDiagnostics,
  diagnose,
  manage,
  session,
} from "./connections";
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
/** An imported baseline waits this long for its folder to be opened. */
const HANDOFF_DAYS = 30;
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
// The editor for the headless flows. It reads `w` at each call: tests
// replace it with inject().
function editorUi(o: {
  ctx: v.ExtensionContext;
  output: v.OutputChannel;
  views: View[];
  cache: Cache;
  docs: v.EventEmitter<v.Uri>;
  refOf: (u: v.Uri) => Ref | undefined;
  fail: (e: unknown) => void;
}): Ui {
  const { ctx, output, views, cache, docs, refOf, fail } = o;
  return {
    quickPick: (items, o) => w.showQuickPick(items as never, o) as never,
    inputBox: (o) => w.showInputBox(o),
    modal: (title, detail, ...actions) =>
      w.showWarningMessage(title, { modal: true, detail }, ...actions),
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
    progress: (o, task) =>
      w.withProgress({ location: v.ProgressLocation.Notification, ...o }, task),
    changes: (rows) => views[2].set(rows),
    focus: () => void v.commands.executeCommand("fdm2.focus"),
    log: (line) => output.appendLine(line),
    file: (f) => v.Uri.file(f),
    explain: (title, detail) =>
      void w.showInformationMessage(title, { modal: true, detail }),
    open: (f) => v.commands.executeCommand("vscode.open", v.Uri.file(f)),
    diff(ref, sap, local, title) {
      const doc = (scheme: string, text: string) => {
        cache.set(scheme, ref, text);
        const u = v.Uri.from({ scheme, ...uri(ref) });
        docs.fire(u);
        return u;
      };
      return v.commands.executeCommand(
        "vscode.diff",
        doc(SAP, sap),
        typeof local === "string" ? doc(LOCAL, local) : v.Uri.file(local.path),
        title,
      );
    },
    unsaved: (f) =>
      v.workspace.textDocuments.some(
        (d) => d.isDirty && d.uri.scheme === "file" && d.uri.fsPath === f,
      ),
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
              t.input.original.scheme === SAP &&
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
      else if (next === "Open in New Window")
        await v.commands.executeCommand("vscode.openFolder", folder, {
          forceNewWindow: true,
        });
    },
    fail: (e, prefix) =>
      fail(prefix ? new Error(prefix + shown(e), { cause: e }) : e),
  };
}
/**
 * Files created, changed or deleted in an application's webapp/ update
 * Changes to Deploy from local files alone, after a short pause. While a
 * command runs it owns the view: the update waits for its end.
 */
function watchEdits(
  ctx: v.ExtensionContext,
  cx: Ctx,
  views: View[],
  busy: () => boolean,
) {
  const edited = new Set<string>();
  let timer: ReturnType<typeof setTimeout> | undefined,
    last: Promise<void> = Promise.resolve(),
    flushing = false;
  const inside = (root: string, f: string) => {
    const r = relative(join(root, "webapp"), f);
    return r !== "" && !r.startsWith("..") && !isAbsolute(r);
  };
  async function apply() {
    while (edited.size && !busy()) {
      const paths = [...edited];
      edited.clear();
      for (const root of await projects())
        if (
          paths.some((f) => inside(root, f)) &&
          !(await localEdit(cx, root, () => !busy()))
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
  const watcher = v.workspace.createFileSystemWatcher("**/webapp/**");
  ctx.subscriptions.push(
    watcher,
    watcher.onDidCreate(edit),
    watcher.onDidChange(edit),
    watcher.onDidDelete(edit),
    { dispose: () => clearTimeout(timer) },
  );
  return { flush, settled: () => last };
}
/** The Applications, Connections and History views. */
async function showRows(c: Ctx, views: View[]) {
  const { state, g, counts, conflicted } = c;
  const profiles = c.profiles,
    history = () => entries(c);
  const systemName = (sel?: Selection) =>
    !sel
      ? ""
      : sel.profile
        ? (() => {
            const p = profiles().find((x) => x.id === sel.profile);
            return p ? p.name + " " + p.client : "removed connection";
          })()
        : "simulation";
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
/** Imports' baselines that waited too long for their folder are dropped. */
function dropOldHandoffs(g: v.Memento) {
  for (const k of g.keys())
    if (
      k.startsWith("handoff") &&
      Date.now() - (g.get<Handoff>(k)?.ts ?? 0) > HANDOFF_DAYS * 864e5
    )
      void g.update(k, undefined);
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
  return { docs, refOf };
}
/** How a command that ended with an error tells the user. */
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
    if (why) output.appendLine("Cause • " + why);
    // Only a known cause helps the user, and only once.
    void w.showErrorMessage(
      why && why !== message(undefined) && !msg.includes(why)
        ? msg + " Cause: " + why
        : msg,
    );
  };
}
/** Applications, Connections, Changes to Deploy and History. */
function treeViews(ctx: v.ExtensionContext) {
  return ["Applications", "Connections", "Changes", "History"].map((_, i) => {
    const view = new View();
    ctx.subscriptions.push(
      view.event,
      w.registerTreeDataProvider("fdm" + i, view),
    );
    return view;
  });
}
export function activate(ctx: v.ExtensionContext) {
  const output = w.createOutputChannel("FioriOps");
  ctx.subscriptions.push(output);
  const views = treeViews(ctx);
  const state = ctx.workspaceState,
    g = ctx.globalState;
  const profiles = () => g.get<Profile[]>("connections", []);
  const history = () => entries(cx);
  let busy = false;
  // Comparison documents live here only: never in state, history or the log.
  const cache = new Cache();
  // What each application's latest preview showed, by real path. In memory
  // only: after a reload the Deploy buttons of a preview do nothing.
  const reviews = new Map<string, Review>();
  const canonical = (root: string) => realpath(root).catch(() => root);
  // Import handoffs already reported as not matching, this session.
  const told = new Set<string>();
  dropOldHandoffs(g);
  const { docs, refOf } = comparisons(ctx, cache);
  const counts = new Map<string, number>();
  // Applications whose last plan has conflicts.
  const conflicted = new Set<string>();
  // The editor for the headless flows.
  const ui = editorUi({
    ctx,
    output,
    views,
    cache,
    docs,
    refOf,
    fail: (e) => fail(e),
  });
  const cx: Ctx = {
    ui,
    state,
    g,
    profiles,
    secrets: ctx.secrets,
    session: (p) => session(cx, p),
    roots: projects,
    canonical,
    cache,
    reviews,
    counts,
    conflicted,
    told,
    apps: new Map(),
  };
  const refresh = () => showRows(cx, views);
  const edits = watchEdits(ctx, cx, views, () => busy);
  async function run(op: string, arg?: Row) {
    if (op === "logs") return output.show();
    if (op === "refresh") return refresh();
    if (op === "history") {
      output.show();
      output.appendLine(JSON.stringify(history(), null, 2));
      return;
    }
    if (["add", "manage"].includes(op)) return manage(cx, op);
    if (op === "test") return diagnose(cx, await choose(cx));
    if (op === "diagnostics") return deepDiagnostics(cx, await choose(cx));
    if (op === "import") return importApp(cx, await choose(cx));
    return deployRun(cx, op, arg);
  }
  const fail = failure(output);
  const open = (r?: Row) => openLocal(cx, r);
  const pullFile = (r?: Row) => pull(cx, false, r),
    pullConflicts = (r?: Row) => pull(cx, true, r);
  // Row actions: they act on the row they get, not on the wizard in run(),
  // so they are registered on their own. A comparison waits for a running
  // operation: its preview is being replaced. A pull writes local files and
  // previews again, so it also holds the lock.
  const rowCommands: Record<string, (r?: Row) => Promise<void>> = {
    "fdm.diff": (r) => diff(cx, r),
    "fdm.open": open,
    "fdm.pullFile": pullFile,
    "fdm.pullConflicts": pullConflicts,
  };
  const locking = [pullFile, pullConflicts];
  for (const [command, action] of Object.entries(rowCommands))
    ctx.subscriptions.push(
      v.commands.registerCommand(command, async (arg?: Row) => {
        if (!v.workspace.isTrusted || (busy && action !== open)) {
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
            void edits.flush();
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
          void edits.flush();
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
          edits: edits.settled,
        }
      : {}),
  };
}
