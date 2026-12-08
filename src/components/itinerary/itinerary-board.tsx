"use client";

import { ArrowDown, ArrowRight, ArrowUp, Bike, BusFront, CalendarClock, CarFront, ChevronDown, ExternalLink, Footprints, GripVertical, MapPin, Plane, Plus, Route, Ticket, TrainFront } from "lucide-react";
import { DropdownMenu } from "radix-ui";
import { useId, useRef, useState, type ReactNode } from "react";
import { z } from "zod";
import { itineraryEvent, travelModes, type Itinerary, type ItineraryActivity, type ItineraryStop } from "@/contracts/itinerary";
import { ItineraryCosts } from "@/components/expenses/itinerary-costs";
import { itineraryTargets, type LedgerContext } from "@/components/expenses/ledger-context";
import { uuid } from "@/contracts/trips";
import { Button } from "@/components/ui/button";
import { CrewMenu } from "@/components/account/crew-ui";
import { TripWorkspace } from "@/components/account/workspace";
import { localDateInput } from "@/components/account/crew-dates";
import { resolveDestinationCover } from "@/lib/destinations/static-covers";
import { DestinationCover } from "./destination-cover";
import { ItineraryEditor, type Editor } from "./itinerary-editor";
import { ItineraryRefresh } from "./itinerary-refresh";
import { durationLabel, missingStopSchedule, moveNeighbors, outsideStop, overlapsNext } from "./itinerary-view";
import { useRouteReorder } from "./use-route-reorder";

const modes = { car: [CarFront, "mint"], bus: [BusFront, "warm"], train: [TrainFront, "violet"],
  flight: [Plane, "blue"], bike: [Bike, "pink"], walking: [Footprints, "slate"] } as const;
const eventPage = z.object({ items: itineraryEvent.array(), nextCursor: uuid.nullable() });
type EventPage = z.infer<typeof eventPage>;
type OpenEditor = (editor: Editor, trigger: HTMLElement | null) => void;
type Reorder = ReturnType<typeof useRouteReorder>;
type MenuAction = { label: string; icon?: ReactNode; destructive?: boolean; disabled?: boolean } &
  ({ editor: Editor } | { href: string } | { run: () => void });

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

function mapsHref(name: string) {
  return `https://www.google.com/maps/search/?${new URLSearchParams({ api: "1", query: name })}`;
}

function EditorMenu({ label, actions, edit }: { label: string; actions: MenuAction[]; edit: OpenEditor }) {
  const trigger = useRef<HTMLButtonElement>(null);
  const opening = useRef(false);
  return <CrewMenu label={label} triggerRef={trigger} onCloseAutoFocus={(event) => {
    if (opening.current) { event.preventDefault(); opening.current = false; }
  }}>{actions.map((action) => {
    const className = `crew-menu-item${action.destructive ? " itinerary-destructive" : ""}`;
    if ("href" in action) return <DropdownMenu.Item asChild className={className} key={action.label}>
      <a href={action.href} target="_blank" rel="noreferrer">{action.icon}{action.label}</a>
    </DropdownMenu.Item>;
    return <DropdownMenu.Item key={action.label} className={className} disabled={action.disabled} onSelect={() => {
      if ("editor" in action) { opening.current = true; edit(action.editor, trigger.current); }
      else action.run();
    }}>{action.icon}{action.label}</DropdownMenu.Item>;
  })}</CrewMenu>;
}

type RenderCosts = (id: string, compact?: boolean) => React.ReactNode;

function ActivityRow({ activity, stop, format, canEdit, edit, renderCosts }: { activity: ItineraryActivity; stop: ItineraryStop; format: Intl.DateTimeFormat; canEdit: boolean; edit: OpenEditor; renderCosts: RenderCosts }) {
  const duration = durationLabel(activity.startsAt, activity.endsAt);
  return <li className="journey-activity">
    <span className="journey-activity-icon"><Ticket size={16} aria-hidden="true" /></span>
    <div><strong>{activity.title}</strong>
      <p className="account-description">{activity.startsAt ? <time dateTime={activity.startsAt}>{format.format(new Date(activity.startsAt))}</time> : "Start not set"}
        {activity.endsAt && <> – <time dateTime={activity.endsAt}>{format.format(new Date(activity.endsAt))}</time></>}{duration && <> · {duration}</>}</p>
      {activity.notes && <p className="itinerary-notes">{activity.notes}</p>}
      {outsideStop(activity, stop) && <p className="itinerary-warning">Activity is outside the stop’s schedule.</p>}
      {renderCosts(activity.id)}
    </div>
    {canEdit && <EditorMenu label={`Actions for ${activity.title}`} edit={edit} actions={[
      { label: "Edit activity", editor: { kind: "activity", id: activity.id } },
      { label: "Archive activity", destructive: true, editor: { kind: "archive-activity", id: activity.id } },
    ]} />}
  </li>;
}

function StopSchedule({ stop, zone, index, count }: { stop: ItineraryStop; zone: string; index: number; count: number }) {
  const date = new Intl.DateTimeFormat("en-IN", { timeZone: zone, dateStyle: "medium" });
  const clock = new Intl.DateTimeFormat("en-IN", { timeZone: zone, timeStyle: "short" });
  if (!stop.arrivalAt && !stop.departureAt) return <p className="account-description">Schedule not set</p>;
  const times = [
    { label: "Arrival", value: stop.arrivalAt, relevant: index > 0 },
    { label: "Departure", value: stop.departureAt, relevant: index < count - 1 },
  ].filter(({ value, relevant }) => value || relevant);
  const sameDay = stop.arrivalAt && stop.departureAt && localDateInput(stop.arrivalAt, zone).slice(0, 10) === localDateInput(stop.departureAt, zone).slice(0, 10);
  return <div className="journey-schedule">
    {sameDay && stop.arrivalAt && <p className="account-description">{date.format(new Date(stop.arrivalAt))}</p>}
    <dl>{times.map(({ label, value }, at) => <div key={label}>
      {at > 0 && <ArrowRight size={15} aria-hidden="true" />}
      <div><dt>{label}</dt><dd>{value ? <time dateTime={value}>{!sameDay && `${date.format(new Date(value))}, `}{clock.format(new Date(value))}</time> : "Not set"}</dd></div>
    </div>)}</dl>
  </div>;
}

function StopCard({ stop, index, itinerary, expanded, activities, photos, format, toggle, edit, reorder, renderCosts }: {
  stop: ItineraryStop; index: number; itinerary: Itinerary; expanded: boolean; activities: ItineraryActivity[];
  photos: readonly string[]; format: Intl.DateTimeFormat; toggle: () => void; edit: OpenEditor; reorder: Reorder; renderCosts: RenderCosts;
}) {
  const panelId = useId();
  const { canEdit, timezone, stops } = itinerary;
  const count = stops.length;
  const position = count === 1 ? "Only stop" : index === 0 ? "Origin" : index === count - 1 ? "Destination" : "Intermediate stop";
  const missing = missingStopSchedule(stop, index, count);
  const duration = durationLabel(stop.arrivalAt, stop.departureAt);
  const cover = resolveDestinationCover(stop.name, photos);
  const ordered = activities.filter((activity) => activity.startsAt || activity.endsAt).sort((a, b) =>
    Date.parse(a.startsAt ?? a.endsAt ?? "") - Date.parse(b.startsAt ?? b.endsAt ?? ""));
  const unscheduled = activities.filter((activity) => !activity.startsAt && !activity.endsAt);
  const canMove = canEdit && count > 1;
  const gapUp = moveNeighbors(stops, index, -1);
  const gapDown = moveNeighbors(stops, index, 1);
  const actions: MenuAction[] = [{ label: "Open in Google Maps", href: mapsHref(stop.name), icon: <ExternalLink size={16} aria-hidden="true" /> }];
  if (canEdit) {
    actions.push(
      { label: "Edit stop", editor: { kind: "stop", id: stop.id } },
      { label: "Add activity", editor: { kind: "add-activity", stopId: stop.id } },
      { label: "Insert stop before", editor: { kind: "add-stop", index } },
      { label: "Insert stop after", editor: { kind: "add-stop", index: index + 1 } },
    );
    if (gapUp) actions.push({ label: "Move up", disabled: reorder.pending, icon: <ArrowUp size={16} aria-hidden="true" />, run: () => void reorder.reorder(stop.id, gapUp) });
    if (gapDown) actions.push({ label: "Move down", disabled: reorder.pending, icon: <ArrowDown size={16} aria-hidden="true" />, run: () => void reorder.reorder(stop.id, gapDown) });
    if (count > 2) actions.push({ label: "Archive stop", destructive: true, editor: { kind: "archive-stop", id: stop.id } });
  }

  return <article className="journey-stop-card" id={`stop-${stop.id}`} data-journey-card data-dragging={reorder.dragging === stop.id || undefined}>
    <div className="journey-stop-header">
      {!expanded && <DestinationCover cover={cover} name={stop.name} identity={stop.id} variant="thumbnail" />}
      <div className="journey-stop-copy">
        <p className="journey-position">{position}</p><h3>{stop.name}</h3>
        <div className="journey-stop-meta">
          {!expanded && <StopSchedule stop={stop} zone={timezone} index={index} count={count} />}
          {duration && <span className="itinerary-pill">Stay {duration}</span>}
          {!expanded && activities.length > 0 && <span className="journey-count">{activities.length} {activities.length === 1 ? "activity" : "activities"}</span>}
        </div>
        {!expanded && renderCosts(stop.id, true)}
      </div>
      <div className="journey-stop-controls">
        {canMove && <Button variant="ghost" className="crew-icon-button journey-grip" disabled={reorder.pending}
          aria-label={`Reorder ${stop.name}. Use the up or down arrow keys to move this stop.`}
          onPointerDown={(event) => reorder.start(stop.id, event)} onPointerMove={reorder.move} onPointerUp={reorder.drop}
          onPointerCancel={reorder.cancel} onLostPointerCapture={reorder.cancel} onKeyDown={(event) => {
            if (event.key === "Escape") reorder.cancel();
            if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
            event.preventDefault();
            const gap = event.key === "ArrowUp" ? gapUp : gapDown;
            if (gap) void reorder.reorder(stop.id, gap);
          }}><GripVertical size={19} aria-hidden="true" /></Button>}
        <EditorMenu label={`Actions for ${stop.name}`} actions={actions} edit={edit} />
        <Button variant="ghost" className="crew-icon-button journey-chevron" aria-label={`${expanded ? "Collapse" : "Expand"} ${stop.name}`}
          aria-expanded={expanded} aria-controls={panelId} onClick={toggle}><ChevronDown size={20} aria-hidden="true" /></Button>
      </div>
    </div>
    <div id={panelId} hidden={!expanded} className="journey-stop-detail">
      {expanded && <>
        <DestinationCover cover={cover} name={stop.name} identity={stop.id} variant="banner" />
        <div className="journey-detail-body">
          <div className="itinerary-inline journey-schedule-row">
            <StopSchedule stop={stop} zone={timezone} index={index} count={count} />
            {canEdit && <Button variant="secondary" onClick={(event) => edit({ kind: "stop", id: stop.id }, event.currentTarget)}>{missing ? "Set schedule" : "Edit stop"}</Button>}
            <a className="button button-ghost" href={mapsHref(stop.name)} target="_blank" rel="noreferrer"><ExternalLink size={15} aria-hidden="true" /> Open in Google Maps</a>
          </div>
          {renderCosts(stop.id)}
          <section className="journey-things">
            <div className="journey-section-heading"><h4>Things to do</h4>{canEdit && <Button variant="ghost" onClick={(event) => edit({ kind: "add-activity", stopId: stop.id }, event.currentTarget)}><Plus size={15} aria-hidden="true" /> Add activity</Button>}</div>
            {ordered.length > 0 && <ul className="itinerary-activities">{ordered.map((activity) => <ActivityRow key={activity.id} {...{ activity, stop, format, canEdit, edit, renderCosts }} />)}</ul>}
            {unscheduled.length > 0 && <><p className="journey-position">Unscheduled activities</p><ul className="itinerary-activities">{unscheduled.map((activity) => <ActivityRow key={activity.id} {...{ activity, stop, format, canEdit, edit, renderCosts }} />)}</ul></>}
            {!activities.length && <p className="account-description">No activities added.</p>}
          </section>
          {stop.notes && <section className="journey-stop-notes"><h4>Stop notes</h4><p className="itinerary-notes">{stop.notes}</p></section>}
        </div>
      </>}
    </div>
  </article>;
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
