import type { ReactNode } from "react";
import Link from "next/link";
import { Wordmark } from "@/components/shared/wordmark";

export function LegalDocument({ title, effectiveDate, children }: {
  title: string; effectiveDate: string; children: ReactNode;
}) {
  return <div className="landing">
    <header className="public-header">
      <Wordmark />
      <nav aria-label="Page navigation"><Link className="text-link" href="/">Home</Link></nav>
    </header>
    <main id="main-content" className="legal-main" tabIndex={-1}>
      <article className="legal-content" aria-labelledby="legal-title">
        <p className="legal-eyebrow">TrailBlazer · Legal</p>
        <h1 id="legal-title">{title}</h1>
        <p className="legal-date">Effective date: {effectiveDate}</p>
        <div className="legal-body">{children}</div>
      </article>
    </main>
    <footer className="public-footer">
      <Wordmark />
      <Link className="text-link" href="/">Back to homepage</Link>
    </footer>
  </div>;
}
