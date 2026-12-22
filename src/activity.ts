// What FioriOps is doing right now, for the status bar and for a command that
// has to wait. Headless: src/extension.ts paints the text.
import { AsyncLocalStorage } from "node:async_hooks";
import { plain } from "./names";

type Hint = "wait" | "cancel" | "answer";
type Task = { name: string; phase: string; hint: Hint; started: number };
const HINTS: Record<Hint, string> = {
  wait: "Wait for this step to finish.",
  cancel: "Wait or cancel in Progress.",
  answer: "Answer or close the open question.",
};

/**
 * One operation at a time. A phase belongs to the command whose code sets
 * it: one that runs without the lock (Compare with SAP) neither shows nor
 * ends the phase of another.
 */
export class Activity {
  private active?: Task;
  private readonly own = new AsyncLocalStorage<Task>();
  /** Operations started so far. */
  count = 0;
  constructor(private readonly paint: (text: string) => void) {}
  get busy() {
    return this.active !== undefined;
  }
  /**
   * Runs `work` as the one operation and shows it before its first line.
   * Only call while not busy.
   */
  async run(name: string, work: () => Promise<unknown>) {
    const task: Task = {
      name,
      phase: "Preparing",
      hint: "wait",
      started: Date.now(),
    };
    this.active = task;
    this.count++;
    this.show();
    try {
      await this.own.run(task, work);
    } finally {
      this.active = undefined;
      this.show();
    }
  }
  /** The phase of the calling operation from now on; undoes itself. */
  step(phase: string, hint: Hint = "wait") {
    const task = this.own.getStore();
    if (!task || this.active !== task) return () => {};
    const before = { phase: task.phase, hint: task.hint };
    const set = (to: typeof before) => {
      if (this.active !== task) return;
      Object.assign(task, to);
      this.show();
    };
    set({ phase: plain(phase, 80), hint });
    return () => set(before);
  }
  /** `f` in a phase of its own. */
  async during<T>(phase: string, hint: Hint, f: () => PromiseLike<T>) {
    const back = this.step(phase, hint);
    try {
      return await f();
    } finally {
      back();
    }
  }
  /** Why `attempt` did not start. */
  blocked(attempt: string) {
    const t = this.active;
    if (!t) return "";
    const s = Math.floor((Date.now() - t.started) / 1000);
    return (
      attempt +
      " did not start. " +
      t.name +
      " · " +
      t.phase +
      " (" +
      s +
      "s). " +
      HINTS[t.hint]
    );
  }
  private show() {
    const t = this.active;
    this.paint(t ? t.name + " · " + t.phase : "");
  }
}
