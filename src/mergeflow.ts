// Merge with SAP: a file changed here and on SAP, both changes put into a
// draft from the version they had in common. Accept writes the local file and
// its baseline entry; nothing is ever sent to SAP from here.
import { settledWith } from "./core";
import * as fs from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { basename, dirname, join } from "node:path";
import { appId, digest, ensure, hash } from "./build";
import type { Base } from "./core";
import { QUOTA, DAYS, MAX_FILE, keeps } from "./content";
import type { Ctx, Preview } from "./deployment";
import { BASE, SAP, rowFile } from "./diff";
import { appName, plural, type Row } from "./flow";
import { isMarker, lf, merge3 } from "./merge";
import { printable } from "./names";
import { LocalChanged, inspect, localPath, replace, type Held } from "./pull";
import { diff, resolved, sapSide } from "./rowcommands";
import { remember } from "./common";
import { invalidate, refuseStale } from "./surface";
import { confirm, required } from "./ui";

/** One open merge. In memory only: a draft of an earlier session is void. */
export type Merge = {
  id: string;
  pv: Preview;
  name: string;
  base: Buffer;
  sap: Buffer;
  held: Held;
  draft: string;
  /** Lines "=======" the file has by itself. */
  rules: number;
};
export const DRAFTS = "merge";
const DRAFT_DAYS = 7;
const text = (b: Buffer) => b.toString("utf8").replace(/^\uFEFF/, "");
const RULE = "=======";
const count = (s: string, line: string) =>
  lf(s)
    .split("\n")
    .filter((x) => x === line).length;
const row = (m: Merge, more: Partial<Row> = {}): Row => ({
  label: "",
  root: m.pv.root,
  file: m.name,
  merge: m.id,
  ...more,
});
const drop = async (c: Ctx, m: Merge) => {
  c.merges.delete(m.id);
  await fs.rm(dirname(m.draft), { recursive: true, force: true });
};

/** The merge a button, a draft in an editor or the palette means. */
async function find(c: Ctx, arg?: unknown) {
  const { merge, fsPath } = (arg ?? {}) as { merge?: string; fsPath?: string };
  if (merge !== undefined) return c.merges.get(merge);
  const all = [...c.merges.values()];
  if (typeof fsPath === "string") return all.find((m) => m.draft === fsPath);
  if (all.length < 2) return all[0];
  return required(
    await c.ui.quickPick(
      all.map((m) => ({
        label: m.name,
        description: appName(m.pv.root) + " · " + m.pv.bsp,
        m,
      })),
      { title: "Which merge?", ignoreFocusOut: true },
    ),
  ).m;
}

/** Starts a merge for one row; `again`: with the sides as they are now. */
export async function merge(c: Ctx, r?: Row) {
  const { ui } = c;
  const old = r?.again === undefined ? undefined : c.merges.get(r.again);
  if (r?.again !== undefined && !old) return gone(c);
  if (!old && refuseStale(c, [r])) return;
  const pv = old?.pv ?? c.preview;
  const name = old?.name ?? rowFile(pv, r)?.name;
  if (!pv || !name) {
    ui.notify("warn", "Run Preview again to merge files with SAP.");
    return;
  }
  const app = appId(pv.files);
  const want = c.state.get<Base>(pv.base)?.index[name];
  const reused =
    old?.base && want && digest(old.base) === want ? old.base : undefined;
  const base =
    reused ??
    (c.keep(pv.scope.root) === "on" && pv.mergeable.has(name) && app && want
      ? await c.content
          .base(pv.scope, { pkg: pv.head.pkg, app }, name, want)
          .catch(() => undefined)
      : undefined);
  if (!base) {
    ui.notify(
      "warn",
      "No stored common version of " +
        printable(name) +
        ". Showing a two-way comparison.",
    );
    return diff(c, r);
  }
  const { file } = await inspect(pv.root, name);
  ensure(
    !ui.document(file)?.dirty,
    "Save or revert your changes first: webapp/" + printable(name),
  );
  const h = await fs.open(
    file,
    fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW ?? 0),
  );
  let local: Buffer;
  try {
    const st = await h.stat();
    ensure(st.isFile(), "Not a regular local file: webapp/" + printable(name));
    ensure(
      st.size <= MAX_FILE,
      "Only text files of up to " +
        MAX_FILE / 1024 / 1024 +
        " MiB can be merged: " +
        printable(name),
    );
    local = await h.readFile();
  } finally {
    await h.close();
  }
  const before: Held = { sha: hash(local), size: local.length };
  const sap = await ui.progress(
    {
      title: "Reading " + name + (pv.sim ? " from simulation" : " from SAP"),
      phase: "Reading a file",
    },
    () => sapSide(c, pv, name),
  );
  ensure(sap, "No longer on SAP: " + printable(name));
  ensure(
    keeps(name, local) && keeps(name, sap),
    "Only text files of up to " +
      MAX_FILE / 1024 / 1024 +
      " MiB can be merged: " +
      printable(name),
  );
  const [b, l, s] = [base, local, sap].map(text);
  const m = merge3(b, l, s);
  // The draft reads like the local file: its line ends and byte order mark.
  const crlf = /\r\n/.test(l) && !/(^|[^\r])\n/.test(l);
  const eol = (x: string) => (crlf ? lf(x).replace(/\n/g, "\r\n") : lf(x));
  const id = randomUUID();
  const draft = join(c.storage, DRAFTS, id, basename(name));
  await fs.mkdir(dirname(draft), { recursive: true, mode: 0o700 });
  await fs.writeFile(
    draft,
    (local.toString("utf8").startsWith("\uFEFF") ? "\uFEFF" : "") +
      (m ? eol(m.text) : l),
    { flag: "wx", mode: 0o600 },
  );
  const now: Merge = {
    id,
    pv,
    name,
    base,
    sap,
    held: before,
    draft,
    rules: Math.max(count(l, RULE), count(s, RULE)),
  };
  c.merges.set(id, now);
  const ref = { conn: pv.conn, bsp: pv.bsp, ts: pv.ts, name };
  const title = appName(pv.root) + " · " + pv.bsp + ": " + name;
  await ui.diff(ref, eol(b), { path: file }, title + " (Base ↔ Local)", {
    left: BASE,
  });
  await ui.diff(ref, eol(b), eol(s), title + " (Base ↔ SAP)", {
    left: BASE,
    right: SAP,
  });
  await ui.open(draft);
  ui.log(
    "Merge started • " +
      name +
      (m ? " • " + plural(m.conflicts, "conflict") : " • by hand"),
  );
  ui.notify(
    "info",
    !m
      ? "Too large for an automatic merge; edit the draft of " +
          printable(name) +
          " by hand. It holds your version."
      : m.conflicts
        ? plural(m.conflicts, "conflict") +
          " to resolve in the draft of " +
          printable(name) +
          "."
        : "Both changes are in the draft of " +
          printable(name) +
          ". Review it, then accept.",
    { label: "Accept Merge Result", command: "fdm.acceptMerge", arg: row(now) },
    { label: "Discard", command: "fdm.discardMerge", arg: row(now) },
  );
}
const gone = (c: Ctx) =>
  c.ui.notify("warn", "This merge is no longer open. Merge again.");

/** Writes the draft into the project; every refusal keeps it. */
export async function acceptMerge(c: Ctx, arg?: unknown) {
  const { ui } = c;
  const m = await find(c, arg);
  if (!m) return gone(c);
  const { pv, name } = m;
  const at = "webapp/" + printable(name);
  const again = (why: string) =>
    ui.notify("warn", why + " Your draft is kept: merge again.", {
      label: "Merge Again",
      command: "fdm.merge",
      arg: { label: "", root: pv.root, file: name, again: m.id },
    });
  ensure(!ui.document(m.draft)?.dirty, "Save the merge draft first.");
  const draft = await fs.readFile(m.draft).catch(() => undefined);
  if (!draft) {
    await drop(c, m);
    return gone(c);
  }
  const lines = lf(draft.toString("utf8")).split("\n");
  ensure(
    !lines.some((x) => x !== RULE && isMarker(x)) &&
      lines.filter((x) => x === RULE).length <= m.rules,
    "Resolve the conflict markers in the draft first.",
  );
  const mine = at + " changed here since the merge started.";
  const file = localPath(pv.root, name);
  if (ui.document(file)?.dirty) return again(mine);
  // The comparison reference both changes were merged from.
  const known = c.state.get<Base>(pv.base);
  if (known?.index[name] !== digest(m.base))
    return again("The comparison reference of " + at + " changed.");
  if (!pv.sim) {
    const p = c.profiles().find((x) => x.id === pv.conn);
    ensure(
      p?.url === pv.scope.system && p.client === pv.scope.client,
      "The connection of this merge changed. Preview and merge again.",
    );
  }
  const sap = await ui.progress(
    {
      title: "Checking " + name + (pv.sim ? " in simulation" : " on SAP"),
      phase: "Checking a file",
    },
    () => sapSide(c, pv, name),
  );
  const theirs = digest(m.sap);
  if (!sap || digest(sap) !== theirs)
    return again("SAP changed since the merge started.");
  try {
    await replace(
      pv.root,
      name,
      draft,
      { exists: true, held: m.held },
      undefined,
      (f) => (ui.document(f)?.dirty ? "unsaved" : undefined),
    );
  } catch (e) {
    if (e instanceof LocalChanged) return again(mine);
    throw e;
  }
  const files = new Map([...pv.files, [name, sap] as const]);
  // The preview on screen, when it still describes these two sides.
  const now = c.preview;
  if (now?.base === pv.base && now.index[name] === theirs) {
    now.files.set(name, draft);
    await resolved(c, now, [name], "Merged " + printable(name));
  } else {
    await c.state.update(pv.base, {
      ...settledWith(known, [name]),
      index: { ...known.index, [name]: theirs },
    } satisfies Base);
    invalidate(c, "a merge was accepted", (p) => p.base === pv.base);
  }
  await remember(
    c,
    { scope: pv.scope, pkg: pv.head.pkg, source: pv.source, files },
    { [name]: theirs },
  );
  // Earlier drafts of the same file are over too.
  for (const x of [...c.merges.values()])
    if (x.name === name && x.pv.base === pv.base) await drop(c, x);
  ui.log("Merged • " + name);
  ui.notify(
    "info",
    "Merged into " +
      at +
      ". It is listed as a local change; preview and deploy when ready.",
    {
      label: "Preview Again",
      command: "fdm.preview",
      arg: { label: "", root: pv.root },
    },
  );
}
export async function discardMerge(c: Ctx, arg?: unknown) {
  const m = await find(c, arg);
  if (!m) return gone(c);
  await drop(c, m);
  c.ui.notify(
    "info",
    "Merge draft of " + printable(m.name) + " deleted. Nothing else changed.",
  );
}
/** What is stored, where and for how long, with a way to delete it all. */
export async function commonVersions(c: Ctx) {
  const { ui } = c;
  const { files, bytes } = await c.content.usage();
  const how = c.keep();
  const state =
    how === "on"
      ? "On: text files are kept after each verified deployment, pull and import."
      : how === "remote"
        ? "Off: nothing is stored in a remote window."
        : 'Off. Turn it on with the setting "FioriOps: Keep Common Versions".';
  const DELETE = "Delete All Stored Versions";
  const choice = await ui.modal(
    "Stored common versions",
    state +
      "\n\nFolder: " +
      c.content.dir +
      "\nUsed: " +
      plural(files, "file") +
      ", " +
      Math.ceil(bytes / 1024) +
      " KB of " +
      QUOTA / 1024 / 1024 +
      " MiB\nKept for " +
      DAYS +
      " days, encrypted with a key in the editor's secret storage.",
    ...(files ? [DELETE] : []),
  );
  if (choice !== DELETE) return;
  await confirm(
    ui,
    "Delete all stored common versions?",
    "Merge with SAP is offered again after the next verified deployment. Your project and SAP are not changed.",
  );
  await c.content.clear();
  if (c.preview) c.preview.mergeable = new Set();
  ui.notify("info", "All stored common versions were deleted.");
}
/** Drafts a closed window left behind. */
export async function dropOldDrafts(storage: string, now = Date.now()) {
  const dir = join(storage, DRAFTS);
  for (const d of await fs.readdir(dir).catch(() => [] as string[])) {
    const at = await fs.lstat(join(dir, d)).catch(() => undefined);
    if (at && at.mtimeMs < now - DRAFT_DAYS * 864e5)
      await fs.rm(join(dir, d), { recursive: true, force: true });
  }
}
