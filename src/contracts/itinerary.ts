import { z } from "zod";
import { uuid } from "./trips";

export const travelModes = { car: "Car / cab", bus: "Bus", train: "Train", flight: "Flight", bike: "Bike / two-wheeler", walking: "Walking" } as const;
const mode = z.enum(["car", "bus", "train", "flight", "bike", "walking"]);
const version = z.int().positive();
const timestamp = z.iso.datetime({ offset: true });
const label = z.string().trim().min(1).max(100);
const dates = timestamp.nullable().optional();
const notes = z.string().trim().max(2000).nullable().optional();
const request = { idempotencyKey: uuid };
const gap = { afterStopId: uuid.nullable(), beforeStopId: uuid.nullable(), expectedRouteVersion: version };
const stopFields = { locationName: label, arrivalAt: dates, departureAt: dates, notes };
const activityFields = { title: label, startsAt: dates, endsAt: dates, notes };

function timeOrder(start?: string | null, end?: string | null) {
  return !start || !end || Date.parse(start) <= Date.parse(end);
}

export const itineraryWrites = {
  add_stop: z.strictObject({ ...stopFields, ...gap, ...request }).refine((x) => timeOrder(x.arrivalAt, x.departureAt),
    { path: ["departureAt"], message: "Departure must be at or after arrival." }),
  edit_stop: z.strictObject({ ...stopFields, expectedVersion: version, ...request }).refine((x) => timeOrder(x.arrivalAt, x.departureAt),
    { path: ["departureAt"], message: "Departure must be at or after arrival." }),
  move_stop: z.strictObject({ stopId: uuid, ...gap, ...request }),
  archive_stop: z.strictObject({ expectedRouteVersion: version, expectedVersion: version, ...request }),
  edit_segment: z.strictObject({ mode: mode.nullable(), notes, expectedVersion: version, expectedRouteVersion: version, ...request }),
  add_activity: z.strictObject({ stopId: uuid, ...activityFields, ...request }).refine((x) => timeOrder(x.startsAt, x.endsAt),
    { path: ["endsAt"], message: "Activity end must be at or after its start." }),
  edit_activity: z.strictObject({ ...activityFields, expectedVersion: version, ...request }).refine((x) => timeOrder(x.startsAt, x.endsAt),
    { path: ["endsAt"], message: "Activity end must be at or after its start." }),
  archive_activity: z.strictObject({ expectedVersion: version, ...request }),
};

const stop = z.object({ id: uuid, name: z.string(), arrivalAt: timestamp.nullable(), departureAt: timestamp.nullable(), notes: z.string().nullable(), version });
const segment = z.object({ id: uuid, fromStopId: uuid, toStopId: uuid, mode: mode.nullable(), notes: z.string().nullable(), version });
const activity = z.object({ id: uuid, stopId: uuid, title: z.string(), startsAt: timestamp.nullable(), endsAt: timestamp.nullable(), notes: z.string().nullable(), version });
export const itinerarySnapshot = z.object({ timezone: z.string(), canEdit: z.boolean(), revision: version, routeVersion: version,
  stops: stop.array(), segments: segment.array(), activities: activity.array() });
export const itineraryChange = z.object({ id: uuid, revision: version, routeVersion: version });
export const itineraryEvent = z.object({ id: uuid, createdAt: timestamp, summary: z.string(), actor: z.string() });
export type Itinerary = z.infer<typeof itinerarySnapshot>;
export type ItineraryStop = z.infer<typeof stop>;
export type ItinerarySegment = z.infer<typeof segment>;
export type ItineraryActivity = z.infer<typeof activity>;
export type ItineraryEvent = z.infer<typeof itineraryEvent>;
export type ItineraryOperation = keyof typeof itineraryWrites;
