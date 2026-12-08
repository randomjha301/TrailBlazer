import { z } from "zod";
import { siteOrigin } from "@/server/origins";
import { account, verifiedSession } from "@/server/session";
import * as service from "@/server/trip-service";
import { getItinerary, getItineraryActivity, ItineraryConflict, writeItinerary } from "@/server/itinerary-service";
import { itineraryEvents } from "@/server/itinerary-events";
import { expenseFilters } from "@/contracts/expenses";
import { activityCategory } from "@/contracts/activity";
import { getTripActivity, getTripPolls, writeTripPoll } from "@/server/collaboration-service";
import { reportScope } from "@/contracts/reporting";
import { reportDays } from "@/domain/reporting";
import { getAccountBalances, getRate, getReport, getSettlement, writeSettlement } from "@/server/reporting-service";
import { getExpenseEligibility, getFinancials, listExpenses, previewExpense, writeLedger } from "@/server/expense-service";
import {
  createTripInput, currency, inviteInput, participationInput, profileInput, settingsInput, token, tripScope, username, uuid,
} from "@/contracts/trips";

const headers = { "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer" };
const json = (data: unknown, status = 200) => Response.json({ data }, { status, headers });
export const maxDuration = 60;

async function handle(request: Request, context: RouteContext<"/api/v1/[...path]">) {
  try {
    const { path } = await context.params;
    const name = path.join("/");
    const query = new URL(request.url).searchParams;
    const method = request.method;
    const origin = siteOrigin(request.headers.get("host"));
    if (method !== "GET" && (!origin || request.headers.get("origin") !== origin)) throw new service.ServiceError(403);
    const session = await verifiedSession();
    if (!session) throw new service.ServiceError(401);
    const { db, id } = session;
    const body = async () => {
      if (request.headers.get("content-type")?.split(";")[0] !== "application/json") throw new service.ServiceError(400);
      try { return await request.json() as unknown; } catch { throw new service.ServiceError(400); }
    };

    if (name === "profile") {
      if (method === "GET") return json((await account())?.profile ?? null);
      if (method === "PATCH") {
        const current = (await account())?.profile;
        const input = await body();
        const parsed = current ? profileInput.partial().parse(input) : profileInput.parse(input);
        return json(await service.saveProfile(db, profileInput.parse({
          displayName: current?.display_name, username: current?.username, preferredCurrency: current?.preferred_currency,
          ...parsed,
        })));
      }
    }
    if (name === "users" && method === "GET") return json(await service.searchUsers(db, username.parse(query.get("username"))));
    if (name === "trips" && method === "GET") {
      const page = z.coerce.number().int().min(1).max(10_000).parse(query.get("page") ?? 1);
      return json(await service.listTrips(db, page, tripScope.parse(query.get("scope") ?? "all")));
    }
    if (name === "trips" && method === "POST") return json(await service.createTrip(db, createTripInput.parse(await body())), 201);
    if (name === "invitations" && method === "GET") return json(await service.incomingInvites(db));
    if (name === "balances" && method === "GET") return json({ items: await getAccountBalances(db) });
    if (name === "fx/rates" && method === "GET") {
      const base = currency.parse(query.get("base"));
      const quote = currency.parse(query.get("quote"));
      return json({ base, quote, rate: await getRate(base, quote) });
    }
    if (name === "join" && method === "POST") {
      const input = z.strictObject({ token, idempotencyKey: uuid }).parse(await body());
      return json({ tripId: await service.respondInvite(db, null, input.token, true, input.idempotencyKey) });
    }
    if (path[0] === "invitations" && path.length === 3 && method === "POST") {
      const invite = uuid.parse(path[1]);
      if (path[2] === "decline") {
        await service.respondInvite(db, invite, null, false, null);
        return json(null);
      }
      if (path[2] === "accept") {
        const { idempotencyKey } = z.strictObject({ idempotencyKey: uuid }).parse(await body());
        return json({ tripId: await service.respondInvite(db, invite, null, true, idempotencyKey) });
      }
    }
    if (path[0] === "trips" && path.length >= 2) {
      const trip = uuid.parse(path[1]);
      const resource = path[2];
      if (method === "GET" && path.length === 3 && resource === "analytics") {
        const report = await getReport(db, trip, reportScope.parse(query.get("scope") ?? "group"));
        const day = z.iso.date();
        const from = query.has("from") ? day.parse(query.get("from")) : undefined;
        const to = query.has("to") ? day.parse(query.get("to")) : undefined;
        const series = reportDays(report, from, to);
        return json({ ...report, dateWindow: { from: series.start, to: series.end },
          cumulativeExpenditure: series.rows.map(({ date, cumulativeMinor }) => ({ date, amountMinor: cumulativeMinor })),
          personalSummary: report.memberBreakdown.find(({ memberId }) => memberId === report.memberId) });
      }
      if (method === "GET" && resource === "settlement" && path.length === 4 && path[3] === "preview") {
        const report = await getSettlement(db, trip);
        if (!report.preview) throw new service.ServiceError(409, "The trip is already closed.");
        return json({ currency: report.currency, ...report.preview });
      }
      if (method === "GET" && resource === "settlements" && path.length === 3) return json(await getSettlement(db, trip));
      if (method === "POST" && path.length === 3 && (resource === "start" || resource === "close")) {
        return json(await writeSettlement(db, trip, resource, null, await body()));
      }
      if (method === "POST" && path.length === 3 && resource === "settlements") {
        return json(await writeSettlement(db, trip, "record-paid", null, await body()), 201);
      }
      if (method === "POST" && path.length === 5 && resource === "settlements") {
        const action = z.enum(["mark-paid", "confirm", "reject"]).parse(path[4]);
        return json(await writeSettlement(db, trip, action, uuid.parse(path[3]), await body()));
      }
      if (method === "GET" && path.length === 3 && resource === "itinerary") {
        const [itinerary, ledger] = await Promise.all([getItinerary(db, trip), getFinancials(db, trip, true)]);
        return json({ ...itinerary, plannedCosts: ledger?.plans.filter((cost) => cost.stopId || cost.segmentId || cost.activityId) ?? [],
          itemCosts: ledger?.items ?? [] });
      }
      if (method === "GET" && path.length === 3 && resource === "overview") {
        const [metadata, itinerary, ledger] = await Promise.all([service.getTrip(db, id, trip), getItinerary(db, trip), getFinancials(db, trip)]);
        return json({ trip: metadata, itinerary, financials: ledger });
      }
      if (method === "GET" && path.length === 3 && (resource === "planned-costs" || resource === "balances")) {
        const ledger = await getFinancials(db, trip);
        return json(resource === "balances" ? { currency: ledger?.currency, items: ledger?.balances } : { items: ledger?.plans });
      }
      if (method === "GET" && path.length === 3 && resource === "expense-eligibility") {
        return json(await getExpenseEligibility(db, trip, z.iso.datetime({ offset: true }).parse(query.get("occurredAt"))));
      }
      if (path.length === 3 && resource === "expenses" && method === "GET") {
        return json(await listExpenses(db, trip, expenseFilters.parse(Object.fromEntries(query))));
      }
      if (path.length === 4 && resource === "expenses" && path[3] === "preview" && method === "POST") {
        return json(await previewExpense(db, trip, await body()));
      }
      if (path.length === 3 && method === "POST" && (resource === "planned-costs" || resource === "expenses")) {
        return json(await writeLedger(db, trip, resource === "planned-costs" ? "create_plan" : "create_expense", null, await body()), 201);
      }
      if (path.length === 4 && (method === "PATCH" || method === "DELETE") && (resource === "planned-costs" || resource === "expenses")) {
        const operation = resource === "planned-costs" ? (method === "PATCH" ? "edit_plan" : "cancel_plan")
          : (method === "PATCH" ? "edit_expense" : "void_expense");
        return json(await writeLedger(db, trip, operation, uuid.parse(path[3]), await body()));
      }
      if (method === "GET" && path.length === 4 && resource === "itinerary" && path[3] === "events") {
        return await itineraryEvents(db, trip, request.signal);
      }
      if (method === "GET" && path.length === 3 && resource === "activity") {
        const before = uuid.nullable().parse(query.get("before"));
        if (query.get("scope") === "trip") {
          return json(await getTripActivity(db, trip, before, activityCategory.nullable().parse(query.get("category"))));
        }
        return json(await getItineraryActivity(db, trip, before));
      }
      if (resource === "polls" && path.length === 3) {
        if (method === "GET") return json(await getTripPolls(db, trip));
        if (method === "POST") return json(await writeTripPoll(db, trip, "create", null, await body()), 201);
      }
      if (resource === "polls" && path.length === 5) {
        if (method === "PUT" && path[4] === "vote") return json(await writeTripPoll(db, trip, "vote", uuid.parse(path[3]), await body()));
        if (method === "POST" && path[4] === "close") return json(await writeTripPoll(db, trip, "close", uuid.parse(path[3]), await body()));
      }
      if (method === "POST" && path.length === 3 && resource === "stops") return json(await writeItinerary(db, trip, "add_stop", null, await body()), 201);
      if (method === "POST" && path.length === 3 && resource === "activities") return json(await writeItinerary(db, trip, "add_activity", null, await body()), 201);
      if (method === "POST" && path.length === 4 && resource === "route" && path[3] === "reorder") {
        return json(await writeItinerary(db, trip, "move_stop", null, await body()));
      }
      if ((method === "PATCH" || method === "DELETE") && path.length === 4) {
        if (resource === "stops" || resource === "activities") {
          const operation = resource === "stops" ? (method === "PATCH" ? "edit_stop" : "archive_stop")
            : (method === "PATCH" ? "edit_activity" : "archive_activity");
          return json(await writeItinerary(db, trip, operation, uuid.parse(path[3]), await body()));
        }
        if (resource === "segments" && method === "PATCH") {
          return json(await writeItinerary(db, trip, "edit_segment", uuid.parse(path[3]), await body()));
        }
      }
      if (path.length === 2 && method === "GET") return json(await service.getTrip(db, id, trip));
      if (path.length === 2 && method === "PATCH") {
        await service.updateTrip(db, trip, settingsInput.parse(await body()));
        return json(null);
      }
      if (path.length === 3 && path[2] === "members" && method === "GET") {
        await service.getTrip(db, id, trip);
        return json(await service.roster(db, trip));
      }
      if (path.length === 4 && path[2] === "members" && method === "PATCH") {
        await service.setParticipation(db, trip, uuid.parse(path[3]), participationInput.parse(await body()));
        return json(null);
      }
      if (path.length === 3 && path[2] === "invites" && method === "POST" && origin) {
        return json(await service.createInvite(db, trip, inviteInput.parse(await body()), origin), 201);
      }
      if (path.length === 5 && path[2] === "invites" && path[4] === "revoke" && method === "POST") {
        await service.revokeInvite(db, trip, uuid.parse(path[3]));
        return json(null);
      }
    }
    throw new service.ServiceError(404);
  } catch (error) {
    const status = error instanceof service.ServiceError ? error.status : error instanceof z.ZodError ? 422 : 500;
    const fieldErrors = error instanceof z.ZodError ? z.flattenError(error).fieldErrors : undefined;
    const codes: Record<number, string> = { 400: "BAD_REQUEST", 401: "UNAUTHENTICATED", 403: "FORBIDDEN",
      404: "NOT_FOUND", 409: "CONFLICT", 422: "INVALID_INPUT", 429: "RATE_LIMITED", 500: "INTERNAL_ERROR" };
    return Response.json({ error: { code: codes[status], message: error instanceof service.ServiceError ?
      error.message : new service.ServiceError(status).message, fieldErrors,
      details: error instanceof ItineraryConflict ? error.details : undefined } }, { status, headers });
  }
}

export const GET = handle;
export const POST = handle;
export const PUT = handle;
export const PATCH = handle;
export const DELETE = handle;
