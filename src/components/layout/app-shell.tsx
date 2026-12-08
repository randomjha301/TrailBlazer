import type { ReactNode } from "react";
import Link from "next/link";
import { ArrowLeft, ChevronRight, LayoutGrid, Map, ReceiptText, UsersRound } from "lucide-react";
import { Wordmark } from "@/components/shared/wordmark";

const destinations = [
  { label: "Overview", id: "main-content", icon: LayoutGrid },
  { label: "Plan", id: "route", icon: Map },
  { label: "Money", id: "money", icon: ReceiptText },
  { label: "Group", id: "group", icon: UsersRound },
];

function ReferenceNavigation({ mobile = false }: { mobile?: boolean }) {
  return (
    <nav className={mobile ? "mobile-nav" : "side-nav"} aria-label={mobile ? "Mobile trip navigation" : "Trip navigation"}>
      {destinations.map(({ label, id, icon: Icon }, index) => (
        <a className={index === 0 ? "nav-overview" : undefined} href={`#${id}`} key={id}>
          <Icon size={19} aria-hidden="true" /><span>{label}</span>
        </a>
      ))}
    </nav>
  );
}

export function AppShell({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="app-shell">
      <aside className="app-sidebar">
        <Wordmark />
        <ReferenceNavigation />
        <Link className="sidebar-back" href="/"><ArrowLeft size={17} aria-hidden="true" /> Back to home</Link>
      </aside>
      <div className="workspace-pane">
        <header className="workspace-header">
          <div className="workspace-breadcrumb">
            <Link href="/">Home</Link><ChevronRight size={14} aria-hidden="true" /><span>{title}</span>
          </div>
          <div className="mobile-brand"><Wordmark /></div>
          <span className="reference-label">Sample trip</span>
        </header>
        <main id="main-content" tabIndex={-1} className="workspace-content">{children}</main>
      </div>
      <ReferenceNavigation mobile />
    </div>
  );
}
