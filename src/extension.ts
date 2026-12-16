import * as v from "vscode";
import { dirname } from "node:path";
import { realpath } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { check, hash, snapshot, Files, Cancelled } from "./build";
import { diagnose as report } from "./diagnostics";
import { bspName, listApps, AppEntry, FILESTORE_TERM } from "./filestore";
import { importBsp } from "./importer";
import { guard, outermost, plain, printable } from "./names";
import {
  Cache,
  GONE,
  LOCAL,
  Ref,
  SAP,
  STALE,
  compare,
  parse,
  remote as readRemote,
  rowFile,
  uri,
} from "./diff";
import { collect, listing, patched, pullRows, write } from "./pull";
import { Row, SOURCES, appName, plural } from "./flow";
import {
  Profile,
  SapSession,
  validate,
  message,
  discovery,
  fieldError,
} from "./session";
import { Base, Index, Simulator, key, Review } from "./core";
import {
  Ctx,
  Handoff,
  Preview,
  Selection,
  history as entries,
  run as deployRun,
} from "./deployment";
import { Ui, cancel, required } from "./ui";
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
    if (cx.preview?.conn === conn) cx.preview = undefined;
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
  // The editor for the headless flows. It reads `w` at each call: tests
  // replace it with inject().
  const ui: Ui = {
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
  };
  const cx: Ctx = {
    ui,
    state,
    g,
    profiles,
    session,
    roots: projects,
    canonical,
    cache,
    reviews,
    counts,
    conflicted,
    told,
  };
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
    return deployRun(cx, op, arg);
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
    const pv = cx.preview,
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
    if (cx.preview !== pv) return;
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
    const f = rowFile(cx.preview, r);
    if (!cx.preview || !f?.onDisk) return outdated();
    await v.commands.executeCommand(
      "vscode.open",
      v.Uri.file(cx.preview.root + "/webapp/" + f.name),
    );
  }
  /**
   * Pull one row, or every conflict, from SAP into webapp/. Reads from SAP
   * and writes local files only, after one confirmation that lists them.
   */
  async function pull(all: boolean, r?: Row) {
    const pv = cx.preview,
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
    if (cx.preview !== pv) return;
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
      cx.preview = undefined;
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
