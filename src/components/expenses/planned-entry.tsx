"use client";

import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { budgetToDecimal, budgetToMinor } from "@/contracts/trips";
import type { Plan } from "@/contracts/expenses";
import { costTargetId } from "@/domain/ledger-money";
import { splitExpense } from "@/domain/expense-splitting";
import { ExpenseCategories } from "./expense-entry";
import type { LedgerContext, TargetOption } from "./ledger-context";
import { LedgerDialog, useLedgerWrite } from "./ledger-ui";

export function PlannedEntry({ context, plan, target, close, restoreFocus, onDone }: {
  context: LedgerContext; plan?: Plan; target?: TargetOption;
  close: () => void; restoreFocus: () => void; onDone: (message: string) => void;
}) {
  const { trip, ledger, members, targets } = context;
  const { currency } = ledger;
  const [title, setTitle] = useState(plan?.title ?? "");
  const [amount, setAmount] = useState(plan ? budgetToDecimal(plan.estimateMinor, currency) as string : "");
  const [category, setCategory] = useState(plan?.category ?? target?.category ?? "stay");
  const [nature, setNature] = useState(plan?.nature ?? "fixed");
  const [selectedTarget, setSelectedTarget] = useState((plan && costTargetId(plan)) ?? target?.value ?? "");
  const [method, setMethod] = useState<"none" | "equal" | "exact">(plan?.expectedShares ? "exact" : "none");
  const [selected, setSelected] = useState(plan?.expectedShares?.map(({ memberId }) => memberId) ?? []);
  const [entered, setEntered] = useState<Record<string, string>>(Object.fromEntries(plan?.expectedShares?.map(
    ({ memberId, amountMinor }) => [memberId, budgetToDecimal(amountMinor, currency)],
  ) ?? []));
  const { save, pending, error, setError } = useLedgerWrite(onDone);
  const originalId = plan ? costTargetId(plan) : null;
  const historical = originalId && !targets.some(({ value }) => value === originalId);
  const linkedPlan = !!plan && BigInt(plan.actualMinor) > 0n;

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const estimateMinor = budgetToMinor(amount, currency);
    if (estimateMinor == null) return setError("Enter a nonnegative estimate using the trip currency's precision.");
    const split = method === "none" ? null : splitExpense(estimateMinor, method === "equal"
      ? { type: "equal", participantIds: selected }
      : { type: "exact", shares: selected.map((id) => ({ memberId: id, amountMinor: budgetToMinor(entered[id] ?? "", currency) ?? -1 })) });
    if (method !== "none" && !split) return setError("Choose participants and make sure the expected shares add up to the estimate.");
    const link = targets.find(({ value }) => selectedTarget === value)?.target ??
      (selectedTarget && plan && originalId === selectedTarget ? { stopId: plan.stopId, segmentId: plan.segmentId, activityId: plan.activityId } : {});
    const path = `/trips/${trip}/planned-costs`;
    void save(plan ? `${path}/${plan.id}` : path, plan ? "PATCH" : "POST", {
      title, category, nature, estimateMinor, expectedCurrency: currency, ...link,
      expectedShares: split?.map(({ memberId, shareMinor }) => ({ memberId, amountMinor: shareMinor })) ?? null,
      ...(plan ? { expectedVersion: plan.version } : {}),
    }, plan ? "Estimate updated." : "Estimate added.");
  }

  return <LedgerDialog title={plan ? "Edit estimate" : "Add an estimate"} description={`Planned costs in ${currency}`}
    close={close} pending={pending} restoreFocus={restoreFocus}>
    <form className="sheet-form" onSubmit={submit} onChange={() => setError("")}>
      <div className="sheet-scroll ledger-fields">
        <label>Estimate title<input value={title} onChange={(event) => setTitle(event.target.value)} maxLength={100} required /></label>
        <label className="ledger-amount">Estimated amount <span>{currency}</span>
          <input inputMode="decimal" value={amount} onChange={(event) => setAmount(event.target.value)} placeholder="0" required /></label>
        <ExpenseCategories value={category} change={setCategory} />
        <div className="ledger-field-pair">
          <label>Cost type<select value={nature} onChange={(event) => setNature(event.target.value === "variable" ? "variable" : "fixed")}>
            <option value="fixed">Fixed</option><option value="variable">Variable</option></select></label>
          <label>Itinerary item<select value={selectedTarget} disabled={linkedPlan} onChange={(event) => {
            const option = targets.find(({ value }) => value === event.target.value);
            setSelectedTarget(event.target.value);
            if (option) setCategory(option.category);
          }}><option value="">General estimate</option>
            {targets.map(({ value, label }) => <option key={value} value={value}>{label}</option>)}
            {historical && <option value={originalId}>{plan?.targetLabel ?? "Archived itinerary item"}</option>}
          </select></label>
        </div>
        <label>Expected split<select value={method} onChange={(event) => {
          const next = event.target.value;
          setMethod(next === "equal" || next === "exact" ? next : "none");
        }}><option value="none">No expected split</option><option value="equal">Equal split</option><option value="exact">Exact amounts</option></select></label>
        {method !== "none" && <fieldset><legend>Expected participants</legend><ul className="ledger-participants">
          {members.map(({ id, display_name }) => <li key={id}>
            <label className="ledger-checkbox"><input type="checkbox" checked={selected.includes(id)} onChange={(event) =>
              setSelected(event.target.checked ? [...selected, id] : selected.filter((member) => member !== id))} /> {display_name}</label>
            {method === "exact" && selected.includes(id) && <input inputMode="decimal" value={entered[id] ?? ""} placeholder="0"
              aria-label={`${display_name}'s estimated share`} onChange={(event) => setEntered({ ...entered, [id]: event.target.value })} />}
          </li>)}</ul></fieldset>}
        {error && <p role="alert" className="ledger-error">{error}</p>}
      </div>
      <footer className="sheet-footer"><Button type="button" variant="secondary" disabled={pending} onClick={close}>Back</Button>
        <Button type="submit" disabled={pending}>{pending ? "Saving…" : "Save estimate"}</Button></footer>
    </form>
  </LedgerDialog>;
}

export function ConfirmLedgerChange({ trip, change, close, restoreFocus, onDone }: {
  trip: string; change: { kind: "void"; id: string; title: string; version: number } |
    { kind: "open" | "completed" | "cancelled"; id: string; title: string; version: number };
  close: () => void; restoreFocus: () => void; onDone: (message: string) => void;
}) {
  const { save, pending, error } = useLedgerWrite(onDone);
  const labels = { void: "Void expense", cancelled: "Cancel estimate", completed: "Complete estimate", open: "Reopen estimate" };
  const label = labels[change.kind];
  const remove = change.kind === "void" || change.kind === "cancelled";
  const descriptions = {
    void: "The amount and shares will be removed from trip totals and balances. The voided entry stays in the ledger.",
    cancelled: "The estimate will be excluded from planned totals. Its existing payments remain recorded.",
    completed: "The estimate will be marked complete. Its amount and payments remain available for comparison.",
    open: "The estimate will return to the open list.",
  };
  const path = `/trips/${trip}/${change.kind === "void" ? "expenses" : "planned-costs"}/${change.id}`;
  return <LedgerDialog title={label} description={change.title} close={close} pending={pending} restoreFocus={restoreFocus}>
    <div className="sheet-scroll ledger-fields"><p>{descriptions[change.kind]}</p>
      {error && <p role="alert" className="ledger-error">{error}</p>}</div>
    <footer className="sheet-footer"><Button variant="secondary" onClick={close} disabled={pending}>Back</Button>
      <Button className={remove ? "ledger-danger" : undefined} disabled={pending}
        onClick={() => void save(path, remove ? "DELETE" : "PATCH", {
          expectedVersion: change.version, ...(!remove ? { status: change.kind } : {}),
        }, change.kind === "void" ? "Expense voided." : "Estimate status updated.")}>{pending ? "Saving…" : label}</Button></footer>
  </LedgerDialog>;
}
