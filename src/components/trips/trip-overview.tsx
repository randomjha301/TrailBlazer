import { ArrowDownLeft, CalendarDays, CarFront, ChevronRight, HandCoins, MapPin, ReceiptText, Route, Utensils, Wallet } from "lucide-react";
import { AppShell } from "@/components/layout/app-shell";
import { QuickExpenseSheet } from "@/components/expenses/quick-expense-sheet";
import { RouteRibbon } from "@/components/itinerary/route-ribbon";
import { AvatarGroup } from "@/components/shared/avatars";
import { TripCover } from "./trip-cover";
import { referenceTrip } from "./reference-data";
import { formatReferenceAmount as money } from "./reference-format";

const scheduleIcons = { travel: CarFront, food: Utensils, activity: MapPin };
const scheduleTones = { travel: "lavender", food: "warm", activity: "mint" };

export function TripOverview() {
  const trip = referenceTrip;
  const used = Math.round(trip.actual / trip.budget * 100);

  return (
    <AppShell title={trip.title}>
      <TripCover id={trip.id} title={trip.title} route={trip.routeLabel} dates={trip.dates} members={trip.members} />
      <div className="overview-heading">
        <div><h2>Trip overview</h2><p>Monday’s plans and the group’s expenses through 7 December.</p></div>
        <QuickExpenseSheet />
      </div>
      <div className="overview-grid">
        <section className="panel today-panel" aria-labelledby="today-title">
          <div className="panel-heading">
            <div><h3 id="today-title">Today’s itinerary</h3><p>{trip.todayLabel} · IST</p></div>
            <span className="metric-icon tone-lavender"><CalendarDays size={19} aria-hidden="true" /></span>
          </div>
          <ol className="schedule">
            {trip.today.map(({ kind, title, detail, time }) => {
              const Icon = scheduleIcons[kind];
              return (
                <li key={time}>
                  <time dateTime={time}>{time}</time>
                  <span className={`schedule-icon tone-${scheduleTones[kind]}`}><Icon size={17} aria-hidden="true" /></span>
                  <div><strong>{title}</strong><small>{detail}</small></div>
                </li>
              );
            })}
          </ol>
          <a className="up-next" href="#route"><span className="metric-icon tone-lavender"><CarFront size={18} aria-hidden="true" /></span><span><small>Next travel leg</small><strong>Alibaug → Ratnagiri</strong><small>9 Dec · By car</small></span><ChevronRight size={18} aria-hidden="true" /></a>
        </section>
        <section id="money" className="panel money-panel" aria-labelledby="money-title">
          <div className="panel-heading">
            <div><h3 id="money-title">Trip money</h3><p>Group spending · INR</p></div>
            <span className="metric-icon tone-lavender"><Wallet size={19} aria-hidden="true" /></span>
          </div>
          <dl className="money-metrics">
            <div><dt>Actual spend</dt><dd>{money(trip.actual)}</dd></div>
            <div><dt>Planned estimate</dt><dd>{money(trip.estimate)}</dd></div>
          </dl>
          <div className="budget">
            <div><strong>Trip budget</strong><span>{money(trip.budget)}</span></div>
            <progress aria-label="Trip budget used" value={trip.actual} max={trip.budget} />
            <div><span>{used}% used</span><span>{money(trip.budget - trip.actual)} remaining</span></div>
          </div>
          <div className="balance">
            <span className="metric-icon"><ArrowDownLeft size={20} aria-hidden="true" /></span>
            <span><strong>Your balance</strong><small>You’re owed</small></span>
            <strong>{money(trip.balance)}</strong>
          </div>
        </section>
        <section id="route" className="panel route-panel" aria-labelledby="route-title">
          <div className="panel-heading">
            <div><h3 id="route-title">Route summary</h3><p>3 stops · 2 travel legs</p></div>
            <span className="metric-icon tone-lavender"><Route size={19} aria-hidden="true" /></span>
          </div>
          <RouteRibbon stops={trip.stops} legs={trip.legs} />
        </section>
        <section id="group" className="panel group-panel" aria-labelledby="group-title">
          <div className="panel-heading"><div><h3 id="group-title">Trip group</h3><p>Asha, Dev, Mira and Neel</p></div><AvatarGroup members={trip.members} /></div>
          <h4>Recent changes</h4>
          <ul className="change-list">
            <li><span className="schedule-icon tone-warm"><ReceiptText size={17} aria-hidden="true" /></span><div><strong>Dev recorded lunch</strong><small>7 Dec · Food</small></div></li>
            <li><span className="schedule-icon tone-mint"><HandCoins size={17} aria-hidden="true" /></span><div><strong>Mira added a stay estimate</strong><small>7 Dec · Ratnagiri</small></div></li>
          </ul>
        </section>
      </div>
    </AppShell>
  );
}
