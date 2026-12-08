import { unstable_cache } from "next/cache";
import { z } from "zod";
import { currency } from "@/contracts/trips";
import { fxQuote, report, settlement, settlementChange, settlementWrites, tripBalance,
  type FxQuote, type SettlementAction } from "@/contracts/reporting";
import type { Database } from "./supabase";
import { ServiceError, unwrap } from "./trip-service";

type Currency = z.infer<typeof currency>;
const daySeconds = 86_400;
const providerQuote = fxQuote.pick({ base: true, quote: true, rate: true, date: true });
const loadRate = unstable_cache(async (base: Currency, quote: Currency) => {
  const response = await fetch(`https://api.frankfurter.dev/v2/rate/${base}/${quote}`, {
    cache: "no-store", signal: AbortSignal.timeout(3500),
  });
  if (!response.ok) throw new Error("Rate unavailable.");
  const entry = providerQuote.parse(await response.json());
  if (entry.base !== base || entry.quote !== quote) throw new Error("Unexpected rate pair.");
  return { ...entry, source: "Frankfurter" as const, fetchedAt: new Date().toISOString() };
}, ["trailblazer-fx-v2"], { revalidate: daySeconds });

export async function getRate(base: Currency, quote: Currency): Promise<FxQuote | null> {
  if (base === quote) return null;
  try {
    const entry = await loadRate(base, quote);
    return { ...entry, stale: Date.now() - Date.parse(entry.fetchedAt) >= daySeconds * 1000 };
  } catch {
    return null;
  }
}

export async function getSettlement(db: Database, trip: string) {
  const value = unwrap(await db.rpc("trip_settlement", { p_trip: trip }));
  if (!value) throw new ServiceError(404);
  return settlement.parse(value);
}

export async function writeSettlement(db: Database, trip: string, action: SettlementAction, id: string | null, input: unknown) {
  const { idempotencyKey, ...values } = settlementWrites[action].parse(input);
  const result = await db.rpc("write_trip_settlement", { p_trip: trip, p_action: action, p_id: id, p_input: values, p_key: idempotencyKey });
  if (result.error?.code === "PT409") {
    const message = result.error.message === "Confirm or reject payments awaiting receipt before closing the trip."
      ? result.error.message : "The trip or transfer changed. Refresh and review the current state before trying again.";
    throw new ServiceError(409, message);
  }
  if (result.error?.code === "PT422" && ["An expense does not reconcile with its recorded shares.",
    "Your participation has not started. Check your participation date in Members before starting the trip."].includes(result.error.message)) {
    throw new ServiceError(422, result.error.message);
  }
  return settlementChange.parse(unwrap(result));
}

export async function getReport(db: Database, trip: string, scope: "group" | "personal") {
  const value = unwrap(await db.rpc("trip_analytics", { p_trip: trip, p_scope: scope }));
  if (!value) throw new ServiceError(404);
  return report.parse(value);
}

export async function getAccountBalances(db: Database) {
  return tripBalance.array().parse(unwrap(await db.rpc("my_trip_balances")));
}
