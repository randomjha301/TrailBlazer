import Link from "next/link";
import type { ReactNode } from "react";
import { Wordmark } from "@/components/shared/wordmark";

export function Workspace({ title, description, titleAction, children }: { title: string; description?: string; titleAction?: ReactNode; children: ReactNode }) {
  return <>
    <header className="account-header">
      <Wordmark />
      <nav aria-label="Account navigation">
        <Link href="/trips">My trips</Link><Link href="/invitations">Invitations</Link><Link href="/profile">Profile</Link>
      </nav>
    </header>
    <main id="main-content" className="account-main" tabIndex={-1}>
      {titleAction ? <div className="crew-heading">
        <div><h1>{title}</h1>{description && <p className="account-description">{description}</p>}</div>
        {titleAction}
      </div> : <><h1>{title}</h1>{description && <p className="account-description">{description}</p>}</>}
      {children}
    </main>
  </>;
}

export function TripNav({ id, active }: { id: string; active?: "overview" | "members" | "settings" }) {
  return <nav className={`account-tabs${active ? " crew-nav" : ""}`} aria-label="Trip navigation">
    <Link href={`/trips/${id}/overview`} aria-current={active === "overview" ? "page" : undefined}>Overview</Link>
    <Link href={`/trips/${id}/members`} aria-current={active === "members" ? "page" : undefined}>Members</Link>
    <Link href={`/trips/${id}/settings`} aria-current={active === "settings" ? "page" : undefined}>Settings</Link>
  </nav>;
}
