import { z } from "zod";
import { expenseRow, planRow, type Financials } from "@/contracts/expenses";
import { itineraryEvent, itinerarySnapshot } from "@/contracts/itinerary";
import { settlementTransfer, tripStatus, type Settlement } from "@/contracts/reporting";
import type { PollSnapshot } from "@/contracts/polls";
import { uuid } from "@/contracts/trips";
import { splitExpense, expenseEligibility } from "@/domain/expense-splitting";
import { optimizeSettlement } from "@/domain/settlement";
import { costTargetId } from "@/domain/ledger-money";

const instant = z.iso.datetime({ offset: true });
const memberSchema = z.object({ id: uuid, display_name: z.string(), joined_at: instant, left_at: instant.nullable() });
const pollSchema = z.object({ id: uuid, question: z.string(), creator: uuid, closed: z.boolean(),
  options: z.array(z.object({ id: uuid, text: z.string() })), votes: z.record(uuid, uuid) });
export const demoSchema = z.object({
  id: uuid, memberId: uuid, status: tripStatus, revision: z.int().positive(),
  startDate: z.iso.date(), endDate: z.iso.date(), members: memberSchema.array().length(4),
  itinerary: itinerarySnapshot, expenses: expenseRow.array(), plans: planRow.array(),
  transfers: settlementTransfer.array(), polls: pollSchema.array(), activity: itineraryEvent.array(),
  requests: z.array(uuid).optional(),
}).superRefine((value, context) => {
  if (!value.members.some(({ id }) => id === value.memberId)) {
    context.addIssue({ code: "custom", path: ["memberId"], message: "The active demo member must belong to the trip." });
  }
  value.polls.forEach((poll, index) => {
    if (!value.members.some(({ id }) => id === poll.creator)) {
      context.addIssue({ code: "custom", path: ["polls", index, "creator"], message: "Poll creators must belong to the trip." });
    }
  });
});
export type DemoTrip = z.infer<typeof demoSchema>;

export const demoTitle = "Konkan coast getaway";
export const demoBudget = 1_600_000;
const dayMs = 86_400_000;
const key = (n: number) => `6c720000-1f5e-440c-8000-${String(n).padStart(12, "0")}`;

export function makeDemoTrip(now = new Date(), id = crypto.randomUUID()): DemoTrip {
  const at = (offset: number) => new Date(now.getTime() + offset * dayMs).toISOString();
  const members = ["Asha", "Dev", "Mira", "Neel"].map((display_name, index) => ({
    id: key(index + 1), display_name, joined_at: index === 2 ? at(-1) : at(-4), left_at: index === 3 ? at(-0.5) : null,
  }));
  const memberId = members[0].id;
  const stops = ["Mumbai", "Ratnagiri", "Goa"].map((name, index) => ({
    id: key(11 + index), name, arrivalAt: index === 0 ? null : at(index * 2 - 3),
    departureAt: index === 2 ? null : at(index * 2 - 2.5), version: 1, notes: index === 1 ? "Meet at the station entrance." : null,
  }));
  const itinerary: DemoTrip["itinerary"] = {
    timezone: "Asia/Kolkata", canEdit: true, revision: 1, routeVersion: 1, stops,
    segments: [{ id: key(21), fromStopId: stops[0].id, toStopId: stops[1].id, mode: "train", notes: null, version: 1 },
      { id: key(22), fromStopId: stops[1].id, toStopId: stops[2].id, mode: "car", notes: "Shared cab", version: 1 }],
    activities: [{ id: key(23), title: "Sunset at the beach", stopId: stops[2].id, startsAt: at(1.25), endsAt: at(1.33), notes: null, version: 1 }],
  };
  const plans: DemoTrip["plans"] = [
    { id: key(31), title: "Ratnagiri guesthouse", estimateMinor: 520000, actualMinor: "0", currency: "INR", status: "open",
      category: "stay", nature: "fixed", version: 1, stopId: stops[1].id, targetLabel: stops[1].name, expectedShares: null, hasPayments: false },
    { id: key(32), title: "Cab to Goa", estimateMinor: 240000, actualMinor: "0", currency: "INR", status: "open",
      category: "transport", nature: "fixed", version: 1, segmentId: itinerary.segments[1].id, targetLabel: "Ratnagiri to Goa", expectedShares: null, hasPayments: false },
  ];
  const expenses: DemoTrip["expenses"] = [
    { id: key(41), title: "Guesthouse deposit", category: "stay", nature: "fixed", amountMinor: 300001,
      occurredAt: at(-2), payerMemberId: memberId, creatorMemberId: memberId, plannedCostId: plans[0].id, linkLabel: plans[0].title,
      version: 1, voidedAt: null, splitType: "equal", overrideReason: null,
      splits: splitExpense(300001, { type: "equal", participantIds: [memberId, members[1].id, members[3].id] })! },
    { id: key(42), title: "Coastal lunch", category: "food", nature: "variable", amountMinor: 180000,
      occurredAt: at(-0.25), payerMemberId: members[1].id, creatorMemberId: members[1].id, plannedCostId: null, linkLabel: null,
      version: 1, voidedAt: null, splitType: "exact", overrideReason: null,
      splits: [{ memberId, shareMinor: 65000 }, { memberId: members[1].id, shareMinor: 55000 }, { memberId: members[2].id, shareMinor: 60000 }] },
  ];
  return {
    id, memberId, status: "ongoing", revision: 1, startDate: at(-3).slice(0, 10), endDate: at(2).slice(0, 10),
    members, itinerary, plans, expenses, transfers: [{
      id: key(71), fromMemberId: members[3].id, toMemberId: memberId, amountMinor: "25000", phase: "early",
      status: "confirmed", algorithm: "exact", version: 2, markedPaidAt: at(-1.75), confirmedAt: at(-1.5), rejectionReason: null,
    }],
    polls: [{ id: key(51), question: "What should we do on our free morning in Goa?", creator: memberId, closed: false,
      options: [{ id: key(52), text: "Heritage walk" }, { id: key(53), text: "Beach morning" }, { id: key(54), text: "Local market" }],
      votes: { [memberId]: key(52), [members[1].id]: key(53) } }],
    activity: [{ id: key(61), createdAt: at(-0.25), actor: "Dev", summary: "Recorded Coastal lunch" },
      { id: key(62), createdAt: at(-2), actor: "Asha", summary: "Recorded Guesthouse deposit" }],
  };
}

export function demoCanEdit(trip: DemoTrip, now = new Date().toISOString()) {
  const member = trip.members.find(({ id }) => id === trip.memberId);
  return !!member && (trip.status === "planning" || trip.status === "ongoing") &&
    (trip.status === "planning" ? !member.left_at || member.left_at > now : expenseEligibility(member, now) === null);
}

export function demoFinancials(trip: DemoTrip): Financials {
  const expenses = trip.expenses.filter(({ voidedAt }) => !voidedAt);
  const plans = trip.plans.map((plan) => {
    const paid = expenses.filter((expense) => expense.plannedCostId === plan.id);
    return { ...plan, actualMinor: String(paid.reduce((sum, row) => sum + BigInt(row.amountMinor), BigInt(0))), hasPayments: paid.length > 0 };
  });
  const estimate = plans.filter((row) => row.status !== "cancelled").reduce((sum, row) => sum + row.estimateMinor, 0);
  const actual = expenses.reduce((sum, row) => sum + BigInt(row.amountMinor), BigInt(0));
  const balances = trip.members.map(({ id, display_name }) => {
    const paid = expenses.reduce((sum, row) => row.payerMemberId === id ? sum + BigInt(row.amountMinor) : sum, BigInt(0));
    const share = expenses.reduce((sum, row) => sum + BigInt(row.splits.find((split) => split.memberId === id)?.shareMinor ?? 0), BigInt(0));
    const sent = trip.transfers.reduce((sum, row) => row.status === "confirmed" && row.fromMemberId === id ? sum + BigInt(row.amountMinor) : sum, BigInt(0));
    const received = trip.transfers.reduce((sum, row) => row.status === "confirmed" && row.toMemberId === id ? sum + BigInt(row.amountMinor) : sum, BigInt(0));
    return { memberId: id, name: display_name, paidMinor: String(paid), shareMinor: String(share),
      confirmedOutgoingMinor: String(sent), confirmedIncomingMinor: String(received), netMinor: String(paid - share + sent - received) };
  });
  return { currency: "INR", timezone: trip.itinerary.timezone, memberId: trip.memberId,
    canEdit: demoCanEdit(trip), isAdmin: trip.memberId === trip.members[0].id, currencyLocked: true,
    summary: { actualMinor: String(actual), estimateMinor: String(estimate), budgetMinor: demoBudget,
      remainingMinor: String(BigInt(demoBudget) - actual), otherCurrencyPlans: 0 },
    items: [], plans, balances, recent: trip.activity,
  };
}

export function demoFingerprint(trip: DemoTrip) {
  return trip.revision.toString(16).padStart(64, "0");
}

export function demoSettlement(trip: DemoTrip): Settlement {
  const ledger = demoFinancials(trip);
  const balances = ledger.balances.map((row) => ({ ...row,
    confirmedOutgoingMinor: row.confirmedOutgoingMinor ?? "0", confirmedIncomingMinor: row.confirmedIncomingMinor ?? "0" }));
  const open = trip.status === "planning" || trip.status === "ongoing";
  const plan = optimizeSettlement(balances);
  const awaiting = trip.transfers.filter((row) => row.phase === "early" && row.status === "marked_paid");
  const reserved = optimizeSettlement(balances.map((row) => {
    let net = BigInt(row.netMinor);
    for (const pending of awaiting) {
      if (pending.fromMemberId === row.memberId) net += BigInt(pending.amountMinor);
      if (pending.toMemberId === row.memberId) net -= BigInt(pending.amountMinor);
    }
    return { ...row, netMinor: String(net) };
  }));
  const debts = new Map(balances.map((row) => [row.memberId, BigInt(row.netMinor)]));
  const live = { ...reserved, transfers: reserved.transfers.filter((row) => {
    const amount = BigInt(row.amountMinor);
    return amount <= -(debts.get(row.fromMemberId) ?? BigInt(0)) && amount <= (debts.get(row.toMemberId) ?? BigInt(0)) &&
      !awaiting.some((item) => item.fromMemberId === row.fromMemberId && item.toMemberId === row.toMemberId);
  }) };
  return {
    currency: ledger.currency, memberId: trip.memberId, status: trip.status, isAdmin: ledger.isAdmin,
    canManage: ledger.isAdmin && ledger.canEdit, balances, transfers: trip.transfers,
    live: open ? live : null,
    preview: open ? { ...plan, openPlannedCostCount: trip.plans.filter((row) => row.status === "open").length,
      financialSnapshot: demoFingerprint(trip) } : null,
  };
}

export function demoPolls(trip: DemoTrip): PollSnapshot {
  const active = demoCanEdit(trip);
  return { canCreate: active, polls: trip.polls.map((poll) => {
    const creator = trip.members.find(({ id }) => id === poll.creator);
    if (!creator) throw new Error("A demo poll creator must belong to the trip.");
    return {
      id: poll.id, question: poll.question, creator: creator.display_name,
      closed: poll.closed || !["ongoing", "planning"].includes(trip.status),
      canClose: active && !poll.closed && (trip.memberId === poll.creator || trip.memberId === trip.members[0].id),
      canVote: active && !poll.closed, myVote: poll.votes[trip.memberId] ?? null,
      options: poll.options.map((option) => ({ ...option, votes: Object.values(poll.votes).filter((id) => id === option.id).length })),
    };
  }) };
}

export function demoTargetLabel(trip: DemoTrip, input: { plannedCostId?: string | null; stopId?: string | null; segmentId?: string | null; activityId?: string | null }) {
  if (input.plannedCostId) return trip.plans.find(({ id }) => id === input.plannedCostId)?.title;
  const id = costTargetId(input);
  if (!id) return null;
  const stop = trip.itinerary.stops.find((entry) => entry.id === id);
  const activity = trip.itinerary.activities.find((entry) => entry.id === id);
  const segment = trip.itinerary.segments.find((entry) => entry.id === id);
  return stop?.name ?? activity?.title ?? (segment ? trip.itinerary.stops.filter((item) =>
    item.id === segment.fromStopId || item.id === segment.toStopId).map((item) => item.name).join(" to ") : undefined);
}
