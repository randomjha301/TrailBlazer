import type { Metadata } from "next";
import Link from "next/link";
import { Workspace } from "@/components/account/workspace";
import { RateNote, fxMoney } from "@/components/reporting/rate-note";
import { formatLedgerMoney } from "@/domain/ledger-money";
import { requireAccount } from "@/server/session";
import { getAccountBalances, getRate } from "@/server/reporting-service";

export const metadata: Metadata = { title: "My balances" };

export default async function BalancesPage() {
  const { db, profile } = await requireAccount("/balances");
  const items = await getAccountBalances(db);
  const currencies = [...new Set(items.map(({ currency }) => currency))].sort();
  const preferred = profile?.preferred_currency;
  const quotes = await Promise.all(currencies.map(async (code) => [code, preferred ? await getRate(code, preferred) : null] as const));
  const rates = new Map(quotes);
  return <Workspace title="My balances" description="Outstanding amounts by trip currency">
    {!items.length && <p className="panel ledger-empty">You have no outstanding trip balances.</p>}
    {currencies.map((code) => {
      const group = items.filter(({ currency }) => currency === code);
      const fx = rates.get(code) ?? null;
      return <section key={code} className="panel trip-panel">
        <header className="trip-panel-heading"><h2>{code}</h2></header>
        <div className="trip-panel-body reporting-stack">
          {(["You're owed", "You owe"] as const).map((heading, index) => {
            const rows = group.filter(({ netMinor }) => index === 0 ? BigInt(netMinor) > 0 : BigInt(netMinor) < 0);
            if (!rows.length) return null;
            const total = rows.reduce((sum, row) => sum + BigInt(row.netMinor), BigInt(0));
            return <section key={heading} className="reporting-stack">
              <h3>{heading} · {formatLedgerMoney((index === 0 ? total : -total).toString(), code)}</h3>
              <ul className="reporting-transfers">{rows.map((row) => {
                const amount = (index === 0 ? BigInt(row.netMinor) : -BigInt(row.netMinor)).toString();
                return <li key={row.tripId}><Link href={`/trips/${row.tripId}/settlement`}>{row.name}</Link>
                  <strong>{formatLedgerMoney(amount, code)}{fx && <small>≈ {fxMoney(amount, fx)}</small>}</strong></li>;
              })}</ul>
            </section>;
          })}
          <RateNote base={code} fx={fx} preferred={preferred} />
        </div>
      </section>;
    })}
  </Workspace>;
}
