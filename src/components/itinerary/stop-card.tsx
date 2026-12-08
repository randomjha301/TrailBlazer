"use client";

import { ArrowDown, ArrowRight, ArrowUp, ChevronDown, ExternalLink, GripVertical, Plus, Ticket } from "lucide-react";
import { DropdownMenu } from "radix-ui";
import { useId, useRef, type ReactNode } from "react";
import type { Itinerary, ItineraryActivity, ItineraryStop } from "@/contracts/itinerary";
import { Button } from "@/components/ui/button";
import { CrewMenu } from "@/components/account/crew-ui";
import { localDateInput } from "@/components/account/crew-dates";
import { resolveDestinationCover } from "@/lib/destinations/static-covers";
import { DestinationCover } from "./destination-cover";
import type { Editor } from "./itinerary-editor";
import { durationLabel, moveNeighbors, outsideStop } from "./itinerary-view";
import type { useRouteReorder } from "./use-route-reorder";

type OpenEditor = (editor: Editor, trigger: HTMLElement | null) => void;
type Reorder = ReturnType<typeof useRouteReorder>;
type MenuAction = { label: string; icon?: ReactNode; destructive?: boolean; disabled?: boolean } &
  ({ editor: Editor } | { href: string } | { run: () => void });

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

export function StopCard({ stop, index, itinerary, expanded, activities, photos, format, toggle, edit, reorder, renderCosts }: {
  stop: ItineraryStop; index: number; itinerary: Itinerary; expanded: boolean; activities: ItineraryActivity[];
  photos: readonly string[]; format: Intl.DateTimeFormat; toggle: () => void; edit: OpenEditor; reorder: Reorder; renderCosts: RenderCosts;
}) {
  const panelId = useId();
  const { canEdit, timezone, stops } = itinerary;
  const count = stops.length;
  const position = count === 1 ? "Only stop" : index === 0 ? "Origin" : index === count - 1 ? "Destination" : "Intermediate stop";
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
        <EditorMenu label={`More actions for ${stop.name}`} actions={actions} edit={edit} />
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
