import type { Financials } from "@/contracts/expenses";
import { currencyFractionDigits } from "@/contracts/trips";

export function formatLedgerMoney(minor: number | string, currency: Financials["currency"]) {
  const amount = BigInt(minor);
  const digits = currencyFractionDigits(currency);
  const divisor = BigInt(10) ** BigInt(digits);
  const whole = amount / divisor;
  const fraction = (amount < BigInt(0) ? -amount : amount) % divisor;
  return new Intl.NumberFormat("en-IN", { style: "currency", currency })
    .formatToParts(whole === BigInt(0) && amount < BigInt(0) ? -0 : whole)
    .map((part) => part.type === "fraction" ? String(fraction).padStart(digits, "0") : part.value).join("");
}

export const categoryLabels = {
  food: "Food", stay: "Stay", transport: "Transport", activities: "Activities", shopping: "Shopping", other: "Other",
};

export function costTargetId(target: { stopId?: string | null; segmentId?: string | null; activityId?: string | null }) {
  return target.stopId ?? target.segmentId ?? target.activityId ?? null;
}
