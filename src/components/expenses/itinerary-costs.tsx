"use client";

import { useRef, useState, type MouseEvent } from "react";
import { Button } from "@/components/ui/button";
import type { Plan } from "@/contracts/expenses";
import { costTargetId, formatLedgerMoney } from "@/domain/ledger-money";
import { ExpenseEntry } from "./expense-entry";
import { PlannedEntry } from "./planned-entry";
import type { LedgerContext, TargetOption } from "./ledger-context";

export function ItineraryCosts({ context, target, compact = false }: {
  context: LedgerContext; target: TargetOption; compact?: boolean;
}) {
  const { ledger } = context;
  const item = ledger.items.find(({ id }) => id === target.value);
  const plans = ledger.plans.filter((plan) => costTargetId(plan) === target.value);
  const available = plans.filter(({ status, currency }) => status !== "cancelled" && currency === ledger.currency);
  const selected = available.length === 1 ? available[0] : undefined;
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
      {available.length > 1 && <details><summary>Choose a planned cost</summary><ul>{available.map((plan) =>
        <li key={plan.id}><span>{plan.title}</span>{ledger.canEdit && <Button variant="ghost" onClick={(event) => open(event, "expense", plan)}>Record payment</Button>}</li>)}</ul></details>}
      {ledger.canEdit && <div className="ledger-actions">
        <Button variant="ghost" onClick={(event) => open(event, "plan")}>Add estimate</Button>
        <Button variant="secondary" onClick={(event) => open(event, "expense", selected)}>Record expense</Button>
      </div>}
      {notice && <p role="status" className="account-description">{notice}</p>}
      {editor?.kind === "expense" && <ExpenseEntry context={context} target={target} planned={editor.planned} {...{ close, restoreFocus, onDone }} />}
      {editor?.kind === "plan" && <PlannedEntry context={context} target={target} {...{ close, restoreFocus, onDone }} />}
    </>}
  </div>;
}
