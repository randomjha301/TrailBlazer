import { CarFront, MapPin } from "lucide-react";
import { formatReferenceAmount } from "@/components/trips/reference-format";

type Stop = { id?: string; name: string; date: string; estimate: number; actual: number | null };

export function RouteRibbon({ stops, legs }: { stops: readonly Stop[]; legs: readonly string[] }) {
  return (
    <ol className="route-ribbon">
      {stops.map((stop, index) => {
        const leg = legs[index];
        return (
          <li key={stop.id ?? stop.name} className="ribbon-item">
            <div className="ribbon-stop">
              <span className="ribbon-pin"><MapPin size={16} aria-hidden="true" /></span>
              <div><strong>{stop.name}</strong><small>{stop.date}</small></div>
              <div className="ribbon-money">
                <span>{formatReferenceAmount(stop.estimate)} est.</span>
                <small>{stop.actual === null ? "No recorded costs" : `${formatReferenceAmount(stop.actual)} actual`}</small>
              </div>
            </div>
            {index < stops.length - 1 && leg && <div className="ribbon-leg"><CarFront size={15} aria-hidden="true" /> {leg}</div>}
          </li>
        );
      })}
    </ol>
  );
}
