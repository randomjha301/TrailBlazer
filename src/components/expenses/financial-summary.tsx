import { Calculator, ReceiptText, Wallet } from "lucide-react";
import type { Financials } from "@/contracts/expenses";
import { formatLedgerMoney } from "@/domain/ledger-money";
import type { FxQuote } from "@/contracts/reporting";
import { fxMoney, RateNote } from "@/components/reporting/rate-note";

export function FinancialSummary({ ledger, overview = false, fx, preferred }: {
  ledger: Financials; overview?: boolean; fx?: FxQuote | null; preferred?: string;
}) {
  const { summary, currency } = ledger;
  const money = (value: number | string) => formatLedgerMoney(value, currency);
  const personal = ledger.balances.find(({ memberId }) => memberId === ledger.memberId);
  const actual = BigInt(summary.actualMinor);
  const budget = summary.budgetMinor;
  const percentage = budget ? actual * BigInt(100) / BigInt(budget) : null;
  const net = BigInt(personal?.netMinor ?? 0);
  return <section className="ledger-summary" aria-label="Trip financial summary">
    <div className="ledger-metrics">
      <div className="ledger-metric"><span className="ledger-metric-icon" data-tone="violet"><ReceiptText size={20} aria-hidden="true" /></span>
        <div><p>Recorded spend</p><strong>{money(summary.actualMinor)}</strong>
          {fx && <small>≈ {fxMoney(summary.actualMinor, fx)}</small>}</div></div>
      <div className="ledger-metric"><span className="ledger-metric-icon" data-tone="warm"><Calculator size={20} aria-hidden="true" /></span>
        <div><p>Estimated spend</p><strong>{money(summary.estimateMinor)}</strong>
          {fx && <small>≈ {fxMoney(summary.estimateMinor, fx)}</small>}</div></div>
      {overview && personal && <div className="ledger-metric"><span className="ledger-metric-icon" data-tone="mint"><Wallet size={20} aria-hidden="true" /></span>
        <div><p>{net > BigInt(0) ? "You're owed" : net < BigInt(0) ? "You owe" : "Your net balance"}</p>
          <strong data-net={net > BigInt(0) ? "positive" : net < BigInt(0) ? "negative" : "even"}>{money((net < BigInt(0) ? -net : net).toString())}</strong></div></div>}
    </div>
    {overview && <RateNote base={currency} preferred={preferred} fx={fx ?? null} />}
    {summary.otherCurrencyPlans > 0 && <p className="account-description">Estimates in a previous trip currency are listed separately in Planned.</p>}
    {overview && <section className="panel trip-panel">
      <header className="trip-panel-heading"><h2>Budget and your share</h2></header>
      <div className="trip-panel-body ledger-budget">
        <div>
          <p className="account-description">{budget === null ? "No budget set" : `${money(summary.actualMinor)} spent of ${money(budget)}`}</p>
          {budget !== null && <>
            <progress aria-label="Trip budget used" value={percentage === null ? Number(actual > BigInt(0)) * 100 : Number(percentage > BigInt(100) ? BigInt(100) : percentage)} max={100} />
            <p>{percentage === null ? "Zero budget" : `${new Intl.NumberFormat("en-IN").format(percentage)}% used`} · {summary.remainingMinor && BigInt(summary.remainingMinor) < BigInt(0)
              ? `${money((-BigInt(summary.remainingMinor)).toString())} over budget`
              : `${money(summary.remainingMinor ?? "0")} remaining`}</p>
          </>}
        </div>
        {personal && <dl><div><dt>You paid</dt><dd>{money(personal.paidMinor)}</dd></div>
          <div><dt>Your allocated share</dt><dd>{money(personal.shareMinor)}</dd></div></dl>}
      </div>
    </section>}
  </section>;
}

export function RunningBalances({ ledger }: { ledger: Financials }) {
  const money = (value: string) => formatLedgerMoney(value, ledger.currency);
  return <section className="panel trip-panel">
    <header className="trip-panel-heading"><h2>Running balances</h2></header>
    <div className="trip-panel-body">
      <div className="ledger-table-wrap"><table className="ledger-table ledger-balances">
        <thead><tr><th scope="col">Traveler</th><th scope="col">Paid</th><th scope="col">Allocated</th><th scope="col">Net balance</th></tr></thead>
        <tbody>{ledger.balances.map((member) => {
          const balance = BigInt(member.netMinor);
          return <tr key={member.memberId}><th scope="row">{member.name}{member.memberId === ledger.memberId && <small> · You</small>}</th>
            <td>{money(member.paidMinor)}</td><td>{money(member.shareMinor)}</td>
            <td data-net={balance > BigInt(0) ? "positive" : balance < BigInt(0) ? "negative" : "even"}>
              {balance > BigInt(0) ? "Owed " : balance < BigInt(0) ? "Owes " : ""}{money((balance < BigInt(0) ? -balance : balance).toString())}</td>
          </tr>;
        })}</tbody>
      </table></div>
    </div>
  </section>;
}
