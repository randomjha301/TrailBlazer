"use client";

import { ArrowDown, ArrowUp, BusFront, CarFront, ExternalLink, Footprints, MapPin, Plane, Plus, TrainFront, Bike, Route } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState, type MouseEvent } from "react";
import { z } from "zod";
import { itineraryEvent, travelModes, type Itinerary, type ItineraryEvent, type ItineraryStop } from "@/contracts/itinerary";
import { uuid } from "@/contracts/trips";
import { Button } from "@/components/ui/button";
import { MutationForm } from "@/components/account/mutation-form";
import { ItineraryEditor, type Editor } from "./itinerary-editor";
import { durationLabel, moveNeighbors, outsideStop, overlapsNext } from "./itinerary-view";

const modeIcons = { car: CarFront, bus: BusFront, train: TrainFront, flight: Plane, bike: Bike, walking: Footprints };
const eventPage = z.object({ items: itineraryEvent.array(), nextCursor: uuid.nullable() });
type EventPage = z.infer<typeof eventPage>;

function RecentChanges({ trip, events, format }: { trip: string; events: EventPage; format: Intl.DateTimeFormat }) {
  const [older, setOlder] = useState<{ items: ItineraryEvent[]; nextCursor: string | null }>();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const cursor = older ? older.nextCursor : events.nextCursor;
  const items = Array.from(new Map([...events.items, ...(older?.items ?? [])].map((item) => [item.id, item])).values());

  async function loadOlder() {
    if (!cursor || pending) return;
    setPending(true); setError("");
    try {
      const response = await fetch(`/api/v1/trips/${trip}/activity?before=${encodeURIComponent(cursor)}`, { cache: "no-store" });
      if (!response.ok) throw new Error();
      const result = z.object({ data: eventPage }).parse(await response.json()).data;
      setOlder((previous) => ({ items: [...(previous?.items ?? events.items), ...result.items], nextCursor: result.nextCursor }));
    } catch { setError("Couldn’t load older changes. Try again."); }
    finally { setPending(false); }
  }

  return <section className="panel trip-panel" aria-labelledby="itinerary-changes">
    <header><h2 id="itinerary-changes">Recent changes</h2></header>
    <div className="trip-panel-body">
      {items.length ? <ul className="itinerary-events">{items.map((event) => <li key={event.id}>
        <strong>{event.summary}</strong><p className="account-description">{event.actor} · <time dateTime={event.createdAt}>{format.format(new Date(event.createdAt))}</time></p>
      </li>)}</ul> : <p className="account-description">Route and schedule changes will appear here.</p>}
      {error && <p role="alert" className="itinerary-warning">{error}</p>}
      {cursor && <Button variant="secondary" disabled={pending} onClick={loadOlder}>{pending ? "Loading…" : "Load older changes"}</Button>}
    </div>
  </section>;
}

function MapsLink({ stop }: { stop: ItineraryStop }) {
  const query = new URLSearchParams({ api: "1", query: stop.name });
  return <a className="button button-ghost" href={`https://www.google.com/maps/search/?${query}`} target="_blank" rel="noopener noreferrer">
    <ExternalLink size={15} aria-hidden="true" /> Open in Google Maps <span className="sr-only">for {stop.name} (new tab)</span>
  </a>;
}

export function ItineraryBoard({ trip, itinerary, events }: { trip: string; itinerary: Itinerary; events: EventPage }) {
  const router = useRouter();
  const [editing, setEditing] = useState<{ editor: Editor; initial: Itinerary }>();
  const [added, setAdded] = useState<string>();
  const focus = useRef<HTMLElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const format = new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: itinerary.timezone });
  const time = (stamp: string) => <time dateTime={stamp}>{format.format(new Date(stamp))}</time>;
  const segments = new Map(itinerary.segments.map((segment) => [segment.fromStopId, segment]));

  function edit(editor: Editor, event: MouseEvent<HTMLButtonElement>) {
    focus.current = event.currentTarget;
    setEditing({ editor, initial: itinerary });
  }

  return <>
    {!itinerary.canEdit && <p className="itinerary-note">Read-only itinerary. Editing is available to active participants while the trip is open.</p>}
    <section className="panel trip-panel" aria-labelledby="route-plan-heading">
      <header className="itinerary-plan-heading">
        <div><h2 id="route-plan-heading" tabIndex={-1} ref={heading}>Route plan</h2>
          <p className="account-description">Times in {itinerary.timezone}</p></div>
        {itinerary.canEdit && <Button variant="secondary" onClick={(event) => edit({ kind: "add-stop", index: 0 }, event)}>
          <Plus size={16} aria-hidden="true" /> Add first stop
        </Button>}
      </header>
      {added && itinerary.canEdit && itinerary.stops.some((stop) => stop.id === added) && <div className="itinerary-note itinerary-inline">
        <p role="status">Stop added. Would you like to plan an activity here?</p>
        <Button variant="secondary" onClick={(event) => { edit({ kind: "add-activity", stopId: added }, event); setAdded(undefined); }}>Add an activity</Button>
        <Button variant="ghost" onClick={() => setAdded(undefined)}>Later</Button>
      </div>}
      <ol className="route-ribbon itinerary-ribbon">
        {itinerary.stops.map((stop, index) => {
          const next = itinerary.stops[index + 1];
          const segment = segments.get(stop.id);
          const Icon = segment?.mode ? modeIcons[segment.mode] : Route;
          const activities = itinerary.activities.filter((activity) => activity.stopId === stop.id);
          const stay = durationLabel(stop.arrivalAt, stop.departureAt);
          const legDuration = durationLabel(stop.departureAt, next?.arrivalAt ?? null);
          return <li key={stop.id} className="itinerary-stop-item">
            <article className="itinerary-stop-card">
              <div className="itinerary-stop-head">
                <span className="ribbon-pin" aria-hidden="true"><MapPin size={16} /></span>
                <h3>{stop.name}</h3>
                {stay && <span className="itinerary-pill">Stay {stay}</span>}
              </div>
              <dl className="itinerary-stop-times"><div><dt>Arrival</dt><dd>{stop.arrivalAt ? time(stop.arrivalAt) : "Not scheduled"}</dd></div>
                <div><dt>Departure</dt><dd>{stop.departureAt ? time(stop.departureAt) : "Not scheduled"}</dd></div></dl>
              {(stop.notes || activities.length > 0) && <details className="itinerary-details">
                <summary>{activities.length ? `Activities (${activities.length})${stop.notes ? " and notes" : ""}` : "Notes"}</summary>
                {stop.notes && <p className="itinerary-notes">{stop.notes}</p>}
                {activities.length > 0 && <ul className="itinerary-activities">
                  {activities.map((activity) => <li key={activity.id} id={`activity-${activity.id}`}>
                    <strong>{activity.title}</strong>
                    <p className="account-description">{activity.startsAt ? time(activity.startsAt) : "Start not scheduled"}
                      {activity.endsAt && <> · Ends {time(activity.endsAt)}</>}</p>
                    {activity.notes && <p className="itinerary-notes">{activity.notes}</p>}
                    {outsideStop(activity, stop) && <p className="itinerary-warning">Activity time falls outside this stop’s scheduled window.</p>}
                    {itinerary.canEdit && <div className="itinerary-inline">
                      <Button variant="ghost" onClick={(event) => edit({ kind: "activity", id: activity.id }, event)}>Edit activity</Button>
                      <Button variant="ghost" className="itinerary-destructive" onClick={(event) => edit({ kind: "archive-activity", id: activity.id }, event)}>Archive activity</Button>
                    </div>}
                  </li>)}
                </ul>}
              </details>}
              <div className="itinerary-inline">
                <MapsLink stop={stop} />
                {itinerary.canEdit && <>
                  <Button variant="ghost" onClick={(event) => edit({ kind: "stop", id: stop.id }, event)}>Edit stop</Button>
                  <Button variant="ghost" onClick={(event) => edit({ kind: "add-activity", stopId: stop.id }, event)}>Add activity</Button>
                  {itinerary.stops.length > 2 && <Button variant="ghost" className="itinerary-destructive" onClick={(event) => edit({ kind: "archive-stop", id: stop.id }, event)}>Archive stop</Button>}
                </>}
              </div>
              {itinerary.canEdit && <div className="itinerary-inline">
                {([-1, 1] as const).map((direction) => {
                  const gap = moveNeighbors(itinerary.stops, index, direction);
                  if (!gap) return null;
                  const UpOrDown = direction === -1 ? ArrowUp : ArrowDown;
                  const text = direction === -1 ? "Move up" : "Move down";
                  return <MutationForm key={direction} inline path={`/trips/${trip}/route/reorder`} label={text} buttonVariant="secondary"
                    submitIcon={<UpOrDown size={15} aria-hidden="true" />} submitContext={stop.name} pendingLabel="Moving…" onSaved={() => {}}
                    payload={(_, idempotencyKey) => ({ ...gap, stopId: stop.id, expectedRouteVersion: itinerary.routeVersion, idempotencyKey })}
                    onRejected={(status) => { if (status === 409) router.refresh(); }} />;
                })}
              </div>}
            </article>
            {next && <>
              <div className="ribbon-leg itinerary-leg">
                <Icon size={18} aria-hidden="true" /><div><strong>{segment?.mode ? travelModes[segment.mode] : "Mode not set"}</strong>
                  {legDuration && <span> · {legDuration}</span>}
                  {segment?.notes && <p className="itinerary-notes">{segment.notes}</p>}
                  {overlapsNext(stop, next) && <p className="itinerary-warning">The next stop starts before departure.</p>}</div>
                {segment && itinerary.canEdit && <Button variant="secondary" onClick={(event) => edit({ kind: "segment", id: segment.id }, event)}>Edit segment</Button>}
              </div>
              {itinerary.canEdit && <Button variant="ghost" className="itinerary-insert" onClick={(event) => edit({ kind: "add-stop", index: index + 1 }, event)}>
                <Plus size={16} aria-hidden="true" /> Insert stop <span className="sr-only">between {stop.name} and {next.name}</span>
              </Button>}
            </>}
          </li>;
        })}
      </ol>
      {itinerary.stops.length === 0 && <p className="trip-panel-body account-description">No stops planned yet.</p>}
      {itinerary.canEdit && itinerary.stops.length > 0 && <div className="trip-panel-body">
        <Button variant="secondary" onClick={(event) => edit({ kind: "add-stop", index: itinerary.stops.length }, event)}>
          <Plus size={16} aria-hidden="true" /> Add last stop
        </Button>
      </div>}
    </section>
    <RecentChanges trip={trip} events={events} format={format} />
    {editing && <ItineraryEditor trip={trip} editor={editing.editor} initial={editing.initial} latest={itinerary}
      onStopAdded={setAdded} onClose={() => setEditing(undefined)}
      restoreFocus={() => (focus.current?.isConnected ? focus.current : heading.current)?.focus()} />}
  </>;
}
