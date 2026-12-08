import type { Metadata } from "next";
import { ItineraryBoard } from "@/components/itinerary/itinerary-board";
import { bundledCoverPaths } from "@/lib/destinations/static-covers";
import { getItinerary, getItineraryActivity } from "@/server/itinerary-service";
import { getFinancials } from "@/server/expense-service";
import { roster } from "@/server/trip-service";
import { tripForPage } from "@/server/trip-page";
import { getRate } from "@/server/reporting-service";
import "../members/crew.css";
import "./itinerary.css";

export const metadata: Metadata = { title: "Trip itinerary" };

export default async function ItineraryPage({ params }: PageProps<"/trips/[tripId]/itinerary">) {
  const { tripId } = await params;
  const { db, trip, profile } = await tripForPage(tripId, "itinerary");
  const [itinerary, history, ledger, members, rate] = await Promise.all([getItinerary(db, tripId), getItineraryActivity(db, tripId),
    getFinancials(db, tripId, true), roster(db, tripId), getRate(trip.base_currency, profile?.preferred_currency ?? trip.base_currency)]);
  return <ItineraryBoard key={tripId} trip={tripId} name={trip.name} role={trip.role}
    itinerary={itinerary} events={history} photos={bundledCoverPaths} ledger={ledger} members={members} fx={rate?.base === ledger?.currency ? rate : null} />;
}
