// Import an existing BSP application from SAP into a new local folder.
// SAP side: GET requests only (filestore listing and file reads).
// Local side: writes only inside a folder that does not exist yet, never
// overwrites (flag "wx"), and rejects names that Windows would map to devices
// and names that local tools read as configuration or code (src/names.ts).
import * as fs from "node:fs/promises";
import * as path from "node:path";
import { Cancelled, check, ensure, digest } from "./build";
import type { IsCancelled } from "./build";
import {
  ByteReader,
  appFolder,
  list,
  mapLimit,
  readFile,
  bspName,
  MAX_TOTAL_BYTES,
  READ_LIMIT,
} from "./filestore";
import {
  FORMAT,
  fold,
  UNSAFE_NAME,
  housekeeping,
  printable,
  toolName,
} from "./names";

// Also with spaces before the extension ("NUL .txt"), as Windows reads them.
const WINDOWS_RESERVED =
  /^(con|prn|aux|nul|com[0-9¹²³]|lpt[0-9¹²³]|conin\$|conout\$) *(\..*)?$/i;

/** Remote path that can be written as a local file on every platform. */
export function localSafe(rel: string) {
  ensure(
    rel.split("/").every(
      (s) =>
        s.length > 0 &&
        s.length <= 255 &&
        s !== "." &&
        s !== ".." &&
        !/[<>:"|?*\\\x00-\x1f\x7f-\x9f]/.test(s) &&
        !FORMAT.test(s) &&
        // The shape of a Windows 8.3 short name, which can stand for
        // another file (GIT~1 for .git, ESLINT~1.JS for .eslintrc.js).
        !/~\d+(\.|$)/.test(s) &&
        !/[. ]$/.test(s) &&
        !WINDOWS_RESERVED.test(s),
    ),
    UNSAFE_NAME + ": " + printable(rel),
  );
}

export type ImportResult = {
  bsp: string;
  dest: string;
  files: number;
  bytes: number;
  /** SHA-256 of every imported file, keyed by webapp-relative path. */
  index: Record<string, string>;
  id?: string;
  generated: string[];
  /** SAP repository settings files that were left on SAP, not imported. */
  skipped: string[];
  /**
   * Names that local tools read as configuration or code (toolName()):
   * left on SAP, neither read nor written.
   */
  tools: string[];
  /** True when the BSP looks like build output rather than sources. */
  built: boolean;
  /** Where the application is in the BSP: "" or a folder of APP_DIRS (appFolder). */
  dir: string;
  /** Files of the BSP outside `dir`: left on SAP, not imported. */
  outside: string[];
};

/** True: an empty folder is there. False: nothing is there. Else it throws. */
async function absentOrEmpty(dir: string) {
  try {
    const st = await fs.lstat(dir);
    ensure(st.isDirectory() && !st.isSymbolicLink(), "Target is not a folder");
    ensure(!(await fs.readdir(dir)).length, "Target folder is not empty");
    return true;
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== "ENOENT") throw e;
    return false;
  }
}

export async function importBsp(
  s: ByteReader,
  bsp: string,
  advertised: boolean,
  dest: string,
  progress: (done: number, total: number) => void = () => {},
  limit = READ_LIMIT,
  isCancelled: IsCancelled = () => false,
): Promise<ImportResult> {
  bspName(bsp);
  const existed = await absentOrEmpty(dest);
  const listing = await list(s, bsp, advertised, isCancelled, limit);
  ensure(listing, "BSP application not found");
  // A BSP that holds a whole project: its webapp/ is the application, named
  // without the folder, and the files beside it stay on SAP.
  const dir = appFolder(listing.files);
  const outside = listing.files.filter((f) => !f.startsWith(dir));
  const inside = listing.files
    .filter((f) => f.startsWith(dir))
    .map((f) => f.slice(dir.length));
  // Every name is judged before the first folder is created.
  const skipped = inside.filter(housekeeping),
    rest = inside.filter((f) => !housekeeping(f)),
    tools = rest.filter(toolName),
    files = rest.filter((f) => !toolName(f));
  ensure(files.length, "BSP application has no files");
  files.forEach(localSafe);
  const lower = new Set<string>();
  for (const f of files) {
    ensure(!lower.has(fold(f)), "Case-colliding remote files: " + printable(f));
    lower.add(fold(f));
  }
  const web = path.join(dest, "webapp");
  let bytes = 0,
    done = 0;
  // Checked again after the listing, which can take long. From here on the
  // folder is this import's own: a cancel removes what was written; other
  // failures leave it for a look.
  ensure((await absentOrEmpty(dest)) === existed, "Target folder is not empty");
  await fs.mkdir(web, { recursive: true });
  // Files finish in any order: the count is of files written so far.
  let digests: string[];
  try {
    digests = await mapLimit(
      files,
      limit,
      async (f) => {
        const body = (await readFile(s, bsp, dir + f)).body;
        bytes += body.length;
        check(bytes <= MAX_TOTAL_BYTES, "Response too large");
        const file = path.join(web, ...f.split("/"));
        ensure(
          file.startsWith(web + path.sep),
          UNSAFE_NAME + ": " + printable(f),
        );
        await fs.mkdir(path.dirname(file), { recursive: true });
        await fs.writeFile(file, body, { flag: "wx" });
        progress(++done, files.length);
        return digest(body);
      },
      isCancelled,
    );
    // The scaffolding below is not written after a cancel either.
    if (isCancelled()) throw new Cancelled();
  } catch (e) {
    if (e instanceof Cancelled)
      await fs.rm(existed ? web : dest, { recursive: true, force: true });
    throw e;
  }
  const index: Record<string, string> = Object.create(null);
  files.forEach((f, i) => (index[f] = digests[i]));
  const generated: string[] = [];
  let id: string | undefined;
  try {
    const m = JSON.parse(
      await fs.readFile(path.join(web, "manifest.json"), "utf8"),
    );
    const candidate = m?.["sap.app"]?.id;
    if (typeof candidate === "string" && /^[\w.-]+$/.test(candidate))
      id = candidate;
  } catch {
    // No or unreadable manifest: leave project scaffolding to the user.
  }
  if (id) {
    await fs.writeFile(
      path.join(dest, "ui5.yaml"),
      `specVersion: "3.0"\nmetadata:\n  name: ${id}\ntype: application\n`,
      { flag: "wx" },
    );
    await fs.writeFile(
      path.join(dest, "package.json"),
      JSON.stringify(
        {
          name: id.toLowerCase().replace(/[^a-z0-9._-]/g, "-"),
          version: "1.0.0",
          private: true,
          devDependencies: { "@ui5/cli": "^4.0.0" },
        },
        null,
        2,
      ) + "\n",
      { flag: "wx" },
    );
    generated.push("ui5.yaml", "package.json");
  }
  const built = files.some((f) => /-dbg\.js$/.test(f));
  return {
    bsp,
    dest,
    files: files.length,
    bytes,
    index,
    id,
    generated,
    skipped,
    tools,
    built,
    dir,
    outside,
  };
}
