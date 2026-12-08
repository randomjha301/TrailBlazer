import type { ItineraryEvent } from "@/contracts/itinerary";

export function ActivityList({ items, zone }: { items: ItineraryEvent[]; zone: string }) {
  const date = new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: zone });
  if (!items.length) return <p className="ledger-empty">No activity to show yet.</p>;
  return <ol className="account-list phase6-activity">
    {items.map((event) => <li key={event.id}>
      <strong>{event.summary}</strong>
      <small>{event.actor} · <time dateTime={event.createdAt}>{date.format(new Date(event.createdAt))}</time></small>
    </li>)}
  </ol>;
}
