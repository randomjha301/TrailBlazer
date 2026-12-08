import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { TripOverview } from "@/components/trips/trip-overview";
import { referenceTrip } from "@/components/trips/reference-data";

export const metadata: Metadata = { title: "The Konkan Coast overview" };

export default async function OverviewPage({ params }: PageProps<"/trips/[tripId]/overview">) {
  const { tripId } = await params;
  if (tripId !== referenceTrip.id) notFound();
  return <TripOverview />;
}
