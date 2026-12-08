import { z } from "zod";
import type { Metadata } from "next";
import { TripWorkspace } from "@/components/account/workspace";
import { ExpenseTracker } from "@/components/expenses/expense-tracker";
import { itineraryTargets } from "@/components/expenses/ledger-context";
import { ItineraryRefresh } from "@/components/itinerary/itinerary-refresh";
import { expenseFilters, expenseViews } from "@/contracts/expenses";
import { getFinancials, listExpenses } from "@/server/expense-service";
import { getItinerary } from "@/server/itinerary-service";
import { tripForPage } from "@/server/trip-page";
import { roster } from "@/server/trip-service";
import { getRate } from "@/server/reporting-service";
import { ExpenseAccessNote } from "@/components/expenses/expense-access-note";

export const metadata: Metadata = { title: "Trip expenses" };

export default async function ExpensesPage({ params, searchParams }: PageProps<"/trips/[tripId]/expenses">) {
  const [{ tripId }, { view: raw, ...query }] = await Promise.all([params, searchParams]);
  const view = z.enum(expenseViews).catch("all").parse(raw);
  const filters = expenseFilters.safeParse(Object.fromEntries(Object.entries(query).filter(([, value]) => typeof value === "string" && value)));
  const { db, trip, profile } = await tripForPage(tripId, "expenses");
  const ledger = await getFinancials(db, tripId, true);
  const filter = filters.data ?? {};
  const data = ledger ? await Promise.all([roster(db, tripId), getItinerary(db, tripId),
    view === "planned" ? { items: [], nextCursor: null } : listExpenses(db, tripId, filter),
    getRate(ledger.currency, profile?.preferred_currency ?? ledger.currency)]) : null;
  return <TripWorkspace tripId={tripId} role={trip.role} active="expenses" title="Expenses" description={trip.name}>
    <ItineraryRefresh trip={tripId} />
    {ledger && data && <ExpenseAccessNote trip={tripId} ledger={ledger} members={data[0]} status={trip.status} />}
    {!filters.success && <p className="ledger-error" role="alert">The expense filters were reset. {filters.error.issues[0]?.message}</p>}
    {ledger && data ? <ExpenseTracker key={`${view}:${JSON.stringify(filter)}`} context={{
      trip: tripId, ledger, members: data[0], targets: itineraryTargets(data[1]), fx: data[3],
    }} records={data[2]} view={view} filter={filter} /> :
      <p className="panel ledger-empty" role="status">Expenses will be available when the ledger migration is applied.</p>}
  </TripWorkspace>;
}
