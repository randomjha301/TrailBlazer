import { describe, expect, it } from "vitest";
import { budgetToDecimal, budgetToMinor, createTripInput, inviteInput, participationInput, profileInput } from "../../src/contracts/trips";
import { safeNext, siteOrigin } from "../../src/server/origins";

const idempotencyKey = "297fe922-3e46-4f67-939e-153550ac2a13";
const trip = { name: "Coastal break", origin: "Mumbai", destination: "Alibaug", startDate: "2026-12-07",
  endDate: "2026-12-08", timezone: "Asia/Kolkata", baseCurrency: "INR", idempotencyKey };

describe("trip contracts", () => {
  it("normalizes usernames and rejects unsupported currencies", () => {
    expect(profileInput.parse({ displayName: "Jean", username: " A_SHA ", preferredCurrency: "INR" }).username).toBe("a_sha");
    expect(profileInput.safeParse({ displayName: "Jean", username: "jean", preferredCurrency: "BTC" }).success).toBe(false);
  });

  it("rejects impossible or reversed dates and invalid time zones", () => {
    expect(createTripInput.safeParse(trip).success).toBe(true);
    for (const input of [{ endDate: "2026-12-06" }, { startDate: "2026-02-30" }, { timezone: "Unknown/Island" }]) {
      expect(createTripInput.safeParse({ ...trip, ...input }).success).toBe(false);
    }
  });

  it("converts budgets exactly and respects currency precision", () => {
    expect(budgetToMinor("10.01", "INR")).toBe(1001);
    expect(budgetToMinor("100", "JPY")).toBe(100);
    expect(budgetToMinor("", "USD")).toBeNull();
    expect(budgetToMinor("1.01", "JPY")).toBeUndefined();
    expect(budgetToMinor("-1", "INR")).toBeUndefined();
    expect(budgetToMinor("90071992547409.92", "INR")).toBeUndefined();
    expect(budgetToMinor(budgetToDecimal(Number.MAX_SAFE_INTEGER, "INR"), "INR")).toBe(Number.MAX_SAFE_INTEGER);
  });

  it("requires a recipient only for targeted invites and enforces participation order", () => {
    expect(inviteInput.safeParse({ kind: "targeted", idempotencyKey }).success).toBe(false);
    expect(inviteInput.safeParse({ kind: "link", idempotencyKey, targetUserId: idempotencyKey }).success).toBe(false);
    expect(participationInput.safeParse({
      joinedAt: "2026-12-08T10:00:00+05:30", leftAt: "2026-12-08T04:30:00Z", expectedVersion: 1,
    }).success).toBe(false);
  });
});

describe("authentication routing", () => {
  it("preserves internal return destinations", () => {
    expect(safeNext("/invitations")).toBe("/invitations");
    expect(safeNext(`/join/${"a".repeat(64)}`)).toBe(`/join/${"a".repeat(64)}`);
  });

  it("rejects external and malformed return URLs and foreign hosts", () => {
    for (const path of ["//external.example", "/%2f%2fexternal.example", "/trips/../login", "/trips\n", "/trips?x=yes"]) {
      expect(safeNext(path)).toBe("/trips");
    }
    expect(siteOrigin("trailblazer-eta.vercel.app.evil.example")).toBeNull();
    expect(siteOrigin("trailblazer-eta.vercel.app")).toBe("https://trailblazer-eta.vercel.app");
  });
});
