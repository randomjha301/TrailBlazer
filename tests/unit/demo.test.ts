import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { applyDemoRequest } from "@/demo/service";
import { demoFinancials, demoFingerprint, demoPolls, demoSchema, demoSettlement, makeDemoTrip, type DemoTrip } from "@/demo/trip";
import { expenseEligibility } from "@/domain/expense-splitting";
import { MAX_POLL_OPTIONS, pollInput } from "@/contracts/polls";

const time = new Date("2026-12-08T09:00:00Z");
function mutate(trip: DemoTrip, path: string, input: object, method = "POST") {
  return applyDemoRequest(trip, `/trips/${trip.id}/${path}`, method, { ...input, idempotencyKey: crypto.randomUUID() }).next;
}

beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(time); });
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

describe("browser demo adapter", () => {
  it("seeds independent sessions and round-trips their persisted data", () => {
    const first = makeDemoTrip(time);
    const second = makeDemoTrip(time);
    expect(first.id).not.toBe(second.id);
    first.itinerary.stops[0].name = "Changed stop";
    expect(second.itinerary.stops[0].name).toBe("Mumbai");
    expect(demoSchema.parse(JSON.parse(JSON.stringify(first)))).toEqual(first);
    expect(expenseEligibility(first.members[2], first.expenses[0].occurredAt)).toBe("Had not joined yet");
    expect(expenseEligibility(first.members[3], first.expenses[1].occurredAt)).toBe("Had already left");
  });

  it("previews and saves exact minor-unit splits without a network call", () => {
    const fetch = vi.fn(() => { throw new Error("Network request in local demo"); });
    vi.stubGlobal("fetch", fetch);
    const trip = makeDemoTrip(time);
    const path = `/trips/${trip.id}/expenses`;
    const input = { title: "Breakfast", category: "food", nature: "variable", amountMinor: 11,
      payerMemberId: trip.memberId, occurredAt: time.toISOString(),
      split: { type: "equal", participantIds: trip.members.slice(0, 3).map(({ id }) => id) } };
    const preview = applyDemoRequest(trip, `${path}/preview`, "POST", input);
    const request = { ...input, eligibilityFingerprint: demoFingerprint(trip), idempotencyKey: crypto.randomUUID() };
    const data = applyDemoRequest(trip, path, "POST", request).next;
    expect(preview.result).toMatchObject({ amountMinor: 11, splits: [{ shareMinor: 4 }, { shareMinor: 4 }, { shareMinor: 3 }] });
    expect(trip.expenses).toHaveLength(2);
    expect(data.expenses).toHaveLength(3);
    expect(applyDemoRequest(data, path, "POST", request).next).toBe(data);
    expect(demoFinancials(data).summary.actualMinor).toBe("480012");
    expect(fetch).not.toHaveBeenCalled();
  });

  it("updates balances only when the receiving demo member confirms", () => {
    const start = makeDemoTrip(time);
    const suggestion = demoSettlement(start).live!.transfers[0];
    const payer = { ...start, memberId: suggestion.fromMemberId };
    const pending = mutate(payer, "settlements", { amountMinor: suggestion.amountMinor, toMemberId: suggestion.toMemberId,
      expectedFinancialSnapshot: demoFingerprint(payer) });
    const transfer = pending.transfers[0];
    expect(transfer.status).toBe("marked_paid");
    expect(demoFinancials(pending).balances).toEqual(demoFinancials(start).balances);
    expect(() => mutate(pending, `settlements/${transfer.id}/confirm`, { expectedVersion: 1 })).toThrow();
    const confirmed = mutate({ ...pending, memberId: suggestion.toMemberId }, `settlements/${transfer.id}/confirm`, { expectedVersion: 1 });
    expect(confirmed.status).toBe("ongoing");
    expect(confirmed.transfers[0].status).toBe("confirmed");
    expect(demoFinancials(confirmed).summary.actualMinor).toBe(demoFinancials(start).summary.actualMinor);
    expect(demoFinancials(confirmed).balances).not.toEqual(demoFinancials(start).balances);
  });

  it("counts one vote per active member and supports changes until close", () => {
    const trip = makeDemoTrip(time);
    const [poll] = trip.polls;
    const next = mutate(trip, `polls/${poll.id}/vote`, { optionId: poll.options[2].id }, "PUT");
    expect(demoPolls(next).polls[0].options.map((option) => option.votes)).toEqual([0, 1, 1]);
    expect(() => mutate({ ...trip, memberId: trip.members[3].id }, `polls/${poll.id}/vote`,
      { optionId: poll.options[0].id }, "PUT")).toThrow("Only active");
    const closed = mutate(next, `polls/${poll.id}/close`, {});
    expect(demoPolls(closed).polls[0].canVote).toBe(false);
    expect(() => mutate(closed, `polls/${poll.id}/vote`, { optionId: poll.options[0].id }, "PUT")).toThrow();
    expect(pollInput.safeParse({ question: "Lunch?", options: ["Cafe", " cafe "] }).success).toBe(false);
  });

  it("rejects persisted polls whose creator is outside the trip and enforces the shared option limit", () => {
    const trip = makeDemoTrip(time);
    expect(demoSchema.safeParse({
      ...trip,
      polls: [{ ...trip.polls[0], creator: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa" }],
    }).success).toBe(false);
    expect(pollInput.safeParse({
      question: "Plan?",
      options: Array.from({ length: MAX_POLL_OPTIONS }, (_, index) => `Option ${index + 1}`),
    }).success).toBe(true);
    expect(pollInput.safeParse({
      question: "Plan?",
      options: Array.from({ length: MAX_POLL_OPTIONS + 1 }, (_, index) => `Option ${index + 1}`),
    }).success).toBe(false);
  });
});
