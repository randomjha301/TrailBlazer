import type { Metadata } from "next";
import Link from "next/link";
import { ActivityList } from "@/components/activity/activity-list";
import { TripWorkspace } from "@/components/account/workspace";
import { ItineraryRefresh } from "@/components/itinerary/itinerary-refresh";
import { activityCategories, activityCategory } from "@/contracts/activity";
import { uuid } from "@/contracts/trips";
import { getTripActivity } from "@/server/collaboration-service";
import { ServiceError } from "@/server/trip-service";
import { tripForPage } from "@/server/trip-page";

export const metadata: Metadata = { title: "Trip activity" };

export default async function ActivityPage({ params, searchParams }: PageProps<"/trips/[tripId]/activity">) {
  const [{ tripId }, query] = await Promise.all([params, searchParams]);
  const { db, trip } = await tripForPage(tripId, "activity");
  const category = activityCategory.safeParse(query.category).data ?? null;
  const before = uuid.safeParse(query.before).data ?? null;
  const { data, invalidCursor } = await getTripActivity(db, tripId, before, category).then(
    (data) => ({ data, invalidCursor: false }),
    async (error: unknown) => {
      if (!before || !(error instanceof ServiceError) || error.status !== 422) throw error;
      return { data: await getTripActivity(db, tripId, null, category), invalidCursor: true };
    },
  );
  const path = `/trips/${tripId}/activity`;
  const cursorLink = (cursor?: string) => `${path}?${new URLSearchParams({
    ...(category ? { category } : {}), ...(cursor ? { before: cursor } : {}),
  })}`;
  return <TripWorkspace tripId={tripId} role={trip.role} active="activity" title="Activity" description={trip.name}>
    <ItineraryRefresh trip={tripId} showStatus label="Refresh activity" />
    <form className="ledger-filters reporting-filters" action={path}>
      <label>Activity type<select name="category" defaultValue={category ?? ""}><option value="">All activity</option>
        {Object.entries(activityCategories).map(([key, title]) => <option key={key} value={key}>{title}</option>)}
      </select></label>
      <button className="button button-secondary">Apply filter</button>
    </form>
    {invalidCursor && <p role="status">That page is unavailable. Showing the latest activity.</p>}
    <section className="panel trip-panel"><div className="trip-panel-body reporting-stack">
      <ActivityList items={data.items} zone={trip.timezone} />
      <div className="ledger-actions">
        {before && !invalidCursor && <Link href={cursorLink()} className="button button-secondary">Latest activity</Link>}
        {data.nextCursor && <Link href={cursorLink(data.nextCursor)} className="button button-secondary">Older activity</Link>}
      </div>
    </div></section>
  </TripWorkspace>;
}
