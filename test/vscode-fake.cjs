// An in-memory stand-in for the "vscode" module, so that the commands of
// out/extension.js run under node:test. Dialogs are answered from a script;
// notifications stay open until a test clicks one of their buttons.
const Module = require("node:module"),
  fs = require("node:fs"),
  path = require("node:path");

class EventEmitter {
  listeners = [];
  event = (l) => {
    this.listeners.push(l);
    return { dispose() {} };
  };
  fire(x) {
    for (const l of this.listeners) l(x);
  }
  dispose() {}
}
class Uri {
  constructor(scheme, p, query = "", fragment = "") {
    this.scheme = scheme;
    this.path = p;
    this.fsPath = p;
    this.query = query;
    this.fragment = fragment;
  }
  static file(p) {
    return new Uri("file", path.resolve(p));
  }
  static joinPath(u, ...parts) {
    return new Uri(u.scheme, path.join(u.fsPath, ...parts));
  }
  static parse(s) {
    const u = new URL(s);
    return new Uri(u.protocol.slice(0, -1), u.pathname, u.search.slice(1));
  }
  static from(o) {
    return new Uri(o.scheme, o.path ?? "", o.query ?? "", o.fragment ?? "");
  }
  toString() {
    return this.scheme + "://" + this.path;
  }
}
class Memento {
  constructor(data = new Map()) {
    this.data = data;
  }
  get(k, d) {
    return this.data.has(k) ? structuredClone(this.data.get(k)) : d;
  }
  async update(k, v) {
    if (v === undefined) this.data.delete(k);
    else this.data.set(k, structuredClone(v));
  }
  keys() {
    return [...this.data.keys()];
  }
}
class TreeItem {
  constructor(label, collapsibleState) {
    this.label = label;
    this.collapsibleState = collapsibleState;
  }
}
class ThemeIcon {
  constructor(id) {
    this.id = id;
  }
}
class TabInputTextDiff {}
class RelativePattern {
  constructor(base, pattern) {
    this.baseUri = typeof base === "string" ? Uri.file(base) : base;
    this.pattern = pattern;
  }
}

function walk(dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (["node_modules", "dist", ".git", "coverage"].includes(e.name)) continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out);
    else out.push(p);
  }
  return out;
}

/** A fresh editor: one workspace folder, scripted answers, recorded output. */
function editor(folder, global = new Memento()) {
  const commands = new Map(),
    running = new Set(),
    answers = [],
    asked = [],
    cancel = {},
    messages = [],
    log = [],
    progress = [],
    trees = {},
    treeViews = {},
    folderListeners = [],
    watchers = [],
    placeHolders = [];
  const answer = (kind, title, items) => {
    asked.push({ kind, title });
    if (!answers.length)
      throw Error("No scripted answer for " + kind + ": " + title);
    const a = answers.shift();
    return typeof a === "function" ? a(items, title) : a;
  };
  const message =
    (level) =>
    (text, ...rest) => {
      const opts = rest[0] && typeof rest[0] === "object" ? rest.shift() : {};
      const m = { level, text, detail: opts.detail, buttons: rest };
      messages.push(m);
      if (opts.modal) return Promise.resolve(answer("modal", text, rest));
      return new Promise((resolve) => (m.click = resolve));
    };
  const clip = { text: "" };
  const executed = [],
    settings = {},
    providers = {};
  const statusBar = [];
  const window = {
    // Every text the item showed, "" while hidden.
    createStatusBarItem: (id, alignment, priority) => {
      const item = { id, alignment, priority, text: "", shown: [] };
      item.show = () => item.shown.push(item.text);
      item.hide = () => item.shown.push("");
      item.dispose = () => {};
      statusBar.push(item);
      return item;
    },
    createOutputChannel: () => ({
      appendLine: (s) => log.push(s),
      show() {},
      dispose() {},
    }),
    registerTreeDataProvider: (id, p) => {
      trees[id] = p;
      return { dispose() {} };
    },
    createTreeView: (id, { treeDataProvider, ...o }) => {
      trees[id] = treeDataProvider;
      return (treeViews[id] = { ...o, selection: [], dispose() {} });
    },
    showQuickPick: async (items, opts = {}) => {
      const list = await items;
      if (opts.placeHolder) placeHolders.push(opts.placeHolder);
      const a = await answer("pick", opts.title ?? "", list);
      if (a === undefined) return undefined;
      if (typeof a === "number") return list[a];
      // Several items, by label; canPickMany gives a list.
      if (opts.canPickMany)
        return a.map((n) => list.find((x) => x.label === n) ?? n);
      const hit = list.find((x) => (typeof x === "string" ? x : x.label) === a);
      if (!hit) throw Error("No item " + a + " in " + opts.title);
      return hit;
    },
    // A scripted answer the box itself would not accept is a test error.
    showInputBox: async (opts = {}) => {
      const a = await answer("input", opts.prompt ?? "");
      const no = a === undefined ? undefined : await opts.validateInput?.(a);
      if (no) throw Error("Input refused by the box: " + a + " (" + no + ")");
      return a;
    },
    showInformationMessage: message("info"),
    showWarningMessage: message("warning"),
    showErrorMessage: message("error"),
    showOpenDialog: async () => answer("open", ""),
    showTextDocument: async () => undefined,
    // With `cancel.after` set, Cancel counts as pressed once a progress
    // has reported that many times (a deployment reports once per file);
    // with `cancel.title`, a moment after a matching progress began.
    withProgress: (o, task) => {
      progress.push(o?.title ?? "");
      let reports = 0,
        fired = false;
      const listeners = [];
      let pressed = false;
      const cancelled = () =>
        pressed || (cancel.after !== undefined && reports >= cancel.after);
      // Listeners hear Cancel once, as in the editor; one may report again.
      const fire = () => {
        if (fired || !cancelled()) return;
        fired = true;
        for (const f of listeners) f();
      };
      if (o?.cancellable && cancel.title?.test(o.title))
        setTimeout(() => {
          pressed = true;
          fire();
        }, 0);
      return task(
        {
          report: () => {
            reports++;
            fire();
          },
        },
        {
          get isCancellationRequested() {
            return cancelled();
          },
          onCancellationRequested(f) {
            listeners.push(f);
            if (fired) f();
            return { dispose() {} };
          },
        },
      );
    },
    tabGroups: { all: [], close: async () => true },
  };
  const vscode = {
    EventEmitter,
    Uri,
    TreeItem,
    ThemeIcon,
    TabInputTextDiff,
    RelativePattern,
    ProgressLocation: { Notification: 15 },
    StatusBarAlignment: { Left: 1, Right: 2 },
    TreeItemCollapsibleState: { None: 0, Collapsed: 1, Expanded: 2 },
    ExtensionMode: { Production: 1, Development: 2, Test: 3 },
    QuickPickItemKind: { Separator: -1, Default: 0 },
    window,
    env: {
      openExternal: async () => true,
      remoteName: undefined,
      clipboard: { writeText: async (text) => void (clip.text = text) },
    },
    commands: {
      registerCommand: (name, fn) => {
        commands.set(name, fn);
        return { dispose() {} };
      },
      executeCommand: (name, ...args) => {
        const fn = commands.get(name);
        // The editor's own commands (vscode.diff, vscode.open, focus) are
        // recorded, not run.
        if (!fn) return Promise.resolve(void executed.push({ name, args }));
        const p = Promise.resolve(fn(...args));
        running.add(p);
        p.finally(() => running.delete(p));
        return p;
      },
    },
    workspace: {
      isTrusted: true,
      workspaceFolders: [{ uri: Uri.file(folder), name: "ws", index: 0 }],
      textDocuments: [],
      getConfiguration: (section) => ({
        get: (k, value) => settings[section + "." + k] ?? value,
      }),
      findFiles: async (include) => {
        const files = walk(folder).map((p) => p.split(path.sep).join("/"));
        const want = include.replace(/^\*\*\//, "");
        return files
          .filter((p) => p.endsWith("/" + want))
          .map((p) => Uri.file(p));
      },
      // The pattern is not matched: every event reaches every watcher.
      createFileSystemWatcher: (pattern) => {
        const w = {
          pattern,
          disposed: false,
          create: [],
          change: [],
          delete: [],
        };
        watchers.push(w);
        const on = (k) => (f) => (w[k].push(f), { dispose() {} });
        return {
          onDidCreate: on("create"),
          onDidChange: on("change"),
          onDidDelete: on("delete"),
          dispose: () => (w.disposed = true),
        };
      },
      registerTextDocumentContentProvider: (scheme, p) => {
        providers[scheme] = p;
        return { dispose() {} };
      },
      updateWorkspaceFolders: () => true,
      onDidChangeWorkspaceFolders: (f) => (
        folderListeners.push(f),
        { dispose() {} }
      ),
      getWorkspaceFolder: (u) =>
        vscode.workspace.workspaceFolders.find(
          (w) => !path.relative(w.uri.fsPath, u.fsPath).startsWith(".."),
        ),
      fs: {
        readFile: async (u) => fs.promises.readFile(u.fsPath),
        writeFile: async (u, b) => fs.promises.writeFile(u.fsPath, b),
        createDirectory: async (u) =>
          fs.promises.mkdir(u.fsPath, { recursive: true }),
      },
    },
  };
  const secrets = new Map();
  const ctx = {
    subscriptions: [],
    workspaceState: new Memento(),
    globalState: global,
    globalStorageUri: Uri.file(path.join(folder, ".global")),
    secrets: {
      get: async (k) => secrets.get(k),
      store: async (k, v) => void secrets.set(k, v),
      delete: async (k) => void secrets.delete(k),
    },
    extensionMode: 1,
    extensionPath: path.join(__dirname, ".."),
    extension: { packageJSON: require("../package.json") },
  };
  return {
    vscode,
    ctx,
    executed,
    /** The text a content provider gives for a URI. */
    /** Values of the extension's settings. */
    settings,
    text: (u) => providers[u.scheme].provideTextDocumentContent(u),
    answers,
    asked,
    cancel,
    messages,
    log,
    watchers,
    /** Placeholders of the quick picks, in order. */
    placeHolders,
    /** Titles of the progress notifications, in order. */
    progress,
    statusBar,
    trees,
    /** What was copied last. */
    get clipboard() {
      return clip.text;
    },
    /** What createTreeView returned: heading and options. */
    treeViews,
    /** Tells the extension that the workspace folders changed. */
    foldersChanged: () => folderListeners.forEach((f) => f()),
    /** Run a command and every command its buttons started, to the end. */
    async run(name, ...args) {
      const r = await vscode.commands.executeCommand(name, ...args);
      await this.idle();
      return r;
    },
    async idle() {
      while (running.size) await Promise.allSettled([...running]);
    },
    /** Click a button of an open notification. */
    async click(m, button) {
      if (!m.click) throw Error("Not a notification: " + m.text);
      m.click(button);
      await new Promise((r) => setImmediate(r));
      await this.idle();
    },
    /** Tell the file watchers that `file` was created, changed or deleted. */
    touch(kind, file) {
      for (const w of watchers)
        if (!w.disposed) for (const f of w[kind]) f(Uri.file(file));
    },
    rows(view = "fdm2") {
      return trees[view].getChildren();
    },
  };
}

/** Load out/extension.js against one editor; each call is a fresh copy. */
function load(ed) {
  const file = require.resolve("../out/extension.js");
  const original = Module._load;
  Module._load = function (request, parent, isMain) {
    if (request === "vscode") return ed.vscode;
    return original.call(this, request, parent, isMain);
  };
  try {
    delete require.cache[file];
    const ext = require(file);
    return { ext, api: ext.activate(ed.ctx) };
  } finally {
    Module._load = original;
  }
}

module.exports = { editor, load, Memento, Uri };
