"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, BadgeCheck, WalletCards } from "lucide-react";
import { Button } from "@/components/ui/button";
import { LedgerDialog, useLedgerWrite, type LedgerTransport } from "@/components/expenses/ledger-ui";
import type { FxQuote, Settlement, SettlementAction, SettlementTransfer, SuggestedTransfer } from "@/contracts/reporting";
import { formatLedgerMoney } from "@/domain/ledger-money";
import { fxMoney, RateNote } from "./rate-note";

type Decision = { action: "start" | "close"; snapshot?: string } |
  { action: "mark-paid" | "confirm" | "reject"; transfer: SettlementTransfer } |
  { action: "record-paid"; suggestion: SuggestedTransfer; snapshot: string };

const titles: Record<SettlementAction, string> = {
  start: "Start trip", close: "Close trip", "mark-paid": "Mark paid", "record-paid": "Mark paid", confirm: "Confirm receipt", reject: "Reject payment",
};
const messages: Record<SettlementAction, string> = {
  start: "Trip started.", close: "Trip closed.", "mark-paid": "Payment marked. The recipient can now review it.",
  "record-paid": "Payment marked. The recipient can now review it.", confirm: "Receipt confirmed.", reject: "Payment rejected.",
};
const statuses = { pending: "Pending", marked_paid: "Awaiting confirmation", confirmed: "Confirmed", rejected: "Rejected" };

function DecisionDialog({ trip, decision, currency, names, close, done, restoreFocus, transport }: {
  trip: string; decision: Decision; currency: Settlement["currency"]; names: Map<string, string>;
  close: () => void; done: (message: string) => void; restoreFocus: () => void; transport?: LedgerTransport;
}) {
  const { action } = decision;
  const transfer = "transfer" in decision ? decision.transfer : undefined;
  const payment = decision.action === "record-paid" ? decision.suggestion : transfer;
  const [reason, setReason] = useState("");
  const { save, pending, error } = useLedgerWrite(done, transport);
  const router = useRouter();
  const base = `/trips/${trip}`;
  return <LedgerDialog title={titles[action]} description={payment
    ? `${names.get(payment.fromMemberId)} → ${names.get(payment.toMemberId)} · ${formatLedgerMoney(payment.amountMinor, currency)}`
    : "Trip lifecycle"} close={close} pending={pending} restoreFocus={restoreFocus}>
    <form className="sheet-form" onSubmit={(event) => {
      event.preventDefault();
      if (decision.action === "record-paid") {
        void save(`${base}/settlements`, "POST", { expectedFinancialSnapshot: decision.snapshot,
          toMemberId: decision.suggestion.toMemberId, amountMinor: decision.suggestion.amountMinor }, messages[action]);
        return;
      }
      const path = transfer ? `${base}/settlements/${transfer.id}/${action}` : `${base}/${action}`;
      const input = transfer ? { expectedVersion: transfer.version, ...(action === "reject" && reason.trim() ? { reason: reason.trim() } : {}) }
        : action === "close" && "snapshot" in decision ? { expectedFinancialSnapshot: decision.snapshot } : {};
      void save(path, "POST", input, messages[action]);
    }}>
      <div className="sheet-scroll ledger-fields">
        {action === "start" && <p>Start the trip when your participation begins. {!transport && <>You can check the start time in <Link href={`/trips/${trip}/members`}>Members</Link>.</>}</p>}
        {action === "close" && <p>Closing freezes expenses and estimates, then creates the transfers from the current balance snapshot. This action is permanent.</p>}
        {(action === "mark-paid" || action === "record-paid") && <p>Choose this after you’ve sent this amount outside TrailBlazer. The balance updates after the recipient confirms.</p>}
        {action === "confirm" && <p>Confirm only after the full amount arrives. This updates both travelers’ outstanding balances.</p>}
        {action === "reject" && <label>Reason (optional)<input value={reason} maxLength={500} onChange={(event) => setReason(event.target.value)} /></label>}
        {error && <div className="ledger-error" role="alert">{error}
          <Button type="button" variant="ghost" onClick={() => { close(); if (!transport) router.refresh(); }}>Review settlement</Button></div>}
      </div>
      <footer className="sheet-footer"><Button type="button" variant="secondary" disabled={pending} onClick={close}>Back</Button>
        <Button type="submit" disabled={pending}>{pending ? "Saving…" : titles[action]}</Button></footer>
    </form>
  </LedgerDialog>;
}

export function SettlementBoard({ trip, data, fx, preferred, transport }: {
  trip: string; data: Settlement; fx: FxQuote | null; preferred?: string; transport?: LedgerTransport;
}) {
  const [decision, setDecision] = useState<Decision>();
  const [notice, setNotice] = useState("");
  const triggerRef = useRef<HTMLButtonElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const names = new Map(data.balances.map(({ memberId, name }) => [memberId, name]));
  const { currency, preview, live, transfers, memberId } = data;
  const personal = data.balances.find((row) => row.memberId === memberId);
  const mine = BigInt(personal?.netMinor ?? "0");
  const confirmed = transfers.filter((row) => row.status === "confirmed");
  const tracked = transfers.filter((row) => row.status !== "rejected");
  const awaitingEarly = transfers.some((row) => row.phase === "early" && row.status === "marked_paid");
  const total = tracked.reduce((sum, row) => sum + BigInt(row.amountMinor), BigInt(0));
  const received = confirmed.reduce((sum, row) => sum + BigInt(row.amountMinor), BigInt(0));
  const baseAmount = (value: bigint) => formatLedgerMoney(value.toString(), currency);

  function open(next: Decision, trigger: HTMLButtonElement) {
    setNotice("");
    triggerRef.current = trigger;
    setDecision(next);
  }

  return <>
    {notice && <p className="ledger-toast" role="status">{notice}</p>}
    <section className="panel trip-panel">
      <header className="trip-panel-heading"><WalletCards size={18} aria-hidden="true" /><h2 ref={heading} tabIndex={-1}>Your settlement balance</h2></header>
      <div className="trip-panel-body reporting-personal">
        <div><span>{mine > 0 ? "You're owed" : mine < 0 ? "You owe" : "You're settled"}</span>
          <strong>{baseAmount(mine < 0 ? -mine : mine)}</strong>
          {fx && mine !== BigInt(0) && <small>≈ {fxMoney((mine < 0 ? -mine : mine).toString(), fx)}</small>}</div>
        <RateNote base={currency} preferred={preferred} fx={fx} />
      </div>
    </section>
    {preview ? <section className="panel trip-panel">
      <header className="trip-panel-heading"><h2>{live ? "Suggested payments" : "Closure preview"}</h2>
        {!awaitingEarly && <span className="ledger-pill">{(live?.algorithm ?? preview.algorithm) === "exact" ? "Minimum transfers" : "Greedy simplification"}</span>}</header>
      <div className="trip-panel-body reporting-stack">
        {!(live?.transfers ?? preview.transfers).length &&
          <p>{awaitingEarly ? "No new payments are suggested while existing payments await review." : "No payments are currently suggested."}</p>}
        {awaitingEarly && <p className="reporting-warning">Confirm or reject payments awaiting receipt before closing the trip.</p>}
        {!!preview.openPlannedCostCount && <p className="reporting-warning">{preview.openPlannedCostCount} open {preview.openPlannedCostCount === 1 ? "estimate remains" : "estimates remain"}. Review them before closing the ledger.</p>}
        {!!(live?.transfers ?? preview.transfers).length && <ul className="reporting-transfers">{(live?.transfers ?? preview.transfers).map((row) => <li key={`${row.fromMemberId}:${row.toMemberId}`}>
          <span>{names.get(row.fromMemberId)} <ArrowRight size={15} aria-label="pays" /> {names.get(row.toMemberId)}</span>
          <strong>{formatLedgerMoney(row.amountMinor, currency)}</strong>
          {live && memberId === row.fromMemberId && <div className="ledger-actions">
            <Button variant="secondary" onClick={(event) => open({ action: "record-paid", suggestion: row, snapshot: preview.financialSnapshot }, event.currentTarget)}>Mark paid</Button>
          </div>}
        </li>)}</ul>}
        {data.canManage && <div className="ledger-actions">
          {data.status === "planning" && <Button variant="secondary" onClick={(event) => open({ action: "start" }, event.currentTarget)}>Start trip</Button>}
          <Button disabled={awaitingEarly} onClick={(event) => open({ action: "close", snapshot: preview.financialSnapshot }, event.currentTarget)}>Review and close</Button>
        </div>}
      </div>
    </section> : null}
    {(!preview || transfers.length > 0) && <section className="panel trip-panel">
      <header className="trip-panel-heading"><BadgeCheck size={18} aria-hidden="true" /><h2>{preview ? "Recorded payments" : data.status === "completed" ? "Trip settled" : "Transfer progress"}</h2></header>
      <div className="trip-panel-body reporting-stack">
        {!!tracked.length && <><progress aria-label="Confirmed transfers" value={confirmed.length} max={tracked.length} />
          <p>{confirmed.length} of {tracked.length} confirmed · {baseAmount(received)} of {baseAmount(total)}</p></>}
        {!transfers.length && <p>No transfers were needed when the trip closed.</p>}
        <ul className="reporting-transfers">{transfers.map((transfer) => {
          const debtor = memberId === transfer.fromMemberId;
          const creditor = memberId === transfer.toMemberId;
          return <li key={transfer.id}>
            <span>{names.get(transfer.fromMemberId)} <ArrowRight size={15} aria-label="pays" /> {names.get(transfer.toMemberId)}</span>
            <strong>{formatLedgerMoney(transfer.amountMinor, currency)}{fx && <small>≈ {fxMoney(transfer.amountMinor, fx)}</small>}</strong>
            <div className="ledger-actions">
              <span className="ledger-pill" data-status={transfer.status === "confirmed" ? "completed" : undefined}>{statuses[transfer.status]}</span>
              {debtor && transfer.status === "pending" && <Button variant="secondary" onClick={(event) => open({ action: "mark-paid", transfer }, event.currentTarget)}>Mark paid</Button>}
              {creditor && transfer.status === "marked_paid" && <>
                <Button variant="secondary" onClick={(event) => open({ action: "confirm", transfer }, event.currentTarget)}>Confirm receipt</Button>
                <Button variant="ghost" onClick={(event) => open({ action: "reject", transfer }, event.currentTarget)}>Reject</Button>
              </>}
            </div>
            {transfer.rejectionReason && <small className="account-description">{transfer.phase === "early" ? "Rejection reason" : "Returned to pending"} · {transfer.rejectionReason}</small>}
          </li>;
        })}</ul>
      </div>
    </section>}
    {decision && <DecisionDialog trip={trip} decision={decision} currency={currency} names={names} transport={transport} close={() => setDecision(undefined)}
      done={(text) => { setNotice(text); setDecision(undefined); }}
      restoreFocus={() => (triggerRef.current?.isConnected ? triggerRef.current : heading.current)?.focus()} />}
  </>;
}
