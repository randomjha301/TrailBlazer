"use client";

import { useRef, useState, type MouseEvent } from "react";
import { Button } from "@/components/ui/button";
import type { CostTarget, Plan } from "@/contracts/expenses";
import { costTargetId, formatLedgerMoney } from "@/domain/ledger-money";
import { ExpenseEntry } from "./expense-entry";
import { PlannedEntry } from "./planned-entry";
import type { LedgerContext, TargetOption } from "./ledger-context";

function costLabel(target: CostTarget) {
  if (target.segmentId) return "travel";
  if (target.activityId) return "activity";
  return "stay";
}

export function ItineraryCosts({ context, target, compact = false }: {
  context: LedgerContext; target: TargetOption; compact?: boolean;
}) {
  const { ledger } = context;
  const item = ledger.items.find(({ id }) => id === target.value);
  const plans = ledger.plans.filter((plan) => costTargetId(plan) === target.value);
  const available = plans.filter(({ status, currency }) => status !== "cancelled" && currency === ledger.currency);
  const selected = available.length === 1 ? available[0] : undefined;
  const label = costLabel(target.target);
  const hasRecordedPayments = item !== undefined && BigInt(item.actualMinor) > BigInt(0);
  const [editor, setEditor] = useState<{ kind: "plan" | "expense"; planned?: Plan }>();
  const [notice, setNotice] = useState("");
  const trigger = useRef<HTMLButtonElement>(null);

  function open(event: MouseEvent<HTMLButtonElement>, kind: "plan" | "expense", planned?: Plan) {
    trigger.current = event.currentTarget;
    setEditor({ kind, planned });
    setNotice("");
  }
  const close = () => setEditor(undefined);
  const restoreFocus = () => trigger.current?.focus();
  const onDone = (message: string) => { setNotice(message); close(); };

  if (compact && !item) return null;
  return <div className={compact ? "ledger-itinerary ledger-itinerary-compact" : "ledger-itinerary"}>
    {item && <p className="ledger-item-money">
      <span>Estimate <strong>{formatLedgerMoney(item.estimateMinor, ledger.currency)}</strong></span>
      <span>Recorded <strong>{formatLedgerMoney(item.actualMinor, ledger.currency)}</strong></span>
    </p>}
    {!compact && <>
      {ledger.canEdit && <div className="ledger-actions">
        {selected && <Button variant="ghost" onClick={(event) => open(event, "plan", selected)}>Update {label} estimate</Button>}
        <Button variant="ghost" onClick={(event) => open(event, "plan")}>Add {available.length ? "another " : ""}{label} estimate</Button>
        <Button variant="secondary" onClick={(event) => open(event, "expense", selected)}>
          Record {hasRecordedPayments ? "another " : ""}{label} expense
        </Button>
      </div>}
      {available.length > 1 && ledger.canEdit && <details><summary>Update {label} estimates or record a linked expense</summary>
        <ul>{available.map((plan) => <li key={plan.id}><span>{plan.title}</span>
          <Button variant="ghost" onClick={(event) => open(event, "plan", plan)}>Update {label} estimate<span className="sr-only"> for {plan.title}</span></Button>
          <Button variant="ghost" onClick={(event) => open(event, "expense", plan)}>
            Record {BigInt(plan.actualMinor) > BigInt(0) ? "another " : ""}{label} expense<span className="sr-only"> for {plan.title}</span>
          </Button>
        </li>)}</ul>
      </details>}
      {notice && <p role="status" className="account-description">{notice}</p>}
      {editor?.kind === "expense" && <ExpenseEntry context={context} target={target} planned={editor.planned} {...{ close, restoreFocus, onDone }} />}
      {editor?.kind === "plan" && <PlannedEntry context={context} target={target} plan={editor.planned} {...{ close, restoreFocus, onDone }} />}
    </>}
  </div>;
}
