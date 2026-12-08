"use client";

import Link from "next/link";
import { useRef, useState, type MouseEvent } from "react";
import { Calculator, ReceiptText } from "lucide-react";
import { Button } from "@/components/ui/button";
import { categories, expenseViews, type Expense, type ExpenseFilters, type ExpensePage, type ExpenseView, type Plan } from "@/contracts/expenses";
import { categoryLabels, costTargetId, formatLedgerMoney } from "@/domain/ledger-money";
import { ExpenseEntry, QuickLedgerExpense } from "./expense-entry";
import { ConfirmLedgerChange, PlannedEntry } from "./planned-entry";
import type { LedgerContext } from "./ledger-context";
import { FinancialSummary } from "./financial-summary";

type Editor = { kind: "expense"; expense?: Expense; planned?: Plan } | { kind: "plan"; plan?: Plan } |
  { kind: "void" | "open" | "completed" | "cancelled"; id: string; title: string; version: number };

export function ExpenseTracker({ context, records, filter, view }: {
  context: LedgerContext; records: ExpensePage; filter: ExpenseFilters; view: ExpenseView;
}) {
  const { ledger, trip, members } = context;
  const base = `/trips/${trip}/expenses`;
  const heading = useRef<HTMLHeadingElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const [editor, setEditor] = useState<Editor>();
  const [notice, setNotice] = useState("");
  const date = new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeZone: ledger.timezone });
  const cash = (value: string | number) => formatLedgerMoney(value, ledger.currency);
  const people = new Map(members.map(({ id, display_name }) => [id, display_name]));
  const search = filter.q?.toLowerCase();
  const plans = ledger.plans.filter((plan) => (!search || `${plan.title} ${plan.targetLabel ?? ""}`.toLowerCase().includes(search))
    && (!filter.category || filter.category === plan.category)
    && (!filter.link || (filter.link === "linked") === !!costTargetId(plan)));
  const filtered = Object.values(filter).some(Boolean);

  function open(event: MouseEvent<HTMLButtonElement>, next: Editor) {
    trigger.current = event.currentTarget;
    setNotice("");
    setEditor(next);
  }

  const close = () => setEditor(undefined);
  const restoreFocus = () => (trigger.current?.isConnected ? trigger.current : heading.current)?.focus();
  const onDone = (message: string) => { close(); setNotice(message); };
  const next = records.nextCursor && new URLSearchParams(Object.entries({ ...filter, view, before: records.nextCursor })
    .filter((entry): entry is [string, string] => typeof entry[1] === "string"));
  return <>
    <FinancialSummary ledger={ledger} />
    {notice && <p role="status" className="ledger-toast">{notice}</p>}
    <section className="panel trip-panel ledger-tracker" aria-labelledby="ledger-heading">
      <header className="trip-panel-heading ledger-tracker-heading">
        <h2 id="ledger-heading" ref={heading} tabIndex={-1}>Expense tracker</h2>
        {ledger.canEdit && <div className="ledger-actions">
          <Button variant="secondary" onClick={(event) => open(event, { kind: "plan" })}><Calculator size={17} /> Add estimate</Button>
          <QuickLedgerExpense context={context} floating />
        </div>}
      </header>
      <div className="ledger-controls">
        <nav className="account-tabs ledger-tabs" aria-label="Expense views">{expenseViews.map((tab) =>
          <Link key={tab} href={`${base}?${new URLSearchParams(Object.entries({ q: filter.q ?? "", category: filter.category ?? "",
            link: filter.link ?? "", view: tab }).filter(([, value]) => value))}`} aria-current={view === tab ? "page" : undefined}>
            {tab[0].toUpperCase() + tab.slice(1)}
          </Link>)}</nav>
        <form action={base} className="ledger-filters">
          <input type="hidden" name="view" value={view} />
          <label>Search<input type="search" name="q" placeholder="Search expenses" defaultValue={filter.q} maxLength={100} /></label>
          <label>Category<select name="category" defaultValue={filter.category ?? ""}>
            <option value="">All categories</option>{categories.map((value) => <option key={value} value={value}>{categoryLabels[value]}</option>)}</select></label>
          <label>Link<select name="link" defaultValue={filter.link ?? ""}><option value="">All links</option><option value="linked">Itinerary</option><option value="general">General</option></select></label>
          {view !== "planned" && <details className="ledger-more" open={!!(filter.from || filter.to || filter.payer || filter.participant || filter.status)}>
            <summary>More filters</summary><div>
              <label>From<input name="from" type="date" defaultValue={filter.from} /></label>
              <label>To<input name="to" type="date" defaultValue={filter.to} /></label>
              <label>Payer<select name="payer" defaultValue={filter.payer ?? ""}><option value="">Any payer</option>
                {members.map(({ id, display_name }) => <option key={id} value={id}>{display_name}</option>)}</select></label>
              <label>Participant<select name="participant" defaultValue={filter.participant ?? ""}><option value="">Any participant</option>
                {members.map(({ id, display_name }) => <option key={id} value={id}>{display_name}</option>)}</select></label>
              <label>Entry status<select name="status" defaultValue={filter.status ?? ""}>
                <option value="">All entries</option><option value="active">Active</option><option value="voided">Voided</option>
              </select></label>
            </div>
          </details>}
          <div className="ledger-actions"><Button type="submit" variant="secondary">Apply filters</Button>
            {filtered && <Link href={`${base}?view=${view}`} className="button button-ghost">Clear</Link>}</div>
        </form>
      </div>
      {view !== "recorded" && <section className="ledger-results" aria-labelledby="estimates-heading">
        <h3 id="estimates-heading">Planned costs</h3>
        {plans.length ? <ul className="ledger-plans">{plans.map((plan) => {
          const sameCurrency = plan.currency === ledger.currency;
          const expected = plan.expectedShares?.find(({ memberId }) => memberId === ledger.memberId);
          return <li key={plan.id} className="ledger-plan">
            <div><strong>{plan.title}</strong><p>{categoryLabels[plan.category]} · {plan.targetLabel ?? "General"}</p>
              <span className="ledger-pill" data-status={plan.status}>{plan.status}</span>{!sameCurrency && <small> · Previous currency</small>}</div>
            <dl><div><dt>Estimate</dt><dd>{formatLedgerMoney(plan.estimateMinor, plan.currency)}</dd></div>
              <div><dt>Recorded</dt><dd>{cash(plan.actualMinor)}</dd></div>
              {expected && <div><dt>Your expected share</dt><dd>{formatLedgerMoney(expected.amountMinor, plan.currency)}</dd></div>}</dl>
            {ledger.canEdit && <div className="ledger-actions">
              {sameCurrency && plan.status !== "cancelled" && <Button variant="secondary" onClick={(event) => open(event, { kind: "expense", planned: plan })}>Record payment</Button>}
              {sameCurrency && plan.status === "open" && <Button variant="ghost" onClick={(event) => open(event, { kind: "plan", plan })}>Edit</Button>}
              {plan.status === "open" && <Button variant="ghost" onClick={(event) => open(event, { ...plan, kind: "completed" })}>Complete</Button>}
              {plan.status !== "open" && <Button variant="ghost" onClick={(event) => open(event, { ...plan, kind: "open" })}>Reopen</Button>}
              {plan.status !== "cancelled" && <Button variant="ghost" onClick={(event) => open(event, { ...plan, kind: "cancelled" })}>Cancel estimate</Button>}
            </div>}
          </li>;
        })}</ul> : <p className="ledger-empty">{filtered ? "No planned costs match these filters." : "No estimates yet. Add a planned cost to compare it with what the group pays."}</p>}
      </section>}
      {view !== "planned" && <section className="ledger-results" aria-labelledby="recorded-heading">
        <h3 id="recorded-heading"><ReceiptText size={18} aria-hidden="true" /> Recorded expenses</h3>
        {records.items.length ? <div className="ledger-table-wrap"><table className="ledger-table ledger-recorded">
          <thead><tr><th scope="col">Expense</th><th scope="col">Date</th><th scope="col">Paid by</th><th scope="col">Amount</th>
            <th scope="col">Your share</th><th scope="col">Link</th><th scope="col">Status</th><th scope="col"><span className="sr-only">Actions</span></th></tr></thead>
          <tbody>{records.items.map((expense) => {
            const mine = expense.splits.find(({ memberId }) => memberId === ledger.memberId);
            const editable = ledger.canEdit && !expense.voidedAt && (ledger.isAdmin || ledger.memberId === expense.creatorMemberId);
            return <tr key={expense.id} data-voided={!!expense.voidedAt}>
              <th scope="row">{expense.title}<small>{categoryLabels[expense.category]} · {expense.nature}</small></th>
              <td data-label="Date"><time dateTime={expense.occurredAt}>{date.format(new Date(expense.occurredAt))}</time></td>
              <td data-label="Paid by">{people.get(expense.payerMemberId)}</td>
              <td data-label="Amount"><strong>{cash(expense.amountMinor)}</strong></td>
              <td data-label="Your share">{mine ? cash(mine.shareMinor) : "—"}</td>
              <td data-label="Link">{expense.linkLabel ?? "General"}</td>
              <td data-label="Status"><span className="ledger-pill" data-status={expense.voidedAt ? "cancelled" : "completed"}>
                {expense.voidedAt ? "Voided" : "Recorded"}</span></td>
              <td>{editable && <div className="ledger-actions">
                <Button variant="ghost" onClick={(event) => open(event, { kind: "expense", expense })} aria-label={`Edit ${expense.title}`}>Edit</Button>
                <Button variant="ghost" onClick={(event) => open(event, { ...expense, kind: "void" })} aria-label={`Void ${expense.title}`}>Void</Button>
              </div>}</td>
            </tr>;
          })}</tbody>
        </table></div> : <p className="ledger-empty">{filtered ? "No recorded expenses match these filters." : "No payments recorded yet."}</p>}
        {(next || filter.before) && <nav aria-label="Recorded expense pages" className="ledger-actions ledger-pagination">
          {filter.before && <Link className="button button-ghost" href={`${base}?${new URLSearchParams(Object.entries({ ...filter, view, before: undefined })
            .filter((entry): entry is [string, string] => typeof entry[1] === "string"))}`}>First page</Link>}
          {next && <Link className="button button-secondary" href={`${base}?${next}`}>Older expenses</Link>}
        </nav>}
      </section>}
    </section>
    {editor?.kind === "expense" && <ExpenseEntry context={context} expense={editor.expense} planned={editor.planned} {...{ close, restoreFocus, onDone }} />}
    {editor?.kind === "plan" && <PlannedEntry context={context} plan={editor.plan} {...{ close, restoreFocus, onDone }} />}
    {editor && editor.kind !== "plan" && editor.kind !== "expense" &&
      <ConfirmLedgerChange trip={trip} change={editor} {...{ close, restoreFocus, onDone }} />}
  </>;
}
