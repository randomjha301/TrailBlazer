"use client";

import { z } from "zod";
import { budgetToDecimal, budgetToMinor, currencies, currency, type profileRow, type tripRow, uuid } from "@/contracts/trips";
import { InputError, MutationForm } from "./mutation-form";

type Profile = z.infer<typeof profileRow>;
type Trip = z.infer<typeof tripRow>;
type Currency = z.infer<typeof currency>;
export function CurrencySelect({ name, value, disabled }: { name: string; value: Currency; disabled?: boolean }) {
  return <select name={name} defaultValue={value} disabled={disabled}>
    {currencies.map((item) => <option key={item}>{item}</option>)}
  </select>;
}

export function ProfileForm({ profile, initialName, destination }: { profile?: Profile; initialName?: string; destination?: string }) {
  return <MutationForm path="/profile" method="PATCH" label={profile ? "Save profile" : "Create profile"} destination={destination}>
    <label>Display name<input name="displayName" defaultValue={profile?.display_name ?? initialName}
      required maxLength={80} autoComplete="name" /></label>
    <label>Username<input name="username" defaultValue={profile?.username}
      required minLength={3} maxLength={24} pattern="[a-zA-Z0-9_]+" autoCapitalize="none" autoComplete="username" /></label>
    <label>Preferred currency<CurrencySelect name="preferredCurrency" value={profile?.preferred_currency ?? "INR"} /></label>
  </MutationForm>;
}

function tripPayload(data: FormData, defaultCurrency: Currency) {
  const details = Object.fromEntries(data);
  const baseCurrency = currency.parse(details.baseCurrency ?? defaultCurrency);
  const budgetMinor = budgetToMinor(String(details.budget ?? ""), baseCurrency);
  if (budgetMinor === undefined) throw new InputError("Enter a nonnegative budget using the currency’s decimal precision.");
  const { budget: _budget, ...fields } = details;
  void _budget;
  return { ...fields, baseCurrency, budgetMinor };
}

export function TripForm({ trip, defaultCurrency, hasLedger = false }: { trip?: Trip; defaultCurrency: Currency; hasLedger?: boolean }) {
  const timezoneLocked = !!trip && trip.status !== "planning";
  const currencyLocked = timezoneLocked || hasLedger;
  const budget = trip?.budget_minor == null ? "" : budgetToDecimal(trip.budget_minor, defaultCurrency);
  return <MutationForm path={trip ? `/trips/${trip.id}` : "/trips"} method={trip ? "PATCH" : "POST"}
    label={trip ? "Save settings" : "Create trip"}
    payload={(data, key) => ({ ...tripPayload(data, defaultCurrency),
      ...(trip ? { expectedVersion: trip.version } : { idempotencyKey: key }) })}
    onSaved={trip ? undefined : (result) => {
      const { id } = z.object({ id: uuid }).parse(result);
      return `/trips/${id}/overview`;
    }}>
    <label>Trip name<input name="name" defaultValue={trip?.name} required maxLength={100} /></label>
    {!trip && <div className="account-fields">
      <label>Origin<input name="origin" required maxLength={100} /></label>
      <label>Destination<input name="destination" required maxLength={100} /></label>
    </div>}
    <div className="account-fields">
      <label>First day<input name="startDate" type="date" defaultValue={trip?.start_date} required /></label>
      <label>Last day<input name="endDate" type="date" defaultValue={trip?.end_date} required /></label>
    </div>
    <label>Trip time zone<input name="timezone" defaultValue={trip?.timezone ?? "Asia/Kolkata"} readOnly={timezoneLocked} required />
      <small>Use a time zone such as Asia/Kolkata or Europe/London.</small>
    </label>
    <div className="account-fields">
      <label>Trip currency<CurrencySelect name="baseCurrency" value={defaultCurrency} disabled={currencyLocked} />
        {hasLedger && <small>Locked after the first recorded expense.</small>}</label>
      <label>Budget <small>Optional, in the trip currency</small><input name="budget" inputMode="decimal" defaultValue={budget} /></label>
    </div>
  </MutationForm>;
}
