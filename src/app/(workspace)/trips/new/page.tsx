import { Workspace } from "@/components/account/workspace";
import { TripForm } from "@/components/account/trip-forms";
import { requireAccount } from "@/server/session";

export default async function NewTrip() {
  const { profile } = await requireAccount("/trips/new");
  return <Workspace title="Create a trip" description="Set the dates, route endpoints and currency for your group.">
    <section className="panel account-card"><TripForm defaultCurrency={profile?.preferred_currency ?? "INR"} /></section>
  </Workspace>;
}
