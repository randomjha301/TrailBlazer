import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Workspace } from "@/components/account/workspace";
import { requireAccount } from "@/server/session";
import { listTrips } from "@/server/trip-service";
import { tripScope } from "@/contracts/trips";

export default async function TripsPage({ searchParams }: PageProps<"/trips">) {
  const { db, profile } = await requireAccount();
  const query = await searchParams;
  const page = typeof query.page === "string" && /^\d{1,4}$/.test(query.page) ? Math.max(1, Number(query.page)) : 1;
  const scope = tripScope.safeParse(query.scope).data ?? "all";
  const { trips, nextPage } = await listTrips(db, page, scope);
  return <Workspace title="My trips" description={`Welcome, ${profile?.display_name}.`}>
    <div className="account-tabs">
      <Button asChild><Link href="/trips/new">Create a trip</Link></Button>
      <Button asChild variant="secondary"><Link href="/join">Join with an invitation code</Link></Button>
    </div>
    <nav className="account-tabs" aria-label="Filter trips">
      {tripScope.options.map((option) => <Button asChild key={option} variant={scope === option ? "primary" : "secondary"}>
        <Link href={`/trips?scope=${option}`} aria-current={scope === option ? "page" : undefined}>
          {option[0].toUpperCase() + option.slice(1)}
        </Link>
      </Button>)}
    </nav>
    {trips.length ? <ul className="account-grid">{trips.map((trip) =>
      <li className="panel" key={trip.id}>
        <h2><Link className="text-link" href={`/trips/${trip.id}/overview`}>{trip.name}</Link></h2>
        <p>{trip.start_date} to {trip.end_date}</p>
        <p className="account-description">{trip.status.replaceAll("_", " ")} · {trip.role}</p>
      </li>)}</ul> : <section className="panel"><h2>No trips on this page</h2><p>Create a trip or open an invitation from your group.</p></section>}
    <nav className="account-tabs" aria-label="Trip pages">
      {page > 1 && <Link href={`/trips?scope=${scope}&page=${page - 1}`}>Previous</Link>}
      {nextPage && <Link href={`/trips?scope=${scope}&page=${nextPage}`}>Next</Link>}
    </nav>
  </Workspace>;
}
