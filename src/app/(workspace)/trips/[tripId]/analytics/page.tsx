import type { Metadata } from "next";
import { z } from "zod";
import { TripWorkspace } from "@/components/account/workspace";
import { ItineraryRefresh } from "@/components/itinerary/itinerary-refresh";
import { AnalyticsReport } from "@/components/reporting/analytics-report";
import { reportScope } from "@/contracts/reporting";
import { getRate, getReport } from "@/server/reporting-service";
import { tripForPage } from "@/server/trip-page";

export const metadata: Metadata = { title: "Trip analytics" };

export default async function AnalyticsPage({ params, searchParams }: PageProps<"/trips/[tripId]/analytics">) {
  const [{ tripId }, query] = await Promise.all([params, searchParams]);
  const scope = reportScope.catch("group").parse(query.scope);
  const date = z.iso.date().optional().catch(undefined);
  const { db, trip, profile } = await tripForPage(tripId, "analytics");
  const preferred = profile?.preferred_currency ?? trip.base_currency;
  const data = await getReport(db, tripId, scope);
  const fx = await getRate(data.currency, preferred);
  return <TripWorkspace tripId={tripId} title="Analytics" description={trip.name} role={trip.role} active="analytics">
    <ItineraryRefresh trip={tripId} />
    <AnalyticsReport trip={tripId} data={data} fx={fx} preferred={preferred} from={date.parse(query.from)} to={date.parse(query.to)} />
  </TripWorkspace>;
}
