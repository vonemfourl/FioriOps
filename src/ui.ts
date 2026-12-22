// What the headless flows ask of the editor. src/extension.ts implements it
// on VS Code; every text it shows passes guard() there (rule 6).
import type { Row } from "./flow";
import type { Ref } from "./diff";

/** Thrown when the user dismisses a question: the run ends without a message. */
export const cancel = Symbol();
export function required<T>(value: T | undefined) {
  if (value === undefined) throw cancel;
  return value;
}
/** A button of a notification: a command to run, or a link to open. */
export type Action = {
  label: string;
  command?: string;
  arg?: Row;
  url?: string;
};
export type Token = {
  isCancellationRequested: boolean;
  onCancellationRequested(f: () => void): unknown;
};
export type Report = { report(o: { message: string }): void };
/** Workspace or global state. */
export type Store = {
  get<T>(key: string): T | undefined;
  get<T>(key: string, value: T): T;
  update(key: string, value: unknown): PromiseLike<void>;
  /** Every key held; the editor's state has them. */
  keys?(): readonly string[];
};
export interface Ui {
  quickPick<T>(
    items: readonly T[] | Promise<readonly T[]>,
    o: {
      title: string;
      placeHolder?: string;
      matchOnDescription?: boolean;
      matchOnDetail?: boolean;
      ignoreFocusOut?: boolean;
    },
  ): PromiseLike<T | undefined>;
  /** Several of these items; `picked` ones are ticked first. */
  pickMany<T extends { label: string; picked?: boolean }>(
    items: readonly T[],
    o: { title: string; placeHolder?: string },
  ): PromiseLike<readonly T[] | undefined>;
  inputBox(o: {
    title?: string;
    placeHolder?: string;
    prompt: string;
    value?: string;
    password?: boolean;
    ignoreFocusOut?: boolean;
    validateInput?: (x: string) => string | undefined;
  }): PromiseLike<string | undefined>;
  /** A modal warning; the label chosen, if any. */
  modal(
    title: string,
    detail: string,
    ...actions: string[]
  ): PromiseLike<string | undefined>;
  /** A modal information with no choice. */
  explain(title: string, detail: string): void;
  /** A notification that is never awaited: its buttons are data. */
  notify(kind: "info" | "warn", text: string, ...actions: Action[]): void;
  progress<T>(
    o: {
      title: string;
      cancellable?: boolean;
      /** For the status bar, when the title holds something typed or a path. */
      phase?: string;
    },
    task: (progress: Report, token: Token) => PromiseLike<T>,
  ): PromiseLike<T>;
  /** The rows of Changes to Deploy. */
  changes(rows: Row[]): void;
  /** Target and time of the comparison, above the rows; undefined: none. */
  heading(h: { description: string; message: string } | undefined): void;
  /** Shows Changes to Deploy. */
  focus(): void;
  log(line: string): void;
  /** What a row opens for a local path. */
  file(path: string): unknown;
  /** The local file in the active editor, if any. */
  activeFile(): string | undefined;
  /** Opens a folder in a new window. */
  openFolder(path: string): PromiseLike<unknown>;
  /** Opens a local file in an editor. */
  open(path: string): PromiseLike<unknown>;
  /**
   * Shows SAP's text of `ref` beside the local file, or beside a text.
   * `as`: the schemes of the two texts, when they are others.
   */
  diff(
    ref: Ref,
    sap: string,
    local: string | { path: string },
    title: string,
    as?: { left?: string; right?: string },
  ): PromiseLike<unknown>;
  /**
   * The open text document of this local file: whether it holds unsaved
   * changes, and its version, which every edit raises. Undefined: not open.
   */
  document(path: string): { dirty: boolean; version?: number } | undefined;
  /**
   * Shows an error as the command handler does: from the allowlist, logged
   * with its cause. `prefix` goes before the shown text.
   */
  fail(e: unknown, prefix?: string): void;
  /** The `kind` of a separator line in a quick pick. */
  separator: unknown;
  /** Asks for one existing folder; its path, or undefined. */
  chooseFolder(o: {
    openLabel: string;
    title: string;
  }): PromiseLike<string[] | undefined>;
  /** Closes the open comparisons of one connection. */
  closeComparisons(conn: string): PromiseLike<unknown>;
  /** Saves a diagnostic report in the extension's storage; its path. */
  saveReport(name: string, text: string): PromiseLike<string>;
  /** Opens a local file as a text document. */
  showDocument(path: string): PromiseLike<unknown>;
  /** Puts a text on the clipboard. */
  copy(text: string): PromiseLike<void>;
  /** Shows one of the extension's views. */
  showView(id: "fdm3" | "fdm4"): void;
  /** Shows the log. */
  reveal(): void;
  /** Tells `text` and offers to add the folder or open it in a new window. */
  offerFolder(text: string, path: string): PromiseLike<unknown>;
}
export async function input(
  ui: Ui,
  prompt: string,
  value = "",
  password = false,
) {
  return required(
    await ui.inputBox({
      prompt,
      value,
      password,
      ignoreFocusOut: true,
      validateInput: (x) => (x.trim() ? undefined : "Required"),
    }),
  );
}
export async function pick(ui: Ui, title: string, items: string[]) {
  return required(await ui.quickPick(items, { title, ignoreFocusOut: true }));
}
export async function confirm(ui: Ui, title: string, detail: string) {
  if ((await ui.modal(title, detail, "Continue")) !== "Continue") throw cancel;
}
