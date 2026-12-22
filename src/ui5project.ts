// The UI5 layout of a project, read as text: the source folder that ui5.yaml
// names, and whether a finished build may be reused. No code and no module of
// the project is loaded here. What the reader does not understand is not
// guessed: the folder is unknown and the build is not reused.
import * as fs from "node:fs/promises";
import { join } from "node:path";
import { Shown, safeSegment } from "./names";
import { Node, at, readSmall, text, tree } from "./yaml";

export type Layout = {
  /** The source folder, relative with "/"; absent when unknown. */
  web?: string;
  /** Why a finished build must not be reused; absent when it may be. */
  rebuild?: string;
};
export const WEB_OUTSIDE =
  "ui5.yaml: resources.configuration.paths.webapp must name an existing folder inside the project, spelled as on disk and reached without links.";
export const REBUILD = {
  yaml: "ui5.yaml is outside the YAML that FioriOps reads",
  project: "ui5.yaml does not define one plain application project",
  tasks: "ui5.yaml has custom build tasks",
  documents: "ui5.yaml defines extensions",
  workspace: "ui5-workspace.yaml is present or could not be checked",
  extends: "tsconfig.json extends another configuration",
  tsconfig:
    "a tsconfig file at the project root is not a readable regular file",
} as const;

/** The documents of a YAML text; undefined when one cannot be read. */
function documents(source: string): Node[] | undefined {
  const parts: string[][] = [[]];
  for (const l of source.split("\n")) {
    const line = l.trimEnd();
    if (/^(---|\.\.\.)( +#.*)?$/.test(line)) parts.push([]);
    // Content behind a marker, or a directive.
    else if (/^((---|\.\.\.)\s|%)/.test(line)) return undefined;
    else parts.at(-1)!.push(l);
  }
  try {
    return parts
      .filter((p) => p.some((l) => l.trim() && !l.trimStart().startsWith("#")))
      .map((p) => tree(p.join("\n")));
  } catch {
    return undefined;
  }
}
function must(ok: unknown): asserts ok {
  if (!ok) throw new Shown(WEB_OUTSIDE);
}
/** The source folder `raw` as a safe relative path of an existing folder. */
async function folder(root: string, raw: string) {
  const name = raw.replace(/^\.\//, "").replace(/\/+$/, "");
  must(name && !/^[a-zA-Z]:|^\/|\\/.test(name));
  const segs = name.split("/");
  must(segs.every(safeSegment));
  if (name === "webapp") return name;
  // A link at any segment, or a spelling that differs from the disk, gives
  // another real path.
  const real = await fs.realpath(join(root, ...segs)).catch(() => "");
  must(
    real === join(await fs.realpath(root), ...segs) &&
      (await fs.lstat(real)).isDirectory(),
  );
  return name;
}
/** Why the root tsconfig files rule out reusing a build, if they do. */
async function tsconfig(root: string) {
  let names: string[];
  try {
    names = (await fs.readdir(root)).filter((n) =>
      /^tsconfig.*\.json$/i.test(n),
    );
  } catch {
    return REBUILD.tsconfig;
  }
  for (const n of names.sort()) {
    const s = await readSmall(join(root, n));
    if (s === "missing") continue;
    if (typeof s === "string") return REBUILD.tsconfig;
    if (n === "tsconfig.json" && /"extends"|\\u/.test(s.toString("latin1")))
      return REBUILD.extends;
  }
}
const kindOf = (d: Node) => ({
  kind: text(at(d, "kind")),
  type: text(at(d, "type")),
});
/** Throws only a Shown error, for a source folder that is not safe. */
export async function layout(root: string): Promise<Layout> {
  const r = await readSmall(join(root, "ui5.yaml"));
  if (typeof r === "string") return { rebuild: REBUILD.yaml };
  let docs: Node[] | undefined, kinds: ReturnType<typeof kindOf>[];
  try {
    docs = documents(new TextDecoder("utf-8", { fatal: true }).decode(r));
    if (!docs) return { rebuild: REBUILD.yaml };
    kinds = docs.map(kindOf);
  } catch {
    return { rebuild: REBUILD.yaml };
  }
  const apps = kinds.flatMap((k, i) =>
    k.kind === undefined || k.kind === "project" ? [i] : [],
  );
  if (
    apps.length !== 1 ||
    kinds[apps[0]].type !== "application" ||
    kinds.some((k) => k.type === "project-shim")
  )
    return { rebuild: REBUILD.project };
  const app = docs[apps[0]];
  const paths = at(at(at(app, "resources"), "configuration"), "paths");
  let raw: string | undefined;
  try {
    raw = text(at(paths, "webapp"));
  } catch {
    must(false);
  }
  const web = raw === undefined ? "webapp" : await folder(root, raw);
  const tasks = at(at(app, "builder"), "customTasks");
  const rebuild =
    tasks && !(Array.isArray(tasks) && !tasks.length)
      ? REBUILD.tasks
      : docs.length > 1
        ? REBUILD.documents
        : (await absent(join(root, "ui5-workspace.yaml")))
          ? await tsconfig(root)
          : REBUILD.workspace;
  return rebuild ? { web, rebuild } : { web };
}
const absent = (file: string) =>
  fs.lstat(file).then(
    () => false,
    (e: NodeJS.ErrnoException) => e.code === "ENOENT",
  );
