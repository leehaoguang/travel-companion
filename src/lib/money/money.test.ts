import { describe, expect, it, vi } from "vitest";
import { getRate, round2, UnsupportedCurrencyError } from "./fx";
import { balances, settleUp } from "./settle";

describe("settleUp", () => {
  it("one payer, even split", () => {
    const t = settleUp([{ amountTrip: 90, paidBy: "a", splitBetween: ["a", "b", "c"] }]);
    expect(t).toEqual([
      { from: "b", to: "a", amount: 30 },
      { from: "c", to: "a", amount: 30 },
    ]);
  });

  it("nets out payments in both directions", () => {
    const t = settleUp([
      { amountTrip: 100, paidBy: "a", splitBetween: ["a", "b"] },
      { amountTrip: 60, paidBy: "b", splitBetween: ["a", "b"] },
    ]);
    expect(t).toEqual([{ from: "b", to: "a", amount: 20 }]);
  });

  it("never loses a cent when amounts don't divide evenly", () => {
    const e = [{ amountTrip: 100, paidBy: "a", splitBetween: ["a", "b", "c"] }];
    const sum = [...balances(e).values()].reduce((s, v) => s + v, 0);
    expect(round2(sum)).toBe(0);
    const t = settleUp(e);
    expect(round2(t.reduce((s, x) => s + x.amount, 0))).toBe(66.66);
  });

  it("uses at most people − 1 payments", () => {
    const people = ["a", "b", "c", "d", "e"];
    const e = people.map((p, i) => ({ amountTrip: 10 * (i + 1), paidBy: p, splitBetween: people }));
    expect(settleUp(e).length).toBeLessThanOrEqual(people.length - 1);
  });

  it("is settled when everyone paid their share", () => {
    expect(
      settleUp([
        { amountTrip: 50, paidBy: "a", splitBetween: ["a", "b"] },
        { amountTrip: 50, paidBy: "b", splitBetween: ["a", "b"] },
      ]),
    ).toEqual([]);
  });

  it("handles a payer who isn't part of the split", () => {
    expect(settleUp([{ amountTrip: 40, paidBy: "a", splitBetween: ["b", "c"] }])).toEqual([
      { from: "b", to: "a", amount: 20 },
      { from: "c", to: "a", amount: 20 },
    ]);
  });
});

describe("getRate", () => {
  const ok = (rate: number) =>
    vi.fn(
      async () => new Response(JSON.stringify({ rates: { JPY: rate } }), { status: 200 }),
    ) as unknown as typeof fetch;

  it("is 1 for the same currency without calling the API", async () => {
    const f = ok(1);
    expect(await getRate("SGD", "sgd", f)).toBe(1);
    expect(f).not.toHaveBeenCalled();
  });

  it("returns the rate and caches it", async () => {
    const f = ok(159.64);
    expect(await getRate("USD", "JPY", f)).toBe(159.64);
    expect(await getRate("USD", "JPY", f)).toBe(159.64);
    expect(f).toHaveBeenCalledTimes(1);
  });

  it("explains unsupported currencies", async () => {
    const f = vi.fn(async () => new Response("{}", { status: 404 })) as unknown as typeof fetch;
    await expect(getRate("VND", "JPY", f)).rejects.toBeInstanceOf(UnsupportedCurrencyError);
  });
});
