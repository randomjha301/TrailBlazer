import { z } from "zod";

export const currencies = ["INR","USD","EUR","GBP","AED","SGD","THB","JPY","AUD","CAD","CHF","CNY","MYR","IDR","KRW"] as const;
export const currency = z.enum(currencies);
export const uuid = z.uuid();
export const token = z.string().regex(/^[a-f0-9]{64}$/);
export const username = z.string().trim().toLowerCase().regex(/^[a-z0-9_]{3,24}$/, "Use 3–24 letters, numbers or underscores.");
const date = z.iso.date().refine((value) => !value.startsWith("0000"));
const timestamp = z.iso.datetime({ offset: true });
const title = z.string().trim().min(1).max(100);
const version = z.int().positive();
const budget = z.int().nonnegative().nullable().optional();
const timezone = z.string().max(100).refine((name) => {
  if (!/^[A-Za-z0-9_+\-/]+$/.test(name)) return false;
  try { new Intl.DateTimeFormat("en", { timeZone: name }); return true; } catch { return false; }
}, "Choose a valid time zone.");

export const profileInput = z.strictObject({
  displayName: z.string().trim().min(1).max(80),
  username,
  preferredCurrency: currency,
});
const tripDetails = z.strictObject({
  name: title, startDate: date, endDate: date, timezone, baseCurrency: currency, budgetMinor: budget,
});
const validDates = (value: z.infer<typeof tripDetails>) => value.startDate <= value.endDate;
const dateError = { path: ["endDate"], message: "The last day must be on or after the first day." };
export const createTripInput = tripDetails.extend({
  origin: title, destination: title, idempotencyKey: uuid,
}).refine(validDates, dateError);
export const settingsInput = tripDetails.extend({ expectedVersion: version }).refine(validDates, dateError);
export const inviteInput = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("link"), expiresAt: timestamp.optional(), idempotencyKey: uuid }),
  z.strictObject({ kind: z.literal("targeted"), targetUserId: uuid, expiresAt: timestamp.optional(), idempotencyKey: uuid }),
]);
export const participationInput = z.strictObject({
  joinedAt: timestamp, leftAt: timestamp.nullable(), expectedVersion: version,
}).refine((value) => !value.leftAt || Date.parse(value.joinedAt) < Date.parse(value.leftAt),
  { path: ["leftAt"], message: "The leave time must be after the join time." });

export const profileRow = z.object({
  id: uuid, username, display_name: z.string(), preferred_currency: currency,
});
const role = z.enum(["admin","member"]);
export const tripScope = z.enum(["all","upcoming","past"]);
export const tripRow = z.object({
  id: uuid, name: z.string(), start_date: date, end_date: date, timezone: z.string(),
  base_currency: currency, budget_minor: z.int().nullable(), version, route_version: version,
  status: z.enum(["planning","ongoing","settlement_pending","completed"]),
});
export const memberRow = z.object({
  id: uuid, user_id: uuid, role, accepted_at: timestamp, joined_at: timestamp,
  left_at: timestamp.nullable(), version, username: z.string(), display_name: z.string(),
});
export const inviteRow = z.object({
  id: uuid, kind: z.enum(["link","targeted"]), expires_at: timestamp,
  revoked_at: timestamp.nullable(), accepted_at: timestamp.nullable(), declined_at: timestamp.nullable(),
});
export const incomingRow = z.object({ id: uuid, trip_name: z.string(), inviter_username: z.string(), expires_at: timestamp });

export function currencyFractionDigits(code: z.infer<typeof currency>) {
  return new Intl.NumberFormat("en", { style: "currency", currency: code }).resolvedOptions().maximumFractionDigits ?? 2;
}

export function budgetToMinor(input: string, code: z.infer<typeof currency>) {
  if (!input.trim()) return null;
  const digits = currencyFractionDigits(code);
  const parts = /^(\d+)(?:\.(\d+))?$/.exec(input.trim());
  if (!parts || (parts[2]?.length ?? 0) > digits) return undefined;
  const minor = Number(parts[1] + (parts[2] ?? "").padEnd(digits, "0"));
  return Number.isSafeInteger(minor) ? minor : undefined;
}

export function budgetToDecimal(minor: number, code: z.infer<typeof currency>): `${number}` {
  const digits = currencyFractionDigits(code);
  if (!digits) return `${minor}`;
  const units = String(minor).padStart(digits + 1, "0");
  return `${units.slice(0,-digits)}.${units.slice(-digits)}` as `${number}`;
}
