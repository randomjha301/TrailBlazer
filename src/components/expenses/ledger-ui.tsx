"use client";

import { Dialog } from "radix-ui";
import { X } from "lucide-react";
import { useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import type { Expense } from "@/contracts/expenses";
import { costTargetId } from "@/domain/ledger-money";
import type { LedgerContext } from "./ledger-context";

export function linkOptions(context: LedgerContext, expense?: Expense) {
  const plans = context.ledger.plans.filter((plan) => plan.id === expense?.plannedCostId ||
    (plan.status !== "cancelled" && plan.currency === context.ledger.currency)).map((plan) => ({
    value: plan.id, label: `${plan.title}${plan.targetLabel ? ` · ${plan.targetLabel}` : ""}`,
    target: { plannedCostId: plan.id }, category: plan.category,
  }));
  const historicalId = expense && costTargetId(expense);
  const historical = historicalId && !context.targets.some(({ value }) => value === historicalId) && expense
    ? [{ value: historicalId, label: expense.linkLabel ?? "Archived itinerary item",
      target: { stopId: expense.stopId, segmentId: expense.segmentId, activityId: expense.activityId }, category: expense.category }]
    : [];
  return { plans, itinerary: [...context.targets, ...historical] };
}

const apiError = z.object({ error: z.object({ message: z.string(), fieldErrors: z.record(z.string(), z.string().array()).optional() }) });
export async function ledgerRequest(path: string, method: string, values: unknown) {
  let response: Response;
  try {
    response = await fetch(`/api/v1${path}`, {
      method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(values),
    });
  } catch {
    throw new Error("The connection dropped. Your entries are still here. Try again.");
  }
  const body: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const error = apiError.safeParse(body).data?.error;
    const field = error?.fieldErrors && Object.values(error.fieldErrors).flat()[0];
    throw new Error(field || error?.message || "The request couldn't finish. Try again.");
  }
  return z.object({ data: z.unknown() }).parse(body).data;
}

export type LedgerTransport = typeof ledgerRequest;

export function useLedgerWrite(onDone: (message: string) => void, local?: LedgerTransport) {
  const router = useRouter();
  const keys = useRef(new Map<string, string>());
  const inFlight = useRef(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  async function run(action: () => Promise<void>) {
    if (inFlight.current) return false;
    inFlight.current = true;
    setPending(true);
    setError("");
    try { await action(); return true; }
    catch (failure) { setError(failure instanceof Error ? failure.message : "The request couldn't finish."); return false; }
    finally {
      inFlight.current = false;
      setPending(false);
    }
  }
  async function save(path: string, method: string, values: object, message: string) {
    return run(async () => {
      const identity = JSON.stringify([path, method, values]);
      const key = keys.current.get(identity) ?? crypto.randomUUID();
      keys.current.set(identity, key);
      await (local ?? ledgerRequest)(path, method, { ...values, idempotencyKey: key });
      onDone(message);
      if (!local) router.refresh();
    });
  }
  return { run, save, pending, error, setError };
}

export function LedgerDialog({ title, description, close, pending, restoreFocus, children }: {
  title: string; description: string; close: () => void; pending: boolean; restoreFocus: () => void; children: ReactNode;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  return <Dialog.Root open onOpenChange={(open) => { if (!open && !pending) close(); }}>
    <Dialog.Portal>
      <Dialog.Overlay className="sheet-overlay" />
      <Dialog.Content className="expense-sheet ledger-sheet" onOpenAutoFocus={(event) => { event.preventDefault(); heading.current?.focus(); }}
        onCloseAutoFocus={(event) => { event.preventDefault(); restoreFocus(); }}
        onEscapeKeyDown={(event) => { if (pending) event.preventDefault(); }}
        onPointerDownOutside={(event) => { if (pending) event.preventDefault(); }}>
        <header className="sheet-header"><div>
          <Dialog.Title ref={heading} tabIndex={-1}>{title}</Dialog.Title>
          <Dialog.Description>{description}</Dialog.Description>
        </div><Dialog.Close asChild><Button variant="ghost" className="icon-button" disabled={pending} aria-label="Close expense form"><X size={22} /></Button></Dialog.Close></header>
        {children}
      </Dialog.Content>
    </Dialog.Portal>
  </Dialog.Root>;
}
