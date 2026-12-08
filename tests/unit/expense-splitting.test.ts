import { describe, expect, it } from "vitest";
import { budgetToMinor } from "@/contracts/trips";
import { expenseFilters, ledgerWrites } from "@/contracts/expenses";
import { expenseEligibility, splitExpense, validateExpenseParticipants } from "@/domain/expense-splitting";
import { formatLedgerMoney } from "@/domain/ledger-money";

const members = [
  { id: "first", joined_at: "2026-12-01T00:00:00Z", left_at: null },
  { id: "late", joined_at: "2026-12-03T00:00:00Z", left_at: null },
  { id: "early", joined_at: "2026-12-01T00:00:00Z", left_at: "2026-12-04T00:00:00Z" },
];

describe("expense splits", () => {
  it("allocates every remainder unit in stable order, independent of selection order", () => {
    const expected = [
      { memberId: "a", shareMinor: 3334 }, { memberId: "b", shareMinor: 3333 }, { memberId: "c", shareMinor: 3333 },
    ];
    expect(splitExpense(10000, { type: "equal", participantIds: ["c", "a", "b"] })).toEqual(expected);
    expect(splitExpense(10000, { type: "equal", participantIds: ["b", "a", "c"] })).toEqual(expected);
    expect(splitExpense(2, { type: "equal", participantIds: ["c", "a", "b"] })?.map(({ shareMinor }) => shareMinor)).toEqual([1, 1, 0]);
    const max = Number.MAX_SAFE_INTEGER;
    expect(splitExpense(max, { type: "equal", participantIds: ["c", "a", "b"] })?.reduce((sum, share) => sum + share.shareMinor, 0)).toBe(max);
  });

  it("validates exact amounts, including zero shares and large totals", () => {
    const shares = [{ memberId: "b", amountMinor: 42 }, { memberId: "a", amountMinor: 0 }];
    expect(splitExpense(42, { type: "exact", shares })).toEqual([{ memberId: "a", shareMinor: 0 }, { memberId: "b", shareMinor: 42 }]);
    expect(splitExpense(41, { type: "exact", shares })).toBeNull();
    expect(splitExpense(42, { type: "exact", shares: [{ memberId: "a", amountMinor: -1 }, { memberId: "b", amountMinor: 43 }] })).toBeNull();
    expect(splitExpense(Number.MAX_SAFE_INTEGER, { type: "exact", shares: [
      { memberId: "a", amountMinor: Number.MAX_SAFE_INTEGER }, { memberId: "b", amountMinor: 1 },
    ] })).toBeNull();
  });

  it.each([1, 2, 3, 7, 23])("conserves minor units across %i equal participants", (count) => {
    const ids = Array.from({ length: count }, (_, index) => `member-${String(index).padStart(2, "0")}`);
    for (const total of [1, count, 101, 99_999_999, Number.MAX_SAFE_INTEGER]) {
      const allocations = splitExpense(total, { type: "equal", participantIds: [...ids].reverse() });
      expect(allocations).toEqual(ids.map((memberId, index) => ({
        memberId, shareMinor: Math.floor(total / count) + Number(index < total % count),
      })));
      expect(allocations?.reduce((sum, share) => sum + share.shareMinor, 0)).toBe(total);
    }
  });

  it("rejects missing and duplicate participants", () => {
    expect(splitExpense(100, { type: "equal", participantIds: [] })).toBeNull();
    expect(splitExpense(100, { type: "equal", participantIds: ["a", "a"] })).toBeNull();
    expect(splitExpense(100, { type: "exact", shares: [{ memberId: "a", amountMinor: 50 }, { memberId: "a", amountMinor: 50 }] })).toBeNull();
  });

  it("enforces the inclusive join and exclusive leave boundaries", () => {
    expect(expenseEligibility(members[1], "2026-12-02T23:59:59Z")).toBe("Had not joined yet");
    expect(expenseEligibility(members[1], "2026-12-03T05:30:00+05:30")).toBeNull();
    expect(expenseEligibility(members[2], "2026-12-03T23:59:59Z")).toBeNull();
    expect(expenseEligibility(members[2], "2026-12-04T00:00:00Z")).toBe("Had already left");
  });

  it("allows intentional overrides for admins only and rejects unknown members even with an override", () => {
    const time = "2026-12-02T00:00:00Z";
    expect(validateExpenseParticipants(members, ["late"], time, false, true)).toContain("participation");
    expect(validateExpenseParticipants(members, ["late"], time, true, false)).toContain("Only admins");
    expect(validateExpenseParticipants(members, ["late"], time, true, true)).toBeNull();
    expect(validateExpenseParticipants(members, ["outside"], time, true, true)).toContain("this trip");
  });

  it("uses currency-specific minor units and formats large totals without rounding", () => {
    expect(budgetToMinor("100.01", "INR")).toBe(10001);
    expect(budgetToMinor("100.01", "JPY")).toBeUndefined();
    expect(budgetToMinor("100", "KRW")).toBe(100);
    expect(formatLedgerMoney("-1", "INR")).toBe("-₹0.01");
    expect(formatLedgerMoney("900719925474099199", "INR")).toMatch(/\.99$/);
    expect(formatLedgerMoney("3", "JPY")).not.toContain(".");
  });
});

describe("ledger contracts", () => {
  const id = "76412563-5fb8-4f29-a8d1-2c0446c2fcec";
  const edit = { title: "Dinner", category: "food", nature: "variable", idempotencyKey: id, expectedVersion: 1 };
  it("allows metadata-only edits and requires a complete financial amendment", () => {
    expect(ledgerWrites.edit_expense.safeParse(edit).success).toBe(true);
    expect(ledgerWrites.edit_expense.safeParse({ ...edit, amountMinor: 123 }).success).toBe(false);
    expect(ledgerWrites.edit_expense.safeParse({ ...edit, stopId: id, plannedCostId: id }).success).toBe(false);
    expect(ledgerWrites.void_expense.safeParse({ idempotencyKey: id }).success).toBe(false);
  });
  it("rejects inverted date filters", () => {
    expect(expenseFilters.safeParse({ from: "2026-12-05", to: "2026-12-01" }).success).toBe(false);
  });
});
