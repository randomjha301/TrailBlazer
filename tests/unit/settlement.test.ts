import { describe, expect, it } from "vitest";
import { optimizeSettlement } from "@/domain/settlement";

const balances = (amounts: number[]) => amounts.map((value, index) => ({
  memberId: String(index).padStart(2, "0"), netMinor: String(value),
}));

function bruteForce(values: number[]): number {
  const first = values.findIndex(Boolean);
  if (first < 0) return 0;
  let best = Infinity;
  for (let next = first + 1; next < values.length; next++) {
    if (values[first] * values[next] >= 0) continue;
    const updated = [...values];
    updated[next] += updated[first];
    updated[first] = 0;
    best = Math.min(best, 1 + bruteForce(updated));
  }
  return best;
}

function expectReconciled(amounts: ReturnType<typeof balances>, plan: ReturnType<typeof optimizeSettlement>) {
  const members = new Map(amounts.map(({ memberId, netMinor }) => [memberId, BigInt(netMinor)]));
  for (const { fromMemberId, toMemberId, amountMinor } of plan.transfers) {
    const value = BigInt(amountMinor);
    expect(value).toBeGreaterThan(0);
    expect(members.get(fromMemberId)).toBeLessThan(0);
    expect(members.get(toMemberId)).toBeGreaterThan(0);
    members.set(fromMemberId, members.get(fromMemberId)! + value);
    members.set(toMemberId, members.get(toMemberId)! - value);
  }
  expect([...members.values()].every((value) => value === BigInt(0))).toBe(true);
}

describe("settlement optimization", () => {
  it("matches brute-force minimum counts on 240 small ledgers", () => {
    let state = 510;
    const random = () => {
      state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
      return state;
    };
    for (let n = 0; n < 240; n++) {
      const entries = Array.from({ length: 2 + random() % 7 }, () => (random() >>> 16) % 11 - 5);
      entries.push(-entries.reduce((sum, value) => sum + value, 0));
      const rows = balances(entries);
      const plan = optimizeSettlement(rows);
      expect(plan.algorithm).toBe("exact");
      expect(plan.transfers).toHaveLength(bruteForce(entries));
      expectReconciled(rows, plan);
    }
  });

  it("prefers exact component matches and ignores zero balances for the threshold", () => {
    const input = balances([-400, -600, 600, 400, 0, 0, 0, 0, 0, 0, 0, 0]);
    const plan = optimizeSettlement(input);
    expect(plan).toEqual(optimizeSettlement([...input].reverse()));
    expect(plan.algorithm).toBe("exact");
    expect(plan.transfers).toHaveLength(2);
    expectReconciled(input, plan);
  });

  it("uses deterministic greedy transfers above ten nonzero balances", () => {
    const input = balances([-7, -10, -2, -14, -5, -2, 5, 4, 3, 9, 6, 13]);
    const plan = optimizeSettlement(input);
    expect(plan.algorithm).toBe("greedy");
    expect(plan).toEqual(optimizeSettlement([...input].reverse()));
    expect(plan.transfers.length).toBeLessThan(input.length);
    expectReconciled(input, plan);
  });

  it("handles aggregate amounts beyond safe JS integers and rejects unbalanced ledgers", () => {
    const amount = "900719925474099199999";
    const input = [{ memberId: "a", netMinor: `-${amount}` }, { memberId: "b", netMinor: amount }];
    expect(optimizeSettlement(input).transfers[0].amountMinor).toBe(amount);
    expect(() => optimizeSettlement(balances([10, -9]))).toThrow("Balances must reconcile.");
    expect(optimizeSettlement(balances([0, 0]))).toEqual({ algorithm: "exact", transfers: [] });
  });
});
