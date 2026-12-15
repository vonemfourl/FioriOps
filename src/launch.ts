// Ways to open a deployed application in the browser. Nothing here talks to
// SAP: the addresses are built from the validated connection, the BSP name
// and validated identifiers only.
import { Files } from "./build";
import { DeployConfig, FLP_INTENT } from "./config";

export type LaunchOption = { label: string; url: string };
export const STANDALONE = "Open Standalone (index.html)",
  LAUNCHPAD = "Open in Fiori Launchpad",
  LAUNCHPAD_DEBUG = "Open in FLP (Debug Sources)";
const FLP = "/sap/bc/ui5_ui5/ui2/ushell/shells/abap/FioriLaunchpad.html";

/**
 * "SemanticObject-action" of the first usable inbound in the manifest. The
 * manifest is project input: anything that is not a plain identifier is
 * skipped, never put into an address. JSON.parse lists number-like keys
 * ("1", "20") before the others, whatever their place in the file.
 */
function inbound(manifest: Buffer | undefined) {
  let inbounds: unknown;
  try {
    inbounds = JSON.parse(manifest?.toString() || "{}")["sap.app"]
      ?.crossNavigation?.inbounds;
  } catch {}
  if (!inbounds || typeof inbounds !== "object" || Array.isArray(inbounds))
    return undefined;
  for (const x of Object.values(inbounds)) {
    const { semanticObject, action } = (x ?? {}) as Record<string, unknown>;
    if (typeof semanticObject !== "string" || typeof action !== "string")
      continue;
    const intent = semanticObject + "-" + action;
    if (FLP_INTENT.test(intent)) return intent;
  }
  return undefined;
}

/**
 * The launch options that apply to a deployed application, in the order they
 * are offered. `files` is everything staged for the BSP (source or build
 * files), not only the files of this upload. Never throws.
 */
export function launchOptions(
  files: Files,
  config: Pick<DeployConfig, "flpIntent">,
  conn: { url: string; client: string; bsp: string },
): LaunchOption[] {
  let origin: string | undefined;
  try {
    origin = new URL(conn.url).origin;
  } catch {}
  if (
    origin !== conn.url ||
    !origin.startsWith("https://") ||
    !/^\d{3}$/.test(conn.client) ||
    !/^\/?[A-Z0-9_]+(\/[A-Z0-9_]+)*$/.test(conn.bsp)
  )
    return [];
  const client = "?sap-client=" + encodeURIComponent(conn.client);
  const out: LaunchOption[] = [];
  if (files.has("index.html"))
    out.push({
      label: STANDALONE,
      url:
        origin +
        "/sap/bc/ui5_ui5/" +
        // A namespaced BSP (/NS/APP) is served below its namespace, not sap/.
        (conn.bsp.startsWith("/") ? "" : "sap/") +
        conn.bsp
          .toLowerCase()
          .split("/")
          .filter(Boolean)
          .map(encodeURIComponent)
          .join("/") +
        "/index.html" +
        client,
    });
  const intent =
    config.flpIntent !== undefined
      ? FLP_INTENT.test(config.flpIntent)
        ? config.flpIntent
        : undefined
      : inbound(files.get("manifest.json"));
  if (intent) {
    const hash = "#" + intent.split("-").map(encodeURIComponent).join("-");
    out.push(
      { label: LAUNCHPAD, url: origin + FLP + client + hash },
      {
        label: LAUNCHPAD_DEBUG,
        url: origin + FLP + client + "&sap-ui-debug=true" + hash,
      },
    );
  }
  return out;
}
