import { z } from "zod";
import { category } from "./expenses";
import { currency, tripRow, uuid } from "./trips";

export const minorText = z.string().regex(/^-?\d+$/);
const date = z.iso.date();
const instant = z.iso.datetime({ offset: true });
const version = z.int().positive();
export const tripStatus = tripRow.shape.status;
export const reportScope = z.enum(["group", "personal"]);
export const algorithm = z.enum(["exact", "greedy"]);
const transferStatus = z.enum(["pending", "marked_paid", "confirmed", "rejected"]);
export const memberBalance = z.object({
  memberId: uuid, name: z.string(), paidMinor: minorText, shareMinor: minorText, netMinor: minorText,
  confirmedOutgoingMinor: minorText, confirmedIncomingMinor: minorText,
});
const transferAmount = z.object({ fromMemberId: uuid, toMemberId: uuid, amountMinor: minorText });
export const settlementTransfer = transferAmount.extend({
  id: uuid, status: transferStatus, algorithm, version, markedPaidAt: instant.nullable(),
  confirmedAt: instant.nullable(), rejectionReason: z.string().nullable(),
  phase: z.enum(["early", "final"]).default("final"),
});
const preview = z.object({
  financialSnapshot: z.string().regex(/^[a-f0-9]{64}$/), algorithm, transfers: transferAmount.array(),
  openPlannedCostCount: z.int().nonnegative(),
});
export const settlement = z.object({
  currency, memberId: uuid, status: tripStatus, isAdmin: z.boolean(), canManage: z.boolean(),
  balances: memberBalance.array(), preview: preview.nullable(), transfers: settlementTransfer.array(),
  live: z.object({ algorithm, transfers: transferAmount.array() }).nullish(),
});
const mutation = { idempotencyKey: uuid };
const versioned = { ...mutation, expectedVersion: version };
export const settlementWrites = {
  start: z.strictObject(mutation),
  close: z.strictObject({ ...mutation, expectedFinancialSnapshot: preview.shape.financialSnapshot }),
  "record-paid": z.strictObject({ ...mutation, expectedFinancialSnapshot: preview.shape.financialSnapshot,
    toMemberId: uuid, amountMinor: z.string().regex(/^[1-9]\d*$/) }),
  "mark-paid": z.strictObject(versioned),
  confirm: z.strictObject(versioned),
  reject: z.strictObject({ ...versioned, reason: z.string().trim().min(1).max(500).optional() }),
};
export const settlementChange = z.object({ id: uuid, status: z.union([tripStatus, transferStatus]), version, tripStatus: tripStatus.optional() });

export const daySpend = z.object({ date, amountMinor: minorText });
const comparisonAmounts = z.object({ title: z.string(), estimateMinor: minorText.nullable(), actualMinor: minorText });
export const report = z.object({
  scope: reportScope, memberId: uuid, currency, timezone: z.string(), asOf: instant, today: date, startDate: date, endDate: date,
  summary: z.object({
    actualMinor: minorText, estimateMinor: minorText.nullable(), budgetMinor: minorText.nullable(),
    remainingMinor: minorText.nullable(), averageMinor: minorText.nullable(), outstandingMinor: minorText,
  }),
  categoryBreakdown: z.object({ category, amountMinor: minorText }).array(), dailyExpenditure: daySpend.array(),
  memberBreakdown: memberBalance.array(),
  plannedCostComparison: comparisonAmounts.extend({
    id: uuid, status: z.enum(["open", "completed", "cancelled"]), currency,
  }).array(),
  phaseComparison: comparisonAmounts.extend({ id: uuid.nullable() }).array(),
  settlementProgress: z.object({
    transfers: z.int().nonnegative(), confirmed: z.int().nonnegative(), totalMinor: minorText, confirmedMinor: minorText,
  }),
});
export const tripBalance = z.object({ tripId: uuid, name: z.string(), currency, status: tripStatus, netMinor: minorText });
export const fxQuote = z.object({
  base: currency, quote: currency, rate: z.number().positive(), date, fetchedAt: instant, source: z.literal("Frankfurter"), stale: z.boolean(),
});

export type Report = z.infer<typeof report>;
export type Settlement = z.infer<typeof settlement>;
export type SettlementTransfer = z.infer<typeof settlementTransfer>;
export type SuggestedTransfer = z.infer<typeof transferAmount>;
export type SettlementAction = keyof typeof settlementWrites;
export type FxQuote = z.infer<typeof fxQuote>;
