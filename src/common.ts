// When a common version is recorded and which conflicts can use one. The
// store itself is src/content.ts; nothing here can fail a deployment.
import { appId, type Files } from "./build";
import type { Base, Index } from "./core";
import type { Ctx } from "./deployment";
import type { Source } from "./config";
import { type Meta, type Scope, keeps } from "./content";
import type { Verdict } from "./sync";

/** Records the files that the project and SAP both hold now. */
export async function remember(
  c: Ctx,
  x: { scope: Scope; pkg: string; source: Source; files: Files },
  agreed: Index,
) {
  const app = appId(x.files);
  // Build files are output: there is nothing local to merge into.
  if (c.keep(x.scope.root) !== "on" || x.source !== "webapp" || !app) return;
  const meta: Meta = { pkg: x.pkg, app };
  await c.content.record(x.scope, meta, x.files, agreed).catch(() => {
    c.ui.log(
      "Common versions could not be stored. The deployment is not affected.",
    );
  });
}
/** The files changed here and on SAP whose common version is stored. */
export async function mergeable(
  c: Ctx,
  x: {
    scope: Scope;
    pkg: string;
    source: Source;
    files: Files;
    states: ReadonlyMap<string, Verdict>;
    base: Base | undefined;
  },
): Promise<ReadonlySet<string>> {
  const app = appId(x.files);
  if (c.keep(x.scope.root) !== "on" || x.source !== "webapp" || !app)
    return new Set();
  const names = [...x.states].flatMap(([n, s]) => {
    const b = x.files.get(n);
    return s.kind === "edit-edit" && b && keeps(n, b) ? [n] : [];
  });
  if (!names.length) return new Set();
  const has = await c.content
    .has(x.scope, { pkg: x.pkg, app })
    .catch(() => () => false);
  return new Set(names.filter((n) => has(n, x.base?.index[n])));
}
