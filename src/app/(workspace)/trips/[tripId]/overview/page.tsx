import type { Metadata } from "next";
import Link from "next/link";
import { Route } from "lucide-react";
import { TripOverview as SampleOverview } from "@/components/trips/trip-overview";
import { referenceTrip } from "@/components/trips/reference-data";
import { TripWorkspace } from "@/components/account/workspace";
import { tripForPage } from "@/server/trip-page";
import { getItinerary } from "@/server/itinerary-service";
import { ItineraryRefresh } from "@/components/itinerary/itinerary-refresh";
import { tripSchedule } from "@/components/itinerary/itinerary-view";
import { getFinancials } from "@/server/expense-service";
import { roster } from "@/server/trip-service";
import { FinancialSummary, RunningBalances } from "@/components/expenses/financial-summary";
import { itineraryTargets } from "@/components/expenses/ledger-context";
import { QuickLedgerExpense } from "@/components/expenses/expense-entry";
import { formatLedgerMoney } from "@/domain/ledger-money";
import { TripCover } from "@/components/trips/trip-cover";
import { getRate } from "@/server/reporting-service";
import { ExpenseAccessNote } from "@/components/expenses/expense-access-note";

export const metadata: Metadata = { title: "Trip overview" };

export default async function OverviewPage({ params }: PageProps<"/trips/[tripId]/overview">) {
  const { tripId } = await params;
  if (tripId === referenceTrip.id) return <SampleOverview />;
  const { db, trip, profile } = await tripForPage(tripId, "overview");
  const preferred = profile?.preferred_currency ?? trip.base_currency;
  const [itinerary, ledger, members, rate] = await Promise.all([getItinerary(db, tripId), getFinancials(db, tripId, true),
    roster(db, tripId), getRate(trip.base_currency, preferred)]);
  const fx = rate?.base === ledger?.currency ? rate : null;
  const schedule = tripSchedule(itinerary, new Date());
  const clock = new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: itinerary.timezone });
  const dates = new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeZone: "UTC" });
  const status = { planning: "Planning", ongoing: "Ongoing trip", settlement_pending: "Settlement pending", completed: "Completed" }[trip.status];
  const dateRange = dates.formatRange(new Date(trip.start_date), new Date(trip.end_date));
  const targets = itineraryTargets(itinerary);
  const itemCosts = new Map(ledger?.items.map((item) => [item.id, item]));
  const route = itinerary.stops.map(({ name }) => name);
  return <TripWorkspace tripId={tripId} role={trip.role} active="overview" title={trip.name}
    description={`${dateRange} · ${status}`}
    titleAction={ledger && <QuickLedgerExpense context={{ trip: tripId, ledger, members, targets, fx }} floating />}>
    <ItineraryRefresh trip={tripId} />
    {ledger && <ExpenseAccessNote trip={tripId} ledger={ledger} members={members} status={trip.status} />}
    <TripCover compact id={tripId} title={trip.name} route={route.length > 1 ? `${route[0]} to ${route.at(-1)}` : route[0] ?? "Route pending"}
      dates={dateRange} status={status} members={members.slice(0, 5).map(({ id, display_name: name }, i) => ({
        id, name, initials: name.trim().split(/\s+/).slice(0, 2).map((word) => word[0]).join("").toUpperCase(),
        color: ["lavender", "mint", "warm"][i % 3],
      }))} />
    {ledger ? <FinancialSummary ledger={ledger} overview fx={fx} preferred={preferred} /> : <p className="panel ledger-empty" role="status">
      Financial totals will be available when the ledger migration is applied.
    </p>}
    <section className="panel trip-panel" aria-labelledby="overview-schedule-heading">
      <header className="trip-panel-heading"><h2 id="overview-schedule-heading">Today’s itinerary</h2></header>
      <div className="trip-panel-body">
        <p className="account-description">Times in {itinerary.timezone}</p>
        {schedule.today.length ? <ul className="account-list">{schedule.today.map((entry) => <li key={entry.id}>
          <strong>{entry.title}</strong><small><time dateTime={entry.start}>{clock.format(new Date(entry.start))}</time></small>
        </li>)}</ul> : <p>Nothing is scheduled for today.</p>}
        {schedule.next && <p className="account-description">Next scheduled: {schedule.next.title} · <time dateTime={schedule.next.start}>{clock.format(new Date(schedule.next.start))}</time></p>}
        <Link className="button button-ghost" href={`/trips/${tripId}/itinerary`}>Open itinerary</Link>
      </div>
    </section>
    <div className="account-grid trip-overview-grid">
      <section className="panel trip-panel" aria-labelledby="trip-route-heading">
        <header className="trip-panel-heading">
          <span className="trip-panel-icon"><Route size={19} aria-hidden="true" /></span>
          <h2 id="trip-route-heading">Route</h2>
        </header>
        {itinerary.stops.length ? <ol className="trip-route-list">
          {itinerary.stops.map(({ id, name }, index) => <li key={id}>
            <span className="trip-route-number" aria-hidden="true">{index + 1}</span>{name}
          </li>)}
        </ol> : <p className="trip-panel-body account-description">No stops planned yet.</p>}
      </section>
      {ledger && <section className="panel trip-panel" aria-labelledby="itinerary-spend-heading">
        <header className="trip-panel-heading"><h2 id="itinerary-spend-heading">Itinerary costs</h2></header>
        <div className="trip-panel-body">
          {targets.some(({ value }) => itemCosts.has(value)) ? <details className="ledger-overview-detail">
            <summary>Estimates and recorded expenses by item</summary>
            <ul className="account-list">{targets.map(({ value, label }) => {
              const item = itemCosts.get(value);
              return item && <li key={value}><strong>{label}</strong><small>
                {formatLedgerMoney(item.estimateMinor, ledger.currency)} estimated · {formatLedgerMoney(item.actualMinor, ledger.currency)} recorded
              </small></li>;
            })}</ul>
          </details> : <p className="account-description">No costs linked to active itinerary items yet.</p>}
          <Link className="button button-ghost" href={`/trips/${tripId}/expenses`}>Open expense tracker</Link>
        </div>
      </section>}
    </div>
    {ledger && <RunningBalances ledger={ledger} />}
    {!!ledger?.recent.length && <section className="panel trip-panel">
      <header className="trip-panel-heading"><h2>Recent expense changes</h2></header>
      <ul className="trip-panel-body account-list">{ledger.recent.map(({ id, summary, actor, createdAt }) =>
        <li key={id}><strong>{summary}</strong><small>{actor} · <time dateTime={createdAt}>{clock.format(new Date(createdAt))}</time></small></li>)}</ul>
    </section>}
  </TripWorkspace>;
}
