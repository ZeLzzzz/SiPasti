import { describe, expect, it } from "vitest";
import { LeftQueueError, ShopQueue, asOneCaller, currentCaller, untilAborted } from "../src/services/shopQueue.js";

const GAP = 20;

describe("ShopQueue", () => {
  it("lets callers take turns, however many requests each has", async () => {
    const queue = new ShopQueue(GAP);
    const order: string[] = [];
    const ask = (name: string, count: number) =>
      asOneCaller(new AbortController().signal, () =>
        Promise.all(Array.from({ length: count }, () => queue.enter(currentCaller()).then(() => order.push(name)))));
    await Promise.all([ask("a", 5), ask("b", 2), ask("c", 1)]);
    expect(order.join("")).toBe("abcabaaa");
  });

  it("keeps the gap between requests, also after a pause", async () => {
    const queue = new ShopQueue(GAP);
    const at: number[] = [];
    const enter = () => queue.enter(currentCaller()).then(() => at.push(performance.now()));
    await Promise.all([enter(), enter()]);
    await enter();
    expect(at[1] - at[0]).toBeGreaterThanOrEqual(GAP - 2);
    expect(at[2] - at[1]).toBeGreaterThanOrEqual(GAP - 2);
  });

  it("frees the places of a caller who left, and of a part of its work that stopped", async () => {
    const queue = new ShopQueue(GAP);
    const gone = new AbortController();
    const part = new AbortController();
    const started: string[] = [];
    const enter = (name: string) => queue.enter(currentCaller()).then(() => started.push(name));
    const left = asOneCaller(gone.signal, () => Promise.allSettled([1, 2, 3].map(() => enter("gone"))));
    const mixed = asOneCaller(new AbortController().signal, () =>
      Promise.allSettled([untilAborted(part.signal, () => enter("part")), enter("rest")]));
    gone.abort();
    part.abort();
    expect((await left).map((r) => r.status === "rejected" && r.reason instanceof LeftQueueError)).toEqual([true, true, true]);
    expect((await mixed).map((r) => r.status)).toEqual(["rejected", "fulfilled"]);
    await expect(asOneCaller(gone.signal, () => enter("late"))).rejects.toBeInstanceOf(LeftQueueError);
    expect(started).toEqual(["rest"]);
  });

  it("tells everybody at once when the shop refuses", async () => {
    const queue = new ShopQueue(60_000);
    await queue.enter(currentCaller());
    const waiting = [queue.enter(currentCaller()), queue.enter(currentCaller())];
    queue.refuseAll(new Error("refused"));
    expect((await Promise.allSettled(waiting)).map((r) => r.status)).toEqual(["rejected", "rejected"]);
  });
});
