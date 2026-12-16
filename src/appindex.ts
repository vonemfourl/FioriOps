// The SAPUI5 application index holds what the Fiori Launchpad knows about an
// application. After a verified live deployment SAP is asked to recalculate
// the entry of that one application, when SAP offers it. The request shape
// follows two open-source deployers (nwabap-ui5uploader, ui5-deployer). It is
// covered by tests against mocks only, not by a run on a real SAP system.
// Nothing here can change the result of a deployment.
import { bspName, contentUrl } from "./filestore";
import type { ByteReader } from "./filestore";
import type { Reply } from "./session";
import { tokens } from "./xml";

const APP_INDEX_END = "/appindex/";
const REPORT = "/UI5/APP_INDEX_CALCULATE";
export const INDEX_NOTE =
  "Afterwards SAP is asked to recalculate its application index for this app, if the system offers that, so the Launchpad sees the new version.";

export interface AppIndexCaller extends ByteReader {
  recalculateAppIndex(bsp: string): Promise<Reply>;
}
export type AppIndexResult = {
  state: "recalculated" | "not offered" | "warning";
  text: string;
};

/**
 * True when the application's own feed links to its own index entry. Which
 * base SAP means a relative link against is not documented, so only its end
 * is compared, and a link to another host never counts. The address in the
 * link is never requested.
 */
export function offersAppIndex(xml: string, bsp: string): boolean {
  for (const t of tokens(xml)) {
    if (t.kind !== "open" || t.name !== "link" || t.attrs.rel !== "appindex")
      continue;
    const path = (t.attrs.href ?? "").replace(/[?#].*$/, "");
    if (/^\/\/|:/.test(path)) continue;
    try {
      if (("/" + decodeURIComponent(path)).endsWith(APP_INDEX_END + bsp))
        return true;
    } catch {} // not an address SAP could have encoded
  }
  return false;
}

/** Asks once. Never rejects: every failure becomes a warning for the log. */
export async function recalculateAppIndex(
  s: AppIndexCaller,
  bsp: string,
): Promise<AppIndexResult> {
  const warning = (why: string): AppIndexResult => ({
    state: "warning",
    text:
      "Deployed & verified, but UI5 Application Index recalculation " +
      why +
      "; run report " +
      REPORT +
      " if Launchpad metadata is cached",
  });
  try {
    bspName(bsp);
    const feed = await s.read(contentUrl(bsp), "application/atom+xml");
    if (feed.status !== 200 || !offersAppIndex(feed.body.toString("utf8"), bsp))
      return {
        state: "not offered",
        text:
          "This SAP system does not offer recalculation of the application index. Run report " +
          REPORT +
          " if Launchpad metadata is cached",
      };
    const { status } = await s.recalculateAppIndex(bsp);
    if (status >= 200 && status < 300)
      return {
        state: "recalculated",
        text: "Application index recalculation for " + bsp + " accepted by SAP",
      };
    return [403, 404, 501].includes(status)
      ? warning("was not permitted")
      : warning("failed (HTTP " + status + ")");
  } catch {
    return warning("was not confirmed");
  }
}
