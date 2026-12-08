import type { Metadata } from "next";
import { TripOverview as SampleOverview } from "@/components/trips/trip-overview";
import { referenceTrip } from "@/components/trips/reference-data";
import { TripNav, Workspace } from "@/components/account/workspace";
import { tripForPage } from "@/server/trip-page";
import { budgetToDecimal } from "@/contracts/trips";

export const metadata: Metadata = { title: "Trip overview" };

export default async function OverviewPage({ params }: PageProps<"/trips/[tripId]/overview">) {
  const { tripId } = await params;
  if (tripId === referenceTrip.id) return <SampleOverview />;
  const { trip } = await tripForPage(tripId, "overview");
  const format = new Intl.NumberFormat("en-IN", { style: "currency", currency: trip.base_currency });
  return <Workspace title={trip.name} description={`${trip.start_date} to ${trip.end_date} · ${trip.status.replaceAll("_", " ")}`}>
    <TripNav id={tripId} />
    <div className="account-grid">
      <section className="panel">
        <h2>Route</h2>
        <ol className="account-list">{trip.stops.map(({ id, location_name }) => <li key={id}>{location_name}</li>)}</ol>
      </section>
      <section className="panel">
        <h2>Trip budget</h2>
        <p>{trip.budget_minor === null ? "No budget set" : format.format(budgetToDecimal(trip.budget_minor, trip.base_currency))}</p>
        <p className="account-description">{trip.base_currency} · {trip.timezone}</p>
      </section>
    </div>
  </Workspace>;
}
