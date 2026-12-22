// Start Fresh: forget the choices remembered in this workspace and, if
// asked, the Simulation's data. Uninstalling the extension keeps its
// workspace state, so this is the way back to a first run. Local state
// only: nothing is sent to SAP, and connections, passwords, and the
// baselines and History of SAP systems stay.
import { key } from "./core";
import { Ctx, Entry, history } from "./deployment";
import { confirm, required, Store } from "./ui";

/** Remembered target, source, request and BSP: workspace state prefixes. */
const CHOICES = ["sel", "src", "last", "bsp"];
const SIM = { system: "SIM", client: "000" };

export async function startFresh(c: Ctx) {
  const { ui, state } = c;
  const all = required(
    await ui.quickPick(
      [
        {
          label: "Remembered choices",
          description:
            "the system, BSP, package and source each application used last",
          sim: false,
        },
        {
          label: "Remembered choices and Simulation",
          description:
            "also the simulated BSPs, packages, transport requests and history",
          sim: true,
        },
      ],
      { title: "What should FioriOps forget in this workspace?" },
    ),
  ).sim;
  await confirm(
    ui,
    "Forget " +
      (all ? "remembered choices and Simulation" : "remembered choices") +
      "?",
    "The next Preview or Deploy asks for the system, the BSP and the source again. Nothing is sent to SAP; connections, passwords, and the deployment records of SAP systems stay.",
  );
  const gone = forgettable(state, all ? await c.roots() : []);
  for (const k of gone) await state.update(k, undefined);
  if (all)
    await state.update(
      "history",
      history(c).filter((h: Entry) => h.target.system !== SIM.system),
    );
  c.preview = undefined;
  c.planned = undefined;
  c.reviews.clear();
  c.built?.clear();
  c.builds?.clear();
  c.status.clear();
  ui.log("Start Fresh: " + gone.length + " remembered entries forgotten.");
  ui.notify(
    "info",
    all
      ? "Remembered choices and Simulation forgotten. The next run asks again."
      : "Remembered choices forgotten. The next run asks again.",
  );
}

/**
 * The workspace state keys to forget: the remembered choices and, given the
 * roots, every key of the simulated BSPs, packages and requests. A key of a
 * target is a hex hash, so it never starts like a remembered choice.
 */
export function forgettable(state: Store, roots: readonly string[]) {
  const keys = state.keys?.() ?? [];
  const out = keys.filter((k) => CHOICES.some((p) => k.startsWith(p)));
  if (!roots.length) return out;
  const sim = state.get<{ label: string }[]>("catalog", []);
  for (const { label: bsp } of sim) {
    const t = { ...SIM, bsp, user: "", pkg: "", request: "" };
    out.push("remote" + key(t), "bodies" + key(t), "sizes" + key(t));
    for (const r of roots) out.push(key(t, r));
  }
  out.push("catalog", "requests");
  return [...new Set(out)].filter((k) => keys.includes(k));
}
