// Transport requests for a BSP application, read from the ADT CTS
// transport check (POST /sap/bc/adt/cts/transportchecks). The check changes
// nothing on SAP; it answers which requests may record a change. Request and
// response shapes follow SAP's own open-source TransportChecksService
// (@sap-ux/axios-extension):
// - local package ($TMP): DLVUNIT LOCAL, no requests;
// - transportable package: RECORDING X, REQUESTS with the user's modifiable
//   requests;
// - existing BSP already in a request: LOCKS/LOCK_HOLDER names that request;
// - unknown package: RESULT S but an empty DEVCLASS.
import { ensure, hash } from "./build";
import { bspName, type ByteReader, PACKAGE_RE } from "./filestore";
import { ConnectionChanged, plain, Shown } from "./names";
import type { Reply } from "./session";
import { tokens } from "./xml";

export const TRANSPORT_CHECK = "/sap/bc/adt/cts/transportchecks";
export const TRANSPORT_CHECK_TYPE =
  "application/vnd.sap.as+xml; charset=UTF-8; dataname=com.sap.adt.transport.service.checkData";
// Creation follows SAP's TransportRequestService (@sap-ux/axios-extension):
// POST /sap/bc/adt/cts/transports, answer "/com.sap.cts/object_record/<TR>".
export const TRANSPORT_CREATE = "/sap/bc/adt/cts/transports";
export const TRANSPORT_CREATE_TYPE =
  "application/vnd.sap.as+xml; charset=UTF-8; dataname=com.sap.adt.CreateCorrectionRequest";
export const MAX_DESCRIPTION = 60;
export { PACKAGE_RE };
export const REQUEST_RE = /^[A-Z0-9]{3}K\d{6}$/;
const MAX_REQUESTS = 500;
const MAX_DEPTH = 64;
const MAX_FIELD = 256;
export const MAX_CHECK_BYTES = 1024 * 1024;
// Release gate, open since 0.3.1 by owner decision (2026-12-16). Set
// this to false to refuse every change that needs a transport request. Not a setting.
export const TRANSPORT_DEPLOY: boolean = true;
export const gated = (pkg: string) =>
  "Transportable deployment is switched off in this build: package " +
  pkg +
  " needs a transport request, and that path has not been validated on a live system yet. Deployment to $TMP and Preview still work.";

/** SAP text shown in the UI: one line, no link syntax, bounded. */
export const clean = plain;

export interface TransportChecker {
  transportCheck(body: Buffer): Promise<Reply>;
}
export interface TransportCreator {
  createTransport(body: Buffer): Promise<Reply>;
}
export type TransportRequest = {
  number: string;
  text: string;
  owner: string;
  target: string;
};
export type TransportCheck = {
  /** Local package: changes are never recorded, no request is used. */
  local: boolean;
  /** The BSP is already recorded in this request; it must be used. */
  locked?: TransportRequest;
  /** Modifiable requests SAP offers for the package. */
  requests: TransportRequest[];
};

export function packageName(name: string) {
  ensure(PACKAGE_RE.test(name), "Invalid package name");
  return name;
}

const escape = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export function checkBody(pkg: string, bsp: string) {
  packageName(pkg);
  bspName(bsp);
  return Buffer.from(
    '<?xml version="1.0" encoding="UTF-8"?>' +
      '<asx:abap xmlns:asx="http://www.sap.com/abapxml" version="1.0"><asx:values><DATA>' +
      "<PGMID/><OBJECT/><OBJECTNAME/><DEVCLASS>" +
      escape(pkg) +
      "</DEVCLASS><SUPER_PACKAGE/><OPERATION>I</OPERATION><URI>/sap/bc/adt/filestore/ui5-bsp/objects/" +
      escape(encodeURIComponent(bsp)) +
      "/$create</URI></DATA></asx:values></asx:abap>",
  );
}

/** Reads the check answer for `pkg`; throws a user-facing message otherwise. */
export function parseCheck(xml: string, pkg: string): TransportCheck {
  const path: string[] = [];
  const fields: Record<string, string> = {};
  const requests: TransportRequest[] = [];
  const errors: string[] = [];
  let locked: TransportRequest | undefined;
  let header: Record<string, string> | undefined;
  let message: Record<string, string> | undefined;
  let inLocks = 0,
    inRequests = 0;
  const add = (o: Record<string, string>, k: string, text: string) => {
    o[k] = ((o[k] ?? "") + text).slice(0, MAX_FIELD);
  };
  for (const t of tokens(xml)) {
    if (t.kind === "open") {
      if (!t.empty) {
        path.push(t.name);
        ensure(path.length <= MAX_DEPTH, "Unexpected transport check answer");
        if (t.name === "LOCKS") inLocks++;
        if (t.name === "REQUESTS") inRequests++;
      }
      if (t.name === "REQ_HEADER" && !t.empty) header = {};
      if (t.name === "CTS_MESSAGE" && !t.empty) message = {};
    } else if (t.kind === "close") {
      path.pop();
      if (t.name === "LOCKS") inLocks--;
      if (t.name === "REQUESTS") inRequests--;
      if (t.name === "REQ_HEADER" && header) {
        const r = {
          number: (header.TRKORR ?? "").trim(),
          text: clean(header.AS4TEXT ?? ""),
          owner: clean(header.AS4USER ?? "", 40),
          target: clean(header.TARSYSTEM ?? "", 10),
        };
        if (REQUEST_RE.test(r.number)) {
          if (inLocks > 0) locked ??= r;
          else if (inRequests > 0 && requests.length < MAX_REQUESTS)
            requests.push(r);
        }
        header = undefined;
      }
      if (t.name === "CTS_MESSAGE" && message) {
        if (message.SEVERITY === "E" || message.SEVERITY === "A")
          errors.push(clean(message.TEXT ?? ""));
        message = undefined;
      }
    } else {
      const name = path[path.length - 1];
      if (header && path[path.length - 2] === "REQ_HEADER")
        add(header, name, t.text);
      else if (message && path[path.length - 2] === "CTS_MESSAGE")
        add(message, name, t.text);
      else if (path.length >= 2 && path[path.length - 2] === "DATA")
        add(fields, name, t.text);
    }
  }
  const result = (fields.RESULT ?? "").trim();
  ensure(
    result !== "E",
    ("Transport check failed for package " + pkg + ": " + errors.join(" "))
      .trim()
      .slice(0, 300),
  );
  ensure(result === "S", "Unexpected transport check answer");
  ensure(
    (fields.DEVCLASS ?? "").trim() === pkg,
    "Package " + pkg + " was not found on SAP",
  );
  if (locked) return { local: false, locked, requests: [locked] };
  // Trust SAP's answer only: local means LOCAL delivery unit and no recording.
  const unit = (fields.DLVUNIT ?? "").trim();
  const recording = (fields.RECORDING ?? "").trim() === "X";
  if (unit === "LOCAL" && !recording) return { local: true, requests: [] };
  ensure(recording, "Unexpected transport check answer");
  return { local: false, requests };
}

export async function transportCheck(
  s: TransportChecker,
  pkg: string,
  bsp: string,
): Promise<TransportCheck> {
  const r = await s.transportCheck(checkBody(pkg, bsp));
  ensure(r.status === 200, "Transport check failed: HTTP " + r.status);
  ensure(r.body.length <= MAX_CHECK_BYTES, "Unexpected transport check answer");
  return parseCheck(r.body.toString("utf8"), pkg);
}

/** Request description: one line, 1-60 characters. */
export function requestText(text: string) {
  const t = text.trim();
  ensure(
    t.length > 0 && t.length <= MAX_DESCRIPTION && !/[\x00-\x1f\x7f]/.test(t),
    "Invalid transport request description (1-60 characters, one line)",
  );
  return t;
}

export function createBody(pkg: string, bsp: string, text: string) {
  packageName(pkg);
  bspName(bsp);
  ensure(
    !pkg.startsWith("$"),
    "Package " + pkg + " is local: no transport request is used.",
  );
  return Buffer.from(
    '<?xml version="1.0" encoding="UTF-8"?>' +
      '<asx:abap xmlns:asx="http://www.sap.com/abapxml" version="1.0"><asx:values><DATA>' +
      "<OPERATION>I</OPERATION><DEVCLASS>" +
      escape(pkg) +
      "</DEVCLASS><REQUEST_TEXT>" +
      escape(requestText(text)) +
      "</REQUEST_TEXT><REF>/sap/bc/adt/filestore/ui5-bsp/objects/" +
      escape(encodeURIComponent(bsp)) +
      "/$create</REF></DATA></asx:values></asx:abap>",
  );
}

/** SAP may have created the request: its answer does not say. */
export class Unconfirmed extends Shown {
  constructor(
    pkg: string,
    readonly status?: number,
    options?: ErrorOptions,
  ) {
    super(
      "SAP did not confirm whether the transport request was created in package " +
        pkg +
        ". Nothing was uploaded. Check SE09 or SE10 for a new request, then deploy again and choose it from the list.",
      options,
    );
  }
}
/** A creation sent without a clear answer, kept in workspace state. */
export type Pending = { ts: number; user: string; text: string };
export const pendingKey = (
  url: string,
  client: string,
  pkg: string,
  bsp: string,
) => "ctsPending" + hash(JSON.stringify([url, client, pkg, bsp]));
export const pendingNote = (x: Pending) =>
  'An earlier transport request "' +
  plain(x.text, 60) +
  '" (' +
  new Date(x.ts).toISOString().slice(0, 16).replace("T", " ") +
  " UTC) got no clear answer from SAP";
/**
 * Session errors thrown before the creation request is sent: they come from
 * the token fetch before it, or from a session SAP already refused.
 */
const SENT_NOTHING =
  /^(Authentication failed or expired|Missing authorization|Unsupported service|Unexpected HTTP \d+)$/;

/** The number of the created request; undefined for any other answer. */
export function parseCreated(body: string) {
  const m = /^\s*\/com\.sap\.cts\/object_record\/([A-Z0-9]{3}K\d{6})\s*$/.exec(
    body,
  );
  return m?.[1];
}

/**
 * A creation answer means created, refused (4xx but 408) or unconfirmed.
 * `before` runs after the checks and before the request is sent.
 */
export async function createTransport(
  s: TransportCreator,
  pkg: string,
  bsp: string,
  text: string,
  allow = TRANSPORT_DEPLOY,
  before?: () => PromiseLike<unknown>,
) {
  ensure(allow, gated(pkg));
  const body = createBody(pkg, bsp, text);
  await before?.();
  let r: Reply;
  try {
    r = await s.createTransport(body);
  } catch (e) {
    if (
      e instanceof ConnectionChanged ||
      (e instanceof Error && SENT_NOTHING.test(e.message))
    )
      throw e;
    throw new Unconfirmed(pkg, undefined, { cause: e });
  }
  // 408: the server may have worked on the request.
  ensure(
    r.status < 400 || r.status > 499 || r.status === 408,
    "Transport request was not created: HTTP " + r.status,
  );
  const id =
    (r.status === 200 || r.status === 201) && r.body.length <= 4096
      ? parseCreated(r.body.toString("utf8"))
      : undefined;
  if (!id) throw new Unconfirmed(pkg, r.status);
  return id;
}

/**
 * The transport organizer's list. Its shape follows open-source ADT clients;
 * no live answer has been seen, so everything read from it is evidence with
 * a stated limit, never a reason to change something.
 */
export const TRANSPORT_LIST = "/sap/bc/adt/cts/transportrequests";
const LIST_TYPE = "application/vnd.sap.adt.transportorganizer.v1+xml";
const MAX_LISTED = 500,
  MAX_TASKS = 2000,
  MAX_OBJECTS = 20000,
  MAX_LIST_DEPTH = 64,
  MAX_LIST_FIELD = 256;
const UNSAFE = "The transport list could not be read safely.";
export type TransportObject = { pgmid: string; type: string; name: string };
type Listed = {
  number: string;
  owner: string;
  status: string;
  /** Undefined: SAP listed none for it, which is not the same as empty. */
  objects?: TransportObject[];
};
export type RequestEntry = Listed & {
  desc: string;
  target: string;
  /** A Workbench request that is not released. */
  modifiable: boolean;
  tasks: Listed[];
};
export type Listing = {
  requests: RequestEntry[];
  /** Every element was closed and no bound was reached. */
  complete: boolean;
  /** Entries left out because their number is none. */
  dropped: number;
};
export function parseRequests(xml: string): Listing {
  ensure(Buffer.byteLength(xml) <= MAX_CHECK_BYTES, UNSAFE);
  const path: string[] = [];
  const requests: RequestEntry[] = [];
  let request: RequestEntry | undefined,
    task: Listed | undefined,
    target = "",
    root = false,
    tasks = 0,
    objects = 0,
    dropped = 0,
    complete = true;
  const field = (s = "") => {
    ensure(s.length <= MAX_LIST_FIELD, UNSAFE);
    return clean(s, MAX_LIST_FIELD);
  };
  const close = (name: string) => {
    if (name === "request") request = task = undefined;
    if (name === "task") task = undefined;
    if (name === "target") target = "";
  };
  try {
    for (const t of tokens(xml)) {
      if (t.kind === "text") continue;
      if (t.kind === "close") {
        ensure(path.pop() === t.name, UNSAFE);
        close(t.name);
        continue;
      }
      root = true;
      const { name, attrs } = t;
      path.push(name);
      ensure(path.length <= MAX_LIST_DEPTH, UNSAFE);
      const number = (attrs.number ?? "").trim();
      const listed = () => ({
        number,
        owner: field(attrs.owner),
        status: field(attrs.status),
      });
      if (name === "target") target = field(attrs.name);
      else if (name === "request") {
        request = undefined;
        if (!REQUEST_RE.test(number)) dropped++;
        else if (requests.length >= MAX_LISTED) complete = false;
        else
          requests.push(
            (request = {
              ...listed(),
              desc: field(attrs.desc),
              target: field(attrs.target) || target,
              modifiable:
                !path.includes("released") &&
                !path.includes("customizing") &&
                !/^[RNO]$/i.test(attrs.status ?? ""),
              tasks: [],
            }),
          );
      } else if (name === "task" && request) {
        task = undefined;
        if (!REQUEST_RE.test(number)) {
          dropped++;
          // Its objects belong to nobody: the request is not known whole.
          complete = false;
        } else if (++tasks > MAX_TASKS) complete = false;
        else request.tasks.push((task = listed()));
      } else if (name === "abap_object" && request) {
        const holder = path.includes("task") ? task : request;
        if (++objects > MAX_OBJECTS) complete = false;
        else if (holder)
          (holder.objects ??= []).push({
            pgmid: field(attrs.pgmid),
            type: field(attrs.type),
            name: field(attrs.name).trim(),
          });
      }
      if (t.empty) {
        path.pop();
        close(name);
      }
    }
  } catch (cause) {
    // Not well-formed, too deep or with an endless field.
    throw cause instanceof Shown ? cause : new Shown(UNSAFE, { cause });
  }
  ensure(root && !path.length, UNSAFE);
  return { requests, complete, dropped };
}
/** One GET: the modifiable requests of a user, with tasks and objects. */
export async function listRequests(
  s: ByteReader,
  user: string,
): Promise<Listing> {
  const r = await s.read(
    TRANSPORT_LIST +
      "?user=" +
      encodeURIComponent(user.toUpperCase()) +
      "&targets=true",
    LIST_TYPE,
  );
  ensure(r.status === 200, "This SAP system does not list transport requests.");
  ensure(r.body.length <= MAX_CHECK_BYTES, UNSAFE);
  return parseRequests(r.body.toString("utf8"));
}
