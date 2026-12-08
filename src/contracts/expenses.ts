import { z } from "zod";
import { currency, uuid } from "./trips";

export const categories = ["food", "stay", "transport", "activities", "shopping", "other"] as const;
export const expenseViews = ["all", "planned", "recorded"] as const;
export type ExpenseView = (typeof expenseViews)[number];
export const category = z.enum(categories);
const nature = z.enum(["fixed", "variable"]);
const minor = z.int().nonnegative();
const aggregate = z.string().regex(/^-?\d+$/);
const title = z.string().trim().min(1).max(100);
const instant = z.iso.datetime({ offset: true });
const version = z.int().positive();
const planStatus = z.enum(["open", "completed", "cancelled"]);
const expectedShare = z.strictObject({ memberId: uuid, amountMinor: minor });
const expectedShares = expectedShare.array().min(1).max(1000);
export const targetFields = { stopId: uuid.nullish(), segmentId: uuid.nullish(), activityId: uuid.nullish() };
export type CostTarget = { stopId?: string | null; segmentId?: string | null; activityId?: string | null };
const hasOneTarget = (value: CostTarget & { plannedCostId?: string | null }) =>
  [value.stopId, value.segmentId, value.activityId, value.plannedCostId].filter(Boolean).length <= 1;
const splitInput = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("equal"), participantIds: uuid.array().min(1).max(1000) }),
  z.strictObject({ type: z.literal("exact"), shares: expectedShares }),
]);
const currencyGuard = { expectedCurrency: currency.optional() };
const mutation = { idempotencyKey: uuid };
const details = { title, category, nature, ...targetFields, ...currencyGuard };
const planDetails = z.strictObject({ ...details, estimateMinor: minor, expectedShares: expectedShares.nullish() });
const expenseMetadata = z.strictObject({ ...details, plannedCostId: uuid.nullish() });
const expenseValues = {
  amountMinor: z.int().positive(), payerMemberId: uuid, occurredAt: instant, split: splitInput,
  adminOverride: z.boolean().optional(), overrideReason: z.string().trim().min(1).max(500).optional(),
};
const expenseDetails = expenseMetadata.extend(expenseValues);

export const expensePreviewInput = expenseDetails.refine(hasOneTarget, "Choose one expense link.");
const fingerprint = { eligibilityFingerprint: z.string().regex(/^[a-f0-9]{64}$/).optional() };
const change = { expectedVersion: version, ...mutation };
export const ledgerWrites = {
  create_plan: planDetails.extend(mutation).refine(hasOneTarget, "Choose one itinerary item."),
  edit_plan: z.union([planDetails.extend(change).refine(hasOneTarget, "Choose one itinerary item."),
    z.strictObject({ status: planStatus, ...change })]),
  cancel_plan: z.strictObject(change),
  create_expense: expenseDetails.extend({ ...mutation, ...fingerprint }).refine(hasOneTarget, "Choose one expense link."),
  edit_expense: z.union([expenseDetails.extend({ ...change, ...fingerprint }).refine(hasOneTarget, "Choose one expense link."),
    expenseMetadata.extend(change).refine(hasOneTarget, "Choose one expense link.")]),
  void_expense: z.strictObject(change),
};

export const expenseFilters = z.strictObject({
  q: z.string().trim().max(100).optional(), category: category.optional(), payer: uuid.optional(),
  participant: uuid.optional(), from: z.iso.date().optional(), to: z.iso.date().optional(),
  link: z.enum(["linked", "general"]).optional(), status: z.enum(["active", "voided"]).optional(), before: uuid.optional(),
}).refine(({ from, to }) => !from || !to || from <= to, { path: ["to"], message: "Choose an end date on or after the start date." });

const share = z.object({ memberId: uuid, shareMinor: minor });
export const expensePreview = z.object({ currency, amountMinor: minor, splits: share.array(), eligibilityFingerprint: z.string() });
export const ledgerChange = z.object({
  id: uuid, version, status: planStatus.optional(), currency: currency.optional(), amountMinor: minor.optional(),
  splits: share.array().optional(), voidedAt: instant.nullish(),
});

export const expenseRow = z.object({
  id: uuid, title, category, nature, amountMinor: minor, occurredAt: instant, payerMemberId: uuid, creatorMemberId: uuid,
  ...targetFields, plannedCostId: uuid.nullable(), linkLabel: z.string().nullable(), voidedAt: instant.nullable(),
  version, splitType: z.enum(["equal", "exact"]), overrideReason: z.string().nullable(), splits: share.array(),
});
export const expensePage = z.object({ items: expenseRow.array(), nextCursor: uuid.nullable() });
export const planRow = z.object({
  id: uuid, title, category, nature, estimateMinor: minor, actualMinor: aggregate, currency, status: planStatus,
  version, ...targetFields, targetLabel: z.string().nullable(), expectedShares: expectedShare.array().nullable(), hasPayments: z.boolean(),
});
export const financials = z.object({
  currency, timezone: z.string(), memberId: uuid, canEdit: z.boolean(), isAdmin: z.boolean(), currencyLocked: z.boolean(),
  summary: z.object({
    actualMinor: aggregate, estimateMinor: aggregate, budgetMinor: minor.nullable(),
    remainingMinor: aggregate.nullable(), otherCurrencyPlans: minor,
  }),
  items: z.object({ id: uuid, estimateMinor: aggregate, actualMinor: aggregate }).array(),
  plans: planRow.array(),
  recent: z.object({ id: uuid, summary: z.string(), actor: z.string(), createdAt: instant }).array(),
  balances: z.object({ memberId: uuid, name: z.string(), paidMinor: aggregate, shareMinor: aggregate, netMinor: aggregate,
    confirmedOutgoingMinor: aggregate.optional(), confirmedIncomingMinor: aggregate.optional(),
  }).array(),
});

export type Financials = z.infer<typeof financials>;
export type Expense = z.infer<typeof expenseRow>;
export type ExpensePage = z.infer<typeof expensePage>;
export type Plan = z.infer<typeof planRow>;
export type ExpenseCategory = z.infer<typeof category>;
export type ExpenseInput = z.infer<typeof expensePreviewInput>;
export type ExpensePreview = z.infer<typeof expensePreview>;
export type LedgerOperation = keyof typeof ledgerWrites;
export type ExpenseFilters = z.infer<typeof expenseFilters>;
