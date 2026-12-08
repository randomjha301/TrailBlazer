import Link from "next/link";
import type { ReactNode } from "react";
import { Wordmark } from "@/components/shared/wordmark";

type WorkspaceProps = { title: string; description?: string; titleAction?: ReactNode; children: ReactNode };

export function Workspace({ title, description, titleAction, children, compactHeading }: WorkspaceProps & { compactHeading?: boolean }) {
  return <>
    <header className="account-header">
      <Wordmark />
      <nav aria-label="Account navigation">
        <Link href="/trips">My trips</Link><Link href="/balances">Balances</Link><Link href="/invitations">Invitations</Link><Link href="/profile">Profile</Link>
      </nav>
    </header>
    <main id="main-content" className="account-main" tabIndex={-1}>
      {compactHeading || titleAction ? <div className="trip-heading">
        <div><h1>{title}</h1>{description && <p className="account-description">{description}</p>}</div>
        {titleAction}
      </div> : <><h1>{title}</h1>{description && <p className="account-description">{description}</p>}</>}
      {children}
    </main>
  </>;
}

export function TripWorkspace({ tripId, role, active, children, ...heading }: WorkspaceProps & {
  tripId: string; role: "admin" | "member"; active: "overview" | "itinerary" | "expenses" | "members" | "settings" | "analytics" | "settlement" | "polls" | "activity";
}) {
  return <Workspace {...heading} compactHeading>
    <nav className="account-tabs trip-nav" aria-label="Trip navigation">
      <Link href={`/trips/${tripId}/overview`} aria-current={active === "overview" ? "page" : undefined}>Overview</Link>
      <Link href={`/trips/${tripId}/itinerary`} aria-current={active === "itinerary" ? "page" : undefined}>Itinerary</Link>
      <Link href={`/trips/${tripId}/expenses`} aria-current={active === "expenses" ? "page" : undefined}>Expenses</Link>
      <Link href={`/trips/${tripId}/members`} aria-current={active === "members" ? "page" : undefined}>Members</Link>
      <Link href={`/trips/${tripId}/analytics`} aria-current={active === "analytics" ? "page" : undefined}>Analytics</Link>
      <Link href={`/trips/${tripId}/settlement`} aria-current={active === "settlement" ? "page" : undefined}>Settlement</Link>
      <Link href={`/trips/${tripId}/polls`} aria-current={active === "polls" ? "page" : undefined}>Polls</Link>
      <Link href={`/trips/${tripId}/activity`} aria-current={active === "activity" ? "page" : undefined}>Activity</Link>
      {role === "admin" && <Link href={`/trips/${tripId}/settings`} aria-current={active === "settings" ? "page" : undefined}>Settings</Link>}
    </nav>
    {children}
  </Workspace>;
}
