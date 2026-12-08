import type { ExpenseInput } from "@/contracts/expenses";

type Share = { memberId: string; shareMinor: number };
type Member = { id: string; joined_at: string; left_at: string | null };

export function expenseEligibility(member: Member, occurredAt: string) {
  const time = Date.parse(occurredAt);
  if (!Number.isFinite(time)) return "Choose the expense time";
  if (Date.parse(member.joined_at) > time) return "Had not joined yet";
  if (member.left_at && Date.parse(member.left_at) <= time) return "Had already left";
  return null;
}

export function splitExpense(total: number, split: ExpenseInput["split"]): Share[] | null {
  if (!Number.isSafeInteger(total) || total < 0) return null;
  const ids = split.type === "equal" ? split.participantIds : split.shares.map(({ memberId }) => memberId);
  if (!ids.length || new Set(ids).size !== ids.length) return null;
  if (split.type === "equal") {
    // BigInt keeps division exact even when the canonical total approaches the safe-integer limit.
    const amount = BigInt(total);
    const count = BigInt(ids.length);
    const quotient = amount / count;
    const remainder = Number(amount % count);
    return [...ids].sort().map((memberId, index) => ({ memberId, shareMinor: Number(quotient) + Number(index < remainder) }));
  }
  let remaining = total;
  const amounts = new Map<string, number>();
  for (const { memberId, amountMinor } of split.shares) {
    if (!Number.isSafeInteger(amountMinor) || amountMinor < 0 || amountMinor > remaining) return null;
    amounts.set(memberId, amountMinor);
    remaining -= amountMinor;
  }
  return remaining === 0 ? [...ids].sort().map((memberId) => ({ memberId, shareMinor: amounts.get(memberId)! })) : null;
}

export function validateExpenseParticipants(
  members: readonly Member[], ids: readonly string[], occurredAt: string, adminOverride: boolean, isAdmin: boolean,
) {
  if (adminOverride && !isAdmin) return "Only admins can override participation dates.";
  for (const id of ids) {
    const member = members.find((candidate) => candidate.id === id);
    if (!member) return "Choose participants from this trip.";
    if (!adminOverride && expenseEligibility(member, occurredAt)) return "Review participation dates for the selected members.";
  }
  return null;
}
