import { TripNav, Workspace } from "@/components/account/workspace";
import { TripForm } from "@/components/account/trip-forms";
import { tripForPage } from "@/server/trip-page";

export default async function Settings({ params }: PageProps<"/trips/[tripId]/settings">) {
  const { tripId } = await params;
  const { trip } = await tripForPage(tripId,"settings");
  const editable = trip.role === "admin" && ["planning","ongoing"].includes(trip.status);
  return <Workspace title="Trip settings" description={trip.name}>
    <TripNav id={tripId} />
    <section className="panel account-card">
      {editable ? <TripForm key={trip.version} trip={trip} defaultCurrency={trip.base_currency} /> :
        <p>{trip.role === "admin" ? "This trip has closed." : "Only the trip admin can change these settings."}</p>}
    </section>
  </Workspace>;
}
