import { AsyncLocalStorage } from "node:async_hooks";

/** Whose request it is, and when that one stops waiting for it. */
interface Caller {
  /** Everything done for one message counts as one caller. */
  owner: object;
  signal: AbortSignal;
}

const callers = new AsyncLocalStorage<Caller>();
const NEVER = new AbortController().signal;

/** Runs the work for one message; its requests share one place in the queue and leave it with `signal`. */
export function asOneCaller<T>(signal: AbortSignal, run: () => T): T {
  return callers.run({ owner: {}, signal }, run);
}

/** The same caller, for a part of its work that may stop earlier. */
export function untilAborted<T>(signal: AbortSignal, run: () => T): T {
  const caller = currentCaller();
  return callers.run({ owner: caller.owner, signal: AbortSignal.any([caller.signal, signal]) }, run);
}

export const currentCaller = (): Caller => callers.getStore() ?? { owner: {}, signal: NEVER };

export class LeftQueueError extends Error {
  constructor() {
    super("nobody waits for this request any more");
  }
}

interface Waiting {
  start: () => void;
  refuse: (error: Error) => void;
}

/** Spaces the requests to one shop, and lets the callers take turns, however many requests each has. */
export class ShopQueue {
  /** In the order of who is next. */
  private readonly waiting = new Map<object, Waiting[]>();
  private nextAt = 0;
  private timer: NodeJS.Timeout | null = null;

  constructor(private readonly gapMs: number) {}

  /** Resolves when the request may be sent. `again`: before the other requests of the same caller. */
  enter({ owner, signal }: Caller, again = false): Promise<void> {
    if (signal.aborted) return Promise.reject(new LeftQueueError());
    return new Promise((resolve, reject) => {
      const settle = () => signal.removeEventListener("abort", leave);
      const entry: Waiting = {
        start: () => { settle(); resolve(); },
        refuse: (error) => { settle(); reject(error); },
      };
      const leave = () => {
        const own = (this.waiting.get(owner) ?? []).filter((other) => other !== entry);
        if (own.length > 0) this.waiting.set(owner, own);
        else this.waiting.delete(owner);
        entry.refuse(new LeftQueueError());
      };
      signal.addEventListener("abort", leave, { once: true });
      const own = this.waiting.get(owner) ?? [];
      this.waiting.set(owner, again ? [entry, ...own] : [...own, entry]);
      this.schedule();
    });
  }

  /** The shop refuses for now, so nobody has to wait for his turn to hear it. */
  refuseAll(error: Error): void {
    const all = [...this.waiting.values()].flat();
    this.waiting.clear();
    all.forEach((entry) => entry.refuse(error));
  }

  private schedule(): void {
    if (this.timer || this.waiting.size === 0) return;
    this.timer = setTimeout(() => {
      this.timer = null;
      const next = this.waiting.entries().next().value;
      if (!next) return;
      const [owner, [entry, ...rest]] = next;
      this.waiting.delete(owner);
      if (rest.length > 0) this.waiting.set(owner, rest);
      this.nextAt = Date.now() + this.gapMs;
      entry.start();
      this.schedule();
    }, Math.max(0, this.nextAt - Date.now()));
  }
}
