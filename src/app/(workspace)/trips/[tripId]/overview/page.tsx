import type { Metadata } from "next";
import { Route, Wallet } from "lucide-react";
import { TripOverview as SampleOverview } from "@/components/trips/trip-overview";
import { referenceTrip } from "@/components/trips/reference-data";
import { TripWorkspace } from "@/components/account/workspace";
import { tripForPage } from "@/server/trip-page";
import { budgetToDecimal } from "@/contracts/trips";

export const metadata: Metadata = { title: "Trip overview" };

export default async function OverviewPage({ params }: PageProps<"/trips/[tripId]/overview">) {
  const { tripId } = await params;
  if (tripId === referenceTrip.id) return <SampleOverview />;
  const { trip } = await tripForPage(tripId, "overview");
  const format = new Intl.NumberFormat("en-IN", { style: "currency", currency: trip.base_currency });
  const dates = new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeZone: "UTC" });
  const status = trip.status.replaceAll("_", " ");
  return <TripWorkspace tripId={tripId} role={trip.role} active="overview" title={trip.name}
    description={`${dates.formatRange(new Date(trip.start_date), new Date(trip.end_date))} · ${status[0].toUpperCase()}${status.slice(1)}`}>
    <div className="account-grid trip-overview-grid">
      <section className="panel trip-panel" aria-labelledby="trip-route-heading">
        <header className="trip-panel-heading">
          <span className="trip-panel-icon"><Route size={19} aria-hidden="true" /></span>
          <h2 id="trip-route-heading">Route</h2>
        </header>
        {trip.stops.length ? <ol className="trip-route-list">
          {trip.stops.map(({ id, location_name }, index) => <li key={id}>
            <span className="trip-route-number" aria-hidden="true">{index + 1}</span>{location_name}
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
