// SAP connections: add, edit, reauthenticate, delete, test, and the
// read-only diagnostics. Passwords go to the editor's secret storage only.
// Headless: the editor is reached through Ui.
import { randomUUID } from "node:crypto";
import { Cancelled, ensure, snapshot, Files } from "./build";
import { diagnose as report } from "./diagnostics";
import { bspName } from "./filestore";
import {
  discovery,
  Profile,
  SapSession,
  stillSaved,
  validate,
  fieldError,
} from "./session";
import { Ctx, forgetPreview } from "./deployment";
import { invalidate } from "./surface";
import { confirm, input, pick, required } from "./ui";

/** The editor's secret storage: one password per connection id. */
export type Secrets = {
  get(id: string): PromiseLike<string | undefined>;
  store(id: string, value: string): PromiseLike<void>;
  delete(id: string): PromiseLike<void>;
};
export async function choose(c: Ctx) {
  const items = c.profiles().map((p) => ({
    label: p.name + " " + p.client,
    description: new URL(p.url).host + " · " + p.user,
    p,
  }));
  ensure(items.length, "Add a connection first");
  return required(
    await c.ui.quickPick(items, { title: "Choose SAP connection" }),
  ).p;
}
/** Drop one connection's comparison content and close its comparisons. */
async function forget(c: Ctx, conn: string) {
  c.cache.clear(conn);
  invalidate(c, "connection changed or removed", (p) => p.conn === conn);
  for (const [k, r] of c.reviews) if (r.conn === conn) forgetPreview(c, k);
  await c.ui.closeComparisons(conn);
}
/**
 * The global keys of a connection that is deleted or replaced by an edit
 * (which gives it a new id): its packages, their requests and, if it was
 * the active one, the active mark. Workspace keys are per workspace and
 * not read for a missing connection.
 */
async function dropKeys(c: Ctx, conn: string) {
  const { g } = c;
  for (const pkg of g.get<string[]>("pkgs" + conn, []))
    await g.update("req" + conn + pkg, undefined);
  await g.update("pkgs" + conn, undefined);
  if (g.get("active") === conn) await g.update("active", undefined);
}
/**
 * Takes a connection off the list and sees that it stays off: in CI a deleted
 * one was back a moment later, as if the editor's late notice of an earlier
 * save had replaced the list. Its id is never given again, so this window
 * does not list it any more whatever comes back.
 */
async function removed(c: Ctx, conn: string) {
  const { g } = c;
  for (let quiet = 0, i = 0; quiet < 3 && i < 20; i++) {
    const saved = g.get<Profile[]>("connections", []);
    if (saved.some((x) => x.id === conn) || g.get("active") === conn) {
      quiet = 0;
      await g.update(
        "connections",
        saved.filter((x) => x.id !== conn),
      );
      await dropKeys(c, conn);
    } else quiet++;
    c.gone.add(conn);
    await new Promise((r) => setTimeout(r, 50));
  }
}
export async function manage(c: Ctx, op: string) {
  const { ui, g, secrets } = c;
  const p = op === "add" ? undefined : await choose(c);
  const action = p
    ? await pick(ui, p.name, [
        "Select active",
        "Edit",
        "Reauthenticate",
        "Delete",
        "Refresh capabilities",
      ])
    : "Add";
  if (p) {
    if (action === "Select active") return g.update("active", p.id);
    if (action === "Delete") {
      await confirm(
        ui,
        "Delete the connection " + p.name + "?",
        "Its password is deleted from this computer. Nothing changes on SAP, and the history stays.",
      );
      await forget(c, p.id);
      await dropKeys(c, p.id);
      await secrets.delete(p.id);
      return removed(c, p.id);
    }
    if (action === "Reauthenticate") {
      const password = await input(ui, "SAP password", "", true);
      await forget(c, p.id);
      return secrets.store(p.id, password);
    }
    if (action === "Refresh capabilities") return diagnose(c, p);
  }
  const next = await profileOf(c, p);
  await secrets.store(
    next.id,
    await step(
      c,
      p,
      8,
      "name",
      "Password for " +
        next.user +
        " on " +
        next.url +
        ". Kept in VS Code secret storage, never in a file. Nothing is sent to SAP until you preview, deploy or import.",
      "",
      "",
      false,
      true,
    ),
  );
  await g.update("connections", [
    next,
    ...c.profiles().filter((x) => x.id !== p?.id),
  ]);
  await g.update("active", next.id);
  if (p) {
    c.gone.add(p.id);
    await forget(c, p.id);
    await dropKeys(c, p.id);
    await secrets.delete(p.id);
  }
  ui.notify("info", "Saved " + next.name + " " + next.client + ".", {
    label: "Test SAP Connection",
    command: "fdm.test",
  });
}
/** One box per field, numbered, with an example and a check while typing. */
async function step(
  c: Ctx,
  p: Profile | undefined,
  n: number,
  field: keyof Profile,
  prompt: string,
  placeHolder: string,
  value = "",
  optional = false,
  password = false,
) {
  const x = required(
    await c.ui.inputBox({
      title:
        (p ? "Edit SAP Connection" : "Add SAP Connection") + " (" + n + "/8)",
      prompt,
      placeHolder,
      value,
      password,
      ignoreFocusOut: true,
      validateInput: (x) =>
        optional && !x.trim() ? undefined : fieldError(field, x),
    }),
  );
  return password ? x : x.trim(); // a password is taken as typed
}
/** Fields 1 to 7 of a new or edited connection. */
async function profileOf(c: Ctx, p: Profile | undefined) {
  const next: Profile = {
    id: randomUUID(),
    name: await step(
      c,
      p,
      1,
      "name",
      "A name for this system, shown in the list. Sign-in is by user name and password only; SSO and client certificates are not supported yet.",
      "DEV 100 (development)",
      p?.name,
    ),
    url: await step(
      c,
      p,
      2,
      "url",
      "The system's HTTPS address, as in the browser for SAP GUI for HTML or the Launchpad, without the path.",
      "https://sap.example.com:44300",
      p?.url,
    ),
    client: await step(
      c,
      p,
      3,
      "client",
      "The SAP client you log on to.",
      "100",
      p?.client,
    ),
    sid: await step(
      c,
      p,
      4,
      "sid",
      "Optional: the system ID, shown in the list only. Leave empty to skip.",
      "DEV",
      p?.sid,
      true,
    ),
    user: await step(
      c,
      p,
      5,
      "user",
      "Your SAP user name.",
      "DEVELOPER",
      p?.user,
    ),
    timeout: Number(
      await step(
        c,
        p,
        6,
        "timeout",
        "How long to wait for one answer from SAP, in milliseconds.",
        "15000",
        String(p?.timeout ?? 15000),
      ),
    ),
    ca: await step(
      c,
      p,
      7,
      "ca",
      "Optional: a PEM file with your company's root certificate, if the system's certificate is not trusted by default. Leave empty to skip.",
      "C:\\certs\\company-root.pem",
      p?.ca,
      true,
    ),
  };
  validate(next);
  return next;
}
export async function session(c: Ctx, p: Profile) {
  const secret = await c.secrets.get(p.id);
  ensure(secret, NO_PASSWORD);
  return new SapSession(p, secret, () => stillSaved(c, p));
}
export const NO_PASSWORD =
  "No password is stored for this connection. Choose Reauthenticate to enter it.";
export async function diagnose(c: Ctx, p: Profile) {
  const lines = await (await session(c, p)).probe();
  for (const line of lines) c.ui.log(line);
  // The first line is ADT itself; the others only describe the system.
  const name = p.name + " " + p.client;
  const adt = lines[0].slice(discovery.length + 1);
  if (!adt.startsWith("OK"))
    c.ui.notify(
      "warn",
      "Not connected to " + name + ": " + adt + ".",
      { label: "Manage SAP Connections", command: "fdm.manage" },
      { label: "View Log", command: "fdm.logs" },
    );
  else if (!adt.includes("filestore-ui5-bsp"))
    c.ui.notify(
      "warn",
      "Connected to " +
        name +
        ", but the system does not list the service for UI5 files. Run SAP Diagnostics for details.",
      { label: "View Log", command: "fdm.logs" },
    );
  else c.ui.notify("info", "Connected to " + name + ".");
}
export async function deepDiagnostics(c: Ctx, p: Profile) {
  const { ui } = c;
  const bsp = (
    required(
      await ui.inputBox({
        prompt: "Existing BSP application to inspect read-only (blank to skip)",
        ignoreFocusOut: true,
      }),
    ) ?? ""
  )
    .trim()
    .toUpperCase();
  if (bsp) bspName(bsp);
  let local: Files | undefined;
  if (bsp) {
    const roots = await c.roots();
    const root = required(
      await ui.quickPick(["No local comparison", ...roots], {
        title: "Compare remote bytes with local project",
        ignoreFocusOut: true,
      }),
    );
    if (root !== "No local comparison") local = (await snapshot(root)).files;
  }
  const s = await session(c, p);
  let stopped = false;
  const go = () => {
    if (stopped) throw new Cancelled();
  };
  const reader: Parameters<typeof report>[0] = {
    get: async (path) => (go(), s.get(path)),
    read: async (...a) => (go(), s.read(...a)),
  };
  const result = await ui.progress(
    { title: "Read-only SAP diagnostics", cancellable: true },
    (_, token) => {
      token.onCancellationRequested(() => (stopped = true));
      return report(reader, {
        bsp: bsp || undefined,
        local,
        secrets: [p.url, new URL(p.url).host, new URL(p.url).hostname, p.user],
      });
    },
  );
  go();
  const file = await ui.saveReport(
    "fdm-diagnostics-" + result.generated.replace(/[:.]/g, "-") + ".json",
    JSON.stringify({ client: p.client, sid: p.sid, ...result }, null, 2),
  );
  ui.reveal();
  ui.log("Diagnostic report • " + file);
  await ui.showDocument(file);
}
