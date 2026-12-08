import { expensePreviewInput, ledgerWrites, type ExpenseInput } from "@/contracts/expenses";
import { pollWrites } from "@/contracts/polls";
import { settlementWrites, type SettlementAction } from "@/contracts/reporting";
import { splitExpense, validateExpenseParticipants } from "@/domain/expense-splitting";
import { demoCanEdit, demoFingerprint, demoSettlement, demoTargetLabel, type DemoTrip } from "./trip";

const unavailable = () => new Error("Refresh the demo view and try again.");

export function demoLog(trip: DemoTrip, summary: string) {
  const actor = trip.members.find(({ id }) => id === trip.memberId)!.display_name;
  trip.activity.unshift({ id: crypto.randomUUID(), createdAt: new Date().toISOString(), actor, summary });
  trip.activity = trip.activity.slice(0, 50);
  trip.revision++;
}

function previewExpense(trip: DemoTrip, data: ExpenseInput) {
  if (!demoCanEdit(trip)) throw new Error("Only active demo members can record expenses.");
  if (Date.parse(data.occurredAt) > Date.now() || !trip.members.some(({ id }) => id === data.payerMemberId)) {
    throw new Error("Choose a trip payer and an expense date through today.");
  }
  if (demoTargetLabel(trip, data) === undefined) throw unavailable();
  const splits = splitExpense(data.amountMinor, data.split);
  if (!splits) throw new Error("Check that the split adds up to the expense.");
  const eligibility = validateExpenseParticipants(trip.members, splits.map(({ memberId }) => memberId),
    data.occurredAt, !!data.adminOverride, trip.memberId === trip.members[0].id);
  if (eligibility) throw new Error(eligibility);
  return { currency: "INR", amountMinor: data.amountMinor, splits, eligibilityFingerprint: demoFingerprint(trip) };
}

function settle(trip: DemoTrip, action: SettlementAction, id: string | undefined, values: unknown) {
  const board = demoSettlement(trip);
  const now = new Date().toISOString();
  if (action === "start") {
    settlementWrites.start.parse(values);
    if (!board.canManage || trip.status !== "planning") throw unavailable();
    trip.status = "ongoing";
    demoLog(trip, "Started the trip");
    return;
  }
  if (action === "close") {
    const input = settlementWrites.close.parse(values);
    if (!board.canManage || !board.preview || input.expectedFinancialSnapshot !== demoFingerprint(trip)) throw unavailable();
    if (trip.transfers.some((row) => row.phase === "early" && row.status === "marked_paid")) {
      throw new Error("Resolve payments awaiting confirmation first.");
    }
    trip.transfers.push(...board.preview.transfers.map((row) => ({
      ...row, id: crypto.randomUUID(), phase: "final" as const, status: "pending" as const,
      algorithm: board.preview!.algorithm, version: 1, markedPaidAt: null, confirmedAt: null, rejectionReason: null,
    })));
    trip.status = board.preview.transfers.length ? "settlement_pending" : "completed";
    demoLog(trip, "Closed the expense ledger");
    return;
  }
  if (action === "record-paid") {
    const input = settlementWrites[action].parse(values);
    const row = board.live?.transfers.find((item) => item.fromMemberId === trip.memberId &&
      item.toMemberId === input.toMemberId && item.amountMinor === input.amountMinor);
    if (!row || !board.live || input.expectedFinancialSnapshot !== demoFingerprint(trip)) throw unavailable();
    trip.transfers.unshift({ ...row, id: crypto.randomUUID(), phase: "early", status: "marked_paid",
      algorithm: board.live.algorithm, version: 1, markedPaidAt: now, confirmedAt: null, rejectionReason: null });
    demoLog(trip, "Marked a payment as sent");
    return;
  }
  const input = settlementWrites[action].parse(values);
  const row = trip.transfers.find((item) => item.id === id);
  if (!row || row.version !== input.expectedVersion || (row.phase === "early" ? !board.preview : trip.status !== "settlement_pending")) throw unavailable();
  if (action === "mark-paid") {
    if (row.fromMemberId !== trip.memberId || row.phase !== "final" || row.status !== "pending") throw unavailable();
    row.status = "marked_paid";
    row.markedPaidAt = now;
    row.rejectionReason = null;
    demoLog(trip, "Marked a payment as sent");
  } else {
    if (row.toMemberId !== trip.memberId || row.status !== "marked_paid") throw unavailable();
    if (action === "confirm") {
      row.status = "confirmed";
      row.confirmedAt = now;
      if (row.phase === "final" && trip.transfers.every((item) => item.phase !== "final" || item.status === "confirmed")) trip.status = "completed";
      demoLog(trip, "Confirmed a payment");
    } else {
      row.status = row.phase === "early" ? "rejected" : "pending";
      if (row.phase === "final") row.markedPaidAt = null;
      row.rejectionReason = "reason" in input && typeof input.reason === "string" ? input.reason : null;
      demoLog(trip, "Rejected a payment");
    }
  }
  row.version++;
}

export function applyDemoRequest(before: DemoTrip, path: string, method: string, values: unknown): { next: DemoTrip; result?: unknown } {
  const match = /^\/trips\/([^/]+)\/([^/]+)(?:\/([^/]+))?(?:\/([^/]+))?$/.exec(path);
  if (!match || match[1] !== before.id) throw unavailable();
  const [, , resource, id, action] = match;
  if (resource === "expenses" && id === "preview" && method === "POST") {
    return { next: before, result: previewExpense(before, expensePreviewInput.parse(values)) };
  }
  const key = typeof values === "object" && values && "idempotencyKey" in values ? values.idempotencyKey : null;
  if (typeof key === "string" && before.requests?.includes(key)) return { next: before };
  const trip = structuredClone(before);
  if (resource === "expenses" && method === "POST" && !id) {
    const input = ledgerWrites.create_expense.parse(values);
    const preview = previewExpense(trip, input);
    if (input.eligibilityFingerprint !== preview.eligibilityFingerprint) throw unavailable();
    trip.expenses.unshift({ ...input, id: crypto.randomUUID(), creatorMemberId: trip.memberId,
      plannedCostId: input.plannedCostId ?? null, linkLabel: demoTargetLabel(trip, input) ?? null,
      version: 1, voidedAt: null, splitType: input.split.type, overrideReason: input.overrideReason ?? null, splits: preview.splits });
    demoLog(trip, `Recorded ${input.title}`);
  } else if (resource === "polls") {
    if (!demoCanEdit(trip)) throw new Error("Only active demo members can participate.");
    if (!id && method === "POST") {
      const input = pollWrites.create.parse(values);
      trip.polls.unshift({ id: crypto.randomUUID(), question: input.question, creator: trip.memberId, closed: false,
        options: input.options.map((text) => ({ id: crypto.randomUUID(), text })), votes: {} });
      demoLog(trip, "Created a poll");
    } else {
      const poll = trip.polls.find((item) => item.id === id);
      if (!poll || poll.closed) throw unavailable();
      if (action === "vote" && method === "PUT") {
        const input = pollWrites.vote.parse(values);
        if (!poll.options.some((option) => option.id === input.optionId)) throw unavailable();
        poll.votes[trip.memberId] = input.optionId;
        trip.revision++;
      } else if (action === "close" && method === "POST") {
        pollWrites.close.parse(values);
        if (poll.creator !== trip.memberId && trip.members[0].id !== trip.memberId) throw unavailable();
        poll.closed = true;
        demoLog(trip, "Closed a poll");
      } else throw unavailable();
    }
  } else if (method === "POST" && (resource === "start" || resource === "close") && !id) {
    settle(trip, resource, id, values);
  } else if (resource === "settlements" && method === "POST") {
    if (!id) settle(trip, "record-paid", undefined, values);
    else if (action === "mark-paid" || action === "confirm" || action === "reject") settle(trip, action, id, values);
    else throw unavailable();
  } else throw unavailable();
  if (typeof key === "string") trip.requests = [...(trip.requests ?? []).slice(-99), key];
  return { next: trip };
}
