import { SlidersHorizontal } from "lucide-react";
import { redirect } from "next/navigation";
import { TripWorkspace } from "@/components/account/workspace";
import { TripForm } from "@/components/account/trip-forms";
import { tripForPage } from "@/server/trip-page";

export default async function Settings({ params }: PageProps<"/trips/[tripId]/settings">) {
  const { tripId } = await params;
  const { trip } = await tripForPage(tripId,"settings");
  if (trip.role !== "admin") redirect(`/trips/${tripId}/overview`);
  const editable = ["planning", "ongoing"].includes(trip.status);
  return <TripWorkspace tripId={tripId} role={trip.role} active="settings" title="Trip settings" description={trip.name}>
    <section className="panel trip-panel" aria-labelledby="trip-details-heading">
      <header className="trip-panel-heading">
        <span className="trip-panel-icon"><SlidersHorizontal size={19} aria-hidden="true" /></span>
        <h2 id="trip-details-heading">Trip details</h2>
      </header>
      <div className="trip-panel-body trip-settings-body">
        {editable ? <TripForm key={trip.version} trip={trip} defaultCurrency={trip.base_currency} /> :
          <p className="account-description">This trip has closed.</p>}
      </div>
    </section>
  </TripWorkspace>;
}
