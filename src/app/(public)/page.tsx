import Link from "next/link";
import { ArrowRight, Compass, HandCoins, Route, UsersRound, Wallet } from "lucide-react";
import { Wordmark } from "@/components/shared/wordmark";
import { Button } from "@/components/ui/button";
import { TripCover } from "@/components/trips/trip-cover";
import { referenceTrip, referenceUrl } from "@/components/trips/reference-data";
import { formatReferenceAmount } from "@/components/trips/reference-format";

const features = [
  { title: "Create your trip", detail: "Choose your dates, add stops and plan how you'll travel between them.", icon: Route, tone: "lavender" },
  { title: "Bring your crew", detail: "Share an invitation so everyone can see the plan and contribute.", icon: UsersRound, tone: "mint" },
  { title: "Travel and track", detail: "Record who paid and choose who shares each expense as you go.", icon: Wallet, tone: "lavender" },
  { title: "Settle fairly", detail: "See who owes whom and confirm payments once they arrive.", icon: HandCoins, tone: "warm" },
];

export default function LandingPage() {
  const trip = referenceTrip;
  return (
    <div className="landing">
      <header className="public-header">
        <Wordmark />
        <nav aria-label="Public navigation">
          <a className="text-link" href="#features">How it works</a>
          <Button asChild variant="secondary"><Link href="/trips">My trips <ArrowRight size={16} aria-hidden="true" /></Link></Button>
        </nav>
      </header>
      <main id="main-content" tabIndex={-1}>
        <section className="landing-hero">
          <div className="hero-copy">
            <p className="hero-kicker"><Compass size={17} aria-hidden="true" /> Group trips, made simpler</p>
            <h1>Good trips. Great company. <em>Zero money confusion.</em></h1>
            <p>Keep the itinerary, group spending and who owes whom in one place.</p>
            <div className="hero-actions">
              <Button asChild><Link href="/demo?new=1">Try the interactive demo <ArrowRight size={18} aria-hidden="true" /></Link></Button>
              <Button asChild variant="secondary"><a href="#features">How it works</a></Button>
            </div>
          </div>
          <div className="hero-preview">
            <div className="preview-top"><span className="preview-lights" aria-hidden="true"><i /><i /><i /></span> Sample trip preview</div>
            <TripCover id={trip.id} title={trip.title} route={trip.routeLabel} dates={trip.dates} members={trip.members} compact />
            <div className="preview-bottom">
              <div><span className="metric-icon tone-lavender"><Wallet size={18} aria-hidden="true" /></span><span><small>Trip spending</small><strong>{formatReferenceAmount(trip.actual)}</strong></span></div>
              <div><span className="metric-icon tone-mint"><HandCoins size={18} aria-hidden="true" /></span><span><small>You’re owed</small><strong>{formatReferenceAmount(trip.balance)}</strong></span></div>
            </div>
          </div>
        </section>
        <section className="landing-features" id="features" aria-labelledby="features-title">
          <h2 id="features-title">How it works</h2>
          <ol className="feature-grid" role="list">
            {features.map(({ title, detail, icon: Icon, tone }) => (
              <li key={title}>
                <span className={`metric-icon tone-${tone}`}><Icon size={21} aria-hidden="true" /></span>
                <h3>{title}</h3><p>{detail}</p>
              </li>
            ))}
          </ol>
          <div className="hero-actions">
            <Button asChild><Link href="/demo?new=1">Try the interactive demo <ArrowRight size={17} aria-hidden="true" /></Link></Button>
            <Button asChild variant="secondary"><Link href={referenceUrl}>Explore sample trip <ArrowRight size={17} aria-hidden="true" /></Link></Button>
          </div>
        </section>
      </main>
      <footer className="public-footer">
        <Wordmark />
        <span>Group itineraries and shared expenses</span>
        <nav aria-label="Legal">
          <Link className="text-link" href="/privacy">Privacy Policy</Link>
          <Link className="text-link" href="/terms">Terms of Service</Link>
        </nav>
      </footer>
    </div>
  );
}
