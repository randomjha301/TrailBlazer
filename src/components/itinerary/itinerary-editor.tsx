"use client";

import { Dialog } from "radix-ui";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { itineraryChange, travelModes, type Itinerary } from "@/contracts/itinerary";
import { CrewDialog } from "@/components/account/crew-ui";
import { InputError, MutationForm } from "@/components/account/mutation-form";
import { localDateInput, localTimeChoices } from "@/components/account/crew-dates";
import { Button } from "@/components/ui/button";

export type StopGap = { afterStopId: string | null; beforeStopId: string | null };
export type Editor = { kind: "add-stop"; index: number } | { kind: "add-activity"; stopId: string }
  | { kind: "stop" | "segment" | "activity" | "archive-stop" | "archive-activity"; id: string };

function TimeField({ name, label, original, zone }: { name: string; label: string; original: string | null; zone: string }) {
  const [value, setValue] = useState(original ? localDateInput(original, zone) : "");
  const unchanged = !!original && value === localDateInput(original, zone);
  const choices = unchanged ? [] : localTimeChoices(value, zone);
  const formatOffset = new Intl.DateTimeFormat("en-IN", { timeZone: zone, timeZoneName: "longOffset" });
  return <div className="itinerary-time-field">
    <label>{label}<input type="datetime-local" name={name} value={value} onChange={(event) => setValue(event.target.value)} /></label>
    {value && !unchanged && !choices.length && <p className="itinerary-warning">This local time does not exist. Choose another time.</p>}
    {choices.length > 1 && <label>Occurrence for {label.toLowerCase()}
      <select name={`${name}Choice`} key={value} defaultValue="" required>
        <option value="" disabled>Choose which occurrence</option>
        {choices.map((choice, index) => <option key={choice} value={choice}>
          {index === 0 ? "First" : "Second"} occurrence ({formatOffset.formatToParts(new Date(choice)).find((part) => part.type === "timeZoneName")?.value})
        </option>)}
      </select>
    </label>}
  </div>;
}

function readInstant(data: FormData, field: string, zone: string, original: string | null) {
  const value = String(data.get(field) ?? "");
  if (!value) return null;
  if (original && value === localDateInput(original, zone)) return original;
  const choices = localTimeChoices(value, zone);
  if (choices.length === 1) return choices[0];
  const selected = String(data.get(`${field}Choice`) ?? "");
  if (choices.includes(selected)) return selected;
  throw new InputError(choices.length ? "Choose the intended occurrence of the repeated local time." : "Choose a valid date and time in the trip’s time zone.");
}

const headings = {
  "add-stop": "Add stop", stop: "Edit stop", segment: "Edit travel segment", "add-activity": "Add activity",
  activity: "Edit activity", "archive-stop": "Archive stop?", "archive-activity": "Archive activity?",
};

function routeRecord(editor: Editor, itinerary: Itinerary) {
  if (!("id" in editor)) return null;
  if (editor.kind === "segment") return itinerary.segments.find((item) => item.id === editor.id) ?? null;
  if (editor.kind === "activity" || editor.kind === "archive-activity") return itinerary.activities.find((item) => item.id === editor.id) ?? null;
  return itinerary.stops.find((item) => item.id === editor.id) ?? null;
}

function gapAt(itinerary: Itinerary, index: number): StopGap {
  return { afterStopId: itinerary.stops[index - 1]?.id ?? null, beforeStopId: itinerary.stops[index]?.id ?? null };
}

export function ItineraryEditor({ trip, editor, initial, latest, onClose, restoreFocus, onStopAdded }: {
  trip: string; editor: Editor; initial: Itinerary; latest: Itinerary; onClose: () => void; restoreFocus: () => void;
  onStopAdded: (id: string) => void;
}) {
  const router = useRouter();
  const [base, setBase] = useState(initial);
  const [index, setIndex] = useState(editor.kind === "add-stop" ? editor.index : 0);
  const [reviewIndex, setReviewIndex] = useState(index);
  const [conflict, setConflict] = useState(false);
  const [reconciled, setReconciled] = useState(false);
  const record = routeRecord(editor, base);
  const current = routeRecord(editor, latest);
  const savingStop = editor.kind === "stop" || editor.kind === "add-stop";
  const savingActivity = editor.kind === "activity" || editor.kind === "add-activity";
  const archive = editor.kind === "archive-stop" || editor.kind === "archive-activity";
  const stop = record && "name" in record ? record : null;
  const activity = record && "title" in record ? record : null;
  const segment = record && "mode" in record ? record : null;
  const recordName = stop?.name ?? activity?.title;
  const id = "id" in editor ? editor.id : null;
  const unavailable = id ? !current : editor.kind === "add-activity" && !latest.stops.some((item) => item.id === editor.stopId);
  const zone = base.timezone;
  const path = `/trips/${trip}/${savingStop || editor.kind === "archive-stop" ? "stops" : editor.kind === "segment" ? "segments" : "activities"}${id ? `/${id}` : ""}`;

  return <Dialog.Root open onOpenChange={(open) => { if (!open) onClose(); }}>
    <CrewDialog title={headings[editor.kind]} description={archive
      ? editor.kind === "archive-stop" ? `Archive ${recordName} and its activities? Travel connections will update and the records will remain in history.` : `Archive ${recordName}? Its record will remain in history.`
      : `Times are shown in ${zone}.`} drawer={!archive}
      onCloseAutoFocus={(event) => { event.preventDefault(); restoreFocus(); }}>
      {conflict && <div className="itinerary-conflict" role="status">
        <strong>The itinerary changed while you were editing.</strong>
        {unavailable ? <p>This item is no longer active. You can copy your draft before closing.</p> : <>
          {current && <p>Latest saved details: {"name" in current ? current.name : "title" in current ? current.title : current.mode ? travelModes[current.mode] : "Mode not set"}
            {"arrivalAt" in current && <> · {current.arrivalAt ? localDateInput(current.arrivalAt, latest.timezone).replace("T", " ") : "No arrival"} to {current.departureAt ? localDateInput(current.departureAt, latest.timezone).replace("T", " ") : "no departure"}</>}
            {"startsAt" in current && <> · {current.startsAt ? localDateInput(current.startsAt, latest.timezone).replace("T", " ") : "No start"} to {current.endsAt ? localDateInput(current.endsAt, latest.timezone).replace("T", " ") : "no end"}</>}
            {current.notes && <> · {current.notes}</>}</p>}
          {editor.kind === "add-stop" && <label>Use this position in the latest route
            <select value={Math.min(reviewIndex, latest.stops.length)} onChange={(event) => setReviewIndex(Number(event.target.value))}>
              {Array.from({ length: latest.stops.length + 1 }, (_, i) => <option key={i} value={i}>
                {i === latest.stops.length ? "After the last stop" : `Before ${latest.stops[i].name}`}
              </option>)}
            </select></label>}
          <Button type="button" variant="secondary" onClick={() => {
            setBase(latest); setIndex(Math.min(reviewIndex, latest.stops.length)); setConflict(false); setReconciled(true);
          }}>Use latest version and keep draft</Button>
        </>}
      </div>}
      {reconciled && !conflict && <p role="status" className="account-description">Review your draft, then save it against the updated itinerary.</p>}
      <MutationForm path={path} method={archive ? "DELETE" : id ? "PATCH" : "POST"}
        label={archive ? "Archive" : id ? "Save changes" : "Add"} buttonClassName={archive ? "crew-danger" : undefined}
        beforeSubmit={<Dialog.Close asChild><Button type="button" variant="secondary">Cancel</Button></Dialog.Close>}
        onRejected={(status) => { if (status === 409) { setConflict(true); router.refresh(); } }}
        onSaved={(data) => {
          const result = itineraryChange.parse(data);
          if (editor.kind === "add-stop") onStopAdded(result.id);
          onClose();
        }}
        payload={(data, idempotencyKey) => {
          if (conflict || unavailable || !latest.canEdit) throw new InputError("Review the latest itinerary before saving again.");
          const notes = String(data.get("notes") ?? "");
          const version = record ? { expectedVersion: record.version } : {};
          const routeVersion = { expectedRouteVersion: base.routeVersion };
          if (savingStop) {
            const arrivalAt = readInstant(data, "arrivalAt", zone, stop?.arrivalAt ?? null);
            const departureAt = readInstant(data, "departureAt", zone, stop?.departureAt ?? null);
            if (arrivalAt && departureAt && Date.parse(departureAt) < Date.parse(arrivalAt)) throw new InputError("Departure must be at or after arrival.");
            const locationName = data.get("locationName");
            return { locationName, arrivalAt, departureAt, notes, idempotencyKey,
              ...(editor.kind === "add-stop" ? { ...gapAt(base, index), ...routeVersion } : version) };
          }
          if (savingActivity) {
            const startsAt = readInstant(data, "startsAt", zone, activity?.startsAt ?? null);
            const endsAt = readInstant(data, "endsAt", zone, activity?.endsAt ?? null);
            if (startsAt && endsAt && Date.parse(endsAt) < Date.parse(startsAt)) throw new InputError("Activity end must be at or after its start.");
            return { title: data.get("title"), startsAt, endsAt, notes, idempotencyKey,
              ...(editor.kind === "add-activity" ? { stopId: editor.stopId } : version) };
          }
          if (editor.kind === "segment") return { mode: data.get("mode") || null, notes, idempotencyKey, ...version, ...routeVersion };
          return { idempotencyKey, ...version, ...(editor.kind === "archive-stop" ? routeVersion : {}) };
        }}>
        {savingStop && <>
          <label>Stop name<input name="locationName" required maxLength={100} defaultValue={stop?.name} /></label>
          <div className="account-fields">
            <TimeField name="arrivalAt" label="Arrival" original={stop?.arrivalAt ?? null} zone={zone} />
            <TimeField name="departureAt" label="Departure" original={stop?.departureAt ?? null} zone={zone} />
          </div>
        </>}
        {savingActivity && <>
          <label>Activity title<input name="title" required maxLength={100} defaultValue={activity?.title} /></label>
          <div className="account-fields">
            <TimeField name="startsAt" label="Start" original={activity?.startsAt ?? null} zone={zone} />
            <TimeField name="endsAt" label="End" original={activity?.endsAt ?? null} zone={zone} />
          </div>
        </>}
        {editor.kind === "segment" && <label>Mode<select name="mode" defaultValue={segment?.mode ?? ""}>
          <option value="">Mode not set</option>
          {Object.entries(travelModes).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select></label>}
        {!archive && <label>Notes <small>Optional</small><textarea name="notes" rows={3} maxLength={2000} defaultValue={record?.notes ?? ""} /></label>}
      </MutationForm>
    </CrewDialog>
  </Dialog.Root>;
}
