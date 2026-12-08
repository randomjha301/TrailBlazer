import { afterEach, describe, expect, it, vi } from "vitest";
import { settlementWrites, type FxQuote } from "@/contracts/reporting";
import { convertMinor, reportDays } from "@/domain/reporting";
import { getRate } from "@/server/reporting-service";

const cache = vi.hoisted(() => ({ value: undefined as Omit<FxQuote, "stale"> | undefined }));
vi.mock("next/cache", () => ({ unstable_cache: (callback: (...args: unknown[]) => unknown) => (...args: unknown[]) =>
  cache.value ?? callback(...args) }));

const quote: FxQuote = {
  base: "USD", quote: "JPY", rate: 150.5, date: "2026-12-07", fetchedAt: "2026-12-08T08:00:00Z", source: "Frankfurter", stale: false,
};

afterEach(() => {
  cache.value = undefined;
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("reporting", () => {
  it("requires a current snapshot and a positive canonical amount to record an early payment", () => {
    const payload = {
      idempotencyKey: "e6170000-07da-4959-8000-000000000401",
      expectedFinancialSnapshot: "a".repeat(64),
      toMemberId: "e6170000-07da-4959-8000-000000000301",
      amountMinor: "200",
    };
    const contract = settlementWrites["record-paid"];
    expect(contract.safeParse(payload).success).toBe(true);
    expect(contract.safeParse({ ...payload, amountMinor: "0" }).success).toBe(false);
    expect(contract.safeParse({ ...payload, amountMinor: "2.5" }).success).toBe(false);
    expect(contract.safeParse({ ...payload, expectedFinancialSnapshot: undefined }).success).toBe(false);
    expect(contract.safeParse({ ...payload, fromMemberId: payload.toMemberId }).success).toBe(false);
  });
  it("uses decimal arithmetic across currency precisions and rounds halves away from zero", () => {
    expect(convertMinor("100", quote)).toBe("151");
    expect(convertMinor("-100", quote)).toBe("-151");
    expect(convertMinor("900719925474099301", { ...quote, quote: "INR", rate: 1 })).toBe("900719925474099301");
    expect(convertMinor("100000000", { ...quote, quote: "INR", rate: 1e-8 })).toBe("1");
  });

  it("labels a previously cached quote stale and falls back when an uncached quote is unavailable", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-09T09:00:00Z"));
    cache.value = quote;
    expect(await getRate("USD", "JPY")).toMatchObject({ rate: 150.5, stale: true, date: "2026-12-07" });
    cache.value = undefined;
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("Unavailable", { status: 503 })));
    expect(await getRate("USD", "JPY")).toBeNull();
    expect(await getRate("USD", "USD")).toBeNull();
  });

  it("accepts only a response for the requested pair", async () => {
    const fetch = vi.fn().mockResolvedValueOnce(Response.json(quote)).mockResolvedValueOnce(Response.json({ ...quote, base: "EUR" }));
    vi.stubGlobal("fetch", fetch);
    expect(await getRate("USD", "JPY")).toMatchObject({ stale: false, source: "Frankfurter" });
    expect(await getRate("USD", "JPY")).toBeNull();
    expect(fetch.mock.calls[0][0]).toBe("https://api.frankfurter.dev/v2/rate/USD/JPY");
  });

  it("fills zero days, marks pre- and post-trip spending, and carries totals into narrower windows", () => {
    const report = { startDate: "2026-12-04", endDate: "2026-12-05", today: "2026-12-08",
      dailyExpenditure: [{ date: "2026-12-03", amountMinor: "200" }, { date: "2026-12-06", amountMinor: "100" }] };
    const all = reportDays(report);
    expect(all.rows.map((item) => item.amountMinor)).toEqual(["200", "0", "0", "100"]);
    expect(all.rows[0].preTrip).toBe(true);
    expect(all.rows[3].postTrip).toBe(true);
    expect(reportDays(report, "2026-12-05", "2026-12-06").rows.map((item) => item.cumulativeMinor)).toEqual(["200", "300"]);
    expect(reportDays({ ...report, startDate: "2027-01-01", endDate: "2027-01-02", dailyExpenditure: [] }).rows).toEqual([]);
  });
});
