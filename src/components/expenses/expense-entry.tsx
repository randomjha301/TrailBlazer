"use client";

import { useRef, useState, type FormEvent } from "react";
import { ArrowLeft, ArrowRight, BedDouble, BusFront, Ellipsis, Plus, ShoppingBag, Ticket, Utensils } from "lucide-react";
import { Button } from "@/components/ui/button";
import { localDateInput, participationInstant } from "@/components/account/crew-dates";
import { categories, expensePreview, expensePreviewInput, type Expense, type ExpenseCategory, type ExpenseInput,
  type ExpensePreview, type Plan } from "@/contracts/expenses";
import { budgetToDecimal, budgetToMinor, currencyFractionDigits } from "@/contracts/trips";
import { expenseEligibility, splitExpense, validateExpenseParticipants } from "@/domain/expense-splitting";
import { categoryLabels, costTargetId, formatLedgerMoney } from "@/domain/ledger-money";
import { LedgerDialog, ledgerRequest, linkOptions, useLedgerWrite, type LedgerTransport } from "./ledger-ui";
import type { LedgerContext, TargetOption } from "./ledger-context";
import { fxMoney, RateNote } from "@/components/reporting/rate-note";

const categoryIcons = { food: Utensils, stay: BedDouble, transport: BusFront, activities: Ticket, shopping: ShoppingBag, other: Ellipsis };

export function ExpenseCategories({ value, change }: { value: ExpenseCategory; change: (category: ExpenseCategory) => void }) {
  return <fieldset><legend>Category</legend><div className="category-grid">{categories.map((category) => {
    const Icon = categoryIcons[category];
    return <label className="category" key={category}><input type="radio" name="ledger-category" className="sr-only"
      checked={category === value} onChange={() => change(category)} /><Icon size={18} aria-hidden="true" />{categoryLabels[category]}</label>;
  })}</div></fieldset>;
}

type EntryProps = {
  context: LedgerContext; expense?: Expense; target?: TargetOption; planned?: Plan; transport?: LedgerTransport;
  close: () => void; restoreFocus: () => void; onDone: (message: string) => void;
};

export function ExpenseEntry({ context, expense, target, planned, close, restoreFocus, onDone, transport }: EntryProps) {
  const { trip, ledger, members } = context;
  const { currency, timezone, memberId, isAdmin } = ledger;
  const reviewHeading = useRef<HTMLDivElement>(null);
  const [now] = useState(() => new Date().toISOString());
  const [date, setDate] = useState(() => localDateInput(expense?.occurredAt ?? now, timezone));
  const [originalDate, setOriginalDate] = useState(expense?.occurredAt ?? now);
  const [title, setTitle] = useState(expense?.title ?? planned?.title ?? "");
  const [amount, setAmount] = useState(expense ? budgetToDecimal(expense.amountMinor, currency) as string : "");
  const [category, setCategory] = useState(expense?.category ?? planned?.category ?? target?.category ?? "food");
  const [nature, setNature] = useState(expense?.nature ?? planned?.nature ?? "variable");
  const [payer, setPayer] = useState(expense?.payerMemberId ?? memberId);
  const [link, setLink] = useState(expense?.plannedCostId ?? (expense && costTargetId(expense)) ?? planned?.id ?? target?.value ?? "");
  const [financialEdit, setFinancialEdit] = useState(!expense);
  const [override, setOverride] = useState(isAdmin && !!expense?.overrideReason);
  const [reason, setReason] = useState(expense?.overrideReason ?? "");
  const [method, setMethod] = useState(expense?.splitType ?? "equal");
  const [selection, setSelection] = useState<string[] | null>(expense?.splits.map((share) => share.memberId) ?? null);
  const [entered, setEntered] = useState<Record<string, string>>(
    Object.fromEntries(expense?.splits.map(({ memberId: id, shareMinor }) => [id, budgetToDecimal(shareMinor, currency)]) ?? []),
  );
  const [review, setReview] = useState<{ payload: object; shares: ExpensePreview }>();
  const { run, save, pending, error, setError } = useLedgerWrite(onDone, transport);
  const occurredAt = participationInstant(date, timezone, originalDate);
  const eligible = members.filter((member) => !expenseEligibility(member, occurredAt ?? "")).map(({ id }) => id);
  const linkedPlan = ledger.plans.find(({ id }) => id === link);
  const expected = linkedPlan?.nature === "fixed" ? linkedPlan.expectedShares?.map(({ memberId: id }) => id).filter((id) => eligible.includes(id)) : null;
  const selected = selection ?? (expected?.length ? expected : eligible);
  const amountMinor = budgetToMinor(amount, currency);
  const options = linkOptions(context, expense);
  const association = [...options.plans, ...options.itinerary].find(({ value }) => value === link);
  const routeTarget = association?.target ?? {};
  const split: ExpenseInput["split"] = method === "equal" ? { type: "equal", participantIds: selected } :
    { type: "exact", shares: selected.map((id) => ({ memberId: id, amountMinor: budgetToMinor(entered[id] ?? "", currency) ?? -1 })) };
  const liveShares = amountMinor == null ? null : splitExpense(amountMinor, split);
  const basePath = `/trips/${trip}/expenses`;
  const changeVersion = expense ? { expectedVersion: expense.version } : {};

  function changeDate(value: string, precise = originalDate) {
    setDate(value);
    setOriginalDate(precise);
    setSelection(null);
    setError("");
  }

  function showReview(next: { payload: object; shares: ExpensePreview }) {
    setReview(next);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!title.trim()) return setError("Enter a title for this expense.");
    const metadata = { title: title.trim(), category, nature, expectedCurrency: currency, ...routeTarget };
    if (!financialEdit && expense) {
      setError("");
      return showReview({ payload: { ...metadata, ...changeVersion },
        shares: { currency, amountMinor: expense.amountMinor, splits: expense.splits, eligibilityFingerprint: "" } });
    }
    if (!amountMinor || amountMinor < 0) return setError(`Enter an amount above zero using ${currencyFractionDigits(currency)} decimal places or fewer.`);
    if (!occurredAt) return setError("Choose a valid date and time in the trip time zone.");
    if (!selected.length) return setError("Choose at least one participant.");
    const participantError = validateExpenseParticipants(members, selected, occurredAt, override, isAdmin);
    if (participantError) return setError(participantError);
    if (!liveShares) return setError("Enter each selected share and make sure they add up to the expense amount.");
    if (override && !reason.trim()) return setError("Enter a reason for overriding participation dates.");
    const input = expensePreviewInput.safeParse({ ...metadata, amountMinor, payerMemberId: payer, occurredAt, split,
      ...(override ? { adminOverride: true, overrideReason: reason.trim() } : {}) });
    if (!input.success) return setError(input.error.issues[0]?.message ?? "Check the expense details.");
    await run(async () => {
      const shares = expensePreview.parse(await (transport ?? ledgerRequest)(`${basePath}/preview`, "POST", input.data));
      showReview({ payload: { ...input.data, ...changeVersion, eligibilityFingerprint: shares.eligibilityFingerprint }, shares });
    });
  }

  return <LedgerDialog title={review ? "Review split" : expense ? "Edit expense" : "Add an expense"}
    description={review ? "Check the recorded amount and each share." : `Amounts in ${currency} · Times in ${timezone}`}
    close={close} pending={pending} restoreFocus={restoreFocus}>
    {review ? <>
      <div className="sheet-scroll" ref={(node) => { if (node && !reviewHeading.current) node.focus(); reviewHeading.current = node; }} tabIndex={-1}>
        <div className="review-total"><span>{title}</span><strong>{formatLedgerMoney(review.shares.amountMinor, currency)}</strong></div>
        {context.fx && <><p className="review-meta">≈ {fxMoney(review.shares.amountMinor, context.fx)}</p>
          <RateNote base={currency} fx={context.fx} /></>}
        <p className="review-meta">{categoryLabels[category]} · Paid by {members.find(({ id }) => id === payer)?.display_name}</p>
        {association && <p className="account-description">Linked to {association.label}</p>}
        <ul className="review-shares" aria-label="Participant shares">{review.shares.splits.map(({ memberId: id, shareMinor }) =>
          <li key={id}><span>{members.find((member) => member.id === id)?.display_name}</span><strong>{formatLedgerMoney(shareMinor, currency)}</strong></li>)}</ul>
        {!financialEdit && <p className="account-description">The original allocations will be kept.</p>}
        {error && <p className="ledger-error" role="alert">{error}</p>}
      </div>
      <footer className="sheet-footer">
        <Button variant="secondary" disabled={pending} onClick={() => { setReview(undefined); setError(""); }}><ArrowLeft size={16} /> Edit details</Button>
        <Button disabled={pending} onClick={() => void save(expense ? `${basePath}/${expense.id}` : basePath, expense ? "PATCH" : "POST",
          review.payload, expense ? "Expense updated." : "Expense recorded.")}>{pending ? "Saving…" : "Save expense"}</Button>
      </footer>
    </> : <form className="sheet-form" onSubmit={submit} onChange={() => setError("")}>
      <div className="sheet-scroll ledger-fields">
        {financialEdit && <label className="ledger-amount">Amount <span>{currency}</span>
          <input inputMode="decimal" value={amount} onChange={(event) => setAmount(event.target.value)} placeholder={currencyFractionDigits(currency) ? "0.00" : "0"} required />
        </label>}
        <label>What was it for?<input value={title} onChange={(event) => setTitle(event.target.value)} maxLength={100} placeholder="e.g. Dinner near the station" required /></label>
        <ExpenseCategories value={category} change={setCategory} />
        <div className="ledger-field-pair">
          <label>Cost type<select value={nature} onChange={(event) => setNature(event.target.value === "fixed" ? "fixed" : "variable")}>
            <option value="variable">Variable</option><option value="fixed">Fixed</option></select></label>
          <label>Link<select value={link} onChange={(event) => {
            const option = [...options.plans, ...options.itinerary].find(({ value }) => value === event.target.value);
            const nextPlan = ledger.plans.find(({ id }) => id === event.target.value);
            setLink(event.target.value);
            if (option) setCategory(option.category);
            if (nextPlan && !expense) {
              setNature(nextPlan.nature);
              setSelection(null);
            }
          }}><option value="">General expense</option>
            {!!options.plans.length && <optgroup label="Planned costs">{options.plans.map(({ value, label }) => <option key={value} value={value}>{label}</option>)}</optgroup>}
            {!!options.itinerary.length && <optgroup label="Itinerary items">{options.itinerary.map(({ value, label }) => <option key={value} value={value}>{label}</option>)}</optgroup>}
          </select></label>
        </div>
        {expense && <label className="ledger-checkbox"><input type="checkbox" checked={financialEdit}
          onChange={(event) => setFinancialEdit(event.target.checked)} /> Change amount, payer, date or allocations</label>}
        {financialEdit && <>
          <div className="ledger-field-pair">
            <label>Paid by<select value={payer} onChange={(event) => setPayer(event.target.value)}>
              {members.map(({ id, display_name }) => <option key={id} value={id}>{display_name}</option>)}</select></label>
            <label>Expense date and time<input type="datetime-local" value={date} onChange={(event) => changeDate(event.target.value)} required /></label>
          </div>
          <Button type="button" variant="secondary" className="ledger-today" onClick={() => {
            const instant = new Date().toISOString();
            changeDate(localDateInput(instant, timezone), instant);
          }}>Use current time</Button>
          <fieldset><legend>Split method</legend><div className="split-toggle">
            {(["equal", "exact"] as const).map((kind) => <Button key={kind} type="button" variant={method === kind ? "primary" : "secondary"}
              aria-pressed={method === kind} onClick={() => { setMethod(kind); setError(""); }}>{kind === "equal" ? "Equal split" : "Exact amounts"}</Button>)}
          </div></fieldset>
          {isAdmin && <><label className="ledger-checkbox"><input type="checkbox" checked={override} onChange={(event) => {
            setOverride(event.target.checked);
            if (!event.target.checked) setSelection(selected.filter((id) => eligible.includes(id)));
          }} /> Override participation dates</label>
            {override && <label>Override reason<input value={reason} onChange={(event) => setReason(event.target.value)} maxLength={500} required /></label>}</>}
          <fieldset><legend>Split among</legend><ul className="ledger-participants">{members.map((member) => {
            const excluded = expenseEligibility(member, occurredAt ?? "");
            const checked = selected.includes(member.id);
            const share = liveShares?.find(({ memberId: id }) => id === member.id);
            return <li key={member.id}>
              <label className="ledger-checkbox"><input type="checkbox" checked={checked} disabled={!!excluded && !override && !checked}
                onChange={(event) => setSelection(event.target.checked ? [...selected, member.id] : selected.filter((id) => id !== member.id))} />
                <span>{member.display_name}{excluded && <small>{excluded}</small>}</span></label>
              {method === "exact" && checked ? <input inputMode="decimal" placeholder="0" aria-label={`${member.display_name}'s share in ${currency}`}
                value={entered[member.id] ?? ""} onChange={(event) => setEntered({ ...entered, [member.id]: event.target.value })} />
                : share && <strong>{formatLedgerMoney(share.shareMinor, currency)}</strong>}
            </li>;
          })}</ul></fieldset>
        </>}
        {error && <p className="ledger-error" role="alert">{error}</p>}
      </div>
      <footer className="sheet-footer"><Button type="button" variant="secondary" onClick={close} disabled={pending}>Cancel</Button>
        <Button type="submit" disabled={pending}>{pending ? "Checking…" : "Preview split"} <ArrowRight size={16} /></Button></footer>
    </form>}
  </LedgerDialog>;
}

export function QuickLedgerExpense({ context, floating = false }: { context: LedgerContext; floating?: boolean }) {
  const trigger = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [notice, setNotice] = useState("");
  if (!context.ledger.canEdit) return null;
  return <>
    <Button ref={trigger} className={floating ? "ledger-quick-trigger" : undefined} onClick={() => { setOpen(true); setNotice(""); }}>
      <Plus size={19} aria-hidden="true" /> Add expense
    </Button>
    {notice && <p className="ledger-toast" role="status">{notice}</p>}
    {open && <ExpenseEntry context={context} close={() => setOpen(false)} restoreFocus={() => trigger.current?.focus()}
      onDone={(text) => { setNotice(text); setOpen(false); }} />}
  </>;
}
