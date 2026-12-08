"use client";

import { useRef, useState, type FormEvent } from "react";
import { Dialog } from "radix-ui";
import { ArrowLeft, ArrowRight, BedDouble, BusFront, CircleEllipsis, Plus, ShoppingBag, Ticket, Utensils, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { referenceTrip } from "@/components/trips/reference-data";
import { formatReferenceAmount } from "@/components/trips/reference-format";
import { readReferenceMinor, referenceEqualShares, referenceExactShares } from "./reference-expense";

const categories = [
  { label: "Food", icon: Utensils },
  { label: "Transport", icon: BusFront },
  { label: "Stay", icon: BedDouble },
  { label: "Activities", icon: Ticket },
  { label: "Shopping", icon: ShoppingBag },
  { label: "Other", icon: CircleEllipsis },
];

export function QuickExpenseSheet() {
  const members = referenceTrip.members;
  const heading = useRef<HTMLHeadingElement>(null);
  const [amount, setAmount] = useState("");
  const [title, setTitle] = useState("");
  const [category, setCategory] = useState(categories[0].label);
  const [payer, setPayer] = useState<string>(members[0].id);
  const [date, setDate] = useState<string>(referenceTrip.dateTime);
  const [participantIds, setParticipantIds] = useState<string[]>(members.map(({ id }) => id));
  const [method, setMethod] = useState<"equal" | "exact">("equal");
  const [enteredShares, setEnteredShares] = useState<Record<string, string>>({});
  const [error, setError] = useState("");
  const [reviewing, setReviewing] = useState(false);
  const total = readReferenceMinor(amount);
  const shares = total === null ? null : method === "equal"
    ? referenceEqualShares(total, participantIds)
    : referenceExactShares(total, participantIds, enteredShares);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (total === null || total <= 0) return setError("Enter an amount above ₹0 with up to two decimal places.");
    if (!title.trim()) return setError("Enter an expense description.");
    if (!date) return setError("Choose when the expense happened.");
    if (participantIds.length === 0) return setError("Choose at least one participant.");
    if (!shares) return setError("Enter each share and make sure the shares add up to the expense amount.");
    setError("");
    setReviewing(true);
    heading.current?.focus();
  }

  function toggleParticipant(id: string) {
    setParticipantIds((current) => current.includes(id) ? current.filter((item) => item !== id) : [...current, id]);
  }

  return (
    <Dialog.Root>
      <Dialog.Trigger asChild><Button className="quick-trigger"><Plus size={20} aria-hidden="true" /> Add expense</Button></Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="sheet-overlay" />
        <Dialog.Content className="expense-sheet" onOpenAutoFocus={(event) => {
          event.preventDefault();
          heading.current?.focus();
        }}>
          <header className="sheet-header">
            <div>
              <Dialog.Title ref={heading} tabIndex={-1}>{reviewing ? "Review split" : "Add an expense"}</Dialog.Title>
              <Dialog.Description>Sample trip · Preview only</Dialog.Description>
            </div>
            <Dialog.Close asChild><Button variant="ghost" className="icon-button" aria-label="Close expense"><X size={22} aria-hidden="true" /></Button></Dialog.Close>
          </header>
          {reviewing ? (
            <>
              <div className="sheet-scroll">
                <div className="review-total"><span>{title}</span><strong>{formatReferenceAmount(total ?? 0)}</strong></div>
                <p className="review-meta">{category} · Paid by {members.find(({ id }) => id === payer)?.name}</p>
                <ul className="review-shares" aria-label="Participant shares">
                  {shares?.map(({ id, minor }) => <li key={id}><span>{members.find((member) => member.id === id)?.name}</span><strong>{formatReferenceAmount(minor)}</strong></li>)}
                </ul>
                <p className="reference-note" role="status">This preview keeps the sample trip unchanged.</p>
              </div>
              <footer className="sheet-footer">
                <Button variant="secondary" onClick={() => { setReviewing(false); heading.current?.focus(); }}><ArrowLeft size={17} aria-hidden="true" /> Edit details</Button>
                <Dialog.Close asChild><Button>Done</Button></Dialog.Close>
              </footer>
            </>
          ) : (
            <form className="sheet-form" onSubmit={submit} onChange={() => setError("")} noValidate>
              <div className="sheet-scroll">
                <label className="field-label" htmlFor="expense-amount">Amount <span>INR</span></label>
                <div className="amount-input"><span aria-hidden="true">₹</span><input id="expense-amount" inputMode="decimal" placeholder="0.00" value={amount} onChange={(event) => setAmount(event.target.value)} /></div>
                <label className="field-label" htmlFor="expense-title">What was it for?</label>
                <input id="expense-title" className="field" placeholder="e.g. Lunch by the beach" value={title} onChange={(event) => setTitle(event.target.value)} />
                <fieldset>
                  <legend>Category</legend>
                  <div className="category-grid">
                    {categories.map(({ label, icon: Icon }) => (
                      <label key={label} className="category">
                        <input className="sr-only" type="radio" name="category" value={label} checked={label === category} onChange={() => setCategory(label)} />
                        <Icon size={18} aria-hidden="true" /> {label}
                      </label>
                    ))}
                  </div>
                </fieldset>
                <div className="expense-fields">
                  <label className="field-label">Paid by<select className="field" value={payer} onChange={(event) => setPayer(event.target.value)}>{members.map(({ id, name }) => <option key={id} value={id}>{name}{id === "asha" ? " (you)" : ""}</option>)}</select></label>
                  <label className="field-label">Date and time<input className="field" type="datetime-local" value={date} onChange={(event) => setDate(event.target.value)} /></label>
                </div>
                <fieldset>
                  <legend>Split with</legend>
                  <div className="participant-grid">
                    {members.map(({ id, name, color }) => (
                      <label className={`participant tone-${color}`} key={id}>
                        <input type="checkbox" checked={participantIds.includes(id)} onChange={() => toggleParticipant(id)} /> {name}
                      </label>
                    ))}
                  </div>
                </fieldset>
                <fieldset>
                  <legend>Split method</legend>
                  <div className="split-method">
                    <label><input type="radio" name="method" checked={method === "equal"} onChange={() => setMethod("equal")} /> Equal</label>
                    <label><input type="radio" name="method" checked={method === "exact"} onChange={() => setMethod("exact")} /> Exact amounts</label>
                  </div>
                  {method === "exact" && members.filter(({ id }) => participantIds.includes(id)).map(({ id, name }) => (
                    <label className="exact-share" key={id}>{name}’s share (INR)
                      <input className="field" inputMode="decimal" value={enteredShares[id] ?? ""} onChange={(event) => setEnteredShares({ ...enteredShares, [id]: event.target.value })} />
                    </label>
                  ))}
                  {method === "equal" && total !== null && total > 0 && shares && shares.length > 0 && (
                    <p className="share-hint">{shares.map(({ id, minor }) => `${members.find((member) => member.id === id)?.name} ${formatReferenceAmount(minor)}`).join(" · ")}</p>
                  )}
                </fieldset>
              </div>
              <footer className="sheet-footer">
                {error && <p role="alert" className="form-error">{error}</p>}
                <Button type="submit" className="review-button">Review split <ArrowRight size={18} aria-hidden="true" /></Button>
              </footer>
            </form>
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
