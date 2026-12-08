import { TripCrew } from "@/components/account/trip-crew";
import { readTripCrew } from "@/server/trip-service";
import { tripForPage } from "@/server/trip-page";
import "./crew.css";

export default async function MembersPage({ params }: PageProps<"/trips/[tripId]/members">) {
  const { tripId } = await params;
  const { db, id, trip } = await tripForPage(tripId, "members");
  const crew = await readTripCrew(db, tripId);
  return <TripCrew key={tripId} trip={tripId} currentUser={id} name={trip.name} role={trip.role} zone={trip.timezone} tripStatus={trip.status} crew={crew} />;
}
