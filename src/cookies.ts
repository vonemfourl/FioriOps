// Cookie storage of one SAP session, without vscode and without a package.
// A jar belongs to one HTTPS origin and lives in memory for one operation.
// It follows RFC 6265 where a single-origin client needs it:
// - Domain: a cookie whose Domain attribute does not cover the request host
//   is dropped. An accepted cookie is still kept for this host only; the jar
//   never serves another host.
// - Path: a cookie with a Path attribute is returned only to requests below
//   that path. Without the attribute it applies to the whole origin ("/"),
//   which is wider than a browser's default path. That is deliberate: user
//   name and password already go to every path of the origin with each
//   request, it is what the earlier versions did, and no other origin is
//   ever served.
// - Secure: every request of a session is HTTPS to the one origin, so a
//   cookie can never travel over plain HTTP, with or without the attribute.
// - Max-Age (first) and Expires: an expired cookie is not returned; a zero or
//   past value deletes the stored cookie of that name and path.
// Not implemented: a public suffix list (nothing is shared between hosts),
// SameSite and HttpOnly (there is no page and no script), cookie prefixes.
import { isIP } from "node:net";

/** Cookies kept per session; further new ones are dropped. */
export const MAX_COOKIES = 32;
/** Bytes of name plus value; a larger cookie is dropped. */
export const MAX_COOKIE_BYTES = 4096;

type Cookie = { name: string; value: string; path: string; expires?: number };

const pathMatches = (requestPath: string, path: string) =>
  requestPath === path ||
  (requestPath.startsWith(path) &&
    (path.endsWith("/") || requestPath[path.length] === "/"));

export class CookieJar {
  private items = new Map<string, Cookie>();
  private host: string;
  constructor(host: string) {
    this.host = host.toLowerCase().replace(/^\[|\]$/g, "");
  }
  get size() {
    return this.items.size;
  }
  clear() {
    this.items.clear();
  }
  private covers(domain: string) {
    const d = domain.toLowerCase().replace(/^\./, "");
    return d === this.host || (!isIP(this.host) && this.host.endsWith("." + d));
  }
  /** One Set-Cookie header of a reply from the session's origin. */
  store(header: string, now = Date.now()) {
    const [pair, ...attributes] = header.split(";");
    const eq = pair.indexOf("=");
    const name = pair.slice(0, Math.max(eq, 0)).trim(),
      value = pair.slice(eq + 1).trim();
    if (
      eq < 1 ||
      !/^[\x21-\x7e]+$/.test(name) ||
      /[=,]/.test(name) ||
      !/^[\x20-\x7e]*$/.test(value) ||
      name.length + value.length > MAX_COOKIE_BYTES
    )
      return;
    let path = "/",
      maxAge: number | undefined,
      expires: number | undefined;
    for (const a of attributes) {
      const i = a.indexOf("="),
        key = (i < 0 ? a : a.slice(0, i)).trim().toLowerCase(),
        v = i < 0 ? "" : a.slice(i + 1).trim();
      if (key === "domain") {
        // A cookie for another host is not kept, not even for this one.
        if (v && !this.covers(v)) return;
      } else if (key === "path") {
        if (v.startsWith("/") && /^[\x21-\x7e]+$/.test(v)) path = v;
      } else if (key === "max-age") {
        if (/^-?\d{1,15}$/.test(v)) maxAge = Number(v);
      } else if (key === "expires") {
        const t = Date.parse(v);
        if (!Number.isNaN(t)) expires = t;
      }
    }
    if (maxAge !== undefined) expires = maxAge <= 0 ? 0 : now + maxAge * 1000;
    const id = name + "\n" + path;
    if (expires !== undefined && expires <= now) {
      this.items.delete(id);
      return;
    }
    if (!this.items.has(id)) {
      this.purge(now);
      if (this.items.size >= MAX_COOKIES) return;
    }
    this.items.set(id, { name, value, path, expires });
  }
  private purge(now: number) {
    for (const [id, c] of this.items)
      if (c.expires !== undefined && c.expires <= now) this.items.delete(id);
  }
  /** The Cookie header for a request, "" when there is none to send. */
  header(requestPath: string, now = Date.now()) {
    this.purge(now);
    return [...this.items.values()]
      .filter((c) => pathMatches(requestPath, c.path))
      .sort((a, b) => b.path.length - a.path.length)
      .map((c) => c.name + "=" + c.value)
      .join("; ");
  }
}
