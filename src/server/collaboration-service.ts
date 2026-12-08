import { z } from "zod";
import { pollSnapshot, pollWrites, type PollAction } from "@/contracts/polls";
import type { ActivityCategory } from "@/contracts/activity";
import { itineraryEvent } from "@/contracts/itinerary";
import { uuid } from "@/contracts/trips";
import type { Database } from "./supabase";
import { ServiceError, unwrap } from "./trip-service";

export async function getTripPolls(db: Database, trip: string) {
  const result = unwrap(await db.rpc("trip_polls", { p_trip: trip }));
  if (!result) throw new ServiceError(404);
  return pollSnapshot.parse(result);
}

export async function writeTripPoll(db: Database, trip: string, action: PollAction, poll: string | null, input: unknown) {
  const { idempotencyKey, ...values } = pollWrites[action].parse(input);
  const result = await db.rpc("write_trip_poll", { p_trip: trip, p_action: action, p_poll: poll, p_input: values, p_key: idempotencyKey });
  if (result.error?.code === "PT409" && result.error.message === "Voting on this poll has closed.") {
    throw new ServiceError(409, result.error.message);
  }
  return z.object({ id: uuid }).parse(unwrap(result));
}

export async function getTripActivity(db: Database, trip: string, before: string | null, category: ActivityCategory | null) {
  const events = itineraryEvent.array().parse(unwrap(await db.rpc("trip_activity", { p_trip: trip, p_before: before, p_category: category })));
  const items = events.slice(0, 20);
  return { items, nextCursor: events.length > 20 ? items.at(-1)?.id ?? null : null };
}
