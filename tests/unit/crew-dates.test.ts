import { expect, it } from "vitest";
import { localDateInput, participationInstant, participationStatus } from "../../src/components/account/crew-dates";

it("round-trips trip-local times and keeps the original precise timestamp when unchanged", () => {
  const original = "2026-12-08T23:55:28.125Z";
  expect(localDateInput(original, "Asia/Kolkata")).toBe("2026-12-09T05:25");
  expect(participationInstant("2026-12-09T05:25", "Asia/Kolkata", original)).toBe(original);
  expect(participationInstant("2026-12-09T05:26", "Asia/Kolkata", original)).toBe("2026-12-08T23:56:00.000Z");
});

it("rejects a skipped clock time and resolves repeated times deterministically", () => {
  expect(participationInstant("2026-03-08T02:30", "America/New_York", null)).toBeNull();
  expect(participationInstant("2026-11-01T01:30", "America/New_York", null)).toBe("2026-11-01T05:30:00.000Z");
  expect(participationInstant("2026-11-01T01:30", "America/New_York", "2026-11-01T06:30:45Z")).toBe("2026-11-01T06:30:45Z");
  expect(participationInstant("2026-02-30T09:00", "UTC", null)).toBeNull();
});

it("separates participation dates from account membership", () => {
  const joined = "2026-12-08T10:00:00Z";
  expect(participationStatus(joined, null, "2026-12-08T09:00:00Z", "planning")).toBe("Starts later");
  expect(participationStatus(joined, null, joined, "ongoing")).toBe("Participating");
  expect(participationStatus(joined, "2026-12-09T10:00:00Z", "2026-12-09T10:00:00Z", "ongoing")).toBe("Participation ended");
});
