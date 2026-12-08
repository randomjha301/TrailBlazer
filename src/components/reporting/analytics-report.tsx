import type { ReactNode } from "react";
import Link from "next/link";
import type { FxQuote, Report } from "@/contracts/reporting";
import { categoryLabels, formatLedgerMoney } from "@/domain/ledger-money";
import { currencyFractionDigits } from "@/contracts/trips";
import { convertMinor, reportDays } from "@/domain/reporting";
import { CategoryChart, ComparisonChart, TrendChart } from "./report-charts";
import { RateNote } from "./rate-note";

const colors = { stay: "#7153d5", food: "#d69a27", transport: "#258a77", activities: "#a05ac5", shopping: "#d45c8c", other: "#64748b" };
const dateDisplay = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", timeZone: "UTC" });

function ReportPanel({ title, children }: { title: string; children: ReactNode }) {
  return <section className="panel trip-panel reporting-panel">
    <header className="trip-panel-heading"><h2>{title}</h2></header>
    <div className="trip-panel-body reporting-stack">{children}</div>
  </section>;
}

function DataTable({ headings, rows }: { headings: string[]; rows: { id: string; cells: ReactNode[] }[] }) {
  return <div className="ledger-table-wrap" tabIndex={0} role="region" aria-label={headings.join(", ")}>
    <table className="ledger-table">
      <thead><tr>{headings.map((item) => <th key={item} scope="col">{item}</th>)}</tr></thead>
      <tbody>{rows.map(({ id, cells }) => <tr key={id}>{cells.map((cell, i) =>
        i === 0 ? <th key={i} scope="row">{cell}</th> : <td key={i}>{cell}</td>)}</tr>)}</tbody>
    </table>
  </div>;
}

export function AnalyticsReport({ trip, data, fx, preferred, from, to }: {
  trip: string; data: Report; fx: FxQuote | null; preferred?: string; from?: string; to?: string;
}) {
  const code = fx?.quote ?? data.currency;
  const personal = data.scope === "personal";
  const convert = (value: string) => fx ? convertMinor(value, fx) : value;
  const money = (value: string | null) => value === null ? "—" : formatLedgerMoney(convert(value), code);
  const chartValue = (value: string | null) => value === null ? 0 : Number(convert(value)) / 10 ** currencyFractionDigits(code);
  const drill = (filters: Record<string, string>) => `/trips/${trip}/expenses?${new URLSearchParams({
    view: "recorded", status: "active", ...filters, ...(personal ? { participant: data.memberId } : {}),
  })}#recorded-heading`;
  const days = reportDays(data, from, to);
  const category = data.categoryBreakdown.filter(({ amountMinor }) => BigInt(amountMinor) > 0).map((row) => ({
    label: categoryLabels[row.category], id: row.category, value: Number(row.amountMinor), amount: money(row.amountMinor),
    fill: colors[row.category], href: drill({ category: row.category }),
    percent: (BigInt(row.amountMinor) * BigInt(1000) / BigInt(data.summary.actualMinor)),
  }));
  const daily = days.rows.map((row) => ({
    label: dateDisplay.format(new Date(row.date)), amount: money(row.amountMinor), value: chartValue(row.amountMinor),
    href: drill({ from: row.date, to: row.date }), date: row.date,
    type: row.preTrip ? "Before trip" : row.postTrip ? "After trip" : "During trip",
  }));
  const cumulative = days.rows.map((row, index) => ({
    label: daily[index].label, amount: money(row.cumulativeMinor), value: chartValue(row.cumulativeMinor),
  }));
  const own = data.memberBreakdown.find(({ memberId }) => memberId === data.memberId);
  const members = data.memberBreakdown.map((row) => ({
    label: row.name, amount: money(row.paidMinor), secondAmount: money(row.shareMinor),
    value: chartValue(row.paidMinor), second: chartValue(row.shareMinor),
  }));
  const phases = data.phaseComparison.map((row) => ({
    label: row.title, amount: money(row.estimateMinor), secondAmount: money(row.actualMinor),
    value: chartValue(row.estimateMinor), second: chartValue(row.actualMinor),
  }));
  const { actualMinor, estimateMinor, budgetMinor, remainingMinor, averageMinor, outstandingMinor } = data.summary;
  const usage = budgetMinor !== null && BigInt(budgetMinor) > 0 ? Number(BigInt(actualMinor) * BigInt(100) / BigInt(budgetMinor)) : null;
  const hasFutureTrip = !data.dailyExpenditure.length && data.startDate > data.today && !from && !to;
  const stats: [string, string | null][] = personal
    ? [["Your allocated share", actualMinor], ["Your estimated share", estimateMinor], ["You paid", own?.paidMinor ?? null],
      ["Your net balance", own?.netMinor ?? null], ["Outstanding", outstandingMinor]]
    : [["Recorded spend", actualMinor], ["Estimated spend", estimateMinor], ["Budget", budgetMinor],
      [remainingMinor !== null && BigInt(remainingMinor) < 0 ? "Over budget" : "Remaining budget",
        remainingMinor === null ? null : (BigInt(remainingMinor) < 0 ? -BigInt(remainingMinor) : BigInt(remainingMinor)).toString()],
      ["Average per traveler", averageMinor], ["Outstanding", outstandingMinor]];
  const progress = data.settlementProgress;

  return <>
    <div className="reporting-stack">
      <nav className="account-tabs ledger-tabs" aria-label="Analytics views">
        <Link href={`?scope=group`} aria-current={!personal ? "page" : undefined}>Group</Link>
        <Link href={`?scope=personal`} aria-current={personal ? "page" : undefined}>My expenses</Link>
      </nav>
      <RateNote base={data.currency} fx={fx} preferred={preferred} />
      <p className="account-description">Full-trip totals in {code}. Date filters apply to the daily and cumulative charts.</p>
    </div>
    <dl className="ledger-metrics reporting-metrics">{stats.map(([label, value]) => <div className="ledger-metric" key={label}>
      <div><dt>{label}</dt><dd><strong>{money(value)}</strong></dd></div>
    </div>)}</dl>
    {budgetMinor !== null && <ReportPanel title="Budget use">
      <progress aria-label="Budget used" value={Math.min(100, usage ?? (BigInt(actualMinor) > 0 ? 100 : 0))} max={100} />
      <p>{usage === null ? "Zero budget" : `${new Intl.NumberFormat("en-IN").format(usage)}% used`} · {money(actualMinor)} spent of {money(budgetMinor)}</p>
    </ReportPanel>}
    <form className="ledger-filters reporting-filters">
      <input type="hidden" name="scope" value={data.scope} />
      <label>Chart from<input type="date" name="from" defaultValue={days.start} max={data.today} /></label>
      <label>Through<input type="date" name="to" defaultValue={days.end} max={data.today} /></label>
      <button className="button button-secondary">Apply dates</button>
    </form>
    <div className="reporting-grid">
      <ReportPanel title={personal ? "Your spend by category" : "Spend by category"}>
        {category.length ? <><CategoryChart rows={category} total={money(actualMinor)} />
          <ul className="reporting-legend">{category.map((row) => <li key={row.id}>
            <Link href={row.href}><i aria-hidden="true" style={{ backgroundColor: row.fill }} />{row.label}</Link>
            <span>{row.amount} · {Number(row.percent) / 10}%</span></li>)}</ul></> : <p className="ledger-empty">No spending to break down yet.</p>}
      </ReportPanel>
      <ReportPanel title="Daily spending">
        {daily.length ? <>
          <TrendChart rows={daily} />
          <details><summary>View daily data and ledger links</summary><DataTable headings={["Date", "Period", "Spend", "Cumulative"]}
            rows={daily.map((row, index) => ({ id: row.date, cells: [<Link key={row.date} href={row.href}>{row.date}</Link>, row.type, row.amount, cumulative[index].amount] }))} /></details>
        </> : <p className="ledger-empty">{hasFutureTrip ? "Daily spending appears when a trip expense is recorded." :
          "Choose a range of up to 366 days ending today or earlier."}</p>}
      </ReportPanel>
    </div>
    <ReportPanel title="Cumulative spending">
      {cumulative.length ? <TrendChart cumulative rows={cumulative} budget={budgetMinor === null ? undefined : chartValue(budgetMinor)} />
        : <p className="ledger-empty">No days in the selected window.</p>}
    </ReportPanel>
    <ReportPanel title="Paid and allocated">
      {members.some((row) => row.value || row.second) && <ComparisonChart rows={members.slice(0, 12)} labels={["Paid", "Allocated"]} />}
      {members.length > 12 && <p className="account-description">The table includes all travelers.</p>}
      <DataTable headings={["Traveler", "Paid", "Allocated", "Confirmed sent", "Confirmed received", "Net balance"]}
        rows={data.memberBreakdown.map((row) => ({ id: row.memberId, cells: [row.name, money(row.paidMinor), money(row.shareMinor),
          money(row.confirmedOutgoingMinor), money(row.confirmedIncomingMinor), money(row.netMinor)] }))} />
    </ReportPanel>
    <ReportPanel title="Estimated and actual by itinerary item">
      {phases.some((row) => row.value || row.second) && <ComparisonChart rows={phases.slice(0, 12)} labels={["Estimate", "Actual"]} estimate />}
      {phases.length ? <DataTable headings={["Item", "Estimate", "Actual"]}
        rows={phases.map((row, index) => ({ id: data.phaseComparison[index].id ?? "general", cells: [row.label, row.amount, row.secondAmount] }))} />
        : <p className="ledger-empty">No estimates or recorded costs yet.</p>}
      {!!data.plannedCostComparison.length && <details><summary>View planned cost details</summary>
        <DataTable headings={["Planned cost", "Status", "Estimate", "Recorded"]}
          rows={data.plannedCostComparison.map((row) => ({ id: row.id, cells: [row.title, row.status,
            row.estimateMinor === null ? "—" : row.currency === data.currency ? money(row.estimateMinor) : `${formatLedgerMoney(row.estimateMinor, row.currency)} ${row.currency}`,
            money(row.actualMinor)] }))} />
      </details>}
    </ReportPanel>
    <ReportPanel title="Settlement progress">
      {progress.transfers ? <><progress aria-label="Confirmed transfers" value={progress.confirmed} max={progress.transfers} />
        <p>{progress.confirmed} of {progress.transfers} confirmed · {money(progress.confirmedMinor)} of {money(progress.totalMinor)}</p></>
        : <p>No finalized transfers to track.</p>}
      <Link className="button button-secondary" href={`/trips/${trip}/settlement`}>Open settlement</Link>
    </ReportPanel>
  </>;
}
