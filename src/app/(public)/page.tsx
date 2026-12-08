import Link from "next/link";
import { ArrowRight, Compass, HandCoins, Route, UsersRound, Wallet } from "lucide-react";
import { Wordmark } from "@/components/shared/wordmark";
import { Button } from "@/components/ui/button";
import { TripCover } from "@/components/trips/trip-cover";
import { referenceTrip, referenceUrl } from "@/components/trips/reference-data";
import { formatReferenceAmount } from "@/components/trips/reference-format";

const features = [
  { title: "Plan together", detail: "Keep stops, rides and the day’s plans in one shared itinerary.", icon: Route, tone: "lavender" },
  { title: "Stay connected", detail: "Give everyone the same view of what’s next and what changed.", icon: UsersRound, tone: "mint" },
  { title: "Settle fairly", detail: "Track who paid, who shared the expense and what each person owes.", icon: HandCoins, tone: "warm" },
];

export default function LandingPage() {
  const trip = referenceTrip;
  return (
    <div className="landing">
      <header className="public-header">
        <Wordmark />
        <nav aria-label="Public navigation">
          <a className="text-link" href="#features">Features</a>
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
          <h2 id="features-title">From the first stop to the last split</h2>
          <div className="feature-grid">
            {features.map(({ title, detail, icon: Icon, tone }) => (
              <article key={title}>
                <span className={`metric-icon tone-${tone}`}><Icon size={21} aria-hidden="true" /></span>
                <h3>{title}</h3><p>{detail}</p>
              </article>
            ))}
          </div>
          <Button asChild variant="secondary"><Link href={referenceUrl}>Explore sample trip <ArrowRight size={17} aria-hidden="true" /></Link></Button>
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
