// The editor keeps an extension's global state as one block and hands every
// write back a moment later. A copy that comes back after a newer write
// replaces it, and the next write of any key then saves the old value for
// good: a deleted connection was there again (CI runs 49895136548,
// 51168960422). Kept writes back what this window saved last, but only over a
// copy it knows to be older. A value alone does not say that: another window
// may have chosen the earlier connection again. So every write carries a mark
// of its own (docs/adr/2026-12-23-a-late-copy-is-known-by-its-mark.md).
import { randomUUID } from "node:crypto";
import { hash } from "./build";
import type { Store } from "./ui";

/** Longer than a write needs to come back (100 to 200 ms were seen). */
const HOLD_MS = 1000,
  LOOK_MS = 50,
  MAX_REPAIRS = 3;
/**
 * The connections and the default one. Packages and requests of a connection
 * only mark entries of a list, so a late copy of them does no harm; an
 * import's handoff is written by one window and removed by the next.
 */
const HELD = /^(connections|active)$/;
const MARK = "mark:";
type Own = {
  value: unknown;
  mark: string;
  /** The writes this one came after: only a copy of those is a late one. */
  old: Set<string>;
  until: number;
  left: number;
  timer?: NodeJS.Timeout;
};
/** One state of a key: the last mark and the value, as a digest. */
const stateOf = (mark: string | undefined, value: unknown) =>
  (mark ?? "") + ":" + hash(JSON.stringify(value) ?? "-");

export class Kept implements Store {
  private readonly own = new Map<string, Own>();
  private last: Promise<unknown> = Promise.resolve();
  private closed = false;
  constructor(
    private readonly raw: Store,
    private readonly hold = HOLD_MS,
  ) {}
  dispose() {
    this.closed = true;
    for (const own of this.own.values()) clearTimeout(own.timer);
    this.own.clear();
  }
  /**
   * The state the editor holds. No write after this window's brings back an
   * earlier mark, so an earlier state seen again is a late copy. Any other
   * one stands, also what an earlier release wrote without a mark.
   */
  private state(key: string) {
    return stateOf(this.raw.get<string>(MARK + key), this.raw.get(key));
  }
  /** Keep the latest marked value observed, including another window’s choice. */
  private lost(key: string) {
    const own = this.own.get(key);
    if (!own) return;
    const current = this.state(key);
    if (own.old.has(current)) return own;
    if (current === stateOf(own.mark, own.value)) return;
    // A newer choice was observed. A later echo must never restore ours.
    const mark = this.raw.get<string>(MARK + key);
    if (!mark || mark === own.mark) {
      clearTimeout(own.timer);
      this.own.delete(key);
      return;
    }
    own.old.add(stateOf(own.mark, own.value));
    own.mark = mark;
    own.value = structuredClone(this.raw.get(key));
    own.until = Date.now() + this.hold;
    own.left = MAX_REPAIRS;
  }
  get<T>(key: string): T | undefined;
  get<T>(key: string, fallback: T): T;
  get<T>(key: string, fallback?: T) {
    const own = this.lost(key);
    const x = own ? structuredClone(own.value) : this.raw.get<T>(key);
    return x === undefined ? fallback : x;
  }
  keys() {
    const keys = new Set(this.raw.keys?.());
    for (const k of this.own.keys())
      if (this.get(k) === undefined) keys.delete(k);
      else keys.add(k);
    return [...keys].filter((k) => !k.startsWith(MARK));
  }
  /** One write at a time, so that each knows which one it came after. */
  update(key: string, value: unknown) {
    const copy = structuredClone(value);
    const done = this.last.then(() =>
      HELD.test(key) ? this.save(key, copy) : this.write(key, copy),
    );
    this.last = done.catch(() => {});
    return done;
  }
  private async save(key: string, value: unknown) {
    const before = this.own.get(key),
      old = new Set(before?.old).add(this.state(key)),
      was = this.get(key);
    if (before) old.add(stateOf(before.mark, before.value));
    clearTimeout(before?.timer);
    this.own.delete(key);
    const mark = randomUUID();
    // Both in one tick: the editor saves them as one block and hands back one
    // block. A copy from between two saves had this mark and the earlier
    // value, stood, and an added connection was gone (CI run 51234372115).
    // What the editor refuses is neither held nor sent again.
    try {
      await Promise.all([
        this.write(MARK + key, mark),
        this.raw.update(key, value),
      ]);
    } catch (e) {
      // The editor's memory may have it all the same. The default connection
      // is then none, so that it is chosen again; the list is as it was.
      if (this.state(key) === stateOf(mark, value))
        await Promise.resolve(
          this.raw.update(key, key === "active" ? undefined : was),
        ).catch(() => {});
      throw e;
    }
    if (this.closed) return;
    const own: Own = {
      value,
      mark,
      old,
      until: Date.now() + this.hold,
      left: MAX_REPAIRS,
    };
    this.own.set(key, own);
    this.watch(key, own);
  }
  private async write(key: string, value: unknown) {
    // One write saves every key, so what was lost goes back with it.
    const again = [...this.own].filter(([k]) => this.lost(k));
    await Promise.all([
      ...again.map(([k, x]) => this.restore(k, x)),
      this.raw.update(key, value),
    ]);
  }
  /** Both at once: what was lost keeps its mark, so it is no newer write. */
  private restore(key: string, own: Own) {
    return Promise.all([
      this.raw.update(MARK + key, own.mark),
      this.raw.update(key, own.value),
    ]);
  }
  /** Looks again until the hold is over; writes a lost value at once. */
  private watch(key: string, own: Own) {
    own.timer = setTimeout(() => {
      if (this.own.get(key) !== own) return;
      if (this.lost(key)) {
        if (own.left <= 0) return void this.own.delete(key);
        own.left--;
        own.until = Date.now() + this.hold;
        void this.restore(key, own).catch(() => {});
      } else if (Date.now() >= own.until) return void this.own.delete(key);
      if (this.own.get(key) === own) this.watch(key, own);
    }, LOOK_MS).unref();
  }
}
