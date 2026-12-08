import { z } from "zod";
import { incomingRow, inviteRow, memberRow, profileInput, profileRow, tripRow,
  createTripInput, inviteInput, participationInput, settingsInput, tripScope, uuid } from "@/contracts/trips";
import type { Database } from "./supabase";
import { crewSnapshot } from "@/contracts/crew";

const tripColumns = "id, name, start_date, end_date, timezone, base_currency, budget_minor, version, route_version, status";
const tripRoles = z.object({ trip_id: uuid, role: z.enum(["admin", "member"]) });
const stopRow = z.object({ id: uuid, location_name: z.string() });
const searchRow = z.object({ id: uuid, username: z.string(), display_name: z.string(), avatar_url: z.string().nullable() });

const sqlStatuses: Record<string, number> = {
  PT401: 401, PT403: 403, PT404: 404, PT409: 409, PT422: 422, PT429: 429,
  "23505": 409, "23514": 422, "23502": 422, "23503": 422, "22008": 422, "42501": 403,
};
export class ServiceError extends Error {
  constructor(public status: number, message?: string) {
    super(message ?? ({
      400: "Invalid request.", 401: "Sign in to continue.", 403: "You don’t have permission to do that.",
      404: "This trip or invitation is unavailable.", 409: "This request conflicts with existing data. Refresh and try again.",
      422: "Check the values you entered.", 429: "Too many requests. Wait a minute and try again.",
    }[status] ?? "The request couldn’t finish. Try again."));
  }
}

export function unwrap<T>(result: { data: T; error: { code: string } | null }) {
  if (result.error) throw new ServiceError(sqlStatuses[result.error.code] ?? 500);
  return result.data;
}

export async function listTrips(db: Database, page: number, scope: z.infer<typeof tripScope>) {
  const rows = z.object({ trip: tripRow, role: tripRoles.shape.role }).array().parse(unwrap(
    await db.rpc("list_my_trips", { p_page: page, p_scope: scope }),
  ));
  return { trips: rows.slice(0, 25).map(({ trip, role }) => ({ ...trip, role })),
    nextPage: rows.length > 25 ? page + 1 : null };
}

export async function getTrip(db: Database, userId: string, id: string) {
  const [trip, membership, stops] = await Promise.all([
    db.from("trips").select(tripColumns).eq("id", id).maybeSingle(),
    db.from("trip_members").select("trip_id, role").eq("trip_id", id).eq("user_id", userId).maybeSingle(),
    db.from("trip_stops").select("id, location_name").eq("trip_id", id).is("archived_at", null).order("order_index"),
  ]);
  const row = unwrap(trip);
  const member = unwrap(membership);
  if (!row || !member) throw new ServiceError(404);
  return { ...tripRow.parse(row), role: tripRoles.parse(member).role, stops: stopRow.array().parse(unwrap(stops)) };
}

export async function saveProfile(db: Database, input: z.infer<typeof profileInput>) {
  const response = await db.rpc("save_profile", {
    p_name: input.displayName, p_username: input.username, p_currency: input.preferredCurrency,
  });
  if (response.error?.code === "23505") throw new ServiceError(409, "That username is already taken.");
  return profileRow.parse(unwrap(response));
}

export async function createTrip(db: Database, input: z.infer<typeof createTripInput>) {
  return z.object({ id: uuid, status: z.literal("planning"), routeVersion: z.int(), memberId: uuid }).parse(unwrap(
    await db.rpc("create_trip", { p_name: input.name, p_origin: input.origin, p_destination: input.destination,
      p_start: input.startDate, p_end: input.endDate, p_timezone: input.timezone, p_currency: input.baseCurrency,
      p_budget: input.budgetMinor ?? null, p_key: input.idempotencyKey }),
  ));
}

export async function updateTrip(db: Database, trip: string, input: z.infer<typeof settingsInput>) {
  const result = await db.rpc("update_trip_settings", { p_trip: trip, p_name: input.name, p_start: input.startDate, p_end: input.endDate,
    p_timezone: input.timezone, p_currency: input.baseCurrency, p_budget: input.budgetMinor ?? null, p_version: input.expectedVersion });
  if (result.error?.message === "The trip currency is locked after the first recorded expense.") {
    throw new ServiceError(422, result.error.message);
  }
  unwrap(result);
}

export async function roster(db: Database, trip: string) {
  return memberRow.array().parse(unwrap(await db.rpc("trip_roster", { p_trip: trip })));
}

export async function setParticipation(db: Database, trip: string, member: string, input: z.infer<typeof participationInput>) {
  const result = await db.rpc("set_trip_participation", { p_trip: trip, p_member: member,
    p_joined: input.joinedAt, p_left: input.leftAt, p_version: input.expectedVersion });
  if (result.error?.code === "PT422" && result.error.message === "Choose a participation start time at or before now.") {
    throw new ServiceError(422, result.error.message);
  }
  unwrap(result);
}

export async function readTripCrew(db: Database, trip: string) {
  return crewSnapshot.parse(unwrap(await db.rpc("trip_crew", { p_trip: trip })));
}

export async function searchUsers(db: Database, prefix: string) {
  const rows = searchRow.array().parse(unwrap(await db.rpc("search_trip_users", { p_prefix: prefix })));
  return rows.map(({ id, username, display_name, avatar_url }) => ({ id, username, displayName: display_name, avatarUrl: avatar_url }));
}

export async function createInvite(db: Database, trip: string, input: z.infer<typeof inviteInput>, origin: string) {
  const response = await db.rpc("create_trip_invite", { p_trip: trip, p_kind: input.kind,
    p_target: input.kind === "targeted" ? input.targetUserId : null, p_expires: input.expiresAt ?? null, p_key: input.idempotencyKey });
  if (input.kind === "targeted" && response.error?.code === "PT422") {
    const membership = await db.from("trip_members").select("user_id")
      .eq("trip_id", trip).eq("user_id", input.targetUserId).maybeSingle();
    if (membership.data) throw new ServiceError(409, "This user has already joined the trip.");
  }
  if (response.error?.code === "PT409" && response.error.message === "An invitation is already pending for this user.") {
    throw new ServiceError(409, response.error.message);
  }
  const result = z.object({ id: uuid, token: z.string().regex(/^[a-f0-9]{64}$/).optional(), expiresAt: z.string().optional() })
    .parse(unwrap(response));
  return { id: result.id, expiresAt: result.expiresAt, link: result.token ? `${origin}/join/${result.token}` : undefined };
}

export async function listInvites(db: Database, trip: string) {
  const rows = inviteRow.array().parse(unwrap(await db.rpc("trip_invite_list", { p_trip: trip })));
  const now = Date.now();
  return rows.map((invite) => ({
    ...invite,
    state: invite.revoked_at ? "Revoked" : invite.accepted_at ? "Accepted" : invite.declined_at ? "Declined"
      : Date.parse(invite.expires_at) <= now ? "Expired" : "Active",
  }));
}

export async function revokeInvite(db: Database, trip: string, invite: string) {
  unwrap(await db.rpc("revoke_trip_invite", { p_trip: trip, p_invite: invite }));
}

export async function incomingInvites(db: Database) {
  return incomingRow.array().parse(unwrap(await db.rpc("incoming_trip_invites")));
}

export async function invitePreview(db: Database, token: string) {
  return z.object({ trip_name: z.string(), member_trip_id: uuid.nullable() }).array()
    .parse(unwrap(await db.rpc("preview_join_status", { p_token: token })))[0];
}

export async function respondInvite(db: Database, inviteId: string | null, token: string | null, accept: boolean, key: string | null) {
  return uuid.nullable().parse(unwrap(await db.rpc("respond_trip_invite", {
    p_invite: inviteId, p_token: token, p_accept: accept, p_key: key,
  })));
}
