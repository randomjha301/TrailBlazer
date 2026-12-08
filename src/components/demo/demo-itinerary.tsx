"use client";

import { useState, type FormEvent } from "react";
import { DropdownMenu } from "radix-ui";
import { Button } from "@/components/ui/button";
import { CrewMenu } from "@/components/account/crew-ui";
import { localDateInput, participationInstant } from "@/components/account/crew-dates";
import { RouteRibbon } from "@/components/itinerary/route-ribbon";
import { itineraryWrites, travelModes, type ItineraryStop } from "@/contracts/itinerary";
import { demoCanEdit, type DemoTrip } from "@/demo/trip";
import { demoLog } from "@/demo/service";

export function DemoItinerary({ trip, commit }: { trip: DemoTrip; commit: (next: DemoTrip) => void }) {
  const [editing, setEditing] = useState<string>();
  const [adding, setAdding] = useState<string>();
  const [error, setError] = useState("");
  const { stops, segments, activities, timezone } = trip.itinerary;
  const editable = demoCanEdit(trip);

  function save(event: FormEvent<HTMLFormElement>, stop: ItineraryStop, activity: boolean) {
    event.preventDefault();
    if (!editable) return;
    const fields = new FormData(event.currentTarget);
    const next = structuredClone(trip);
    if (activity) {
      const title = String(fields.get("title") ?? "").trim();
      const input = itineraryWrites.add_activity.safeParse({ title, stopId: stop.id, idempotencyKey: crypto.randomUUID() });
      if (!input.success) return setError("Enter an activity name up to 100 characters.");
      next.itinerary.activities.push({ id: crypto.randomUUID(), title, stopId: stop.id, version: 1, notes: null, startsAt: null, endsAt: null });
      demoLog(next, `Added an activity at ${stop.name}`);
    } else {
      const when = (key: string, current: string | null) => {
        const value = String(fields.get(key) ?? "");
        return value ? participationInstant(value, timezone, current) ?? "" : null;
      };
      const input = itineraryWrites.edit_stop.safeParse({
        locationName: fields.get("name"), arrivalAt: when("arrival", stop.arrivalAt), departureAt: when("departure", stop.departureAt),
        notes: String(fields.get("notes") ?? "").trim() || null, expectedVersion: stop.version, idempotencyKey: crypto.randomUUID(),
      });
      if (!input.success) return setError("Check the stop name and times. Departure must be at or after arrival.");
      next.itinerary.stops = next.itinerary.stops.map((row) => row.id === stop.id ? { ...row, version: row.version + 1,
        name: input.data.locationName, arrivalAt: input.data.arrivalAt ?? null, departureAt: input.data.departureAt ?? null,
        notes: input.data.notes ?? null } : row);
      demoLog(next, `Updated the stop at ${input.data.locationName}`);
    }
    commit(next);
    setEditing(undefined);
    setAdding(undefined);
    setError("");
  }

  return <section className="panel trip-panel">
    <header className="trip-panel-heading"><h2>Trip route</h2></header>
    <div className="trip-panel-body reporting-stack">
      <RouteRibbon stops={stops.map((stop) => {
        const plans = trip.plans.filter(({ stopId }) => stopId === stop.id);
        const paid = trip.expenses.filter((row) => row.stopId === stop.id || plans.some((plan) => plan.id === row.plannedCostId));
        return { id: stop.id, name: stop.name, date: stop.arrivalAt ? new Date(stop.arrivalAt).toLocaleDateString("en-IN", { timeZone: timezone }) : "Origin",
          estimate: plans.reduce((sum, row) => sum + row.estimateMinor, 0), actual: paid.length ? paid.reduce((sum, row) => sum + row.amountMinor, 0) : null };
      })} legs={segments.map((segment) => segment.mode ? travelModes[segment.mode] : "Transport to be decided")} />
      {error && <p className="ledger-error" role="alert">{error}</p>}
      {stops.map((stop) => <article key={stop.id} className="phase6-demo-stop reporting-stack">
        <h3>{stop.name}</h3>
        {stop.notes && <p>{stop.notes}</p>}
        {activities.some(({ stopId }) => stopId === stop.id) && <ul>
          {activities.filter(({ stopId }) => stopId === stop.id).map((item) => <li key={item.id}>{item.title}</li>)}
        </ul>}
        {editable && <>
          <div className="ledger-actions">
            <CrewMenu label={`More actions for ${stop.name}`}>
              <DropdownMenu.Item className="crew-menu-item" onSelect={() => { setEditing(stop.id); setAdding(undefined); setError(""); }}>Edit stop</DropdownMenu.Item>
            </CrewMenu>
            <Button variant="ghost" onClick={() => { setAdding(stop.id); setEditing(undefined); setError(""); }}>Add activity</Button>
          </div>
          {editing === stop.id && <form className="ledger-fields reporting-stack" onSubmit={(event) => save(event, stop, false)}>
            <label>Stop name<input name="name" defaultValue={stop.name} maxLength={100} required /></label>
            <label>Arrival<input type="datetime-local" name="arrival" defaultValue={stop.arrivalAt ? localDateInput(stop.arrivalAt, timezone) : undefined} /></label>
            <label>Departure<input type="datetime-local" name="departure" defaultValue={stop.departureAt ? localDateInput(stop.departureAt, timezone) : undefined} /></label>
            <label>Notes<input name="notes" defaultValue={stop.notes ?? ""} maxLength={2000} /></label>
            <div className="ledger-actions"><Button type="submit">Save stop</Button><Button type="button" variant="ghost" onClick={() => setEditing(undefined)}>Cancel</Button></div>
          </form>}
          {adding === stop.id && <form className="ledger-fields reporting-stack" onSubmit={(event) => save(event, stop, true)}>
            <label>Activity name<input name="title" required maxLength={100} /></label>
            <div className="ledger-actions"><Button type="submit">Save activity</Button><Button type="button" variant="ghost" onClick={() => setAdding(undefined)}>Cancel</Button></div>
          </form>}
        </>}
      </article>)}
    </div>
  </section>;
}
