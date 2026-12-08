import type { z } from "zod";
import type { CostTarget, ExpenseCategory, Financials } from "@/contracts/expenses";
import type { Itinerary } from "@/contracts/itinerary";
import type { FxQuote } from "@/contracts/reporting";
import type { memberRow } from "@/contracts/trips";

export type LedgerMember = Pick<z.infer<typeof memberRow>, "id" | "display_name" | "joined_at" | "left_at">;
export type TargetOption = { value: string; label: string; target: CostTarget; category: ExpenseCategory };
export type LedgerContext = { trip: string; ledger: Financials; members: LedgerMember[]; targets: TargetOption[]; fx?: FxQuote | null };

export function itineraryTargets(itinerary: Itinerary): TargetOption[] {
  const names = new Map(itinerary.stops.map(({ id, name }) => [id, name]));
  return [
    ...itinerary.stops.map(({ id, name }) => ({ value: id, label: name, target: { stopId: id }, category: "stay" as const })),
    ...itinerary.segments.map(({ id, fromStopId, toStopId }) => ({
      value: id, label: `${names.get(fromStopId)} to ${names.get(toStopId)}`, target: { segmentId: id }, category: "transport" as const,
    })),
    ...itinerary.activities.map(({ id, title, stopId }) => ({
      value: id, label: `${title} · ${names.get(stopId)}`, target: { activityId: id }, category: "activities" as const,
    })),
  ];
}
