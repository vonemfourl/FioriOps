// Local vs. SAP comparison, without vscode: reading one remote file, the
// stale-preview and text/binary decisions, line-ending normalisation, the
// in-memory store behind the read-only documents and their URIs.
import { check, digest, hash, isText, preload, safe } from "./build";
import { ByteReader, contentUrl, isHtml } from "./filestore";
import { MAX_BYTES } from "./session";

/** Document schemes: the SAP side, and staged local content with no file. */
export const SAP = "fdm-sap",
  LOCAL = "fdm-local",
  /** The common version of a merge. */
  BASE = "fdm-base";
/** Connection segment of a Simulation document. */
export const SIMULATION = "simulation";
export const STALE = "SAP changed again since this preview. Run Preview again.";
export const GONE =
  "This comparison is no longer in memory. Open it again from Changes to Deploy.";

/** One side of one comparison: connection, BSP, preview time and file. */
export type Ref = { conn: string; bsp: string; ts: number; name: string };
/** URI parts; the file path stays last so the editor picks the language. */
export function uri(r: Ref) {
  safe(r.name);
  check(Number.isSafeInteger(r.ts) && r.ts >= 0, "Invalid comparison");
  return {
    path:
      "/" +
      encodeURIComponent(r.conn) +
      "/" +
      encodeURIComponent(r.bsp) +
      "/" +
      r.name,
    query: "ts=" + r.ts,
  };
}
export function parse(u: { path: string; query: string }): Ref {
  const [lead, conn, bsp, ...rest] = u.path.split("/"),
    ts = /^ts=(\d{1,15})$/.exec(u.query);
  check(lead === "" && conn && bsp && rest.length && ts, "Invalid comparison");
  const name = rest.join("/");
  safe(name);
  return {
    conn: decodeURIComponent(conn),
    bsp: decodeURIComponent(bsp),
    ts: Number(ts[1]),
    name,
  };
}

/** The parts of a preview that say which files its rows stand for. */
export type Previewed = {
  id: string;
  root: string;
  source: string;
  index: Record<string, string>;
  files: Map<string, Buffer>;
};
/**
 * The previewed file a row argument names, undefined for anything else: a
 * row of another application or an earlier preview, or a name that was
 * never listed. `onDisk`: the file exists under webapp/ and can be opened.
 */
export function rowFile(pv: Previewed | undefined, r: unknown) {
  const { root, file, preview } = (r ?? {}) as Record<string, unknown>;
  if (
    !pv ||
    preview !== pv.id ||
    root !== pv.root ||
    typeof file !== "string" ||
    !(pv.files.has(file) || Object.hasOwn(pv.index, file))
  )
    return undefined;
  return {
    name: file,
    onDisk: pv.source !== "dist" && file !== preload && pv.files.has(file),
  };
}

/**
 * Bytes of one remote file, undefined when SAP has no such file. Every
 * failure rejects, and so does a login or error page, so a failed read can
 * never look like an absent file.
 */
export async function remote(s: ByteReader, bsp: string, name: string) {
  const r = await s.read(
    contentUrl(bsp, name),
    "application/octet-stream",
    undefined,
    isHtml(name),
  );
  if (r.status === 404) return undefined;
  check(
    r.status === 200 &&
      (!/^text\/html/i.test(r.headers["content-type"] ?? "") || isHtml(name)),
    "Unexpected document",
  );
  return r.body;
}

const size = (b: Buffer) =>
  b.length +
  " bytes · SHA-256 " +
  hash(b)
    .replace(/(.{16})/g, "$1 ")
    .trim();
export type Comparison =
  | { kind: "stale" }
  | { kind: "binary"; summary: string }
  | { kind: "text"; sap: string; local: string };
/**
 * What to show for one file. `previewed` is the digest the preview recorded
 * for the remote file (undefined: not on SAP then); `remote` was read just
 * now. A side that does not exist is an empty document. The SAP text gets
 * the line endings of the local file (LF without one), so a file that
 * differs only in LF/CRLF compares as equal.
 */
export function compare(
  name: string,
  local: Buffer | undefined,
  remote: Buffer | undefined,
  previewed: string | undefined,
): Comparison {
  if ((remote && digest(remote)) !== previewed) return { kind: "stale" };
  if ([local, remote].some((b) => b && !isText(name, b)))
    return {
      kind: "binary",
      summary:
        "Local: " +
        (local ? size(local) : "no file") +
        "\nSAP: " +
        (remote ? size(remote) : "no file") +
        (local && remote
          ? "\n" + (local.equals(remote) ? "Identical." : "Different.")
          : ""),
    };
  // The editor hides a byte order mark in a file; do the same here.
  const text = (b?: Buffer) =>
    (b?.toString("utf8") ?? "").replace(/^\uFEFF/, "");
  const lf = text(remote).replace(/\r\n/g, "\n");
  return {
    kind: "text",
    sap: local?.includes("\r\n") ? lf.replace(/\n/g, "\r\n") : lf,
    local: text(local),
  };
}

/**
 * Document text held in memory only, least recently used first out once
 * `cap` bytes are exceeded. An empty side is stored as "", so a document
 * that is not here (evicted, cleared, never read) is told apart from it.
 */
export class Cache {
  private entries = new Map<
    string,
    { ref: Ref; text: string; bytes: number }
  >();
  private total = 0;
  constructor(private cap = MAX_BYTES) {}
  private key = (scheme: string, r: Ref) =>
    JSON.stringify([scheme, r.conn, r.bsp, r.ts, r.name]);
  get bytes() {
    return this.total;
  }
  set(scheme: string, ref: Ref, text: string) {
    const k = this.key(scheme, ref),
      bytes = Buffer.byteLength(text);
    check(bytes <= this.cap, "Response too large");
    this.drop(k);
    this.entries.set(k, { ref, text, bytes });
    this.total += bytes;
    for (const old of this.entries.keys()) {
      if (this.total <= this.cap) break;
      this.drop(old);
    }
  }
  get(scheme: string, ref: Ref) {
    const k = this.key(scheme, ref),
      e = this.entries.get(k);
    if (!e) return undefined;
    this.entries.delete(k);
    this.entries.set(k, e);
    return e.text;
  }
  /** Forget one connection's documents, or only those of one preview. */
  clear(conn?: string, ts?: number) {
    for (const [k, e] of this.entries)
      if (
        (conn === undefined || e.ref.conn === conn) &&
        (ts === undefined || e.ref.ts === ts)
      )
        this.drop(k);
  }
  private drop(k: string) {
    this.total -= this.entries.get(k)?.bytes ?? 0;
    this.entries.delete(k);
  }
}
