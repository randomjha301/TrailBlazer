import {
  expensePreview, expensePreviewInput, expenseRow, financials, ledgerChange, ledgerWrites,
  type ExpenseFilters, type LedgerOperation,
} from "@/contracts/expenses";
import { expenseEligibility } from "@/domain/expense-splitting";
import type { Database } from "./supabase";
import { roster, ServiceError, unwrap } from "./trip-service";

export async function getFinancials(db: Database, trip: string, allowPendingMigration = false) {
  const result = await db.rpc("trip_financials", { p_trip: trip });
  if (allowPendingMigration && result.error?.code === "PGRST202") return null;
  const value = unwrap(result);
  if (!value) throw new ServiceError(404);
  return financials.parse(value);
}

export async function listExpenses(db: Database, trip: string, filters: ExpenseFilters) {
  const records = expenseRow.array().parse(unwrap(await db.rpc("trip_expenses", { p_trip: trip, p_filters: filters })));
  const items = records.slice(0, 25);
  return { items, nextCursor: records.length > items.length ? items.at(-1)?.id ?? null : null };
}

export async function getExpenseEligibility(db: Database, trip: string, occurredAt: string) {
  const members = await roster(db, trip);
  if (!members.length) throw new ServiceError(404);
  return members.map(({ id, display_name, joined_at, left_at }) => {
    const reason = expenseEligibility({ id, joined_at, left_at }, occurredAt);
    return { memberId: id, name: display_name, eligible: reason === null, reason };
  });
}

function unwrapLedger<T>(result: { data: T; error: { code: string; message: string } | null }) {
  if (result.error && /^PT(409|422)$/.test(result.error.code) && result.error.message !== result.error.code) {
    throw new ServiceError(Number(result.error.code.slice(2)), result.error.message);
  }
  return unwrap(result);
}

export async function previewExpense(db: Database, trip: string, input: unknown) {
  return expensePreview.parse(unwrapLedger(await db.rpc("preview_trip_expense", {
    p_trip: trip, p_input: expensePreviewInput.parse(input),
  })));
}

export async function writeLedger(db: Database, trip: string, operation: LedgerOperation, id: string | null, input: unknown) {
  const { idempotencyKey, ...values } = ledgerWrites[operation].parse(input);
  return ledgerChange.parse(unwrapLedger(await db.rpc("write_trip_ledger", {
    p_trip: trip, p_operation: operation, p_id: id, p_input: values, p_key: idempotencyKey,
  })));
}
