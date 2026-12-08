import { budgetToMinor } from "@/contracts/trips";
import { splitExpense } from "@/domain/expense-splitting";

export function readReferenceMinor(value: string): number | null {
  const normalized = value.trim();
  if (!/^\d{1,9}(?:\.\d{1,2})?$/.test(normalized)) return null;
  return budgetToMinor(normalized, "INR") ?? null;
}

type Share = { id: string; minor: number };

export function referenceEqualShares(total: number, ids: readonly string[]): Share[] {
  return splitExpense(total, { type: "equal", participantIds: [...ids] })
    ?.map(({ memberId, shareMinor }) => ({ id: memberId, minor: shareMinor })) ?? [];
}

export function referenceExactShares(
  total: number,
  ids: readonly string[],
  entered: Record<string, string>,
): Share[] | null {
  if (ids.length === 0) return null;
  const shares: Share[] = [];
  for (const id of ids) {
    const minor = readReferenceMinor(entered[id] ?? "");
    if (minor === null) return null;
    shares.push({ id, minor });
  }
  const split = { type: "exact" as const, shares: shares.map(({ id, minor }) => ({ memberId: id, amountMinor: minor })) };
  return splitExpense(total, split) ? shares : null;
}
