// The demo's commands: open it, play a teammate, reset it.
import { readFileSync } from "node:fs";
import * as fs from "node:fs/promises";
import { dirname, join, sep } from "node:path";
import {
  type Files,
  digest,
  ensure,
  preload as PRELOAD,
  snapshot,
} from "./build";
import { type Index, key } from "./core";
import { DEMO, FOLDER, ONLY_DEMO, inDemo, onlyDemo } from "./demo";
import { type Ctx, dropPreview, history } from "./deployment";
import { appName, plural } from "./flow";
import { Shown, printable } from "./names";
import { sameApp } from "./retry";
import { cancel } from "./ui";

const APP = "zpurchase",
  CONTROLLER = "controller/Main.controller.js",
  FAILED = "The demo folder could not be created.";
const target = {
  system: "SIM",
  client: "000",
  user: "Developer",
  pkg: DEMO.pkg,
  bsp: DEMO.bsp,
  request: "",
};
/** The files a demo folder gets; bundles and answers stay in the extension. */
async function shipped(samples: string) {
  const found: string[] = ["fdm.config.json", "TUTORIAL.md"];
  const walk = async (dir: string) => {
    for (const e of await fs.readdir(join(samples, dir), {
      withFileTypes: true,
    }))
      if (e.isDirectory()) await walk(dir + "/" + e.name);
      else found.push(dir + "/" + e.name);
  };
  await walk("webapp");
  return found;
}
/** Try the Interactive Demo: always a new folder, in a new window. */
export async function playground(c: Ctx) {
  const base = join(c.storage, FOLDER);
  let folder: string;
  try {
    await fs.mkdir(base, { recursive: true });
    const taken = (await fs.readdir(base)).map(Number).filter(Number.isInteger);
    folder = join(base, String(Math.max(0, ...taken) + 1), APP);
    for (const n of await shipped(c.samples)) {
      const f = join(folder, n);
      await fs.mkdir(dirname(f), { recursive: true });
      await fs.writeFile(f, await fs.readFile(join(c.samples, n)), {
        flag: "wx",
      });
    }
  } catch (cause) {
    throw new Shown(FAILED, { cause });
  }
  c.ui.log("Demo folder • " + folder);
  await c.ui.openFolder(folder);
}
/** Opens the tutorial the first time a demo's window has it. */
export async function welcome(c: Ctx) {
  const [root] = await c.roots();
  if (!root || c.state.get("tutorial") || !(await onlyDemo(c))) return;
  await c.state.update("tutorial", true);
  await c.ui.open(join(root, "TUTORIAL.md"));
}
/** The demo of this window. */
async function demoRoot(c: Ctx) {
  for (const root of await c.roots()) {
    const canon = await c.canonical(root);
    if (inDemo(c, canon)) return { root, canon };
  }
  throw new Shown(ONLY_DEMO);
}
/** Demo: Simulate a Teammate's Change, in this window's simulated system. */
export async function teammate(c: Ctx) {
  const { root } = await demoRoot(c);
  const k = key(target);
  const index = c.state.get<Index>("remote" + k, {});
  ensure(
    Object.hasOwn(index, CONTROLLER),
    "Deploy the demo application first: step 2 of the tutorial.",
  );
  const remote = join(c.samples, "remote");
  const changed: Files = new Map([
    [CONTROLLER, readFileSync(join(remote, CONTROLLER))],
    [PRELOAD, readFileSync(join(remote, PRELOAD))],
  ]);
  const now = { ...index },
    bodies = { ...c.state.get<Record<string, string>>("bodies" + k, {}) };
  for (const [n, b] of changed) {
    now[n] = digest(b);
    bodies[n] = b.toString("base64");
  }
  await c.state.update("remote" + k, now);
  await c.state.update("bodies" + k, bodies);
  dropPreview(c);
  c.ui.changes([]);
  c.ui.notify(
    "info",
    "A teammate changed " +
      CONTROLLER +
      " in the simulated system. Go on with step 5 of the tutorial.",
    {
      label: "Preview Deployment",
      command: "fdm.preview",
      arg: { label: "", root },
    },
  );
}
/** Demo: Reset the Sample: its own files and its own simulated state only. */
export async function reset(c: Ctx) {
  const { root, canon } = await demoRoot(c);
  const names = await shipped(c.samples);
  const original = new Map(
    await Promise.all(
      names.map(
        async (n) => [n, await fs.readFile(join(c.samples, n))] as const,
      ),
    ),
  );
  const differ: string[] = [];
  for (const [n, b] of original) {
    const now = await fs.readFile(join(root, n)).catch(() => undefined);
    if (!now?.equals(b)) differ.push(n);
  }
  if (
    differ.length &&
    (await c.ui.modal(
      "Reset the demo?",
      plural(differ.length, "file") +
        " changed since the demo was opened: " +
        differ.map((n) => printable(n)).join(", ") +
        ". Your changes to " +
        (differ.length === 1 ? "it" : "them") +
        " are lost.",
      "Continue",
    )) !== "Continue"
  )
    throw cancel;
  for (const n of differ) {
    const f = join(root, n);
    let dir = root;
    for (const seg of n.split("/").slice(0, -1)) {
      dir = join(dir, seg);
      const st = await fs.lstat(dir).catch(() => undefined);
      if (!st) break;
      ensure(!st.isSymbolicLink(), "Linked local path: " + printable(n));
      ensure(st.isDirectory(), "Not a folder: " + printable(n));
      const real = await fs.realpath(dir);
      ensure(
        real === canon || real.startsWith(canon + sep),
        "Linked local path: " + printable(n),
      );
    }
    // Never through a link that was put in place of a file.
    await fs.rm(f, { force: true });
    await fs.mkdir(dirname(f), { recursive: true });
    await fs.writeFile(f, original.get(n)!, { flag: "wx" });
  }
  const others = [...(await snapshot(root)).files.keys()].filter(
    (n) => !original.has("webapp/" + n),
  );
  if (others.length)
    c.ui.log("Left as they are: " + others.map((n) => printable(n)).join(", "));
  await forgetDemo(c, root, canon);
  c.ui.changes([]);
  c.ui.notify("info", appName(root) + " is reset. Start with step 1 again.");
}
async function forgetDemo(c: Ctx, root: string, canon: string) {
  const { state } = c;
  const k = key(target),
    own = key(target, root);
  await state.update(
    "history",
    history(c).filter((e) => !sameApp(e, root, canon)),
  );
  await state.update(
    "catalog",
    state
      .get<{ label: string }[]>("catalog", [])
      .filter((x) => x.label !== DEMO.bsp),
  );
  for (const x of ["remote" + k, "bodies" + k, "sizes" + k, own])
    await state.update(x, undefined);
  for (const x of ["sel" + root, "ver" + root, "src" + own, "last" + own])
    await state.update(x, undefined);
  for (const x of [...c.status.keys()])
    if ((JSON.parse(x) as string[])[0] === canon) c.status.delete(x);
  c.reviews.delete(canon);
  c.built?.delete(canon);
  dropPreview(c);
}
