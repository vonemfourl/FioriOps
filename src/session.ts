import { request } from "node:https";
import { readFileSync, statSync } from "node:fs";
import { isAbsolute } from "node:path";
import { check, ensure } from "./build";
import { CookieJar } from "./cookies";
import {
  TRANSPORT_CHECK,
  TRANSPORT_CHECK_TYPE,
  TRANSPORT_CREATE,
  TRANSPORT_CREATE_TYPE,
} from "./cts";
import { PACKAGE_RE, bspName } from "./filestore";
import { ConnectionChanged } from "./names";
import { tokens } from "./xml";
export type Profile = {
  id: string;
  name: string;
  url: string;
  client: string;
  user: string;
  sid: string;
  timeout: number;
  ca: string;
};
const APP_INDEX = "/sap/bc/adt/filestore/ui5-bsp/appindex/";
export const CLIENT_RE = /^\d{3}$/;
/** True for an HTTPS origin without trailing slash; throws for no URL. */
export function httpsOrigin(url: string) {
  const u = new URL(url);
  return u.protocol === "https:" && u.origin === url;
}
export function validate(p: Profile) {
  ensure(
    httpsOrigin(p.url) &&
      CLIENT_RE.test(p.client) &&
      p.user &&
      !p.user.includes(":") &&
      p.timeout >= 1000 &&
      p.timeout <= 120000,
    "Use HTTPS origin without trailing slash, three-digit client and timeout 1000–120000 ms",
  );
}
export const CA_UNREADABLE = "Cannot read the CA certificate file.";
const MAX_CA = 1024 * 1024;
/**
 * The CA file, read once per session: a regular file of at most 1 MiB that
 * holds a PEM certificate. Its certificates replace the default roots.
 */
function readCa(file: string) {
  let text = "";
  try {
    const st = statSync(file);
    if (st.isFile() && st.size <= MAX_CA) text = readFileSync(file, "utf8");
  } catch {} // the path is never shown: it may name the user's folders
  check(text.includes("-----BEGIN CERTIFICATE-----"), CA_UNREADABLE);
  return text;
}
/** What a field of Add SAP Connection lacks, said while it is typed. */
export function fieldError(field: keyof Profile, x: string) {
  if (field === "url") {
    let ok = false;
    try {
      ok = !!httpsOrigin(x);
    } catch {} // a half-typed address is not a URL yet
    return ok
      ? undefined
      : "Like https://sap.example.com:44300: HTTPS, host and port only, no path, no trailing slash";
  }
  if (field === "client")
    return CLIENT_RE.test(x) ? undefined : "Three digits, for example 100";
  if (field === "user")
    return x.trim() && !x.includes(":")
      ? undefined
      : "Your SAP user name, without a colon";
  if (field === "timeout")
    return Number(x) >= 1000 && Number(x) <= 120000
      ? undefined
      : "A number from 1000 to 120000 (milliseconds)";
  // The file itself is read when the connection is used, not per keystroke.
  if (field === "ca")
    return isAbsolute(x.trim())
      ? undefined
      : "The full path of a PEM file, for example C:\\certs\\company-root.pem";
  return x.trim() ? undefined : "Required";
}
export const discovery = "/sap/bc/adt/discovery",
  metadata = "/sap/opu/odata/UI5/ABAP_REPOSITORY_SRV/$metadata";
export type Reply = {
  status: number;
  headers: Record<string, string>;
  body: Buffer;
};
export const MAX_BYTES = 16 * 1024 * 1024;
const MAX_ERROR = 64 * 1024;
export const WRITE_PREFIX = "/sap/bc/adt/filestore/ui5-bsp/objects/";
const ACCEPT_XML = "application/xml, application/atomsvc+xml";
export const SSO =
    "This system asks for a browser sign-in (SSO). Only user name and password sign-in is supported at the moment.",
  PROXY_AUTH = "The proxy requires authentication.";
function statusError(code: number | undefined) {
  return Error(
    code === 401
      ? "Authentication failed or expired"
      : code === 403
        ? "Missing authorization"
        : code === 404
          ? "Unsupported service"
          : "Unexpected HTTP " + code,
  );
}
/**
 * The connection that was confirmed is still the saved one: another window,
 * or this one, may have deleted or edited it meanwhile. Which connection is
 * the default never matters here.
 */
export function stillSaved(
  c: { profiles(): Profile[] },
  p: Profile | undefined,
) {
  if (!p) return;
  const now = c.profiles().find((x) => x.id === p.id);
  if (
    !now ||
    now.url !== p.url ||
    now.client !== p.client ||
    now.user !== p.user ||
    now.ca !== p.ca
  )
    throw new ConnectionChanged(
      "The connection " +
        p.name +
        " was changed or deleted after this run started. Further writes stopped. Check History and any transport request before previewing again.",
    );
}
export class SapSession {
  // Cookies and token live as long as this object: one operation. Every
  // operation, and so every sign-in after a changed password or a removed
  // connection, starts with a new session and an empty jar.
  private cookies: CookieJar;
  private token = "";
  // Audit note SA-15: after SAP refused the password once, this operation
  // sends nothing more, so a password that became invalid counts as few
  // failed sign-ins as possible towards SAP's lock threshold. The first
  // request goes alone (see first), so none is on its way when it comes.
  private refused = false;
  constructor(
    private p: Profile,
    private password: string,
    private readonly beforeMutation?: () => void,
  ) {
    validate(p);
    this.cookies = new CookieJar(new URL(p.url).hostname);
    this.ca = p.ca ? readCa(p.ca) : undefined;
  }
  private ca: string | undefined;
  /** Text GET: rejects every status other than 200. */
  async get(path: string) {
    const r = await this.read(path, ACCEPT_XML);
    if (r.status !== 200) throw statusError(r.status);
    return r.body.toString("utf8");
  }
  /**
   * Raw-byte GET. Resolves 200 and 404 so callers can tell absence from
   * failure; every other status rejects. Bytes are never decoded.
   * `timeout` overrides the profile's total request limit (ms) for one GET.
   * `html` is set only when the file read is itself an HTML file; every other
   * HTML answer is a sign-in page.
   */
  async read(
    path: string,
    accept = "*/*",
    timeout?: number,
    html = false,
  ): Promise<Reply> {
    const r = await this.exchange(
      "GET",
      path,
      accept,
      undefined,
      undefined,
      timeout,
      undefined,
      html,
    );
    if (r.status !== 200 && r.status !== 404) throw statusError(r.status);
    return r;
  }
  /**
   * Single guarded write. Only POST and PUT below the UI5 filestore object
   * collection are possible; DELETE and every other path are refused here.
   * Resolves with the raw reply (any status) so the caller can verify and
   * record the outcome; a CSRF "Required" answer is retried once.
   */
  async write(
    method: "POST" | "PUT",
    path: string,
    body: Buffer,
    ifMatch?: string,
  ): Promise<Reply> {
    check(
      ifMatch === undefined || /^[\x21-\x7e]+$/.test(ifMatch),
      "Write blocked",
    );
    check(
      (method === "POST" || method === "PUT") &&
        path.startsWith(WRITE_PREFIX) &&
        new URL(path, this.p.url).pathname.startsWith(WRITE_PREFIX) &&
        !/[#\s\\]|\.\.|%2e/i.test(path),
      "Write blocked",
    );
    if (!this.token) await this.read(discovery);
    let r = await this.exchange(method, path, "*/*", body, ifMatch);
    if (
      r.status === 403 &&
      /^required$/i.test(r.headers["x-csrf-token"] ?? "")
    ) {
      this.token = "";
      await this.read(discovery);
      r = await this.exchange(method, path, "*/*", body, ifMatch);
    }
    return r;
  }
  /**
   * The ADT transport check: a POST that only reads which transport requests
   * may record a change. Path and content type are fixed here.
   */
  transportCheck(body: Buffer): Promise<Reply> {
    return this.cts(
      TRANSPORT_CHECK,
      "application/vnd.sap.as+xml; dataname=com.sap.adt.transport.service.checkData",
      TRANSPORT_CHECK_TYPE,
      body,
    );
  }
  /**
   * Creates a workbench transport request (with a task for the user) for a
   * package. Only called after the user confirmed it; never releases anything.
   */
  createTransport(body: Buffer): Promise<Reply> {
    return this.cts(
      TRANSPORT_CREATE,
      "text/plain",
      TRANSPORT_CREATE_TYPE,
      body,
    );
  }
  /**
   * Asks SAP to recalculate the SAPUI5 application index of one BSP
   * application. The address is built here from a checked name; an address
   * sent by SAP is never used. Resolves with the raw reply (any status).
   */
  async recalculateAppIndex(bsp: string): Promise<Reply> {
    bspName(bsp);
    return this.cts(
      APP_INDEX + encodeURIComponent(bsp),
      "*/*",
      "application/octet-stream",
      Buffer.alloc(0),
    );
  }
  private async cts(path: string, accept: string, type: string, body: Buffer) {
    const send = () =>
      this.exchange(
        "POST",
        path,
        accept,
        body,
        undefined,
        this.p.timeout,
        type,
      );
    if (!this.token) await this.read(discovery);
    let r = await send();
    if (
      r.status === 403 &&
      /^required$/i.test(r.headers["x-csrf-token"] ?? "")
    ) {
      this.token = "";
      await this.read(discovery);
      r = await send();
    }
    return r;
  }
  /**
   * The first request of this session, until it is answered. Every other
   * request waits for it, so a wrong password is refused once, not once
   * per request in flight (SA-15), whatever READ_LIMIT allows.
   */
  private first?: Promise<unknown>;
  private exchange(...a: Parameters<SapSession["send"]>): Promise<Reply> {
    if (!this.first) {
      const r = this.send(...a);
      this.first = r.catch(() => undefined);
      return r;
    }
    return this.first.then(() => this.send(...a));
  }
  private send(
    method: "GET" | "POST" | "PUT",
    path: string,
    accept: string,
    payload?: Buffer,
    ifMatch?: string,
    timeout = this.p.timeout,
    type = "application/octet-stream",
    html = false,
  ) {
    if (this.refused) return Promise.reject(statusError(401));
    // Also covers CSRF retries, folder creation, restore and index refresh.
    if (method !== "GET" && path !== TRANSPORT_CHECK) this.beforeMutation?.();
    const u = new URL(path, this.p.url);
    check(u.origin === this.p.url, "Blocked origin");
    u.searchParams.set("sap-client", this.p.client);
    return new Promise<Reply>((resolve, reject) => {
      let progress = () => {};
      const req = request(
        u,
        {
          method,
          auth: this.p.user + ":" + this.password,
          rejectUnauthorized: true,
          ca: this.ca,
          headers: {
            Accept: accept,
            "X-CSRF-Token": this.token || "Fetch",
            ...(payload
              ? {
                  "Content-Type": type,
                  "Content-Length": String(payload.length),
                }
              : {}),
            ...(ifMatch ? { "If-Match": ifMatch } : {}),
            Cookie: this.cookies.header(u.pathname),
          },
        },
        (res) => {
          const status = res.statusCode ?? 0;
          if (status === 401) this.refused = true;
          res.on("error", () => reject(Error("Incomplete response")));
          // A redirect, a proxy challenge or a sign-in page is not an SAP
          // answer: nothing of it (Location, cookies, token, body) is kept,
          // and it is never followed.
          if (status === 407 || (status >= 300 && status < 400)) {
            res.resume();
            return reject(Error(status === 407 ? PROXY_AUTH : SSO));
          }
          // Only where data is read: the type SAP gives a successful write is
          // not known, and its body is not used. SAP also labels empty
          // answers text/html, so a page needs a body.
          const page =
            method === "GET" &&
            !html &&
            status >= 200 &&
            status < 300 &&
            /^text\/html/i.test(res.headers["content-type"] ?? "");
          const limit = status >= 200 && status < 300 ? MAX_BYTES : MAX_ERROR;
          // In header order, so a reply that sets and deletes a cookie ends
          // with what its last header says.
          for (const c of page ? [] : (res.headers["set-cookie"] ?? []))
            this.cookies.store(c);
          const token = res.headers["x-csrf-token"];
          if (
            !page &&
            typeof token === "string" &&
            token.toLowerCase() !== "required"
          )
            this.token = token;
          const headers: Record<string, string> = {};
          for (const k of [
            "content-type",
            "etag",
            "last-modified",
            "location",
            "x-csrf-token",
          ]) {
            const value = res.headers[k];
            if (typeof value === "string") headers[k] = value;
          }
          // Never expose a live token value; only the "Required" signal.
          if (!/^required$/i.test(headers["x-csrf-token"] ?? ""))
            delete headers["x-csrf-token"];
          const chunks: Buffer[] = [];
          let size = 0;
          res
            .on("data", (chunk: Buffer) => {
              progress();
              size += chunk.length;
              if (size > limit) req.destroy(Error("Size"));
              else chunks.push(chunk);
            })
            .on("end", () =>
              page && size
                ? reject(Error(SSO))
                : resolve({ status, headers, body: Buffer.concat(chunks) }),
            );
        },
      );
      // `timeout` is the time without progress: it starts again with every
      // part of the answer, so a large file that keeps arriving is not cut
      // off. A write gets more time for its size first, as SAP stores and
      // converts the whole file before it answers. Nothing takes longer
      // than MAX_REQUEST_MS.
      const stop = () => req.destroy(Error("Timeout"));
      let timer = setTimeout(stop, firstWait(timeout, payload?.length ?? 0));
      const cap = setTimeout(stop, Math.max(MAX_REQUEST_MS, timeout));
      progress = () => {
        clearTimeout(timer);
        timer = setTimeout(stop, timeout);
      };
      if (payload) req.write(payload);
      req
        .on("close", () => {
          clearTimeout(timer);
          clearTimeout(cap);
        })
        .on("error", (e) =>
          reject(
            Error(
              e.message === "Timeout"
                ? "Network timeout"
                : e.message === "Size"
                  ? "Response too large"
                  : /cert|tls|ssl/i.test(e.message)
                    ? "Check TLS and corporate CA"
                    : "Check SAP host and connectivity",
            ),
          ),
        );
      req.end();
    });
  }
  async probe() {
    const lines: string[] = [];
    for (const path of [discovery, metadata]) {
      try {
        const xml = await this.get(path);
        check(
          (path === discovery
            ? /<(?:\w+:)?service\b/i
            : /<(?:\w+:)?Edmx\b/
          ).test(xml),
          "Unexpected document",
        );
        lines.push(
          path +
            " OK " +
            ["filestore-ui5-bsp", "transportrequests", "Repositories", "search"]
              .filter((x) => xml.includes(x))
              .join(" "),
        );
      } catch (e) {
        lines.push(path + " " + message(e));
      }
    }
    return lines;
  }
  async search(prefix: string) {
    ensure(/^[A-Z0-9_$/]+$/.test(prefix), "Invalid prefix");
    const xml = await this.get(
      "/sap/bc/adt/repository/informationsystem/search?operation=quickSearch&objectType=DEVC%2FK&useSearchProvider=X&maxResults=50&query=" +
        encodeURIComponent(prefix) +
        "*",
    );
    return parseSearch(xml);
  }
}
export const MAX_SEARCH_BYTES = 1024 * 1024;
/**
 * Package names of a quick search answer, read with the linear tokenizer.
 * Anything that is not a package name is left out; an answer over 1 MiB or
 * one that is not well-formed rejects.
 */
export function parseSearch(xml: string) {
  check(xml.length <= MAX_SEARCH_BYTES, "Response too large");
  const found: string[] = [];
  for (const t of tokens(xml))
    if (
      t.kind === "open" &&
      t.name === "objectReference" &&
      PACKAGE_RE.test(t.attrs.name ?? "")
    )
      found.push(t.attrs.name);
  return found;
}
export function message(e: unknown) {
  const s = e instanceof Error ? e.message : "";
  if (s === SSO || s === PROXY_AUTH) return s;
  return /^(Authentication failed or expired|Missing authorization|Unsupported service|Unexpected HTTP \d+|Check TLS and corporate CA|Network timeout|Check SAP host and connectivity|Unexpected document|Response too large|Remote file missing|Too many objects|Listing changed during inventory|Filestore service not advertised|Cannot read the CA certificate file\.|Paged listing not supported|Invalid BSP name)$/.test(
    s,
  )
    ? s
    : "Operation failed. Check the connection, project, UI5 tooling and permissions.";
}
/** No request runs longer than this, however steadily it progresses. */
export const MAX_REQUEST_MS = 300000;
/**
 * The wait for the first part of an answer: the profile's timeout, plus
 * 10 s for every full 256 KiB sent, up to MAX_REQUEST_MS.
 */
export function firstWait(timeout: number, sent: number) {
  return Math.min(
    Math.max(MAX_REQUEST_MS, timeout),
    timeout + Math.floor(sent / 262144) * 10000,
  );
}
