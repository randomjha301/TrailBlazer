import Link from "next/link";
import type { ReactNode } from "react";
import { Wordmark } from "@/components/shared/wordmark";

export function Workspace({ title, description, children }: { title: string; description?: string; children: ReactNode }) {
  return <>
    <header className="account-header">
      <Wordmark />
      <nav aria-label="Account navigation">
        <Link href="/trips">My trips</Link><Link href="/invitations">Invitations</Link><Link href="/profile">Profile</Link>
      </nav>
    </header>
    <main id="main-content" className="account-main" tabIndex={-1}>
      <h1>{title}</h1>
      {description && <p className="account-description">{description}</p>}
      {children}
    </main>
  </>;
}

export function TripNav({ id }: { id: string }) {
  return <nav className="account-tabs" aria-label="Trip navigation">
    <Link href={`/trips/${id}/overview`}>Overview</Link>
    <Link href={`/trips/${id}/members`}>Members</Link>
    <Link href={`/trips/${id}/settings`}>Settings</Link>
  </nav>;
}
