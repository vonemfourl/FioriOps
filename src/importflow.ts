// Import a BSP application from SAP into a new local folder. Reads only on
// SAP. Headless: the editor is reached through Ui.
import { join, sep } from "node:path";
import { check, ensure, hash, Cancelled, snapshot } from "./build";
import { remember } from "./common";
import { Base, key } from "./core";
import { NO_SYSTEM, inDemo, notInDemo } from "./demo";
import { bspName, listApps, AppEntry, FILESTORE_TERM } from "./filestore";
import { importBsp } from "./importer";
import { printable } from "./names";
import { Profile, SapSession, discovery } from "./session";
import { Ctx, Handoff } from "./deployment";
import { cancel, confirm, input, required } from "./ui";

/** The application list of one connection, kept for this long. */
const APP_CACHE_MS = 10 * 60 * 1000;
export type Catalogue = Map<string, { at: number; apps: AppEntry[] }>;
async function catalogue(c: Ctx, s: SapSession, p: Profile, reload: boolean) {
  const hit = c.apps.get(p.id);
  if (hit && !reload && Date.now() - hit.at < APP_CACHE_MS) return hit.apps;
  const apps = await listApps(s);
  c.apps.set(p.id, { at: Date.now(), apps });
  return apps;
}
/** Web IDE-style picker: searchable list of the system's BSP applications. */
async function chooseRemoteApp(c: Ctx, s: SapSession, p: Profile) {
  const { ui } = c;
  const RELOAD = "$(refresh) Reload application list";
  const BY_NAME = "$(edit) Enter a BSP name…";
  for (let reload = false; ; reload = true) {
    const items = catalogue(c, s, p, reload).then((apps) => [
      { label: RELOAD, alwaysShow: true },
      { label: BY_NAME, alwaysShow: true },
      { label: "", kind: ui.separator },
      ...apps.map((a) => ({ label: a.name, detail: a.description })),
    ]);
    const choice = required(
      await ui.quickPick(items, {
        title:
          "Import application from SAPUI5 ABAP Repository • " +
          p.name +
          " " +
          p.client,
        placeHolder: "Search by BSP name or description",
        matchOnDetail: true,
        ignoreFocusOut: true,
      }),
    );
    if (choice.label === RELOAD) continue;
    if (choice.label === BY_NAME)
      return (await input(ui, "BSP application name")).trim().toUpperCase();
    return choice.label;
  }
}
export async function importApp(c: Ctx, p: Profile) {
  const { ui, state, g } = c;
  await notInDemo(c);
  const s = await c.session(p);
  const bsp = await chooseRemoteApp(c, s, p);
  bspName(bsp);
  const parent = required(
    await ui.chooseFolder({
      openLabel: "Import into this folder",
      title: "Parent folder for the imported application",
    }),
  )[0];
  check(parent, "Choose a folder");
  ensure(!inDemo(c, (await c.canonical(parent)) + sep), NO_SYSTEM);
  const folder = join(parent, bsp.replace(/\//g, "_").toLowerCase());
  await confirm(
    ui,
    "Import " + bsp + "?",
    "Reads every file of " +
      bsp +
      " from " +
      p.name +
      " (read-only) into a new folder:\n" +
      folder +
      "\nNothing on SAP is changed. Existing local files are never overwritten.",
  );
  const advertised = (await s.get(discovery)).includes(FILESTORE_TERM);
  const r = await Promise.resolve(
    ui.progress(
      { title: "Importing " + bsp, cancellable: true },
      (progress, token) =>
        importBsp(
          s,
          bsp,
          advertised,
          folder,
          (done, total) => progress.report({ message: done + "/" + total }),
          undefined,
          () => token.isCancellationRequested,
        ),
    ),
  ).catch((e) => {
    if (!(e instanceof Cancelled)) throw e;
    ui.log("Import of " + bsp + " cancelled. What was written was removed.");
    throw cancel;
  });
  // The imported bytes are exactly the remote state: record them as the
  // baseline so the first Incremental deployment sends only real changes.
  const target = {
    system: p.url,
    client: p.client,
    user: p.user,
    pkg: "",
    bsp,
    request: "",
  };
  await state.update(key(target, folder), {
    index: r.index,
    build: "",
    folder: r.dir,
  } satisfies Base);
  await state.update("bsp" + p.id + folder, bsp);
  // The folder may open in another window or workspace, with another
  // workspace state: the baseline waits there for it (see targetKeys()).
  await g.update("handoff" + hash(await c.canonical(folder)), {
    system: p.url,
    client: p.client,
    bsp,
    index: r.index,
    folder: r.dir,
    ts: Date.now(),
  } satisfies Handoff);
  if (c.keep() === "on") {
    const files = await snapshot(folder).then(
      (x) => x.files,
      () => new Map<string, Buffer>(),
    );
    const scope = {
      root: await c.canonical(folder),
      system: p.url,
      client: p.client,
      bsp,
    };
    await remember(c, { scope, pkg: "", source: "webapp", files }, r.index);
  }
  ui.reveal();
  ui.log(
    [
      "Imported " + bsp + " • " + r.files + " files • " + r.bytes + " bytes",
      "Folder • " + folder,
      r.generated.length
        ? "Generated • " + r.generated.join(", ") + " (run npm install)"
        : "No manifest.json with sap.app.id: add ui5.yaml and package.json yourself",
      r.skipped.length
        ? "Not imported • " +
          r.skipped.map((n) => printable(n, 60)).join(", ") +
          " (settings files of SAP's repository tooling; they stay on SAP)"
        : "",
      r.tools.length
        ? "Not imported • " +
          r.tools.map((n) => printable(n, 60)).join(", ") +
          " (files local tools would read as configuration or run; they stay on SAP)"
        : "",
      r.dir
        ? "Folder on SAP • " +
          bsp +
          "/" +
          r.dir +
          " holds the application; it was imported into webapp/" +
          (r.outside.length
            ? ". Not imported • " +
              r.outside.map((n) => printable(n, 60)).join(", ") +
              " (beside it on SAP; they stay there)"
            : "")
        : "",
      r.built
        ? "Note • The BSP contains build output (-dbg.js files). Its JS files are likely minified; originals are not stored on SAP."
        : "",
    ]
      .filter(Boolean)
      .join("\n"),
  );
  await ui.offerFolder("Imported " + bsp + " • " + r.files + " files", folder);
}
