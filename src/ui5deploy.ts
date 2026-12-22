// The deployment target that the SAP Fiori generator writes to
// <app root>/ui5-deploy.yaml, read as proposals for the wizard:
//   builder.customTasks[name = deploy-to-abap].configuration
//     target.url, target.client
//     app.name, app.package, app.description, app.transport
// Nothing else leaves this file. The values of credential keys (DROPPED) and
// of `destination` are thrown away while the text is parsed, and no note or
// error holds text from the file: only fixed words, key names, line numbers.
// The YAML subset and its limits are those of yaml.ts.
import * as path from "node:path";
import { DEPLOY_FILE, Detected, FORBIDDEN, RULES } from "./config";
import { REQUEST_RE } from "./cts";
import { CLIENT_RE, httpsOrigin } from "./session";
import {
  MAX_YAML_BYTES,
  Node,
  Unread,
  at,
  readSmall,
  scalar,
  text,
  tree,
} from "./yaml";

export { MAX_YAML_BYTES };
export const DEPLOY_TASK = "deploy-to-abap";
/** Keys, in lower case and at any depth, whose value is never kept. */
export const DROPPED = [...FORBIDDEN, "destination"];
// The host of target.url is shown in the connection list: host names only.
const HOST_RE = /^[a-z0-9.-]+(:\d+)?$/;
const READ = DEPLOY_FILE + ": proposals read from ";

export type Detection = {
  /** Absent when the file is missing, ignored or names nothing usable. */
  found?: Detected;
  /** Lines for the log. */
  notes: string[];
};
const ignored = (why: string): Detection => ({
  notes: [DEPLOY_FILE + " ignored: " + why],
});

/** The target that the text of a ui5-deploy.yaml names. Never throws. */
export function detect(source: string): Detection {
  let root: Node;
  try {
    root = tree(source, DROPPED);
  } catch (e) {
    return ignored(
      "not understood" +
        (e instanceof Unread ? " (line " + e.line + ")" : "") +
        ". Only plain block YAML without anchors, tags or tabs is read.",
    );
  }
  const list = at(at(root, "builder"), "customTasks");
  const tasks = (Array.isArray(list) ? list : []).filter(
    (x) => scalar(at(x, "name"))?.text === DEPLOY_TASK,
  );
  if (!tasks.length)
    return ignored("no " + DEPLOY_TASK + " task under builder.customTasks");
  const notes: string[] = [];
  if (tasks.length > 1)
    notes.push(
      DEPLOY_FILE + ": several " + DEPLOY_TASK + " tasks, the first is used",
    );
  const configuration = at(tasks[0], "configuration"),
    found: Detected = {},
    read: string[] = [];
  // The rules for a typed value. An invalid one is named by its key only.
  const take = (
    k: keyof Detected,
    group: "target" | "app",
    name: string,
    rule: (x: string) => string,
  ) => {
    try {
      const x = text(at(at(configuration, group), name));
      if (x === undefined) return;
      // A reference to an environment variable is not a value to propose.
      if (/^env:/i.test(x)) throw Error();
      found[k] = rule(x);
      read.push(group + "." + name);
    } catch {
      notes.push(
        DEPLOY_FILE +
          ": invalid configuration." +
          group +
          "." +
          name +
          " ignored",
      );
    }
  };
  const must = (ok: unknown, x: string) => {
    if (!ok) throw Error();
    return x;
  };
  const upper = (rule: (x: string) => void) => (x: string) => {
    rule(x);
    return x.toUpperCase();
  };
  take("url", "target", "url", (x) =>
    must(httpsOrigin(x) && HOST_RE.test(new URL(x).host), x),
  );
  take("client", "target", "client", (x) => must(CLIENT_RE.test(x), x));
  take("bsp", "app", "name", upper(RULES.bsp));
  take("package", "app", "package", upper(RULES.package));
  take("description", "app", "description", (x) => {
    RULES.description(x);
    return x;
  });
  take("transport", "app", "transport", (x) =>
    must(REQUEST_RE.test(x.toUpperCase()), x.toUpperCase()),
  );
  if (!read.length) return { notes };
  notes.push(READ + read.join(", "));
  return { found, notes };
}

/**
 * The notes to log for a run: the line that names the proposals only when
 * the run asks for a target (`asks`), so that it can show one.
 */
export const logged = (notes: string[], asks: boolean) =>
  asks ? notes : notes.filter((x) => !x.startsWith(READ));

/**
 * Reads <root>/ui5-deploy.yaml once. A missing file gives no note; a link,
 * a folder, a file over MAX_YAML_BYTES or one that cannot be read is ignored
 * with one note. Never throws.
 */
export async function readTarget(root: string): Promise<Detection> {
  const bytes = await readSmall(path.join(root, DEPLOY_FILE));
  if (bytes === "missing") return { notes: [] };
  if (typeof bytes === "string") return ignored(bytes);
  let source: string;
  try {
    source = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return ignored("not UTF-8 text");
  }
  return detect(source);
}
