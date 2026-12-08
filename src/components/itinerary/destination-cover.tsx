"use client";

import Image from "next/image";
import { useState } from "react";
import { fallbackPalette, type StaticCover } from "@/lib/destinations/static-covers";

export function DestinationCover({ cover, identity, name, variant }: { cover?: StaticCover; identity: string; name: string; variant: "thumbnail" | "banner" }) {
  const [failed, setFailed] = useState<string>();
  const [loaded, setLoaded] = useState<string>();
  return <div className={`destination-cover destination-${variant}`} data-palette={fallbackPalette(identity)}>
    <div className="destination-landscape" aria-hidden="true"><span /></div>
    {cover && failed !== cover.src && <>
      <Image src={cover.src} alt={variant === "banner" ? cover.alt : ""} fill loading="lazy"
        sizes={variant === "thumbnail" ? "64px" : "(max-width: 900px) 90vw, 720px"}
        className={loaded === cover.src ? "destination-photo is-loaded" : "destination-photo"}
        onLoad={() => setLoaded(cover.src)} onError={() => setFailed(cover.src)} />
      {variant === "banner" && loaded === cover.src && <a className="destination-credit" href={cover.source} target="_blank" rel="noreferrer"
        aria-label={`Photo of ${name} by ${cover.author}, source and license (opens in a new tab)`}>Photo: {cover.author}</a>}
    </>}
  </div>;
}
