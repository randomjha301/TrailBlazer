import type { Itinerary, ItineraryActivity, ItineraryStop } from "@/contracts/itinerary";
import { localDateInput } from "@/components/account/crew-dates";

export function moveNeighbors(stops: readonly ItineraryStop[], index: number, direction: -1 | 1) {
  const target = index + direction;
  if (!stops[index] || target < 0 || target >= stops.length) return null;
  const remaining = stops.filter((_, at) => at !== index);
  return { afterStopId: remaining[target - 1]?.id ?? null, beforeStopId: remaining[target]?.id ?? null };
}

export function dropNeighbors(stops: readonly ItineraryStop[], id: string, boundary: number) {
  const from = stops.findIndex((stop) => stop.id === id);
  if (from < 0 || !Number.isInteger(boundary) || boundary < 0 || boundary > stops.length) return null;
  const to = boundary > from ? boundary - 1 : boundary;
  if (to === from) return null;
  const remaining = stops.filter((stop) => stop.id !== id);
  return { afterStopId: remaining[to - 1]?.id ?? null, beforeStopId: remaining[to]?.id ?? null };
}

export function missingStopSchedule(stop: ItineraryStop, index: number, count: number) {
  if (count === 1) return !stop.arrivalAt && !stop.departureAt;
  return (index > 0 && !stop.arrivalAt) || (index < count - 1 && !stop.departureAt);
}

export function durationLabel(start: string | null, end: string | null) {
  if (!start || !end) return null;
  const elapsed = Date.parse(end) - Date.parse(start);
  if (elapsed < 0) return null;
  const minutes = Math.floor(elapsed / 60_000);
  if (minutes === 0) return elapsed === 0 ? "0 min" : "Under 1 min";
  const parts = [Math.floor(minutes / 1440), Math.floor(minutes / 60) % 24, minutes % 60];
  return parts.map((part, i) => part ? `${part}${["d", "h", "m"][i]}` : "").filter(Boolean).join(" ");
}

export function overlapsNext(stop: ItineraryStop, next?: ItineraryStop) {
  return !!stop.departureAt && !!next?.arrivalAt && Date.parse(stop.departureAt) > Date.parse(next.arrivalAt);
}

export function outsideStop(activity: ItineraryActivity, stop: ItineraryStop) {
  return [activity.startsAt, activity.endsAt].some((time) => time && (
    (stop.arrivalAt && Date.parse(time) < Date.parse(stop.arrivalAt)) ||
    (stop.departureAt && Date.parse(time) > Date.parse(stop.departureAt))));
}

export function tripSchedule(itinerary: Itinerary, now: Date) {
  const stops = new Map(itinerary.stops.map((stop) => [stop.id, stop]));
  const entries = [
    ...itinerary.stops.map((stop) => ({ id: stop.id, title: stop.name, start: stop.arrivalAt ?? stop.departureAt, end: stop.departureAt })),
    ...itinerary.activities.map((activity) => ({ id: activity.id, title: activity.title, start: activity.startsAt ?? activity.endsAt, end: activity.endsAt })),
    ...itinerary.segments.flatMap((segment) => {
      const from = stops.get(segment.fromStopId);
      const to = stops.get(segment.toStopId);
      return from?.departureAt && to ? [{ id: segment.id, title: `${from.name} → ${to.name}`, start: from.departureAt, end: to.arrivalAt }] : [];
    }),
  ].flatMap((entry) => entry.start ? [{ ...entry, start: entry.start }] : [])
    .sort((a, b) => Date.parse(a.start) - Date.parse(b.start));
  const today = localDateInput(now.toISOString(), itinerary.timezone).slice(0, 10);
  return { today: entries.filter((entry) => {
    const first = localDateInput(entry.start, itinerary.timezone).slice(0, 10);
    const from = Date.parse(entry.start);
    const end = entry.end ? Math.max(from, Date.parse(entry.end) - 1) : from;
    const last = localDateInput(new Date(end).toISOString(), itinerary.timezone).slice(0, 10);
    return first <= today && today <= last;
  }), next: entries.find((entry) => Date.parse(entry.start) >= now.getTime()) };
}
