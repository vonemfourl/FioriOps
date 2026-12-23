// The Transports view: the user's modifiable requests on the active
// connection, and whether SAP's own list shows a deployed application in the
// request it was sent with. Reads only; nothing here creates, changes or
// releases a request.
import { ensure } from "./build";
import { choose } from "./connections";
import {
  type Listing,
  type RequestEntry,
  REQUEST_RE,
  listRequests,
  transportCheck,
} from "./cts";
import { notInDemo, onlyDemo } from "./demo";
import type { Ctx, Entry } from "./deployment";
import { bspName, bspPackage } from "./filestore";
import { type Row, plural } from "./flow";
import { Shown, printable } from "./names";
import { type Profile, message } from "./session";
import { input, required } from "./ui";

export type Evidence = {
  cls:
    | "confirmed"
    | "missing from complete listing"
    | "partial evidence"
    | "unknown";
  why: string;
  where?: string;
};
export const SUBMITTED =
  "Passing the request number proves only that it was submitted with the deployment.";
export const byHand = (request: string) =>
  "Check request " +
  request +
  " in SE09 or SE10 (Display objects of the request and its tasks).";
/** What SAP's list says about one application in one request. */
export function classify(
  listing: Listing | undefined,
  request: string,
  bsp: string,
): Evidence {
  if (!listing)
    return { cls: "unknown", why: "the transport list could not be read" };
  const r = listing.requests.find((x) => x.number === request);
  if (!r)
    return {
      cls: "unknown",
      why: listing.complete
        ? "not in your list of modifiable requests (released, owned by someone else, or not listed)"
        : "not in the part of the list that was read",
    };
  const all = [r, ...r.tasks];
  const at = (x: { number: string }) =>
    (x === r ? "request " : "task ") + x.number;
  const whole = all.find((x) =>
    x.objects?.some(
      (o) => o.pgmid === "R3TR" && o.type === "WAPA" && o.name === bsp,
    ),
  );
  if (whole && listing.complete)
    return {
      cls: "confirmed",
      why: "R3TR WAPA " + bsp + " in " + at(whole),
      where: whole.number,
    };
  const part = all.find((x) =>
    x.objects?.some(
      (o) =>
        o.pgmid === "LIMU" &&
        // Parts are listed as the application's name, padded, and the part's.
        (o.name === bsp || new RegExp("^" + bsp + "[ /]").test(o.name)),
    ),
  );
  if (whole)
    return {
      cls: "partial evidence",
      why:
        "R3TR WAPA " + bsp + " in " + at(whole) + ", in a list not read whole",
      where: whole.number,
    };
  if (part)
    return {
      cls: "partial evidence",
      why: "only parts of " + bsp + " are listed, in " + at(part),
      where: part.number,
    };
  if (!listing.complete)
    return { cls: "partial evidence", why: "the list was not read whole" };
  const bare = r.tasks.filter((x) => !x.objects);
  if (bare.length || (!r.objects && !r.tasks.length))
    return {
      cls: "partial evidence",
      why: bare.length
        ? "no objects are listed for task " + bare[0].number
        : "no objects are listed for the request",
    };
  return {
    cls: "missing from complete listing",
    why: "R3TR WAPA " + bsp + " is not listed in the request or its tasks",
  };
}
export const evidenceText = (request: string, e: Evidence) =>
  e.cls +
  " · " +
  e.why +
  (e.cls === "confirmed" ? "." : ". " + byHand(request));

/** One request of one system and client; the row commands get it. */
export type RequestRef = { system: string; client: string; number: string };
const same = (e: Entry, r: RequestRef) =>
  e.target.system === r.system &&
  e.target.client === r.client &&
  e.target.request === r.number;
const refId = (r: RequestRef) => JSON.stringify([r.system, r.client, r.number]);
const profileOf = (c: Ctx, r: Pick<RequestRef, "system" | "client">) => {
  const list = c
    .profiles()
    .filter((p) => p.url === r.system && p.client === r.client);
  return list.find((p) => p.id === c.g.get("active")) ?? list[0];
};
/** The connection the view shows; undefined: none, or the user must choose. */
export function activeProfile(c: Ctx): Profile | undefined {
  const list = c.profiles(),
    id = c.g.get("active");
  // One that was chosen and is gone is never replaced by another unasked.
  if (id !== undefined) return list.find((p) => p.id === id);
  return list.length === 1 ? list[0] : undefined;
}
type Loaded = { conn: string; at: number; listing?: Listing; failed?: string };
export class Transports {
  private loaded: Loaded | undefined;
  private loading: Promise<void> | undefined;
  /** Lists read to inspect, by connection. Memory only. */
  private lists = new Map<string, Loaded>();
  private found = new Map<string, { bsp: string; e: Evidence }[]>();
  constructor(
    private c: Ctx,
    /** Tells the view that its rows changed. */
    private changed: () => void,
  ) {}
  private async read(p: Profile): Promise<Loaded> {
    const at = Date.now();
    const s = await this.c.session(p);
    return { conn: p.id, at, listing: await listRequests(s, p.user) };
  }
  /** A failure is shown in place of the list, never as an empty one. */
  private async attempt(p: Profile): Promise<Loaded> {
    return this.read(p).catch((e) => ({
      conn: p.id,
      at: Date.now(),
      failed: e instanceof Shown ? e.message : message(e),
    }));
  }
  /** The first look at the view, or Refresh. */
  async load(force = false) {
    const p = activeProfile(this.c);
    if (!p || (this.loaded && !force)) return;
    this.loading ??= (async () => {
      const x = await this.attempt(p);
      this.loaded = x;
      this.lists.set(p.id, x);
      this.found.clear();
      if (x.failed) this.c.ui.log("Transports: " + x.failed);
    })().finally(() => (this.loading = undefined));
    await this.loading;
  }
  async refresh() {
    if (!(await onlyDemo(this.c))) await this.load(true);
    this.changed();
  }
  /** Rows of the view; the first call signs in and reads the list. */
  async rows(): Promise<Row[]> {
    if (await onlyDemo(this.c))
      return [{ label: "The demo uses Simulation only", icon: "info" }];
    await this.load();
    return [...this.requests(), ...this.deployments()];
  }
  private requests(): Row[] {
    const { c, loaded: x } = this;
    const p = activeProfile(c);
    if (!p)
      return c.profiles().length
        ? [
            {
              label: "Choose the connection to list",
              description: "Manage SAP Connections › Select active",
              icon: "plug",
              command: "fdm.manage",
            },
          ]
        : [
            {
              label: "Add an SAP connection first",
              icon: "plug",
              command: "fdm.add",
            },
          ];
    const on = p.name + " " + p.client;
    const refresh = { icon: "refresh", command: "fdm.transports" };
    if (!x || x.conn !== p.id)
      return [
        {
          label: "The active connection is now " + on,
          description: "Refresh to list its requests",
          ...refresh,
        },
      ];
    const head: Row = {
      label: "Your modifiable requests on " + on,
      description: "candidate SAP service, not live-tested",
      icon: "info",
    };
    if (x.failed || !x.listing)
      return [
        head,
        {
          label: "The requests could not be listed",
          description: x.failed,
          tooltip:
            (x.failed ?? "") + "\nLook them up in SE09 or SE10, or Refresh.",
          ...refresh,
          icon: "warning",
        },
      ];
    const { requests, complete, dropped } = x.listing;
    const own = requests.filter((r) => r.modifiable);
    const ref = (r: RequestEntry) => ({
      system: p.url,
      client: p.client,
      number: r.number,
    });
    return [
      head,
      ...(this.deployedSince(x, p)
        ? [{ label: "Deployed since loading · Refresh", ...refresh }]
        : []),
      ...(own.length
        ? own.map((r) => requestRow(r, ref(r)))
        : [{ label: "No modifiable requests", icon: "circle-slash" }]),
      ...(complete
        ? []
        : [
            {
              label: "The list is longer than what is shown",
              description: "see SE09 or SE10",
              icon: "warning",
            },
          ]),
      ...(dropped
        ? [
            {
              label:
                (dropped === 1 ? "1 entry" : dropped + " entries") +
                " with an unexpected number " +
                (dropped === 1 ? "was" : "were") +
                " left out",
              icon: "warning",
            },
          ]
        : []),
    ];
  }
  private deployedSince(x: Loaded, p: Profile) {
    return this.c.state
      .get<Entry[]>("history", [])
      .some(
        (e) =>
          e.target.request &&
          e.target.system === p.url &&
          e.target.client === p.client &&
          Date.parse(e.end ?? e.start) > x.at,
      );
  }
  /** What History knows: system and client, request, application. */
  private deployments(): Row[] {
    const systems = new Map<string, Map<string, Map<string, number>>>();
    const refs = new Map<string, RequestRef>();
    for (const { target: t } of this.c.state.get<Entry[]>("history", [])) {
      if (!t.request || t.system === "SIM") continue;
      const ref = { system: t.system, client: t.client, number: t.request };
      const sys = JSON.stringify([t.system, t.client]);
      refs.set(refId(ref), ref);
      const requests = systems.get(sys) ?? new Map();
      systems.set(sys, requests);
      const apps = requests.get(refId(ref)) ?? new Map();
      requests.set(refId(ref), apps);
      apps.set(t.bsp, (apps.get(t.bsp) ?? 0) + 1);
    }
    if (!systems.size) return [];
    return [
      {
        label: "FioriOps deployments",
        description: "from History, not from SAP",
        icon: "history",
        expanded: true,
        children: [...systems].map(([sys, requests]) => {
          const [system, client] = JSON.parse(sys) as string[];
          const p = profileOf(this.c, { system, client });
          let host = system;
          try {
            host = new URL(system).host;
          } catch {}
          return {
            label: p ? p.name + " " + client : host + " " + client,
            description: p ? undefined : "connection removed",
            icon: "server",
            expanded: true,
            children: [...requests].map(([id, apps]) => ({
              label: refs.get(id)!.number,
              icon: "package",
              context: p ? "request" : "request offline",
              request: refs.get(id),
              children: [...apps].map(([bsp, n]) => {
                const e = this.found.get(id)?.find((f) => f.bsp === bsp)?.e;
                return {
                  label: bsp,
                  description: e
                    ? e.cls + " · " + e.why
                    : plural(n, "run") + " · not checked on SAP",
                  tooltip: e
                    ? evidenceText(refs.get(id)!.number, e) + "\n" + SUBMITTED
                    : SUBMITTED,
                  icon:
                    e?.cls === "confirmed" ? "pass" : e ? "question" : "file",
                };
              }),
              expanded: this.found.has(id),
            })),
          };
        }),
      },
    ];
  }
  /** Is each application deployed with this request listed in it? */
  async inspect(row?: Row) {
    const { c } = this;
    await notInDemo(c);
    const ref = row?.request;
    if (!ref || !REQUEST_RE.test(ref.number)) return;
    const p = profileOf(c, ref);
    ensure(p, "Add a connection to this system first");
    const apps = [
      ...new Set(
        c.state
          .get<Entry[]>("history", [])
          .filter((e) => same(e, ref))
          .map((e) => e.target.bsp),
      ),
    ];
    let x = this.lists.get(p.id);
    // Loaded once, but again when something was deployed since.
    if (!x?.listing || this.deployedSince(x, p)) {
      x = await c.ui.progress(
        { title: "Reading transport requests on " + p.name },
        () => this.attempt(p),
      );
      this.lists.set(p.id, x);
      if (this.loaded?.conn === p.id) this.loaded = x;
    }
    const found = apps.map((bsp) => ({
      bsp,
      e: x.failed
        ? { cls: "unknown" as const, why: x.failed.replace(/\.$/, "") }
        : classify(x.listing, ref.number, bsp),
    }));
    this.found.set(refId(ref), found);
    this.changed();
    c.ui.explain(
      "Request " + ref.number + " on " + p.name + " " + p.client,
      (found.length
        ? found
            .map((f) => f.bsp + ": " + evidenceText(ref.number, f.e))
            .join("\n\n")
        : "No FioriOps deployment in History used this request.") +
        "\n\n" +
        SUBMITTED +
        " The list is a candidate SAP service, not live-tested.",
    );
  }
  async copy(row?: Row) {
    const n = row?.request?.number;
    if (!n || !REQUEST_RE.test(n)) return;
    await this.c.ui.copy(n);
    this.c.ui.notify("info", n + " copied.");
  }
  /** The runs recorded with a request; nothing is sent to SAP. */
  async history(row?: Row) {
    const { c } = this;
    const ref = row?.request;
    if (!ref || !REQUEST_RE.test(ref.number)) return;
    const runs = c.state
      .get<Entry[]>("history", [])
      .filter((e) => same(e, ref));
    if (!runs.length) {
      c.ui.notify("info", "No FioriOps deployment used " + ref.number + ".");
      return;
    }
    const { e } = required(
      await c.ui.quickPick(
        runs.map((e) => ({
          label: e.target.bsp + " · " + e.result,
          description: e.mode + " · " + new Date(e.start).toLocaleString(),
          e,
        })),
        { title: "Deployments with " + ref.number },
      ),
    );
    c.ui.log(
      [
        "Run " + e.id + " · " + e.target.bsp + " · " + e.result,
        ...e.completed.map((n) => "  " + printable(n)),
      ].join("\n"),
    );
    c.ui.showView("fdm3");
  }
}
function requestRow(r: RequestEntry, request: RequestRef): Row {
  const objects = (x: Pick<RequestEntry, "objects">) =>
    (x.objects ?? [])
      .filter((o) => o.type === "WAPA")
      .map((o) => ({
        label: o.name,
        description: o.pgmid + " " + o.type,
        icon: "file",
      }));
  return {
    label: r.number,
    description: [r.desc, r.target && "target " + r.target, "modifiable"]
      .filter(Boolean)
      .join(" · "),
    tooltip:
      [r.number, r.desc, r.owner].filter(Boolean).join("\n") +
      "\nnumber, description, owner, target, status: SAP transport list",
    icon: "package",
    context: "request",
    request,
    children: [
      ...r.tasks.map((t) => ({
        label: t.number,
        description: "task of " + (t.owner || "an unknown user"),
        icon: "checklist",
        children: objects(t),
      })),
      ...objects(r),
    ],
  };
}

/** Check BSP Transport Lock: one read and one check, nothing changed. */
export async function checkLock(c: Ctx) {
  const { ui } = c;
  await notInDemo(c);
  const p = activeProfile(c) ?? (await choose(c));
  const on = p.name + " " + p.client;
  const bsp = bspName(
    (await input(ui, "BSP application to check on " + on)).trim().toUpperCase(),
  );
  const s = await c.session(p);
  const text = await ui.progress(
    { title: "Checking " + bsp + " on " + on },
    async () => {
      const pkg = await bspPackage(s, bsp);
      if (!pkg) return bsp + " was not found on " + on + ".";
      const found = await transportCheck(s, pkg, bsp);
      const { locked } = found;
      return (
        "Package: " +
        pkg +
        "\n" +
        (found.local
          ? "Local package: changes are not recorded in a request."
          : locked
            ? "Locked in " +
              locked.number +
              " · " +
              locked.text +
              " · owner " +
              locked.owner
            : "No transport lock.")
      );
    },
  );
  ui.explain(bsp + " on " + on, text + "\n\nNothing on SAP was changed.");
}
