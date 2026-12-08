import { describe, expect, it } from "vitest";
import {
  readReferenceMinor,
  referenceEqualShares,
  referenceExactShares,
} from "../../src/components/expenses/reference-expense";

describe("expense visual reference", () => {
  it("parses decimal text directly as minor units", () => {
    expect(readReferenceMinor(" 1460.2 ")).toBe(146020);
    expect(readReferenceMinor("0.01")).toBe(1);
    expect(readReferenceMinor("0")).toBe(0);
  });

  it("rejects malformed, negative and excessive precision input", () => {
    for (const value of ["", "1.001", "-10", "3e3", "1,000", "1000000000"]) {
      expect(readReferenceMinor(value)).toBeNull();
    }
  });

  it("assigns an equal-split remainder in member ID order", () => {
    expect(referenceEqualShares(10000, ["mira", "asha", "dev"])).toEqual([
      { id: "asha", minor: 3334 },
      { id: "dev", minor: 3333 },
      { id: "mira", minor: 3333 },
    ]);
    expect(referenceEqualShares(10000, [])).toEqual([]);
  });

  it("allows zero exact shares but rejects incorrect totals and missing shares", () => {
    expect(referenceExactShares(100, ["asha", "dev"], { asha: "1", dev: "0" })).toEqual([
      { id: "asha", minor: 100 },
      { id: "dev", minor: 0 },
    ]);
    expect(referenceExactShares(100, ["asha", "dev"], { asha: "0.50", dev: "0.49" })).toBeNull();
    expect(referenceExactShares(100, ["asha", "dev"], { asha: "1" })).toBeNull();
  });
});
