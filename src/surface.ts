// What Changes to Deploy says about its comparison, and which comparison a
// row belongs to: a row of an earlier one never reads or writes anything.
import type { Source } from "./config";
import {
  type Ctx,
  type Preview,
  dropPreview,
  forgetPreview,
} from "./deployment";
import { type Row, SOURCES } from "./flow";

export const STALE_ROW =
  "This row belongs to an earlier comparison. Use the current rows in Changes to Deploy.";
/** Whether a row was made by another comparison than the one on screen. */
export const isStale = (pv: Pick<Preview, "id"> | undefined, r: unknown) => {
  const id = (r as { preview?: unknown } | undefined)?.preview;
  return id !== undefined && id !== pv?.id;
};
/** Refuses such a row; true when the command has to stop. */
export function refuseStale(c: Ctx, rows: unknown[]) {
  if (!rows.some((r) => isStale(c.preview, r))) return false;
  c.ui.notify("warn", STALE_ROW);
  return true;
}
/** What the heading is made from. */
export type Head = {
  system: string;
  client?: string;
  bsp: string;
  pkg: string;
  source: Source;
  /** When SAP was read. */
  at: number;
  /** Local files changed since. */
  edited?: boolean;
  /** The last attempt to compare again did not succeed. */
  failed?: boolean;
};
export function heading(h: Head) {
  const at = new Date(h.at).toLocaleTimeString(undefined, {
    hour: "2-digit",
    minute: "2-digit",
  });
  return {
    description: [
      h.system,
      h.client && "client " + h.client,
      h.bsp,
      h.pkg,
      SOURCES[h.source].short,
    ]
      .filter(Boolean)
      .join(" · "),
    message: h.failed
      ? "Last comparison failed · preview again"
      : "Compared with SAP at " + at + (h.edited ? " · local edits since" : ""),
  };
}
/** Shows the heading of the preview on screen, with what changed about it. */
export function showHeading(c: Ctx, more: Partial<Head> = {}) {
  const { preview: p } = c;
  if (p?.head) c.ui.heading(heading({ ...p.head, ...more }));
}
/**
 * The preview on screen no longer describes its target: its buttons and rows
 * are void, and one row offers a new preview.
 */
export function invalidate(
  c: Ctx,
  why: string,
  match: (p: Preview) => boolean,
) {
  const p = c.preview;
  if (!p || !match(p)) return false;
  forgetPreview(c, p.canon);
  dropPreview(c);
  c.ui.changes([
    {
      label: "Comparison out of date",
      description: why + " · preview again",
      icon: "warning",
      command: "fdm.preview",
      args: [{ label: "", root: p.root }],
    } satisfies Row,
  ]);
  return true;
}
