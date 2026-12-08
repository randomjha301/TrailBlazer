import { describe, expect, it } from "vitest";
import { itineraryWrites, type Itinerary, type ItineraryStop } from "../../src/contracts/itinerary";
import { localTimeChoices } from "../../src/components/account/crew-dates";
import { dropNeighbors, durationLabel, missingStopSchedule, moveNeighbors, outsideStop, overlapsNext, tripSchedule } from "../../src/components/itinerary/itinerary-view";
import { coverCatalog, fallbackPalette, resolveDestinationCover } from "../../src/lib/destinations/static-covers";

const key = "eaeaa077-9751-4cfc-ac12-2ca09fe0238f";
function stop(id: string, arrivalAt: string | null = null, departureAt: string | null = null): ItineraryStop {
  return { id, name: id, arrivalAt, departureAt, version: 1, notes: null };
}

describe("itinerary planning", () => {
  it("calculates drop neighbors at route boundaries and ignores a drop next to the same stop", () => {
    const stops = [stop("a"), stop("b"), stop("c"), stop("d")];
    expect(dropNeighbors(stops, "b", 0)).toEqual({ afterStopId: null, beforeStopId: "a" });
    expect(dropNeighbors(stops, "b", 4)).toEqual({ afterStopId: "d", beforeStopId: null });
    expect(dropNeighbors(stops, "d", 2)).toEqual({ afterStopId: "b", beforeStopId: "c" });
    expect(dropNeighbors(stops, "b", 1)).toBeNull();
    expect(dropNeighbors(stops, "b", 2)).toBeNull();
    expect(dropNeighbors(stops, "missing", 2)).toBeNull();
  });

  it("only requires the appropriate schedule fields for endpoints", () => {
    const time = "2026-12-08T10:00:00Z";
    expect(missingStopSchedule(stop("origin", null, time), 0, 3)).toBe(false);
    expect(missingStopSchedule(stop("destination", time), 2, 3)).toBe(false);
    expect(missingStopSchedule(stop("middle", time), 1, 3)).toBe(true);
    expect(missingStopSchedule(stop("only", time), 0, 1)).toBe(false);
    expect(missingStopSchedule(stop("only"), 0, 1)).toBe(true);
  });

  it("selects only bundled images for recognized aliases and keeps fallback colors stable", () => {
    const available = [coverCatalog.jaipur.src];
    expect(resolveDestinationCover(" JAIPUR, Rajasthan ", available)).toMatchObject({
      src: coverCatalog.jaipur.src, source: coverCatalog.jaipur.source, author: coverCatalog.jaipur.author,
    });
    expect(resolveDestinationCover("Jaipur Road", available)).toBeUndefined();
    expect(resolveDestinationCover("Jaipur", [])).toBeUndefined();
    expect(fallbackPalette("stable-stop")).toBe(fallbackPalette("stable-stop"));
    expect(fallbackPalette("stable-stop")).toBeGreaterThanOrEqual(0);
    expect(fallbackPalette("stable-stop")).toBeLessThan(5);
  });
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
