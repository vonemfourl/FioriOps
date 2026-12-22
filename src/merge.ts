// A line merge of two changed versions with the one they came from. Pure.

/** Lines of one side beyond which no automatic merge is tried. */
export const MAX_LINES = 4000;
/** Base lines [start, end) replaced by `lines`. */
type Hunk = { start: number; end: number; lines: string[] };

/** The changes from `a` to `b`: a longest common subsequence of lines. */
function hunks(a: string[], b: string[]): Hunk[] {
  let from = 0,
    aEnd = a.length,
    bEnd = b.length;
  while (from < aEnd && from < bEnd && a[from] === b[from]) from++;
  while (aEnd > from && bEnd > from && a[aEnd - 1] === b[bEnd - 1]) {
    aEnd--;
    bEnd--;
  }
  const n = aEnd - from,
    m = bEnd - from,
    w = m + 1;
  // len[i * w + j]: common lines of a[from + i..] and b[from + j..].
  const len = new Uint16Array((n + 1) * w);
  for (let i = n - 1; i >= 0; i--)
    for (let j = m - 1; j >= 0; j--)
      len[i * w + j] =
        a[from + i] === b[from + j]
          ? len[(i + 1) * w + j + 1] + 1
          : Math.max(len[(i + 1) * w + j], len[i * w + j + 1]);
  const out: Hunk[] = [];
  let i = 0,
    j = 0,
    open: Hunk | undefined;
  while (i < n || j < m) {
    if (i < n && j < m && a[from + i] === b[from + j]) {
      open = undefined;
      i++;
      j++;
      continue;
    }
    if (!open) out.push((open = { start: from + i, end: from + i, lines: [] }));
    if (j >= m || (i < n && len[(i + 1) * w + j] >= len[i * w + j + 1])) {
      i++;
      open.end = from + i;
    } else open.lines.push(b[from + j++]);
  }
  return out;
}
/** Base lines [start, end) with these changes applied. */
function applied(base: string[], start: number, end: number, list: Hunk[]) {
  const out: string[] = [];
  let at = start;
  for (const h of list) {
    out.push(...base.slice(at, h.start), ...h.lines);
    at = h.end;
  }
  return [...out, ...base.slice(at, end)];
}
export const lf = (s: string) => s.replace(/\r\n/g, "\n");
/**
 * Both changes in one text with LF line ends; `conflicts` counts the places
 * where they meet, marked as Git does. Undefined: a side has too many lines.
 */
export function merge3(base: string, local: string, sap: string) {
  const [b, l, s] = [base, local, sap].map((x) => lf(x).split("\n"));
  if ([b, l, s].some((x) => x.length > MAX_LINES)) return undefined;
  const mine = hunks(b, l),
    theirs = hunks(b, s);
  const out: string[] = [];
  let at = 0,
    conflicts = 0;
  while (mine.length || theirs.length) {
    const start = Math.min(
      mine[0]?.start ?? Infinity,
      theirs[0]?.start ?? Infinity,
    );
    let end = start;
    const group: [Hunk[], Hunk[]] = [[], []];
    // Changes that overlap or touch belong together.
    for (let more = true; more;) {
      more = false;
      [mine, theirs].forEach((list, k) => {
        while (list.length && list[0].start <= end) {
          const h = list.shift()!;
          group[k].push(h);
          end = Math.max(end, h.end);
          more = true;
        }
      });
    }
    out.push(...b.slice(at, start));
    const [x, y] = group.map((g) => applied(b, start, end, g));
    // By count too: no line and one empty line are the same text joined.
    const same = x.length === y.length && x.every((l, i) => l === y[i]);
    if (!group[1].length || same) out.push(...x);
    else if (!group[0].length) out.push(...y);
    else {
      conflicts++;
      out.push(
        "<<<<<<< Local",
        ...x,
        "||||||| Base",
        ...b.slice(start, end),
        "=======",
        ...y,
        ">>>>>>> SAP",
      );
    }
    at = end;
  }
  out.push(...b.slice(at));
  return { text: out.join("\n"), conflicts };
}
/** Lines a merge writes around a conflict. */
export const isMarker = (line: string) =>
  /^(<<<<<<< |\|\|\|\|\|\|\| |>>>>>>> |=======$)/.test(line);
