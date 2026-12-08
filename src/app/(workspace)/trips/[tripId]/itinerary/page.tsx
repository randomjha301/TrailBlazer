import type { Metadata } from "next";
import { ItineraryBoard } from "@/components/itinerary/itinerary-board";
import { bundledCoverPaths } from "@/lib/destinations/static-covers";
import { getItinerary, getItineraryActivity } from "@/server/itinerary-service";
import { tripForPage } from "@/server/trip-page";
import "../members/crew.css";
import "./itinerary.css";

export const metadata: Metadata = { title: "Trip itinerary" };

export default async function ItineraryPage({ params }: PageProps<"/trips/[tripId]/itinerary">) {
  const { tripId } = await params;
  const { db, trip } = await tripForPage(tripId, "itinerary");
  const [itinerary, history] = await Promise.all([getItinerary(db, tripId), getItineraryActivity(db, tripId)]);
  return <ItineraryBoard key={tripId} trip={tripId} name={trip.name} role={trip.role}
    itinerary={itinerary} events={history} photos={bundledCoverPaths} />;
}
