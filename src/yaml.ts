// A bounded read of small text files, and a reader for a subset of YAML, for
// ui5-deploy.yaml and ui5.yaml. It imports nothing of the engine: build.ts
// needs it before config.ts is loaded.
//
// The reader knows a subset of YAML: block mappings and sequences, plain and
// quoted scalars on one line, comments, and flow sequences of scalars on one
// line ([a, b]). Anchors, aliases, tags, block scalars, flow mappings, nested
// flow sequences, scalars over several lines, "? " keys, merge keys,
// duplicate keys, document markers, directives and tabs are outside it. A
// file with one of these is not read at all: nothing is guessed. The
// js-yaml of the project's UI5 CLI is not used here, so that reading the
// file runs nothing from the project.
import * as fs from "node:fs/promises";
import { constants } from "node:fs";

export const MAX_YAML_BYTES = 64 * 1024;
const MAX_DEPTH = 40;
const MAX_VALUE = 255;
type Scalar = { text: string; quoted: boolean };
export type Node = Scalar | Node[] | Map<string, Node> | null;
type Row = { indent: number; text: string; no: number };
/** Thrown for anything outside the subset; holds the line number only. */
export class Unread {
  constructor(public line: number) {}
}
const fail = (line: number): never => {
  throw new Unread(line);
};

/** The lines that hold something, without their indentation. */
function scan(text: string) {
  const rows: Row[] = [];
  let opened = false;
  const all = text.replace(/^﻿/, "").split("\n");
  for (let n = 0; n < all.length; n++) {
    const line = all[n].endsWith("\r") ? all[n].slice(0, -1) : all[n];
    // Also a tab, a lone carriage return and a second byte order mark.
    if (/[\x00-\x1f\x7f﻿]/.test(line)) fail(n + 1);
    let indent = 0;
    while (line[indent] === " ") indent++;
    const rest = line.slice(indent).trimEnd();
    if (!rest || rest[0] === "#") continue;
    // One document: a "---" may open it, alone or before a comment.
    if (!rows.length && !indent && /^---( +#.*)?$/.test(rest) && !opened) {
      opened = true;
      continue;
    }
    if (!indent && /^(---|\.\.\.)( |$)/.test(rest)) fail(n + 1);
    rows.push({ indent, text: rest, no: n + 1 });
  }
  return rows;
}
const dash = (t: string) => t === "-" || t.startsWith("- ");
/** After a value, only blanks or a comment may follow. */
function tail(t: string, at: number, no: number) {
  const rest = t.slice(at);
  if (rest.trim() && !/^ +#/.test(rest)) fail(no);
}
const ESCAPES: Record<string, string> = {
  '"': '"',
  "\\": "\\",
  "/": "/",
  n: "\n",
  t: "\t",
  r: "\r",
  "0": "\0",
};
/** A quoted scalar that starts at `at`; `end` is behind its closing quote. */
function quoted(t: string, at: number, no: number) {
  const q = t[at];
  let text = "";
  for (let i = at + 1; i < t.length; i++) {
    const c = t[i];
    if (c === q) {
      if (q === "'" && t[i + 1] === "'") {
        text += "'";
        i++;
        continue;
      }
      return { text, end: i + 1 };
    }
    if (q === '"' && c === "\\") {
      const e = t[++i];
      const hex = e === "x" ? 2 : e === "u" ? 4 : 0;
      if (hex) {
        const digits = t.slice(i + 1, i + 1 + hex);
        if (digits.length !== hex || /[^0-9a-fA-F]/.test(digits)) fail(no);
        text += String.fromCharCode(parseInt(digits, 16));
        i += hex;
      } else if (e !== undefined && Object.hasOwn(ESCAPES, e))
        text += ESCAPES[e];
      else fail(no);
    } else text += c;
  }
  // Not closed on its line: a scalar over several lines.
  return fail(no);
}
/** A plain scalar may not start like an anchor, alias, tag or collection. */
function plain(t: string, no: number) {
  if (
    !t ||
    "!&*|>%@`{}[],#\"'".includes(t[0]) ||
    ("?-:".includes(t[0]) && (t.length === 1 || t[1] === " "))
  )
    fail(no);
  return t;
}
/** `[a, b]` from `at` on: scalars only, closed on the same line. */
function flow(t: string, at: number, no: number) {
  const out: Node[] = [];
  let i = at + 1;
  for (;;) {
    while (t[i] === " ") i++;
    if (t[i] === "]") break;
    if (t[i] === '"' || t[i] === "'") {
      const s = quoted(t, i, no);
      out.push({ text: s.text, quoted: true });
      i = s.end;
    } else {
      let j = i;
      while (j < t.length && t[j] !== "," && t[j] !== "]") j++;
      const text = t.slice(i, j).trimEnd();
      if (/[[\]{}]|: | #|:$/.test(text)) fail(no);
      out.push({ text: plain(text, no), quoted: false });
      i = j;
    }
    while (t[i] === " ") i++;
    if (t[i] === ",") i++;
    else if (t[i] !== "]") fail(no);
  }
  tail(t, i + 1, no);
  return out;
}
/** A value that stands on the line of its key or dash; `t` is not empty. */
function inline(t: string, no: number): Node {
  if (t[0] === "[") return flow(t, 0, no);
  if (t[0] === '"' || t[0] === "'") {
    const s = quoted(t, 0, no);
    tail(t, s.end, no);
    return { text: s.text, quoted: true };
  }
  const c = t.indexOf(" #");
  const text = (c < 0 ? t : t.slice(0, c)).trimEnd();
  if (text.includes(": ") || text.endsWith(":")) fail(no);
  return { text: plain(text, no), quoted: false };
}
/**
 * One line without its indentation and dash: `key: value`, `key:` (`rest`
 * is empty or a comment then) or a value alone (no `key`).
 */
function entry(t: string, no: number): { key?: string; rest: string } {
  if (t[0] === '"' || t[0] === "'") {
    const s = quoted(t, 0, no);
    const after = t.slice(s.end);
    return after[0] === ":" && (after.length === 1 || after[1] === " ")
      ? { key: s.text, rest: after.slice(1).trimStart() }
      : { rest: t };
  }
  const c = t.indexOf(" #");
  const body = (c < 0 ? t : t.slice(0, c)).trimEnd();
  const colon = body.indexOf(": ");
  const k = colon < 0 && body.endsWith(":") ? body.length - 1 : colon;
  if (k < 0) return { rest: t };
  const key = plain(body.slice(0, k).trimEnd(), no);
  if (key === "<<") fail(no);
  return { key, rest: t.slice(k + 1).trimStart() };
}

/** The document as a tree, without the values of the `dropped` keys (in lower case). */
export function tree(text: string, dropped: readonly string[] = []): Node {
  const rows = scan(text);
  let i = 0,
    depth = 0;
  const block = (n: number): Node => {
    if (++depth > MAX_DEPTH) fail(rows[i].no);
    const node = dash(rows[i].text) ? seq(n) : map(n);
    depth--;
    return node;
  };
  // A line that is indented deeper than the value before it continues that
  // value: a scalar over several lines.
  const closed = (n: number) => {
    if (i < rows.length && rows[i].indent > n) fail(rows[i].no);
  };
  /** The value of a key or dash that has none on its own line. */
  const nested = (n: number, key: boolean): Node => {
    if (i >= rows.length) return null;
    if (rows[i].indent > n) return block(rows[i].indent);
    // A sequence may stand at the indentation of its key.
    return key && rows[i].indent === n && dash(rows[i].text) ? block(n) : null;
  };
  const seq = (n: number) => {
    const out: Node[] = [];
    while (i < rows.length && rows[i].indent === n && dash(rows[i].text)) {
      const { text, no } = rows[i];
      let off = 1;
      while (text[off] === " ") off++;
      const rest = text.slice(off);
      if (!rest || rest[0] === "#") {
        i++;
        out.push(nested(n, false));
      } else if (dash(rest)) fail(no);
      else if (entry(rest, no).key === undefined) {
        i++;
        closed(n);
        out.push(inline(rest, no));
      } else {
        // "- key: value" starts a mapping at the column of the key.
        rows[i] = { indent: n + off, text: rest, no };
        out.push(block(n + off));
      }
    }
    closed(n);
    return out;
  };
  const map = (n: number) => {
    const out = new Map<string, Node>(),
      seen = new Set<string>();
    while (i < rows.length && rows[i].indent === n) {
      const { text, no } = rows[i];
      if (dash(text)) fail(no);
      const e = entry(text, no);
      if (e.key === undefined || seen.has(e.key)) return fail(no);
      seen.add(e.key);
      i++;
      let value: Node;
      if (!e.rest || e.rest[0] === "#") value = nested(n, true);
      else {
        closed(n);
        value = inline(e.rest, no);
      }
      if (!dropped.includes(e.key.toLowerCase())) out.set(e.key, value);
    }
    closed(n);
    return out;
  };
  if (!rows.length) return null;
  const root = block(rows[0].indent);
  if (i < rows.length) fail(rows[i].no);
  return root;
}

export const at = (node: Node | undefined, key: string) =>
  node instanceof Map ? node.get(key) : undefined;
export const scalar = (node: Node | undefined) =>
  node && !Array.isArray(node) && !(node instanceof Map) ? node : undefined;
// Unquoted text that YAML 1.1 or 1.2 reads as something other than a string,
// or that their parsers read differently: such a value is not used.
const NOT_TEXT = [
  /^(true|false|yes|no|on|off|y|n)$/i,
  /^[-+]?(\.\d+|\d[\d_]*(\.[\d_]*)?)([eE][-+]?\d+)?$/,
  /^[-+]?0[xXoObB][\da-fA-F_]+$/,
  /^[-+]?\d+(:[0-5]?\d)+(\.\d*)?$/,
  /^[-+]?\.(inf|nan)$/i,
  /^\d{4}-\d\d?-\d\d?([Tt ]|$)/,
];
/** The text of a value; undefined when there is none. Throws for no text. */
export function text(node: Node | undefined) {
  if (node === undefined || node === null) return undefined;
  const s = scalar(node);
  if (!s || s.text.length > MAX_VALUE) throw Error();
  if (s.quoted) return s.text || undefined;
  if (/^(~|null)$/i.test(s.text)) return undefined;
  // A whole number written the one way every parser reads it: client: 100.
  if (/^(0|[1-9]\d*)$/.test(s.text)) return s.text;
  if (NOT_TEXT.some((re) => re.test(s.text))) throw Error();
  return s.text;
}

/**
 * A regular file of at most MAX_YAML_BYTES, read without following a link;
 * otherwise why not. Never throws.
 */
export async function readSmall(file: string) {
  let handle: fs.FileHandle | undefined;
  try {
    if (!(await fs.lstat(file)).isFile()) return "not a regular file";
    // O_NOFOLLOW: also when the file is replaced by a link after the check.
    handle = await fs.open(
      file,
      constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0),
    );
    if (!(await handle.stat()).isFile()) return "not a regular file";
    // The limit is applied to what is read, not to the size the file reports.
    const bytes = Buffer.alloc(MAX_YAML_BYTES + 1);
    let n = 0;
    for (;;) {
      const r = await handle.read(bytes, n, bytes.length - n);
      if (!r.bytesRead) break;
      n += r.bytesRead;
      if (n === bytes.length) return "larger than 64 KiB";
    }
    return bytes.subarray(0, n);
  } catch (e) {
    return (e as NodeJS.ErrnoException).code === "ENOENT"
      ? "missing"
      : "could not be read";
  } finally {
    await handle?.close().catch(() => undefined);
  }
}
