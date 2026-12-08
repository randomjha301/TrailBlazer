import type { FxQuote, Report } from "@/contracts/reporting";
import { currencyFractionDigits } from "@/contracts/trips";

export function convertMinor(minor: string | number, fx: FxQuote) {
  const [significand, exponent = "0"] = fx.rate.toString().toLowerCase().split("e");
  const [whole, fraction = ""] = significand.split(".");
  const scale = Number(exponent) - fraction.length + currencyFractionDigits(fx.quote) - currencyFractionDigits(fx.base);
  const value = BigInt(minor);
  const numerator = (value < BigInt(0) ? -value : value) * BigInt(whole + fraction);
  const divisor = BigInt(10) ** BigInt(Math.max(0, -scale));
  const result = (numerator * BigInt(10) ** BigInt(Math.max(0, scale)) + divisor / BigInt(2)) / divisor;
  return (value < BigInt(0) ? -result : result).toString();
}

const dayMs = 86_400_000;
const toDate = (ms: number) => new Date(ms).toISOString().slice(0, 10);

export function reportDays(report: Pick<Report, "startDate" | "endDate" | "today" | "dailyExpenditure">, from?: string, to?: string) {
  const { dailyExpenditure, startDate, endDate, today } = report;
  const first = [startDate, dailyExpenditure[0]?.date ?? startDate].sort()[0];
  const last = [today, [endDate, dailyExpenditure.at(-1)?.date ?? endDate].sort().at(-1)!].sort()[0];
  const ceiling = to ?? last;
  const defaultFrom = toDate(Math.max(Date.parse(first), Date.parse(ceiling) - 89 * dayMs));
  const start = from ?? defaultFrom;
  const startMs = Date.parse(start);
  const endMs = Date.parse(ceiling);
  const valid = Number.isFinite(startMs) && Number.isFinite(endMs) && ceiling <= today && endMs >= startMs &&
    endMs - startMs < 366 * dayMs;
  const values = new Map(dailyExpenditure.map((row) => [row.date, row.amountMinor]));
  let cumulative = dailyExpenditure.reduce((sum, row) => row.date < start ? sum + BigInt(row.amountMinor) : sum, BigInt(0));
  const rows = [];
  if (valid) for (let day = startMs; day <= endMs; day += dayMs) {
    const date = toDate(day);
    const amountMinor = values.get(date) ?? "0";
    cumulative += BigInt(amountMinor);
    rows.push({ date, amountMinor, cumulativeMinor: cumulative.toString(), preTrip: date < startDate, postTrip: date > endDate });
  }
  return { start, end: ceiling, rows };
}
