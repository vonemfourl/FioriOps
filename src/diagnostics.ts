// GET-only diagnostic report used to decide the deployment design on the
// target system. It records which ADT collections and Gateway entity sets
// exist and, for a named BSP, whether remote bytes equal local bytes. The
// report never contains credentials, cookies, tokens, the origin or file
// contents; server strings are truncated and scrubbed of the host.
import { hash, Files } from "./build";
import {
  contentUrl,
  list,
  readFile,
  bspName,
  storedAsBinary,
  ByteReader,
  FILESTORE_TERM,
} from "./filestore";
import { discovery, metadata, message } from "./session";
import { tokens } from "./xml";

export type Collection = {
  href: string;
  title: string;
  term: string;
  accept: string[];
  templates: string[];
};
export type Fidelity =
  "identical" | "line-endings" | "bom" | "different" | "remote-missing";
export const RELEVANT =
  /filestore|ui5-bsp|appindex|cts|transport|package|search|lock|discovery/i;
const MAX_STRING = 300,
  MAX_RELEVANT = 200;

export function parseDiscovery(xml: string): Collection[] {
  const out: Collection[] = [];
  let c: Collection | undefined,
    capture: "title" | "accept" | undefined,
    text = "";
  for (const t of tokens(xml)) {
    if (t.kind === "open") {
      if (t.name === "collection")
        c = {
          href: t.attrs.href ?? "",
          title: "",
          term: "",
          accept: [],
          templates: [],
        };
      else if (!c) continue;
      else if (t.name === "category") c.term ||= t.attrs.term ?? "";
      else if (t.name === "templateLink")
        c.templates.push((t.attrs.rel ?? "") + " " + (t.attrs.template ?? ""));
      else if ((t.name === "title" || t.name === "accept") && !t.empty) {
        capture = t.name;
        text = "";
      }
    } else if (t.kind === "text") {
      if (capture) text += t.text;
    } else if (c && capture && t.name === capture) {
      if (capture === "title") c.title ||= text.trim();
      else c.accept.push(text.trim());
      capture = undefined;
    } else if (c && t.name === "collection") {
      out.push(c);
      c = undefined;
    }
  }
  return out;
}
export function parseMetadata(xml: string) {
  const entitySets: string[] = [],
    functionImports: string[] = [];
  for (const t of tokens(xml))
    if (t.kind === "open" && t.attrs.Name)
      if (t.name === "EntitySet") entitySets.push(t.attrs.Name);
      else if (t.name === "FunctionImport") functionImports.push(t.attrs.Name);
  return {
    entitySets: entitySets.sort(),
    functionImports: functionImports.sort(),
  };
}
/**
 * Names, never values, of what the first entry of a listing carries, without
 * namespace prefixes: whether SAP gives a version there decides if a file
 * must be read to know that it changed.
 */
export function listingFields(xml: string): string[] {
  const names = new Set<string>();
  let depth = 0;
  for (const t of tokens(xml)) {
    if (t.kind === "open") {
      if (t.name === "entry" && !t.empty) depth++;
      if (depth || t.name === "entry")
        for (const n of [t.name, ...Object.keys(t.attrs)]) names.add(n);
      if (t.name === "entry" && t.empty && !depth) break;
    } else if (t.kind === "close" && t.name === "entry" && --depth === 0) break;
  }
  return [...names]
    .filter((n) => n.length <= 60)
    .sort()
    .slice(0, 50);
}
/** How SAP stores a file, from the form of its ETag. */
function storage(etag: string | undefined) {
  const binary = etag === undefined ? undefined : storedAsBinary(etag);
  return binary === undefined ? "unknown" : binary ? "binary" : "text";
}
const lf = (b: Buffer) =>
  Buffer.from(b.toString("latin1").replace(/\r\n/g, "\n"), "latin1");
const BOM = Buffer.from([0xef, 0xbb, 0xbf]);
const noBom = (b: Buffer) => (b.subarray(0, 3).equals(BOM) ? b.subarray(3) : b);
export function fidelity(local: Buffer, remote: Buffer | undefined): Fidelity {
  if (!remote) return "remote-missing";
  if (local.equals(remote)) return "identical";
  if (lf(local).equals(lf(remote))) return "line-endings";
  if (noBom(local).equals(noBom(remote))) return "bom";
  return "different";
}
/** Deep copy with every string truncated and secret substrings removed. */
export function scrub<T>(value: T, secrets: string[]): T {
  // Each secret in any letter case, as written and percent-encoded.
  const forms = secrets
    .filter((x) => x.length >= 3)
    .flatMap((w) => [w, encodeURIComponent(w)])
    .sort((x, y) => y.length - x.length)
    .map((w) => new RegExp(w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "gi"));
  const walk = (v: unknown): unknown => {
    if (typeof v === "string") {
      let s = v;
      for (const re of forms) s = s.replace(re, "<redacted>");
      return s.length > MAX_STRING ? s.slice(0, MAX_STRING) + "…" : s;
    }
    if (Array.isArray(v)) return v.map(walk);
    if (v && typeof v === "object")
      return Object.fromEntries(
        Object.entries(v).map(([k, x]) => [k, walk(x)]),
      );
    return v;
  };
  return walk(value) as T;
}

export type Report = Awaited<ReturnType<typeof diagnose>>;
export async function diagnose(
  s: ByteReader & { get(path: string): Promise<string> },
  opts: {
    bsp?: string;
    local?: Files;
    maxFiles?: number;
    secrets?: string[];
  } = {},
) {
  const step = async <T>(f: () => Promise<T>) => {
    try {
      return { ok: true as const, value: await f() };
    } catch (e) {
      return { ok: false as const, error: message(e) };
    }
  };
  const collections = await step(async () =>
    parseDiscovery(await s.get(discovery)),
  );
  const services = await step(async () => parseMetadata(await s.get(metadata)));
  const all = collections.ok ? collections.value : [];
  const advertised = all.some((c) => c.term === FILESTORE_TERM);
  const report = {
    generated: new Date().toISOString(),
    method: "GET only",
    discovery: collections.ok
      ? {
          total: all.length,
          filestoreAdvertised: advertised,
          relevant: all
            .filter((c) => RELEVANT.test(c.href + " " + c.term + " " + c.title))
            .slice(0, MAX_RELEVANT),
        }
      : { error: collections.error },
    repositoryService: services.ok ? services.value : { error: services.error },
    bsp: undefined as undefined | Awaited<ReturnType<typeof inspectBsp>>,
  };
  if (opts.bsp)
    report.bsp = await inspectBsp(
      s,
      opts.bsp,
      advertised,
      opts.local,
      opts.maxFiles,
    );
  return scrub(report, opts.secrets ?? []);
}
async function inspectBsp(
  s: ByteReader,
  bsp: string,
  advertised: boolean,
  local: Files | undefined,
  maxFiles = 400,
) {
  bspName(bsp);
  let listing: Awaited<ReturnType<typeof list>>;
  try {
    // One request at a time whatever READ_LIMIT is: the report must not
    // depend on parallel reads.
    listing = await list(s, bsp, advertised, undefined, 1);
  } catch (e) {
    return { name: bsp, error: message(e) };
  }
  if (!listing) return { name: bsp, exists: false };
  const errors: Record<string, string> = {};
  const files = [];
  let fields: string[] = [];
  try {
    const top = await s.read(contentUrl(bsp), "application/atom+xml");
    if (top.status === 200) fields = listingFields(top.body.toString("utf8"));
  } catch (e) {
    errors[""] = message(e);
  }
  let sample: Record<string, string> | undefined;
  for (const path of listing.files.slice(0, maxFiles))
    try {
      const r = await readFile(s, bsp, path);
      sample ??= r.headers;
      files.push({
        path,
        bytes: r.body.length,
        sha256: hash(r.body),
        contentType: r.headers["content-type"] ?? "",
        etag: Boolean(r.headers.etag),
        storage: storage(r.headers.etag),
        ...(local
          ? {
              local: local.has(path)
                ? fidelity(local.get(path)!, r.body)
                : "local-missing",
            }
          : {}),
      });
    } catch (e) {
      errors[path] = message(e);
    }
  const tally: Record<string, number> = {};
  for (const f of files)
    if (f.local) tally[f.local] = (tally[f.local] ?? 0) + 1;
  const remote = new Set(listing.files);
  if (local)
    tally["remote-missing"] = [...local.keys()].filter(
      (n) => !remote.has(n),
    ).length;
  return {
    name: bsp,
    exists: true,
    fileCount: listing.files.length,
    folderCount: listing.folders.length,
    readCount: files.length,
    listingFields: fields,
    truncated: listing.files.length > maxFiles,
    sampleHeaders: sample
      ? {
          contentType: sample["content-type"] ?? "",
          etag: Boolean(sample.etag),
          lastModified: Boolean(sample["last-modified"]),
        }
      : undefined,
    fidelity: local ? tally : undefined,
    readErrors: errors,
    files,
  };
}
