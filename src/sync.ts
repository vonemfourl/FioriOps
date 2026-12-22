// The three-way state of each file: B as last deployed from here, L as in the
// project now, R as on SAP now. Pure: compares digests, reads nothing.

/** A digest; null: proven absent; undefined: not known. */
export type Seen = string | null | undefined;
export type State =
  | "unknown"
  | "unchanged"
  /** No common history: B is not known, L and R differ. */
  | "first"
  | "local"
  | "remote"
  | "conflict";
export type Kind =
  | "none"
  | "same"
  /** The same change was made here and on SAP. */
  | "converged"
  | "gone"
  | "local-only"
  | "sap-only"
  | "different"
  | "add"
  | "modify"
  | "remove"
  | "add-add"
  | "edit-edit"
  /** Changed here, deleted on SAP. */
  | "edit-delete"
  /** Deleted here, changed on SAP. */
  | "delete-edit";
export type Verdict = { state: State; kind: Kind };

export function classify(b: Seen, l: Seen, r: Seen): Verdict {
  const is = (state: State, kind: Kind) => ({ state, kind });
  if (l === undefined || r === undefined) return is("unknown", "none");
  if (l === r)
    return is(
      "unchanged",
      l === null ? "gone" : b === undefined || b === l ? "same" : "converged",
    );
  if (b === undefined)
    return is(
      "first",
      l === null ? "sap-only" : r === null ? "local-only" : "different",
    );
  if (r === b)
    return is("local", b === null ? "add" : l === null ? "remove" : "modify");
  if (l === b)
    return is("remote", b === null ? "add" : r === null ? "remove" : "modify");
  return is(
    "conflict",
    b === null
      ? "add-add"
      : l === null
        ? "delete-edit"
        : r === null
          ? "edit-delete"
          : "edit-edit",
  );
}

const at = (index: Record<string, string> | undefined, n: string): Seen =>
  index && (Object.hasOwn(index, n) ? index[n] : null);
/** Every path of the three sides; a side that is not given is unknown. */
export function classifyAll(x: {
  local: Record<string, string>;
  remote: Record<string, string> | undefined;
  common: Record<string, string> | undefined;
  /**
   * Files on SAP the project did not have at the baseline either; not given
   * for a baseline that did not record them.
   */
  kept?: Record<string, string>;
}): Map<string, Verdict> {
  const { local, remote, common, kept } = x;
  const names = new Set(
    [local, remote, common].flatMap((i) => Object.keys(i ?? {})),
  );
  return new Map(
    [...names].map((n) => {
      const l = at(local, n),
        r = at(remote, n);
      let b = at(common, n);
      // Absent here then and now: the same on SAP as then, or new since.
      if (common && b === null && l === null)
        b = !kept ? undefined : at(kept, n) === r ? r : null;
      return [n, classify(b, l, r)];
    }),
  );
}
