// Check Application Health: is SAP serving the change that was deployed?
// Read-only: GET requests to the connection's own address, built from the
// checked BSP name and never from the content of a file. Each answer says
// what was seen; what cannot be seen from here stays Unknown.
import { notInDemo } from "./demo";
import { digest, ensure } from "./build";
import { choose } from "./connections";
import { type Base, type Index, key } from "./core";
import type { Ctx, Entry, Selection } from "./deployment";
import { scrub } from "./diagnostics";
import {
  type ByteReader,
  FILESTORE_TERM,
  bspName,
  inventory,
  readFile,
} from "./filestore";
import { type Row, appName, plural } from "./flow";
import { plain, printable } from "./names";
import { PROXY_AUTH, SSO, discovery } from "./session";
import { type At, asTarget } from "./status";
import { input, required } from "./ui";

export type Finding = {
  question: string;
  status: "Pass" | "Warning" | "Fail" | "Unknown" | "Not applicable";
  /** direct: SAP's answer was read; indirect: from History; none: nothing. */
  confidence: "direct" | "indirect" | "none";
  evidence: string;
  at: string;
  next?: string;
  details?: string[];
};
type Answer = Omit<Finding, "question" | "at">;
type Latest = Pick<Entry, "index" | "target" | "start" | "end">;
export type HealthInput = {
  bsp: string;
  /** What the project and SAP last agreed on; undefined: SAP only. */
  expected?: { index: Index; when: string };
  /** The newest recorded deployment of this target. */
  latest?: Latest;
  reader: ByteReader & { get(path: string): Promise<string> };
  isCancelled?: () => boolean;
  now: () => Date;
};
const PRELOAD = "Component-preload.js",
  MANIFEST = "manifest.json",
  REPORT = "/UI5/APP_INDEX_CALCULATE",
  LISTED = 50;
const when = (iso: string) => new Date(iso).toLocaleString();
/** The most names a report lists of one kind. */
const names = (list: string[], why: string) => [
  ...list.slice(0, LISTED).map((n) => why + ": " + printable(n)),
  ...(list.length > LISTED
    ? [why + ": " + (list.length - LISTED) + " more"]
    : []),
];

/** The same address the standalone link of a deployment opens. */
export function servedPath(bsp: string, file: string) {
  ensure(/^\/?[A-Z0-9_]+(\/[A-Z0-9_]+)*$/.test(bsp), "Invalid BSP name");
  return (
    "/sap/bc/ui5_ui5/" +
    (bsp.startsWith("/") ? "" : "sap/") +
    bsp.toLowerCase().split("/").filter(Boolean).join("/") +
    "/" +
    file
  );
}
export function repositoryFinding(
  now: { exists: boolean; index: Index; folders: readonly string[] },
  bsp: string,
  advertised: boolean,
  expected?: HealthInput["expected"],
): Answer {
  const note = advertised
    ? ""
    : " (filestore service not advertised in discovery)";
  if (!now.exists)
    return {
      status: "Fail",
      confidence: "direct",
      evidence: bsp + " is not on this system" + note,
      next: "Check the BSP name, the system and the client",
    };
  const files = Object.keys(now.index).sort();
  if (!expected)
    return {
      status: "Unknown",
      confidence: "direct",
      evidence:
        "presence only: " +
        plural(files.length, "file") +
        ", " +
        plural(now.folders.length, "folder") +
        note,
      next: "Run Preview Deployment to compare with your project",
    };
  const want = Object.keys(expected.index).sort();
  const missing = want.filter((n) => !Object.hasOwn(now.index, n)),
    differing = want.filter(
      (n) => !missing.includes(n) && now.index[n] !== expected.index[n],
    ),
    kept = files.filter((n) => !Object.hasOwn(expected.index, n));
  const same = want.length - missing.length - differing.length;
  const details = [
    ...names(missing, "missing on SAP"),
    ...names(differing, "differs"),
    ...names(kept, "kept on SAP"),
  ];
  const base =
    plural(same, "file") +
    (same === 1 ? " matches" : " match") +
    " " +
    expected.when +
    (kept.length ? " · " + kept.length + " kept on SAP" : "") +
    note;
  return missing.length || differing.length
    ? {
        status: "Warning",
        confidence: "direct",
        evidence:
          [
            missing.length ? missing.length + " missing" : "",
            differing.length ? differing.length + " different" : "",
          ]
            .filter(Boolean)
            .join(", ") +
          " · " +
          base,
        next: "Run Preview Deployment to see each difference",
        details,
      }
    : { status: "Pass", confidence: "direct", evidence: base, details };
}
/** Why a served file could not be read, without anything SAP wrote. */
function notServed(e: unknown): string {
  const text = e instanceof Error ? e.message : "";
  if (text === SSO) return "redirected, or answered with a sign-in page";
  if (text === PROXY_AUTH) return "a proxy asked for a sign-in";
  return /^(Missing authorization|Authentication)/.test(text)
    ? "not permitted"
    : "could not be read";
}
export async function servedFinding(
  s: ByteReader,
  bsp: string,
  dir: string,
  index: Index,
): Promise<Answer> {
  const files = [MANIFEST, PRELOAD].filter((n) => Object.hasOwn(index, n));
  if (!files.length)
    return {
      status: "Unknown",
      confidence: "none",
      evidence: "neither " + MANIFEST + " nor " + PRELOAD + " is on SAP",
      next: "Deploy the application first",
    };
  const same: string[] = [],
    other: string[] = [],
    unread: string[] = [];
  for (const n of files) {
    const path = servedPath(bsp, dir + n);
    try {
      const r = await s.read(path, "*/*");
      if (r.status === 404) unread.push(n + ": not served at " + path);
      else (digest(r.body) === index[n] ? same : other).push(n);
    } catch (e) {
      unread.push(n + ": " + notServed(e));
      // A refused sign-in must not be repeated (SA-15).
      break;
    }
  }
  const scope = " (standalone address, no debug sources, no Launchpad)";
  if (other.length)
    return {
      status: "Warning",
      confidence: "direct",
      evidence:
        other.join(" and ") + " served differs from the repository" + scope,
      next: "Check caching, routing or the application index",
      details: unread,
    };
  if (unread.length)
    return {
      status: "Unknown",
      confidence: same.length ? "direct" : "none",
      evidence: unread.join("; ") + scope,
      next: "Open the application in a browser and compare its version",
    };
  return {
    status: "Pass",
    confidence: "direct",
    evidence: same.join(" and ") + " served as in the repository" + scope,
  };
}
export function indexFinding(latest: Latest | undefined, bsp: string): Answer {
  const next = "Ask Basis to check " + REPORT + " for " + bsp;
  const unknown = (evidence: string): Answer => ({
    status: "Unknown",
    confidence: latest?.index ? "indirect" : "none",
    evidence,
    next,
  });
  if (!latest) return unknown("no FioriOps deployment recorded");
  const x = latest.index;
  if (!x) return unknown("the last deployment recorded no answer about it");
  if (x.state === "warning")
    return {
      status: "Warning",
      confidence: "indirect",
      evidence: (x.text ?? "the last request failed") + " (" + when(x.at) + ")",
      next,
    };
  return unknown(
    x.state === "recalculated"
      ? "Last request accepted by SAP at " +
          when(x.at) +
          "; freshness is not observable from here"
      : x.state === "off"
        ? "switched off by appIndex in fdm.config.json"
        : "this system does not offer the recalculation",
  );
}
type Manifest = { id: string; version: string; minUI5: string };
export function manifestOf(b: Buffer): Manifest | undefined {
  try {
    const m = JSON.parse(b.toString("utf8").replace(/^\uFEFF/, ""));
    const text = (x: unknown) =>
      typeof x === "string" ? plain(x.slice(0, 200), 60) : "";
    const min = m["sap.ui5"]?.dependencies?.minUI5Version;
    return {
      id: text(m["sap.app"]?.id),
      version: text(m["sap.app"]?.applicationVersion?.version),
      // Since manifest version 1.x a list, one per major version.
      minUI5: text(Array.isArray(min) ? min.map(text).join(" or ") : min),
    };
  } catch {
    return undefined;
  }
}
const parts = (v: string) => /^(\d+)\.(\d+)(?:\.(\d+))?/.exec(v)?.slice(1, 4);
function older(a: string, b: string) {
  const x = parts(a),
    y = parts(b);
  if (!x || !y) return undefined;
  for (let i = 0; i < 3; i++) {
    const d = Number(x[i] ?? 0) - Number(y[i] ?? 0);
    if (d) return d < 0;
  }
  return false;
}
/** `runtime` is never known today: no service that names it is confirmed. */
export function runtimeFinding(
  m: Manifest | undefined,
  runtime?: string,
): Answer {
  const next = "Ask Basis for the SAPUI5 version of this system";
  const unknown = (evidence: string, confidence: Answer["confidence"]) =>
    ({ status: "Unknown", confidence, evidence, next }) as const;
  if (!m) return unknown(MANIFEST + " on SAP cannot be read as JSON", "none");
  if (!m.minUI5)
    return unknown(MANIFEST + " names no minimum SAPUI5 version", "direct");
  if (!runtime)
    return unknown(
      "manifest needs " + m.minUI5 + "; runtime version not read",
      "direct",
    );
  const low = older(runtime, m.minUI5);
  if (low === undefined) return unknown("versions not comparable", "direct");
  return low
    ? {
        status: "Warning",
        confidence: "direct",
        evidence:
          "known incompatibility: runtime " +
          runtime +
          " is older than the required " +
          m.minUI5,
        next,
      }
    : unknown("minimum met; full compatibility is not established", "direct");
}
export function transportFinding(latest: Latest | undefined): Answer {
  const { request, pkg } = latest?.target ?? {};
  if (latest && (pkg ?? "").startsWith("$"))
    return {
      status: "Not applicable",
      confidence: "indirect",
      evidence: "local package " + pkg,
    };
  return {
    status: "Unknown",
    confidence: latest ? "indirect" : "none",
    evidence: !latest
      ? "no FioriOps deployment recorded"
      : request
        ? "the last deployment wrote into " + request + "; not checked on SAP"
        : "the last deployment names no request",
    next: request
      ? "Inspect Objects in the Transports view, or check request " +
        request +
        " in SE09 or SE10"
      : "Look up the requests of this application in SE09 or SE10",
  };
}

/** The five findings. Only the first can end the check with an error. */
export async function check(x: HealthInput) {
  const { bsp, reader: s, latest } = x;
  const advertised = (await s.get(discovery)).includes(FILESTORE_TERM);
  const now = await inventory(s, bsp, advertised, x.isCancelled);
  const at = () => x.now().toISOString();
  const findings: Finding[] = [
    {
      question: "Repository content",
      at: at(),
      ...repositoryFinding(now, bsp, advertised, x.expected),
    },
  ];
  // Each on its own: what one cannot read says nothing about the others.
  const add = async (question: string, f: () => Answer | Promise<Answer>) => {
    const a = await Promise.resolve()
      .then(f)
      .catch((): Answer => ({
        status: "Unknown",
        confidence: "none",
        evidence: "could not be read",
        next: "Run the check again, or Run SAP Diagnostics (Read-Only)",
      }));
    findings.push({ question, at: at(), ...a });
  };
  const manifest = Object.hasOwn(now.index, MANIFEST)
    ? await readFile(s, bsp, now.dir + MANIFEST).then(
        (r) => manifestOf(r.body),
        () => undefined,
      )
    : undefined;
  if (manifest?.id)
    (findings[0].details ??= []).unshift(
      "application " + manifest.id + " " + manifest.version,
    );
  await add("Served content", () => servedFinding(s, bsp, now.dir, now.index));
  await add("Application index", () => indexFinding(latest, bsp));
  await add("Runtime compatibility", () => runtimeFinding(manifest));
  await add("Transport recording", () => transportFinding(latest));
  return findings;
}
export function healthReport(head: string, findings: readonly Finding[]) {
  return (
    "# " +
    head +
    "\n\nRead-only check by FioriOps. Nothing on SAP was changed.\n" +
    findings
      .map(
        (f, i) =>
          "\n## " +
          (i + 1) +
          ". " +
          f.question +
          ": " +
          f.status +
          "\n\n" +
          f.evidence +
          ".\n\n- Confidence: " +
          f.confidence +
          "\n- Checked: " +
          when(f.at) +
          (f.next ? "\n- Next: " + f.next : "") +
          "\n" +
          (f.details ?? [])
            .map((d) => "- `" + d.replaceAll("`", "'") + "`\n")
            .join(""),
      )
      .join("")
  );
}
export function healthSummary(bsp: string, findings: readonly Finding[]) {
  const n = (s: Finding["status"]) =>
    findings.filter((f) => f.status === s).length;
  return (
    "Health of " +
    bsp +
    ": " +
    (["Pass", "Fail", "Warning", "Unknown", "Not applicable"] as const)
      .filter(n)
      .map((s) => n(s) + " " + s.toLowerCase())
      .join(" · ") +
    ". See the report."
  );
}

/** fdm.health, from a row of Applications or the palette. */
export async function health(c: Ctx, row?: Row) {
  const { ui, state } = c;
  const NONE = "No project: what is on SAP only";
  await notInDemo(c, row?.root);
  const roots = await c.roots();
  const chosen =
    (row?.root && roots.includes(row.root) ? row.root : undefined) ??
    (roots.length
      ? required(
          await ui.quickPick(
            [
              ...roots.map((r) => ({ label: appName(r), description: r })),
              { label: NONE, description: "" },
            ],
            { title: "Check the health of which application?" },
          ),
        ).description
      : "");
  const root = chosen || undefined;
  if (root) await notInDemo(c, root);
  const sel = root ? state.get<Selection>("sel" + root) : undefined;
  const p =
    (sel?.profile && c.profiles().find((q) => q.id === sel.profile)) ||
    (await choose(c));
  const known =
    (sel?.profile === p.id && sel.bsp) ||
    (root && state.get<string>("bsp" + p.id + root));
  const bsp = bspName(
    (known || (await input(ui, "BSP application to check on " + p.name)))
      .trim()
      .toUpperCase(),
  );
  const at: At = { system: p.url, client: p.client, bsp };
  const same = key(asTarget(at));
  const runs = state
    .get<Entry[]>("history", [])
    .filter((e) => key(e.target) === same);
  const base = root && state.get<Base>(key(asTarget(at), root));
  const verified = runs.find((e) => e.result === "Verified");
  let expected: HealthInput["expected"];
  if (base) {
    const LAST = "Last verified state from this workspace";
    const answer = required(
      await ui.quickPick([LAST, "SAP only"], {
        title: "Compare " + bsp + " with",
        ignoreFocusOut: true,
      }),
    );
    if (answer === LAST)
      expected = {
        index: base.index,
        when: verified
          ? "the deployment verified on " + when(verified.end ?? verified.start)
          : "the state FioriOps last agreed on with SAP",
      };
  }
  const reader = await c.session(p);
  const latest = verified ?? runs[0];
  const findings = await ui.progress(
    { title: "Checking " + bsp + " on " + p.name, cancellable: true },
    (_, token) =>
      check({
        bsp,
        expected,
        latest,
        reader,
        isCancelled: () => token.isCancellationRequested,
        now: () => new Date(),
      }),
  );
  const { host, hostname } = new URL(p.url);
  const now = new Date();
  const text = healthReport(
    bsp + " · " + p.name + " " + p.client + " · " + now.toLocaleString(),
    findings,
  );
  const file = await ui.saveReport(
    "fdm-health-" +
      bsp.replace(/\//g, "_").toLowerCase() +
      "-" +
      now.toISOString().replace(/[:.]/g, "-") +
      ".md",
    text
      .split("\n")
      .map((line) => scrub(line, [p.url, host, hostname, p.user]))
      .join("\n"),
  );
  ui.log("Health report • " + file);
  await ui.showDocument(file);
  ui.notify(
    "info",
    healthSummary(bsp, findings),
    ...(latest?.target.request
      ? [
          {
            label: "Inspect Objects",
            command: "fdm.inspectRequest",
            arg: {
              label: "",
              request: {
                system: p.url,
                client: p.client,
                number: latest.target.request,
              },
            },
          },
        ]
      : []),
    ...(root && expected && findings[0].status === "Warning"
      ? [
          {
            label: "Preview Deployment",
            command: "fdm.preview",
            arg: { label: "", root },
          },
        ]
      : []),
  );
}
