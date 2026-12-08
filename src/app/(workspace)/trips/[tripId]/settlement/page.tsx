import type { Metadata } from "next";
import { TripWorkspace } from "@/components/account/workspace";
import { ItineraryRefresh } from "@/components/itinerary/itinerary-refresh";
import { SettlementBoard } from "@/components/reporting/settlement-board";
import { getRate, getSettlement } from "@/server/reporting-service";
import { tripForPage } from "@/server/trip-page";

export const metadata: Metadata = { title: "Trip settlement" };

export default async function SettlementPage({ params }: PageProps<"/trips/[tripId]/settlement">) {
  const { tripId } = await params;
  const { db, trip, profile } = await tripForPage(tripId, "settlement");
  const preferred = profile?.preferred_currency ?? trip.base_currency;
  const [data, fx] = await Promise.all([getSettlement(db, tripId), getRate(trip.base_currency, preferred)]);
  return <TripWorkspace title="Settlement" description={trip.name} tripId={tripId} role={trip.role} active="settlement">
    <ItineraryRefresh trip={tripId} />
    <SettlementBoard trip={tripId} data={data} fx={fx} preferred={preferred} />
  </TripWorkspace>;
}
