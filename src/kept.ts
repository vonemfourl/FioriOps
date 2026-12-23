// The editor keeps an extension's global state as one block and hands every
// write back a moment later. A copy that comes back after a newer write
// replaces it, and the next write of any key then saves the old value for
// good: a deleted connection was there again (CI runs 49895136548,
// 51168960422). Kept remembers what this window wrote until that has passed.
import type { Store } from "./ui";

/** Longer than a write needs to come back (100 to 200 ms were seen). */
const HOLD_MS = 1000,
  LOOK_MS = 50,
  MAX_REPAIRS = 3;
/**
 * The settings of connections. An import's handoff is written by one window
 * and removed by the next, so an older value of it may be the right one.
 */
const HELD = /^(connections$|active$|pkgs|req)/;
type Own = {
  value: unknown;
  /** What the key held before, as text: only that counts as a late copy. */
  old: Set<string | undefined>;
  until: number;
  left: number;
  timer: NodeJS.Timeout;
};
const text = (x: unknown) => JSON.stringify(x);

export class Kept implements Store {
  private readonly own = new Map<string, Own>();
  constructor(
    private readonly raw: Store,
    private readonly hold = HOLD_MS,
  ) {}
  dispose() {
    for (const own of this.own.values()) clearTimeout(own.timer);
    this.own.clear();
  }
  /** The value written here, if the editor holds an older one again. */
  private lost(key: string) {
    const own = this.own.get(key);
    // Any other value is a newer one, for example of another window.
    return own?.old.has(text(this.raw.get(key))) ? own : undefined;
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
    return [...keys];
  }
  async update(key: string, value: unknown) {
    if (!HELD.test(key)) return this.write(key, value);
    const before = this.own.get(key);
    clearTimeout(before?.timer);
    const old = new Set(before?.old).add(text(this.raw.get(key)));
    if (before) old.add(text(before.value));
    old.delete(text(value));
    this.own.set(key, {
      value: structuredClone(value),
      old,
      until: Date.now() + this.hold,
      left: MAX_REPAIRS,
      timer: this.later(key),
    });
    await this.write(key, value);
  }
  private async write(key: string, value: unknown) {
    // One write saves every key, so what was lost goes back with it.
    const again = [...this.own].filter(([k]) => k !== key && this.lost(k));
    await Promise.all([
      ...again.map(([k, x]) => this.raw.update(k, x.value)),
      this.raw.update(key, value),
    ]);
  }
  /** Looks again until the hold is over; writes a lost value at once. */
  private later(key: string) {
    return setTimeout(() => {
      const own = this.own.get(key);
      if (!own) return;
      if (this.lost(key)) {
        if (own.left <= 0) return void this.own.delete(key);
        own.left--;
        own.until = Date.now() + this.hold;
        void this.write(key, own.value).catch(() => {});
      } else if (Date.now() >= own.until) return void this.own.delete(key);
      own.timer = this.later(key);
    }, LOOK_MS).unref();
  }
}
