"use client";

import { Bike, BusFront, CalendarClock, CarFront, Footprints, MapPin, Plane, Plus, Route, Ticket, TrainFront } from "lucide-react";
import { useRef, useState } from "react";
import { z } from "zod";
import { itineraryEvent, travelModes, type Itinerary } from "@/contracts/itinerary";
import { ItineraryCosts } from "@/components/expenses/itinerary-costs";
import { itineraryTargets, type LedgerContext } from "@/components/expenses/ledger-context";
import { uuid } from "@/contracts/trips";
import { Button } from "@/components/ui/button";
import { TripWorkspace } from "@/components/account/workspace";
import { StopCard } from "./stop-card";
import { ItineraryEditor, type Editor } from "./itinerary-editor";
import { ItineraryRefresh } from "./itinerary-refresh";
import { durationLabel, missingStopSchedule, overlapsNext } from "./itinerary-view";
import { useRouteReorder } from "./use-route-reorder";

const modes = { car: [CarFront, "mint"], bus: [BusFront, "warm"], train: [TrainFront, "violet"],
  flight: [Plane, "blue"], bike: [Bike, "pink"], walking: [Footprints, "slate"] } as const;
const eventPage = z.object({ items: itineraryEvent.array(), nextCursor: uuid.nullable() });
type EventPage = z.infer<typeof eventPage>;
function RecentChanges({ trip, events, format }: { trip: string; events: EventPage; format: Intl.DateTimeFormat }) {
  const [older, setOlder] = useState<EventPage>();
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

export function ItineraryBoard({ trip, name, role, itinerary, events, photos, ledger, members, fx }: {
  trip: string; name: string; role: "admin" | "member"; itinerary: Itinerary; events: EventPage; photos: readonly string[];
  ledger: LedgerContext["ledger"] | null; members: LedgerContext["members"]; fx?: LedgerContext["fx"];
}) {
  const [editing, setEditing] = useState<{ editor: Editor; initial: Itinerary }>();
  const [added, setAdded] = useState<string>();
  const [initialOpen] = useState(itinerary.stops[0]?.id);
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const focus = useRef<HTMLElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const list = useRef<HTMLOListElement>(null);
  const format = new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: itinerary.timezone });
  const segments = new Map(itinerary.segments.map((segment) => [segment.fromStopId, segment]));
  const reorder = useRouteReorder(trip, itinerary, list);
  const { stops, canEdit } = itinerary;
  const targets = itineraryTargets(itinerary);
  const context = ledger ? { trip, ledger, targets, members, fx } : null;
  function renderCosts(id: string, compact?: boolean) {
    const target = targets.find(({ value }) => value === id);
    return context && target ? <ItineraryCosts context={context} target={target} compact={compact} /> : null;
  }
  const counts = [
    ["Stops", stops.length, MapPin, "violet"], ["Travel legs", itinerary.segments.length, Route, "mint"],
    ["Activities", itinerary.activities.length, Ticket, "warm"],
    ["Unscheduled stops", stops.filter((stop, index) => missingStopSchedule(stop, index, stops.length)).length, CalendarClock, "pink"],
  ] as const;

  function edit(editor: Editor, trigger: HTMLElement | null) {
    focus.current = trigger;
    setEditing({ editor, initial: itinerary });
  }

  function groupExpansion(open: boolean) {
    setExpanded(Object.fromEntries(stops.map((stop) => [stop.id, open])));
  }

  return <TripWorkspace tripId={trip} role={role} active="itinerary" title="Journey planner" description={name}
    titleAction={canEdit && <Button onClick={(event) => edit({ kind: "add-stop", index: stops.length }, event.currentTarget)}><Plus size={18} aria-hidden="true" /> Add stop</Button>}>
    <dl className="journey-summary" aria-label="Journey summary">{counts.map(([label, count, Icon, tone]) => <div key={label} className="journey-stat" data-tone={tone}>
      <span className="journey-stat-icon"><Icon size={20} aria-hidden="true" /></span><div><dt>{label}</dt><dd>{count}</dd></div>
    </div>)}</dl>
    <div className="journey-workspace">
      <section aria-labelledby="route-plan-heading" className="journey-main">
        <header className="itinerary-plan-heading">
          <div><h2 id="route-plan-heading" tabIndex={-1} ref={heading}>Route ribbon</h2><p className="account-description">Times in {itinerary.timezone}</p></div>
          {stops.length > 1 && <div className="itinerary-inline"><Button variant="ghost" onClick={() => groupExpansion(true)}>Expand all</Button>
            <Button variant="ghost" onClick={() => groupExpansion(false)}>Collapse all</Button></div>}
        </header>
        {!canEdit && <p className="itinerary-note">Read-only itinerary. Editing is available to active participants while the trip is open.</p>}
        {reorder.notice && <p role={reorder.notice.error ? "alert" : "status"} className="itinerary-note">{reorder.notice.text}</p>}
        {added && canEdit && stops.some((stop) => stop.id === added) && <div className="itinerary-note itinerary-inline">
          <p role="status">Stop added. Would you like to plan an activity here?</p>
          <Button variant="secondary" onClick={(event) => { edit({ kind: "add-activity", stopId: added }, event.currentTarget); setAdded(undefined); }}>Add an activity</Button>
          <Button variant="ghost" onClick={() => setAdded(undefined)}>Later</Button>
        </div>}
        {canEdit && stops.length > 0 && <Button variant="ghost" className="journey-edge" onClick={(event) => edit({ kind: "add-stop", index: 0 }, event.currentTarget)}><Plus size={15} aria-hidden="true" /> Insert before first stop</Button>}
        {stops.length ? <ol className="journey-ribbon" ref={list} aria-busy={reorder.pending}>
          {stops.map((stop, index) => {
            const next = stops[index + 1];
            const segment = segments.get(stop.id);
            const mode = segment?.mode;
            const [Icon, tone] = mode ? modes[mode] : [Route, "slate"];
            const duration = durationLabel(stop.departureAt, next?.arrivalAt ?? null);
            const open = expanded[stop.id] ?? stop.id === initialOpen;
            return <li key={stop.id} className="journey-ribbon-item" data-drop-before={reorder.boundary === index || undefined}
              data-drop-after={!next && reorder.boundary === stops.length || undefined}>
              <span className="journey-marker" aria-hidden="true">{index + 1}</span>
              <StopCard {...{ stop, index, itinerary, photos, format, edit, reorder, renderCosts }} expanded={open}
                activities={itinerary.activities.filter((activity) => activity.stopId === stop.id)}
                toggle={() => setExpanded((current) => ({ ...current, [stop.id]: !(current[stop.id] ?? stop.id === initialOpen) }))} />
              {next && <div className="journey-connection">
                <div className="journey-leg" data-tone={tone}>
                  <span className="journey-leg-icon"><Icon size={18} aria-hidden="true" /></span>
                  <div className="journey-leg-copy"><strong>{stop.name} → {next.name}</strong><p>{mode ? travelModes[mode] : "Mode not set"}{duration && <> · {duration}</>}</p>
                    {segment?.notes && <p className="itinerary-notes">{segment.notes}</p>}
                    {overlapsNext(stop, next) && <p className="itinerary-warning">The next stop starts before departure.</p>}</div>
                  {canEdit && segment && <Button variant="secondary" onClick={(event) => edit({ kind: "segment", id: segment.id }, event.currentTarget)}>{mode ? "Edit segment" : "Set travel mode"}</Button>}
                </div>
                {segment && renderCosts(segment.id)}
                {canEdit && <Button variant="ghost" className="journey-insert" onClick={(event) => edit({ kind: "add-stop", index: index + 1 }, event.currentTarget)}><Plus size={14} aria-hidden="true" /> Insert stop <span className="sr-only">between {stop.name} and {next.name}</span></Button>}
              </div>}
            </li>;
          })}
        </ol> : <div className="panel journey-empty"><h3>No stops planned yet</h3><p className="account-description">{canEdit ? "Add a stop to start your journey." : "This journey has no scheduled stops."}</p></div>}
        {canEdit && stops.length > 0 && <Button variant="ghost" className="journey-edge" onClick={(event) => edit({ kind: "add-stop", index: stops.length }, event.currentTarget)}><Plus size={15} aria-hidden="true" /> Append stop</Button>}
      </section>
      <aside className="journey-sidebar" aria-label="Journey context">
        <section className="panel trip-panel" aria-labelledby="journey-route-overview"><header><h2 id="journey-route-overview">Route overview</h2></header>
          <div className="trip-panel-body">
            {stops.length > 0 ? <ol className="journey-overview-list">{stops.map((stop, index) => <li key={stop.id}><a href={`#stop-${stop.id}`} onClick={() => setExpanded((current) => ({ ...current, [stop.id]: true }))}><span aria-hidden="true">{index + 1}</span>{stop.name}</a></li>)}</ol>
              : <p className="account-description">No stops yet.</p>}
            <ItineraryRefresh trip={trip} showStatus />
          </div>
        </section>
        <RecentChanges trip={trip} events={events} format={format} />
      </aside>
    </div>
    {editing && <ItineraryEditor trip={trip} editor={editing.editor} initial={editing.initial} latest={itinerary}
      onStopAdded={(id) => { setAdded(id); setExpanded((current) => ({ ...current, [id]: true })); }} onClose={() => setEditing(undefined)}
      restoreFocus={() => (focus.current?.isConnected ? focus.current : heading.current)?.focus()} />}
  </TripWorkspace>;
}
