// Read-only client for the ADT UI5 filestore collection
// (/sap/bc/adt/filestore/ui5-bsp/objects). Request shapes follow SAP's own
// open-source FileStoreService (@sap-ux/axios-extension 2.2.0): a folder is
// listed with GET <encodeURIComponent(APP + path)>/content returning an Atom
// feed whose entries carry title "APP/path" and category term file|folder;
// a file GET on the same URL returns raw bytes. Target-system behaviour must
// still be confirmed by the diagnostic report.
import { Cancelled, check, Shown, ensure, digest, isText, safe } from "./build";
import type { IsCancelled } from "./build";
import type { Reply } from "./session";
import { tokens } from "./xml";
import { FORMAT, UNSAFE_NAME, plain, WriteRefused } from "./names";

export const FILESTORE = "/sap/bc/adt/filestore/ui5-bsp/objects/";
export const FILESTORE_TERM = "filestore-ui5-bsp";
export const MAX_NODES = 5000;
export const MAX_TOTAL_BYTES = 512 * 1024 * 1024;

export interface ByteReader {
  read(
    path: string,
    accept?: string,
    timeout?: number,
    html?: boolean,
  ): Promise<Reply>;
}
export type Node = { path: string; type: "file" | "folder" };
export type Inventory = {
  exists: boolean;
  /** Files and folders inside `dir`, named without it. */
  index: Record<string, string>;
  /** Bytes of each file as SAP returned it. */
  sizes: Record<string, number>;
  folders: string[];
  /** The folder that holds the application: see appFolder(). */
  dir: string;
  /** Files of the BSP outside `dir`: never read, compared or written. */
  outside: string[];
  /** Files and folders of the BSP outside `dir`, `dir` itself included. */
  beyond: number;
};
/**
 * Folders that hold a whole application inside a BSP: webapp/ when a project
 * went up whole, WebContent/ when an Eclipse project did.
 */
export const APP_DIRS = ["webapp/", "WebContent/"];
/** The places in a BSP that hold a manifest.json: "" (the root) and APP_DIRS. */
export function copies(files: readonly string[]) {
  return ["", ...APP_DIRS].filter((d) => files.includes(d + "manifest.json"));
}
/**
 * Where the application is in a BSP: the one folder of APP_DIRS with a
 * manifest.json when the root has none, else "", the BSP's root, where the
 * UI5 deployers put it.
 */
export function appFolder(files: readonly string[]) {
  const c = copies(files);
  return c.length === 1 ? c[0] : "";
}
/**
 * More than one copy (say, an earlier deployment wrote beside WebContent/).
 * Which one is the application is the owner's call, and FioriOps never
 * deletes on SAP, so a deployment is refused before it reads or writes a
 * file. An import still takes the root and lists the rest as not imported.
 */
export function twoCopies(bsp: string, files: readonly string[]) {
  const c = copies(files);
  ensure(
    c.length < 2,
    "BSP application " +
      bsp +
      " holds the application more than once, with a manifest.json in " +
      c.map((d) => (d ? d : "its root")).join(" and ") +
      ". FioriOps cannot tell which copy is the application, so nothing was compared or written. Delete the copies you do not want on SAP (for example in SE80), then try again. FioriOps never deletes files on SAP.",
  );
}

export const PACKAGE_RE =
  /^(\$[A-Z0-9_]{1,29}|(\/[A-Z0-9_]{1,10}\/)?[A-Z0-9_]{1,30})$/;
export function bspName(name: string) {
  check(
    /^(\/[A-Z0-9_]{1,10}\/)?[A-Z0-9_]{1,15}$/.test(name),
    "Invalid BSP name",
  );
  return name;
}
/** Description of a new BSP application: SAP keeps at most 60 characters. */
export function bspDescription(text: string) {
  ensure(text.trim() && text.length <= 60, "Invalid description");
  return text;
}
/** URL of a BSP-relative path ("" is the application root). */
export function contentUrl(bsp: string, rel = "") {
  if (rel) safe(rel);
  return (
    FILESTORE + encodeURIComponent(bsp + (rel ? "/" + rel : "")) + "/content"
  );
}
/**
 * Parse one complete Atom listing. Rejects unclosed or paged feeds, titles
 * outside the application, unsafe paths and names with control or format
 * characters (direction marks, zero-width and other invisible characters).
 */
export function parseListing(xml: string, bsp: string): Node[] {
  const nodes: Node[] = [];
  const prefix = bsp + "/";
  let feed = 0,
    closed = false,
    entry: { title?: string; term?: string } | undefined,
    inTitle = false;
  for (const t of tokens(xml)) {
    if (t.kind === "open") {
      if (t.name === "feed") feed++;
      else if (t.name === "entry") entry = {};
      else if (t.name === "title" && entry && !t.empty) {
        inTitle = true;
        entry.title = "";
      } else if (t.name === "category" && entry) entry.term = t.attrs.term;
      else if (t.name === "link" && /^(next|last)$/.test(t.attrs.rel ?? ""))
        throw Error("Paged listing not supported");
    } else if (t.kind === "text") {
      if (inTitle && entry) entry.title += t.text;
    } else if (t.name === "title") inTitle = false;
    else if (t.name === "feed") closed = true;
    else if (t.name === "entry" && entry) {
      const full = entry.title?.trim() ?? "";
      check(
        (entry.term === "file" || entry.term === "folder") &&
          full.startsWith(prefix),
        "Unexpected document",
      );
      const path = full.slice(prefix.length);
      safe(path);
      // Such a name would be shown other than it is, in every list.
      ensure(!FORMAT.test(path) && !/[\x7f-\x9f]/.test(path), UNSAFE_NAME);
      nodes.push({ path, type: entry.term });
      check(nodes.length <= MAX_NODES, "Too many objects");
      entry = undefined;
    }
  }
  check(feed === 1 && closed && !entry, "Unexpected document");
  return nodes;
}
/** Read requests (listings and file reads) in progress at once, as tested. */
export const PARALLEL_READ_LIMIT = 6;
// Release gate: live reads go one at a time.
// Set this to PARALLEL_READ_LIMIT once the live run of docs/PUBLISHING.md
// ("Parallel reads") is recorded in docs/TEST-RESULTS.md; it is deliberately not
// a setting.
// Audit note SA-15: every request carries the user name and password. After
// the first 401 nothing new starts here, and the session sends nothing more
// in that operation, but reads already in progress can still be refused: up
// to PARALLEL_READ_LIMIT failed sign-ins at once, each counting towards SAP's
// lock threshold (login/fails_to_user_lock). Compare the two in the live run.
export const READ_LIMIT: number = 1;
/**
 * Bounded parallel map with results in input order. A cancel is honoured
 * before each start. After the first failure or cancel nothing new starts;
 * what is in progress is awaited, then that first error rejects.
 */
export async function mapLimit<T, R>(
  items: readonly T[],
  limit: number,
  fn: (item: T) => Promise<R>,
  isCancelled: IsCancelled = () => false,
): Promise<R[]> {
  check(Number.isInteger(limit) && limit >= 1, "Invalid read limit");
  const out: R[] = new Array(items.length);
  let next = 0,
    failed: { e: unknown } | undefined;
  const worker = async () => {
    while (!failed && next < items.length)
      try {
        if (isCancelled()) throw new Cancelled();
        const i = next++;
        out[i] = await fn(items[i]);
      } catch (e) {
        failed ??= { e };
      }
  };
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, worker),
  );
  if (failed) throw failed.e;
  return out;
}
/**
 * Recursive listing. Returns undefined only when the root answers 404 and the
 * caller has confirmed the filestore service is advertised; otherwise a 404
 * cannot be told apart from an inactive service and is an error.
 * The root is read alone, so a new session has its cookies and token before
 * anything runs in parallel; below it, the folders of one level are read at
 * most `limit` at a time. A cancel is honoured before each read.
 */
export async function list(
  s: ByteReader,
  bsp: string,
  advertised: boolean,
  isCancelled: IsCancelled = () => false,
  limit = READ_LIMIT,
) {
  bspName(bsp);
  const files = new Set<string>(),
    folders = new Set<string>();
  let level = [""],
    seen = 0;
  while (level.length) {
    // Parsed and counted as they arrive, so an oversized tree stops early.
    const listings = await mapLimit(
      level,
      limit,
      async (rel) => {
        const r = await s.read(contentUrl(bsp, rel), "application/atom+xml");
        if (r.status === 404) return undefined;
        const nodes = parseListing(r.body.toString("utf8"), bsp);
        seen += nodes.length;
        check(seen <= MAX_NODES, "Too many objects");
        return nodes;
      },
      isCancelled,
    );
    const below: string[] = [];
    for (const [i, nodes] of listings.entries()) {
      const rel = level[i];
      if (!nodes) {
        check(rel || advertised, "Filestore service not advertised");
        if (!rel) return undefined;
        throw Error("Listing changed during inventory");
      }
      for (const n of nodes) {
        check(
          (!rel || n.path.startsWith(rel + "/")) &&
            !files.has(n.path) &&
            !folders.has(n.path),
          "Unexpected document",
        );
        if (n.type === "folder") {
          folders.add(n.path);
          below.push(n.path);
        } else files.add(n.path);
        check(files.size + folders.size <= MAX_NODES, "Too many objects");
      }
    }
    level = below;
  }
  return { files: [...files].sort(), folders: [...folders].sort() };
}
/** Only for such a file is an HTML answer the file and not a sign-in page. */
export const isHtml = (rel: string) => /\.html?$/i.test(rel);
/** Raw bytes of one remote file. A login or error page is rejected. */
export async function readFile(s: ByteReader, bsp: string, rel: string) {
  const r = await s.read(
    contentUrl(bsp, rel),
    "application/octet-stream",
    undefined,
    isHtml(rel),
  );
  check(r.status === 200, "Remote file missing");
  check(
    !/^text\/html/i.test(r.headers["content-type"] ?? "") || isHtml(rel),
    "Unexpected document",
  );
  return r;
}
/**
 * Authoritative path → SHA-256 snapshot. Any failure rejects: an incomplete
 * inventory must never be used to plan writes. Files are read at most `limit`
 * at a time; the result does not depend on the order the answers arrive in.
 * A cancel is honoured before each read and rejects with Cancelled, so no
 * partial snapshot is returned.
 */
export async function inventory(
  s: ByteReader,
  bsp: string,
  advertised: boolean,
  isCancelled: IsCancelled = () => false,
  limit = READ_LIMIT,
): Promise<Inventory> {
  const listing = await list(s, bsp, advertised, isCancelled, limit);
  if (!listing)
    return {
      exists: false,
      index: {},
      sizes: {},
      folders: [],
      dir: "",
      outside: [],
      beyond: 0,
    };
  twoCopies(bsp, listing.files);
  const dir = appFolder(listing.files);
  const files = listing.files.filter((f) => f.startsWith(dir));
  let total = 0;
  const read = await mapLimit(
    files,
    limit,
    async (f) => {
      const body = (await readFile(s, bsp, f)).body;
      total += body.length;
      check(total <= MAX_TOTAL_BYTES, "Response too large");
      return { digest: digest(body), size: body.length };
    },
    isCancelled,
  );
  const index: Record<string, string> = Object.create(null),
    sizes: Record<string, number> = Object.create(null);
  files.forEach((f, i) => {
    index[f.slice(dir.length)] = read[i].digest;
    sizes[f.slice(dir.length)] = read[i].size;
  });
  const folders = listing.folders.filter((f) => f.startsWith(dir)),
    outside = listing.files.filter((f) => !f.startsWith(dir));
  return {
    exists: true,
    index,
    sizes,
    folders: folders.map((f) => f.slice(dir.length)),
    dir,
    outside,
    beyond: outside.length + listing.folders.length - folders.length,
  };
}

// ---- Writes (create/update only; there is deliberately no delete) --------
// Request shapes follow ui5-nwabap-deployer-core 1.0.23 FileStore.js (C in
// SAP-API-FEASIBILITY). Every call is a single POST or PUT guarded by
// SapSession.write.
export interface ByteWriter extends ByteReader {
  write(
    method: "POST" | "PUT",
    path: string,
    body: Buffer,
    ifMatch?: string,
  ): Promise<Reply>;
}
export type Placement = { pkg: string; request?: string };
// Text files are uploaded as text (isBinary=false), as the standard deployers
// do: SE80 then lists them as page fragments and SAP stores them with CRLF
// line endings. Binary files go up byte for
// byte (isBinary=true). Comparisons use digest(), which ignores LF/CRLF.
const mode = (rel: string, bytes: Buffer) =>
  isText(rel, bytes) ? "false" : "true";
/**
 * What is sent in text mode. SAP refuses text whose lines end in both LF and
 * CRLF, and stores CRLF anyway: such a file goes up with CRLF throughout,
 * which digest() treats as the same content. Any other file is sent as it is.
 */
function body(isBinary: string, bytes: Buffer) {
  if (isBinary !== "false") return bytes;
  const s = bytes.toString("utf8");
  // Bytes that are not UTF-8 would not survive the conversion.
  return s.includes("\r\n") &&
    /(^|[^\r])\n/.test(s) &&
    Buffer.from(s).equals(bytes)
    ? Buffer.from(s.replace(/\r?\n/g, "\r\n"))
    : bytes;
}
/**
 * Storage of an existing file, which SAP fixes at creation and refuses to
 * change on update (HTTP 500 "Use '_' as a separator", EU 275). A
 * text file (page fragment) carries a 14-digit timestamp ETag, a binary file
 * (MIME object) a 32-character hex ETag.
 */
export function storedAsBinary(etag: string): boolean | undefined {
  const e = etag.replace(/^W\//, "").replace(/"/g, "");
  if (/^\d{14}$/.test(e)) return false;
  if (/^[0-9A-F]{32}$/i.test(e)) return true;
  return undefined;
}
function query(params: Record<string, string | undefined>) {
  return Object.entries(params)
    .filter(([, v]) => v !== undefined)
    .map(([k, v]) => k + "=" + encodeURIComponent(v!))
    .join("&");
}
/**
 * Status and message of an ADT exception body for the log and the error
 * notification: one plain line (no line breaks, control or format
 * characters, no link syntax) of at most 220 characters. Never the raw body
 * and never the request payload.
 */
export function adtMessage(r: Reply) {
  let text = "",
    on = false;
  try {
    for (const t of tokens(r.body.toString("utf8"))) {
      if (t.kind === "open" && t.name === "message") on = true;
      else if (t.kind === "close" && t.name === "message") break;
      else if (t.kind === "text" && on) text += t.text;
    }
  } catch {
    text = "";
  }
  return ("HTTP " + r.status + " " + plain(text, 200)).trim();
}
function ok(r: Reply) {
  if (r.status === 403 && !/^required$/i.test(r.headers["x-csrf-token"] ?? ""))
    throw new WriteRefused(adtMessage(r));
  if (r.status < 200 || r.status > 299) throw new Shown(adtMessage(r));
  return r;
}
function split(rel: string) {
  safe(rel);
  const i = rel.lastIndexOf("/");
  return { parent: i < 0 ? "" : rel.slice(0, i), name: rel.slice(i + 1) };
}
export async function createApp(
  w: ByteWriter,
  bsp: string,
  description: string,
  at: Placement,
) {
  bspName(bsp);
  bspDescription(description);
  return ok(
    await w.write(
      "POST",
      FILESTORE +
        "%20/content?" +
        query({
          type: "folder",
          isBinary: "false",
          name: bsp,
          description,
          devclass: at.pkg,
          corrNr: at.request,
        }),
      Buffer.alloc(0),
    ),
  );
}
export async function createFolder(
  w: ByteWriter,
  bsp: string,
  rel: string,
  at: Placement,
) {
  const { parent, name } = split(rel);
  return ok(
    await w.write(
      "POST",
      contentUrl(bsp, parent) +
        "?" +
        query({
          type: "folder",
          isBinary: "false",
          name,
          devclass: at.pkg,
          corrNr: at.request,
        }),
      Buffer.alloc(0),
    ),
  );
}
export async function createFile(
  w: ByteWriter,
  bsp: string,
  rel: string,
  bytes: Buffer,
  at: Placement,
) {
  ensure(bytes.length > 0, "Empty files are not supported");
  const { parent, name } = split(rel);
  const isBinary = mode(rel, bytes);
  return ok(
    await w.write(
      "POST",
      contentUrl(bsp, parent) +
        "?" +
        query({
          type: "file",
          isBinary,
          name,
          devclass: at.pkg,
          charset: "UTF-8",
          corrNr: at.request,
        }),
      body(isBinary, bytes),
    ),
  );
}
export async function updateFile(
  w: ByteWriter,
  bsp: string,
  rel: string,
  bytes: Buffer,
  at: Placement,
  etag: string,
) {
  ensure(bytes.length > 0, "Empty files are not supported");
  // SAP requires If-Match on PUT; the ETag of the digest-checked read makes
  // the update conditional, so a concurrent change fails instead of being
  // overwritten. "*" is never sent.
  ensure(etag && etag !== "*", "Missing ETag for conditional update");
  const stored = storedAsBinary(etag);
  const isBinary = stored === undefined ? mode(rel, bytes) : String(stored);
  return ok(
    await w.write(
      "PUT",
      contentUrl(bsp, rel) +
        "?" +
        query({
          isBinary,
          charset: "UTF-8",
          corrNr: at.request,
        }),
      body(isBinary, bytes),
      etag,
    ),
  );
}

export const CATALOGUE_TIMEOUT = 120000;
export type AppEntry = { name: string; description: string };
const MAX_APPS = 20000;
/** Parse the filestore root feed: one folder entry per BSP application. */
export function parseApps(xml: string): AppEntry[] {
  const apps: AppEntry[] = [];
  let feed = 0,
    closed = false,
    field: "title" | "summary" | undefined,
    entry: { title: string; summary: string; term?: string } | undefined;
  for (const t of tokens(xml)) {
    if (t.kind === "open") {
      if (t.name === "feed") feed++;
      else if (t.name === "entry") entry = { title: "", summary: "" };
      else if (entry && (t.name === "title" || t.name === "summary"))
        field = t.empty ? undefined : t.name;
      else if (entry && t.name === "category") entry.term = t.attrs.term;
      else if (t.name === "link" && /^(next|last)$/.test(t.attrs.rel ?? ""))
        throw Error("Paged listing not supported");
    } else if (t.kind === "text") {
      if (entry && field) entry[field] += t.text;
    } else if (t.name === "title" || t.name === "summary") field = undefined;
    else if (t.name === "feed") closed = true;
    else if (t.name === "entry" && entry) {
      const name = entry.title.trim();
      if (
        entry.term === "folder" &&
        /^(\/[A-Z0-9_]{1,10}\/)?[A-Z0-9_]{1,15}$/.test(name)
      )
        apps.push({ name, description: plain(entry.summary) });
      check(apps.length <= MAX_APPS, "Too many objects");
      entry = undefined;
    }
  }
  check(feed === 1 && closed && !entry, "Unexpected document");
  return apps.sort((a, b) => a.name.localeCompare(b.name));
}
/** All BSP applications visible to the user (GET on the filestore root). */
export async function listApps(s: ByteReader) {
  // The root answers only without the trailing slash.
  // One large feed (more than a megabyte on a large system), so it
  // gets a longer limit than ordinary requests.
  const r = await s.read(
    FILESTORE.slice(0, -1),
    "application/atom+xml",
    CATALOGUE_TIMEOUT,
  );
  check(r.status === 200, "Filestore service not advertised");
  return parseApps(r.body.toString("utf8"));
}

/**
 * Package of an existing BSP from the ADT repository quick search (GET).
 * Undefined when no BSP of that exact name exists.
 * Anything that is not a package name rejects.
 */
export async function bspPackage(s: ByteReader, bsp: string) {
  bspName(bsp);
  const r = await s.read(
    "/sap/bc/adt/repository/informationsystem/search?operation=quickSearch&query=" +
      encodeURIComponent(bsp) +
      "&objectType=WAPA&maxResults=50",
    "application/xml",
  );
  ensure(r.status === 200, "Cannot verify the BSP package");
  let found: string | undefined;
  for (const t of tokens(r.body.toString("utf8")))
    if (
      t.kind === "open" &&
      t.name === "objectReference" &&
      t.attrs.name === bsp &&
      /^WAPA/.test(t.attrs.type ?? "")
    ) {
      // The name goes into messages, state and requests: only a real one.
      ensure(
        PACKAGE_RE.test(t.attrs.packageName ?? ""),
        "Cannot verify the BSP package",
      );
      found = t.attrs.packageName;
    }
  return found;
}
