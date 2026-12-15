// Transport requests for a BSP application, read from the ADT CTS
// transport check (POST /sap/bc/adt/cts/transportchecks). The check changes
// nothing on SAP; it answers which requests may record a change. Request and
// response shapes follow SAP's own open-source TransportChecksService
// (@sap-ux/axios-extension) and were confirmed on one release:
// - local package ($TMP): DLVUNIT LOCAL, no requests;
// - transportable package: RECORDING X, REQUESTS with the user's modifiable
//   requests;
// - existing BSP already in a request: LOCKS/LOCK_HOLDER names that request;
// - unknown package: RESULT S but an empty DEVCLASS.
import { check } from "./build";
import { bspName } from "./filestore";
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
export const PACKAGE_RE =
  /^(\$[A-Z0-9_]{1,29}|(\/[A-Z0-9_]{1,10}\/)?[A-Z0-9_]{1,30})$/;
export const REQUEST_RE = /^[A-Z0-9]{3}K\d{6}$/;
const MAX_REQUESTS = 500;
const MAX_DEPTH = 64;
const MAX_FIELD = 256;
export const MAX_CHECK_BYTES = 1024 * 1024;
// Release gate. Transport creation, selection and CTS recording have not been
// exercised on a real system, so this build refuses every change that needs a
// transport request. Only the build made for the live transport test sets
// this to true (SAP-UAT-GUIDE, section D); it is deliberately not a setting.
export const TRANSPORT_DEPLOY: boolean = false;
export const gated = (pkg: string) =>
  "Transportable deployment is switched off in this build: package " +
  pkg +
  " needs a transport request, and that path has not been validated on a live system yet. Deployment to $TMP and Preview still work.";

/** SAP text shown in the UI: one line, no link syntax, bounded. */
export function clean(text: string, max = 120) {
  return text
    .replace(/[\x00-\x1f\x7f]+/g, " ")
    .replace(/[[\]]/g, "")
    .trim()
    .slice(0, max);
}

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
  check(PACKAGE_RE.test(name), "Invalid package name");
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
        check(path.length <= MAX_DEPTH, "Unexpected transport check answer");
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
  check(
    result !== "E",
    ("Transport check failed for package " + pkg + ": " + errors.join(" "))
      .trim()
      .slice(0, 300),
  );
  check(result === "S", "Unexpected transport check answer");
  check(
    (fields.DEVCLASS ?? "").trim() === pkg,
    "Package " + pkg + " was not found on SAP",
  );
  if (locked) return { local: false, locked, requests: [locked] };
  // Trust SAP's answer only: local means LOCAL delivery unit and no recording.
  const unit = (fields.DLVUNIT ?? "").trim();
  const recording = (fields.RECORDING ?? "").trim() === "X";
  if (unit === "LOCAL" && !recording) return { local: true, requests: [] };
  check(recording, "Unexpected transport check answer");
  return { local: false, requests };
}

export async function transportCheck(
  s: TransportChecker,
  pkg: string,
  bsp: string,
): Promise<TransportCheck> {
  const r = await s.transportCheck(checkBody(pkg, bsp));
  check(r.status === 200, "Transport check failed: HTTP " + r.status);
  check(r.body.length <= MAX_CHECK_BYTES, "Unexpected transport check answer");
  return parseCheck(r.body.toString("utf8"), pkg);
}

/** Request description: one line, 1-60 characters. */
export function requestText(text: string) {
  const t = text.trim();
  check(
    t.length > 0 && t.length <= MAX_DESCRIPTION && !/[\x00-\x1f\x7f]/.test(t),
    "Invalid transport request description (1-60 characters, one line)",
  );
  return t;
}

export function createBody(pkg: string, bsp: string, text: string) {
  packageName(pkg);
  bspName(bsp);
  check(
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

export function parseCreated(body: string) {
  const m = /^\s*\/com\.sap\.cts\/object_record\/([A-Z0-9]{3}K\d{6})\s*$/.exec(
    body,
  );
  check(m, "Transport request was not created: unexpected answer");
  return m![1];
}

export async function createTransport(
  s: TransportCreator,
  pkg: string,
  bsp: string,
  text: string,
  allow = TRANSPORT_DEPLOY,
) {
  check(allow, gated(pkg));
  const r = await s.createTransport(createBody(pkg, bsp, text));
  check(
    r.status === 200 || r.status === 201,
    "Transport request was not created: HTTP " + r.status,
  );
  check(
    r.body.length <= 4096,
    "Transport request was not created: unexpected answer",
  );
  return parseCreated(r.body.toString("utf8"));
}
