export default function LoadingExpenses() {
  return <main id="main-content" className="account-main" aria-busy="true">
    <h1>Expenses</h1>
    <div role="status" className="panel ledger-empty">Loading trip expenses…</div>
  </main>;
}
