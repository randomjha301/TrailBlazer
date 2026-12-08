import { z } from "zod";
import { itineraryChange, itineraryEvent, itinerarySnapshot, itineraryWrites, type ItineraryOperation } from "@/contracts/itinerary";
import type { Database } from "./supabase";
import { ServiceError, unwrap } from "./trip-service";

export class ItineraryConflict extends ServiceError {
  constructor(public readonly details?: { routeVersion: number; revision: number }) {
    super(409, "The itinerary changed or this request was already used. Review the latest itinerary before retrying.");
  }
}

export async function getItinerary(db: Database, trip: string) {
  const value = unwrap(await db.rpc("trip_itinerary", { p_trip: trip }));
  if (!value) throw new ServiceError(404);
  return itinerarySnapshot.parse(value);
}

export async function writeItinerary(db: Database, trip: string, operation: ItineraryOperation, entity: string | null, input: unknown) {
  const { idempotencyKey, ...values } = itineraryWrites[operation].parse(input);
  const id = "stopId" in values && operation === "move_stop" ? values.stopId : entity;
  const result = await db.rpc("write_trip_itinerary", { p_trip: trip, p_operation: operation, p_id: id, p_input: values, p_key: idempotencyKey });
  if (result.error?.code === "PT409") {
    const latest = await db.from("trips").select("route_version, itinerary_revision").eq("id", trip).maybeSingle();
    const revisions = z.object({ route_version: z.int().positive(), itinerary_revision: z.int().positive() }).safeParse(latest.data).data;
    throw new ItineraryConflict(revisions && { routeVersion: revisions.route_version, revision: revisions.itinerary_revision });
  }
  if (result.error?.code === "PT422" && result.error.message === "Keep at least two stops on the route.") {
    throw new ServiceError(422, result.error.message);
  }
  return itineraryChange.parse(unwrap(result));
}

export async function getItineraryActivity(db: Database, trip: string, before: string | null = null) {
  const events = itineraryEvent.array().parse(unwrap(await db.rpc("trip_route_activity", { p_trip: trip, p_before: before })));
  const items = events.slice(0, 20);
  return { items, nextCursor: events.length > 20 ? items.at(-1)?.id ?? null : null };
}
