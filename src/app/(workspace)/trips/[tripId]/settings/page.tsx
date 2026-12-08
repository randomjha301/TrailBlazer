import { SlidersHorizontal } from "lucide-react";
import { redirect } from "next/navigation";
import Link from "next/link";
import { TripWorkspace } from "@/components/account/workspace";
import { TripForm } from "@/components/account/trip-forms";
import { tripForPage } from "@/server/trip-page";
import { getFinancials } from "@/server/expense-service";

export default async function Settings({ params }: PageProps<"/trips/[tripId]/settings">) {
  const { tripId } = await params;
  const { db, trip } = await tripForPage(tripId,"settings");
  if (trip.role !== "admin") redirect(`/trips/${tripId}/overview`);
  const editable = ["planning", "ongoing"].includes(trip.status);
  const ledger = editable ? await getFinancials(db, tripId, true) : null;
  return <TripWorkspace tripId={tripId} role={trip.role} active="settings" title="Trip settings" description={trip.name}>
    <section className="panel trip-panel" aria-labelledby="trip-details-heading">
      <header className="trip-panel-heading">
        <span className="trip-panel-icon"><SlidersHorizontal size={19} aria-hidden="true" /></span>
        <h2 id="trip-details-heading">Trip details</h2>
      </header>
      <div className="trip-panel-body trip-settings-body">
        {editable ? <TripForm key={trip.version} trip={trip} defaultCurrency={trip.base_currency} hasLedger={ledger?.currencyLocked} /> :
          <p className="account-description">This trip has closed.</p>}
      </div>
    </section>
    <section className="panel trip-panel">
      <header className="trip-panel-heading"><h2>Trip lifecycle</h2></header>
      <div className="trip-panel-body"><Link className="button button-secondary" href={`/trips/${tripId}/settlement`}>
        {editable ? "Review start and close options" : "View settlement history"}</Link></div>
    </section>
  </TripWorkspace>;
}
