// INR-only arithmetic for the visual form. The ledger domain arrives in Phase 4.
export function readReferenceMinor(value: string): number | null {
  const normalized = value.trim();
  if (!/^\d{1,9}(?:\.\d{1,2})?$/.test(normalized)) return null;
  const [whole, fraction = ""] = normalized.split(".");
  return Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
}

type Share = { id: string; minor: number };

export function referenceEqualShares(total: number, ids: readonly string[]): Share[] {
  if (ids.length === 0) return [];
  const quotient = Math.floor(total / ids.length);
  const remainder = total % ids.length;
  return [...ids].sort().map((id, index) => ({
    id,
    minor: quotient + Number(index < remainder),
  }));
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
  const sum = shares.reduce((sum, share) => sum + share.minor, 0);
  return sum === total ? shares : null;
}
