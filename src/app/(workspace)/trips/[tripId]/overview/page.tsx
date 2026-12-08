import type { Metadata } from "next";
import Link from "next/link";
import { Route, Wallet } from "lucide-react";
import { TripOverview as SampleOverview } from "@/components/trips/trip-overview";
import { referenceTrip } from "@/components/trips/reference-data";
import { TripWorkspace } from "@/components/account/workspace";
import { tripForPage } from "@/server/trip-page";
import { budgetToDecimal } from "@/contracts/trips";
import { getItinerary } from "@/server/itinerary-service";
import { ItineraryRefresh } from "@/components/itinerary/itinerary-refresh";
import { tripSchedule } from "@/components/itinerary/itinerary-view";

export const metadata: Metadata = { title: "Trip overview" };

export default async function OverviewPage({ params }: PageProps<"/trips/[tripId]/overview">) {
  const { tripId } = await params;
  if (tripId === referenceTrip.id) return <SampleOverview />;
  const { db, trip } = await tripForPage(tripId, "overview");
  const itinerary = await getItinerary(db, tripId);
  const schedule = tripSchedule(itinerary, new Date());
  const clock = new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: itinerary.timezone });
  const format = new Intl.NumberFormat("en-IN", { style: "currency", currency: trip.base_currency });
  const dates = new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeZone: "UTC" });
  const status = trip.status.replaceAll("_", " ");
  return <TripWorkspace tripId={tripId} role={trip.role} active="overview" title={trip.name}
    description={`${dates.formatRange(new Date(trip.start_date), new Date(trip.end_date))} · ${status[0].toUpperCase()}${status.slice(1)}`}>
    <ItineraryRefresh trip={tripId} />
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
      <section className="panel trip-panel" aria-labelledby="trip-budget-heading">
        <header className="trip-panel-heading">
          <span className="trip-panel-icon trip-panel-icon-mint"><Wallet size={19} aria-hidden="true" /></span>
          <h2 id="trip-budget-heading">Trip budget</h2>
        </header>
        <div className="trip-panel-body">
          <p className={trip.budget_minor === null ? "account-description" : "trip-budget-value"}>
            {trip.budget_minor === null ? "No budget set" : format.format(budgetToDecimal(trip.budget_minor, trip.base_currency))}
          </p>
          <p className="account-description">{trip.base_currency} · {trip.timezone}</p>
        </div>
      </section>
    </div>
  </TripWorkspace>;
}
