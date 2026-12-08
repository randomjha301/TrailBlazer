import type { FxQuote } from "@/contracts/reporting";
import { convertMinor } from "@/domain/reporting";
import { formatLedgerMoney } from "@/domain/ledger-money";

export function RateNote({ fx, base, preferred }: { fx: FxQuote | null; base: string; preferred?: string }) {
  if (!fx) return preferred && preferred !== base ? <p className="account-description">Rate for {preferred} unavailable. Showing {base}.</p> : null;
  return <p className="account-description">
    {fx.stale ? "Stale cached rate" : "Indicative rate"} · {fx.source} · <time dateTime={fx.date}>{fx.date}</time>
    {" · "}{fx.base} 1 = {fx.quote} {fx.rate}
  </p>;
}

export function fxMoney(value: string | number, fx: FxQuote) {
  return formatLedgerMoney(convertMinor(value, fx), fx.quote);
}
