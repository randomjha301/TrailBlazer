"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Wordmark } from "@/components/shared/wordmark";
import { TripCover } from "@/components/trips/trip-cover";
import { ExpenseEntry } from "@/components/expenses/expense-entry";
import { FinancialSummary, RunningBalances } from "@/components/expenses/financial-summary";
import { itineraryTargets } from "@/components/expenses/ledger-context";
import { SettlementBoard } from "@/components/reporting/settlement-board";
import { CategoryChart, ComparisonChart, TrendChart } from "@/components/reporting/report-charts";
import { PollBoard } from "@/components/polls/poll-board";
import { ActivityList } from "@/components/activity/activity-list";
import { categoryLabels, formatLedgerMoney } from "@/domain/ledger-money";
import { reportDays } from "@/domain/reporting";
import { localDateInput, participationStatus } from "@/components/account/crew-dates";
import { applyDemoRequest } from "@/demo/service";
import { demoBudget, demoFinancials, demoPolls, demoSchema, demoSettlement, demoTitle, makeDemoTrip, type DemoTrip } from "@/demo/trip";
import { DemoItinerary } from "./demo-itinerary";

const storageKey = "trailblazer-demo-v1";
const sections = ["Overview", "Itinerary", "Expenses", "Members", "Analytics", "Settlement", "Polls", "Activity"] as const;
type Section = (typeof sections)[number];
const amount = (value: string | number) => formatLedgerMoney(value, "INR");

function DemoAnalytics({ trip }: { trip: DemoTrip }) {
  const ledger = demoFinancials(trip);
  const zone = trip.itinerary.timezone;
  const categories = new Map<keyof typeof categoryLabels, bigint>();
  const daily = new Map<string, bigint>();
  for (const expense of trip.expenses) {
    if (expense.voidedAt) continue;
    const minor = BigInt(expense.amountMinor);
    categories.set(expense.category, (categories.get(expense.category) ?? BigInt(0)) + minor);
    const date = localDateInput(expense.occurredAt, zone).slice(0, 10);
    daily.set(date, (daily.get(date) ?? BigInt(0)) + minor);
  }
  const rows = reportDays({ startDate: trip.startDate, endDate: trip.endDate, today: localDateInput(new Date().toISOString(), zone).slice(0, 10),
    dailyExpenditure: [...daily].sort(([a], [b]) => a.localeCompare(b)).map(([date, value]) => ({ date, amountMinor: String(value) })) }).rows;
  const days = rows.map(({ date, amountMinor }) => ({ label: date.slice(5), value: Number(amountMinor) / 100, amount: amount(amountMinor) }));
  const palette = ["#7153d5", "#258a77", "#d69a27", "#a05ac5", "#d45c8c", "#64748b"];
  const breakdown = [...categories].map(([category, value], index) => ({
    label: categoryLabels[category], value: Number(value), amount: amount(String(value)), fill: palette[index % palette.length],
  }));
  return <>
    <FinancialSummary ledger={ledger} overview />
    <div className="reporting-grid">
      <section className="panel trip-panel"><header className="trip-panel-heading"><h2>Spend by category</h2></header>
        <div className="trip-panel-body"><CategoryChart rows={breakdown} total={amount(ledger.summary.actualMinor)} />
          <ul className="reporting-legend">{breakdown.map((row) => <li key={row.label}><span>{row.label}</span><strong>{row.amount}</strong></li>)}</ul>
        </div>
      </section>
      <section className="panel trip-panel"><header className="trip-panel-heading"><h2>Daily spending</h2></header>
        <div className="trip-panel-body"><TrendChart rows={days} />
          <details><summary>Daily totals</summary><ul className="reporting-legend">{days.map((row) => <li key={row.label}>{row.label} <strong>{row.amount}</strong></li>)}</ul></details>
        </div>
      </section>
    </div>
    <section className="panel trip-panel"><header className="trip-panel-heading"><h2>Cumulative spend and budget</h2></header>
      <div className="trip-panel-body"><TrendChart cumulative budget={demoBudget / 100} rows={rows.map(({ date, cumulativeMinor }) => ({
        label: date.slice(5), value: Number(cumulativeMinor) / 100, amount: amount(cumulativeMinor),
      }))} /></div>
    </section>
    <section className="panel trip-panel"><header className="trip-panel-heading"><h2>Paid and allocated</h2></header>
      <div className="trip-panel-body"><ComparisonChart labels={["Paid", "Allocated"]} rows={ledger.balances.map((row) => ({
        label: row.name, value: Number(row.paidMinor) / 100, amount: amount(row.paidMinor),
        second: Number(row.shareMinor) / 100, secondAmount: amount(row.shareMinor),
      }))} /></div>
    </section>
    <RunningBalances ledger={ledger} />
  </>;
}

export function DemoWorkspace() {
  const router = useRouter();
  const current = useRef<DemoTrip>(null);
  const [trip, setTrip] = useState<DemoTrip>();
  const [storageWarning, setStorageWarning] = useState(false);
  const [section, setSection] = useState<Section>("Overview");
  const [notice, setNotice] = useState("");
  const [entry, setEntry] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const expenseButton = useRef<HTMLButtonElement>(null);

  function commit(next: DemoTrip) {
    current.current = next;
    try { sessionStorage.setItem(storageKey, JSON.stringify(next)); }
    catch { setStorageWarning(true); }
    setTrip(next);
  }

  function openSection(next: Section) {
    const url = new URL(location.href);
    url.hash = next === "Overview" ? "" : next.toLowerCase();
    history.replaceState(null, "", url);
    setSection(next);
  }

  useEffect(() => {
    const timer = window.setTimeout(() => {
      const url = new URL(location.href);
      const fresh = url.searchParams.has("new");
      let seed: DemoTrip | undefined;
      let invalidSavedTrip = false;
      try {
        const raw = fresh ? null : sessionStorage.getItem(storageKey);
        if (raw) {
          const saved: unknown = JSON.parse(raw);
          const restored = demoSchema.safeParse(saved);
          if (restored.success) seed = restored.data;
          else invalidSavedTrip = true;
        }
      } catch {
        invalidSavedTrip = true;
      }
      const active = fresh ? undefined : sections.find((value) => `#${value.toLowerCase()}` === url.hash);
      if (fresh) url.hash = "";
      url.searchParams.delete("new");
      history.replaceState(null, "", url);
      setSection(active ?? "Overview");
      commit(seed ?? makeDemoTrip());
      if (invalidSavedTrip) setNotice("The saved demo could not be restored; a fresh trip has started.");
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  if (!trip) return <main className="account-main" id="main-content"><p role="status">Preparing your demo trip…</p></main>;
  const ledger = demoFinancials(trip);
  const targets = itineraryTargets(trip.itinerary);
  const active = trip.members.find((member) => member.id === trip.memberId)!;
  const stops = trip.itinerary.stops;
  const stamp = new Date().toISOString();
  const transport = async (path: string, method: string, input: unknown) => {
    const previous = current.current;
    if (!previous) throw new Error("The demo session ended.");
    const { next, result } = applyDemoRequest(previous, path, method, input);
    if (next !== previous) commit(next);
    return result;
  };

  return <>
    <header className="account-header"><Wordmark /><Button variant="secondary" onClick={() => {
      current.current = null;
      try { sessionStorage.removeItem(storageKey); } catch { /* The tab may have storage disabled. */ }
      router.push("/");
    }}>Exit demo</Button></header>
    <main className="account-main phase6-demo" id="main-content" tabIndex={-1}>
      <aside className="phase6-demo-banner" aria-label="Demo mode">
        <div><strong>Demo mode</strong><p>Changes stay in this browser tab.</p></div>
        <label>Acting as <select value={trip.memberId} onChange={(event) => {
          setEntry(false);
          setNotice("");
          commit({ ...trip, memberId: event.target.value, revision: trip.revision + 1 });
        }}>{trip.members.map((member) => <option key={member.id} value={member.id}>
          {member.display_name}{member === trip.members[0] ? " · Admin" : ""}
        </option>)}</select></label>
        <Button variant="secondary" onClick={() => setConfirmReset(true)}>Reset demo</Button>
        {confirmReset && <div className="ledger-actions phase6-demo-reset"><p>Start over with a fresh trip?</p>
          <Button variant="secondary" onClick={() => { commit(makeDemoTrip()); openSection("Overview"); setEntry(false); setNotice("Demo reset."); setConfirmReset(false); }}>Reset trip</Button>
          <Button variant="ghost" onClick={() => setConfirmReset(false)}>Cancel</Button>
        </div>}
      </aside>
      {storageWarning && <p className="reporting-warning" role="status">Session storage is unavailable. Changes will last until you reload or leave this page.</p>}
      <div className="trip-heading"><h1>{demoTitle}</h1>
        {ledger.canEdit && <Button ref={expenseButton} onClick={() => { openSection("Expenses"); setEntry(true); setNotice(""); }}>Add expense</Button>}
      </div>
      <nav className="account-tabs phase6-demo-tabs" aria-label="Demo trip navigation">
        {sections.map((value) => <Button key={value} variant={section === value ? "secondary" : "ghost"} aria-current={section === value ? "page" : undefined}
          onClick={() => { openSection(value); setNotice(""); }}>{value}</Button>)}
      </nav>
      {notice && <p className="ledger-toast" role="status">{notice}</p>}
      {section === "Overview" && <>
        <TripCover id={trip.id} title={demoTitle} route={`${stops[0].name} to ${stops.at(-1)!.name}`}
          dates={`${trip.startDate} to ${trip.endDate}`} compact status={{ planning: "Planning", ongoing: "Ongoing trip",
            settlement_pending: "Settlement pending", completed: "Completed" }[trip.status]}
          members={trip.members.map(({ id, display_name }, index) => ({
            id, name: display_name, initials: display_name[0], color: ["lavender", "mint", "warm", "lavender"][index],
          }))} />
        <FinancialSummary ledger={ledger} overview />
        <RunningBalances ledger={ledger} />
      </>}
      {section === "Itinerary" && <DemoItinerary key={`${trip.id}:${trip.memberId}`} trip={trip} commit={commit} />}
      {section === "Expenses" && <>
        {!ledger.canEdit && <p className="reporting-warning">{active.display_name} has read-only access to expenses.</p>}
        <section className="panel trip-panel"><header className="trip-panel-heading"><h2>Planned costs</h2></header>
          <ul className="account-list trip-panel-body">{ledger.plans.map((row) => <li key={row.id}><strong>{row.title}</strong>
            <small>{amount(row.estimateMinor)} estimate · {amount(row.actualMinor)} recorded</small></li>)}</ul>
        </section>
        <section className="panel trip-panel"><header className="trip-panel-heading"><h2>Recorded expenses</h2></header>
          <ul className="account-list trip-panel-body">{trip.expenses.map((row) => <li key={row.id}>
            <strong>{row.title} · {amount(row.amountMinor)}</strong>
            <small>{categoryLabels[row.category]} · {row.splitType === "exact" ? "Exact" : "Equal"} split</small>
            <small>{row.splits.map((split) => `${trip.members.find(({ id }) => id === split.memberId)?.display_name} ${amount(split.shareMinor)}`).join(" · ")}</small>
          </li>)}</ul>
        </section>
      </>}
      {section === "Members" && <section className="panel trip-panel"><header className="trip-panel-heading"><h2>Travel crew</h2></header>
        <ul className="account-list trip-panel-body">{trip.members.map((member, index) => <li key={member.id}>
          <strong>{member.display_name}{member.id === trip.memberId ? " · You" : ""}</strong>
          <small>{index === 0 ? "Admin" : "Member"} · {index === 2 ? "Late joiner" : index === 3 ? "Early leaver" : "Original member"} · {participationStatus(member.joined_at, member.left_at, stamp, trip.status)}</small>
          <small>Joined {localDateInput(member.joined_at, trip.itinerary.timezone).replace("T", " ")}
            {member.left_at && ` · Left ${localDateInput(member.left_at, trip.itinerary.timezone).replace("T", " ")}`}</small>
        </li>)}</ul></section>}
      {section === "Analytics" && <DemoAnalytics trip={trip} />}
      {section === "Settlement" && <SettlementBoard key={trip.memberId} data={demoSettlement(trip)} trip={trip.id} fx={null} transport={transport} />}
      {section === "Polls" && <PollBoard key={trip.memberId} data={demoPolls(trip)} trip={trip.id} transport={transport} />}
      {section === "Activity" && <section className="panel trip-panel"><header className="trip-panel-heading"><h2>Demo activity</h2></header>
        <div className="trip-panel-body"><ActivityList items={trip.activity} zone={trip.itinerary.timezone} /></div></section>}
      {entry && <ExpenseEntry context={{ trip: trip.id, ledger, members: trip.members, targets }} transport={transport}
        close={() => setEntry(false)} restoreFocus={() => expenseButton.current?.focus()} onDone={(message) => { setNotice(message); setEntry(false); }} />}
    </main>
  </>;
}
