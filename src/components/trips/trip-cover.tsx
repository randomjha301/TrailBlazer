import { CalendarDays, MapPin } from "lucide-react";
import { AvatarGroup } from "@/components/shared/avatars";
import type { ComponentProps } from "react";

type TripCoverProps = {
  id: string;
  title: string;
  route: string;
  dates: string;
  members: ComponentProps<typeof AvatarGroup>["members"];
  compact?: boolean;
  status?: string;
};

const palettes = ["coast", "dusk", "grove"] as const;

export function coverPalette(id: string) {
  let hash = 0;
  for (const character of id) hash = (hash * 31 + character.charCodeAt(0)) >>> 0;
  return palettes[hash % palettes.length];
}

export function TripCover({ id, title, route, dates, members, compact, status = "Ongoing trip" }: TripCoverProps) {
  return (
    <section className={`trip-cover cover-${coverPalette(id)}${compact ? " cover-compact" : ""}`}>
      <div className="cover-art" aria-hidden="true">
        <div className="cover-sun" />
        <div className="cover-hill cover-hill-back" />
        <div className="cover-hill cover-hill-front" />
        <div className="cover-trail" />
        <i /><i /><i />
      </div>
      <div className="cover-copy">
        <span className="status-pill"><span /> {status}</span>
        {compact ? <p className="cover-title">{title}</p> : <h1 className="cover-title">{title}</h1>}
        <p className="cover-route"><MapPin size={15} aria-hidden="true" /> {route}</p>
        <div className="cover-meta">
          <span><CalendarDays size={15} aria-hidden="true" /> {dates}</span>
          <AvatarGroup members={members} />
        </div>
      </div>
    </section>
  );
}
