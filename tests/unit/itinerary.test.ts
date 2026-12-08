import { describe, expect, it } from "vitest";
import { itineraryWrites, type Itinerary, type ItineraryStop } from "../../src/contracts/itinerary";
import { localTimeChoices } from "../../src/components/account/crew-dates";
import { durationLabel, moveNeighbors, outsideStop, overlapsNext, tripSchedule } from "../../src/components/itinerary/itinerary-view";

const key = "eaeaa077-9751-4cfc-ac12-2ca09fe0238f";
function stop(id: string, arrivalAt: string | null = null, departureAt: string | null = null): ItineraryStop {
  return { id, name: id, arrivalAt, departureAt, version: 1, notes: null };
}

describe("itinerary planning", () => {
  it("sends neighbors in the route after removing the moving stop", () => {
    const stops = [stop("a"), stop("b"), stop("c"), stop("d")];
    expect(moveNeighbors(stops, 1, -1)).toEqual({ afterStopId: null, beforeStopId: "a" });
    expect(moveNeighbors(stops, 1, 1)).toEqual({ afterStopId: "c", beforeStopId: "d" });
    expect(moveNeighbors(stops, 2, 1)).toEqual({ afterStopId: "d", beforeStopId: null });
    expect(moveNeighbors(stops, 0, -1)).toBeNull();
  });

  it("validates partial dates, expected versions, and canonical transport modes", () => {
    const draft = { locationName: "Pune", arrivalAt: null, departureAt: "2026-12-09T12:00:00+05:30", expectedVersion: 1, idempotencyKey: key };
    expect(itineraryWrites.edit_stop.safeParse(draft).success).toBe(true);
    expect(itineraryWrites.edit_stop.safeParse({ ...draft, arrivalAt: "2026-12-10T12:00:00+05:30" }).success).toBe(false);
    expect(itineraryWrites.edit_activity.safeParse({ title: "Museum", startsAt: "2026-12-09T12:00:00", expectedVersion: 1, idempotencyKey: key }).success).toBe(false);
    const leg = { expectedVersion: 1, expectedRouteVersion: 1, idempotencyKey: key };
    expect(itineraryWrites.edit_segment.safeParse({ ...leg, mode: null }).success).toBe(true);
    expect(itineraryWrites.edit_segment.safeParse({ ...leg, mode: "boat" }).success).toBe(false);
    expect(itineraryWrites.edit_segment.safeParse({ ...leg, mode: "walking", expectedRouteVersion: undefined }).success).toBe(false);
  });

  it("calculates elapsed time and surfaces overlap warnings separately from validity", () => {
    const lodge = stop("lodge", "2026-12-08T22:00:00+05:30", "2026-12-09T08:30:00+05:30");
    expect(durationLabel(lodge.arrivalAt, lodge.departureAt)).toBe("10h 30m");
    expect(durationLabel(lodge.departureAt, lodge.arrivalAt)).toBeNull();
    expect(overlapsNext(lodge, stop("next", "2026-12-09T08:00:00+05:30"))).toBe(true);
    expect(outsideStop({ id: "meal", stopId: lodge.id, title: "Breakfast", startsAt: null,
      endsAt: "2026-12-09T09:00:00+05:30", notes: null, version: 1 }, lodge)).toBe(true);
  });

  it("uses the trip date for today and handles a stop ending exactly at midnight", () => {
    const itinerary: Itinerary = { timezone: "Asia/Kolkata", canEdit: true, revision: 1, routeVersion: 1, activities: [], segments: [],
      stops: [stop("overnight", "2026-12-08T20:00:00+05:30", "2026-12-09T07:00:00+05:30"),
        stop("midnight", "2026-12-08T20:00:00+05:30", "2026-12-09T00:00:00+05:30"),
        stop("breakfast", "2026-12-09T09:00:00+05:30"), stop("undated")] };
    const schedule = tripSchedule(itinerary, new Date("2026-12-08T20:00:00Z"));
    expect(schedule.today.map((entry) => entry.id)).toEqual(["overnight", "breakfast"]);
    expect(schedule.next?.id).toBe("breakfast");
  });

  it("returns both repeated local occurrences and no skipped times", () => {
    expect(localTimeChoices("2026-11-01T01:30", "America/New_York")).toEqual(["2026-11-01T05:30:00.000Z", "2026-11-01T06:30:00.000Z"]);
    expect(localTimeChoices("2026-03-08T02:30", "America/New_York")).toEqual([]);
  });
});
