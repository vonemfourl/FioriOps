// Import an existing BSP application from SAP into a new local folder.
// SAP side: GET requests only (filestore listing and file reads).
// Local side: writes only inside a folder that does not exist yet, never
// overwrites (flag "wx"), and rejects names that Windows would map to devices.
import * as fs from "node:fs/promises";
import * as path from "node:path";
import { check, digest } from "./build";
import {
  ByteReader,
  list,
  mapLimit,
  readFile,
  bspName,
  MAX_TOTAL_BYTES,
  READ_LIMIT,
} from "./filestore";

// Also with spaces before the extension ("NUL .txt"), as Windows reads them.
const WINDOWS_RESERVED =
  /^(con|prn|aux|nul|com[0-9¹²³]|lpt[0-9¹²³]|conin\$|conout\$) *(\..*)?$/i;

/** Remote path that can be written as a local file on every platform. */
export function localSafe(rel: string) {
  check(
    rel
      .split("/")
      .every(
        (s) =>
          s.length > 0 &&
          s.length <= 255 &&
          s !== "." &&
          s !== ".." &&
          !/[<>:"|?*\\\x00-\x1f\x7f-\x9f]/.test(s) &&
          !/[. ]$/.test(s) &&
          !WINDOWS_RESERVED.test(s),
      ),
    "Unsafe remote file name: " + rel.slice(0, 120),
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
  /** True when the BSP looks like build output rather than sources. */
  built: boolean;
};

async function absentOrEmpty(dir: string) {
  try {
    const st = await fs.lstat(dir);
    check(st.isDirectory() && !st.isSymbolicLink(), "Target is not a folder");
    check(!(await fs.readdir(dir)).length, "Target folder is not empty");
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== "ENOENT") throw e;
  }
}

export async function importBsp(
  s: ByteReader,
  bsp: string,
  advertised: boolean,
  dest: string,
  progress: (done: number, total: number) => void = () => {},
  limit = READ_LIMIT,
): Promise<ImportResult> {
  bspName(bsp);
  await absentOrEmpty(dest);
  const listing = await list(s, bsp, advertised, undefined, limit);
  check(listing, "BSP application not found");
  check(listing.files.length, "BSP application has no files");
  listing.files.forEach(localSafe);
  const lower = new Set<string>();
  for (const f of listing.files) {
    check(!lower.has(f.toLowerCase()), "Case-colliding remote files: " + f);
    lower.add(f.toLowerCase());
  }
  const web = path.join(dest, "webapp");
  let bytes = 0,
    done = 0;
  await fs.mkdir(web, { recursive: true });
  // Files finish in any order: the count is of files written so far.
  const digests = await mapLimit(listing.files, limit, async (f) => {
    const body = (await readFile(s, bsp, f)).body;
    bytes += body.length;
    check(bytes <= MAX_TOTAL_BYTES, "Response too large");
    const file = path.join(web, ...f.split("/"));
    check(file.startsWith(web + path.sep), "Unsafe remote file name: " + f);
    await fs.mkdir(path.dirname(file), { recursive: true });
    await fs.writeFile(file, body, { flag: "wx" });
    progress(++done, listing.files.length);
    return digest(body);
  });
  const index: Record<string, string> = Object.create(null);
  listing.files.forEach((f, i) => (index[f] = digests[i]));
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
  const built = listing.files.some((f) => /-dbg\.js$/.test(f));
  return {
    bsp,
    dest,
    files: listing.files.length,
    bytes,
    index,
    id,
    generated,
    built,
  };
}
