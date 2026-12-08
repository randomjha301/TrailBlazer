import type { Metadata } from "next";
import { Fragment } from "react";
import { TripWorkspace } from "@/components/account/workspace";
import { ItineraryBoard } from "@/components/itinerary/itinerary-board";
import { ItineraryRefresh } from "@/components/itinerary/itinerary-refresh";
import { getItinerary, getItineraryActivity } from "@/server/itinerary-service";
import { tripForPage } from "@/server/trip-page";
import "../members/crew.css";
import "./itinerary.css";

export const metadata: Metadata = { title: "Trip itinerary" };

export default async function ItineraryPage({ params }: PageProps<"/trips/[tripId]/itinerary">) {
  const { tripId } = await params;
  const { db, trip } = await tripForPage(tripId, "itinerary");
  const [itinerary, history] = await Promise.all([getItinerary(db, tripId), getItineraryActivity(db, tripId)]);
  return <TripWorkspace tripId={tripId} role={trip.role} active="itinerary" title="Itinerary" description={trip.name}>
    <Fragment key={tripId}>
      <ItineraryRefresh trip={tripId} showStatus />
      <ItineraryBoard trip={tripId} itinerary={itinerary} events={history} />
    </Fragment>
  </TripWorkspace>;
}
