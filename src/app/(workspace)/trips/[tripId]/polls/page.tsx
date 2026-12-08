import type { Metadata } from "next";
import { TripWorkspace } from "@/components/account/workspace";
import { ItineraryRefresh } from "@/components/itinerary/itinerary-refresh";
import { PollBoard } from "@/components/polls/poll-board";
import { getTripPolls } from "@/server/collaboration-service";
import { tripForPage } from "@/server/trip-page";

export const metadata: Metadata = { title: "Trip polls" };

export default async function PollsPage({ params }: PageProps<"/trips/[tripId]/polls">) {
  const { tripId } = await params;
  const { db, trip } = await tripForPage(tripId, "polls");
  const data = await getTripPolls(db, tripId);
  return <TripWorkspace tripId={tripId} role={trip.role} active="polls" title="Polls" description={trip.name}>
    <ItineraryRefresh trip={tripId} showStatus label="Refresh polls" />
    <PollBoard trip={tripId} data={data} />
  </TripWorkspace>;
}
