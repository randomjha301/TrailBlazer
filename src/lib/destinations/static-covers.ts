export type StaticCover = { src: string; alt: string; source: string; author: string; license: string };

export const coverCatalog = {
  jaipur: { src: "/destinations/jaipur.webp", alt: "Front of the Hawa Mahal in Jaipur", source: "https://commons.wikimedia.org/wiki/File:Hawa_mahal_front_view.jpg", author: "Rahul2388", license: "https://creativecommons.org/licenses/by-sa/4.0/" },
  goa: { src: "/destinations/goa.webp", alt: "Palolem Beach in South Goa", source: "https://commons.wikimedia.org/wiki/File:Palolem_beach.jpg", author: "Satyajit Nayak", license: "https://creativecommons.org/licenses/by-sa/4.0/" },
  agra: { src: "/destinations/agra.webp", alt: "The Taj Mahal at sunrise in Agra", source: "https://commons.wikimedia.org/wiki/File:Taj_Mahal_at_sunrise,_Agra.jpg", author: "Stephen Lasky", license: "https://creativecommons.org/licenses/by/2.0/" },
} satisfies Record<string, StaticCover>;

// Add paths here when their licensed local files are bundled with the application.
export const bundledCoverPaths: readonly string[] = [];

const aliases: Record<string, keyof typeof coverCatalog> = {
  jaipur: "jaipur", "jaipur rajasthan": "jaipur", "jaipur india": "jaipur", "jaipur rajasthan india": "jaipur",
  goa: "goa", "goa india": "goa", "south goa": "goa", "palolem beach": "goa",
  agra: "agra", "agra india": "agra", "agra uttar pradesh": "agra", "agra uttar pradesh india": "agra",
};

export function resolveDestinationCover(name: string, available: readonly string[]) {
  const normalized = name.normalize("NFKC").toLowerCase().replace(/[,\s]+/g, " ").trim();
  if (!Object.hasOwn(aliases, normalized)) return undefined;
  const cover = coverCatalog[aliases[normalized]];
  return available.includes(cover.src) ? cover : undefined;
}

export function fallbackPalette(identity: string) {
  let hash = 0;
  for (const letter of identity) hash = (Math.imul(hash, 31) + (letter.codePointAt(0) ?? 0)) >>> 0;
  return hash % 5;
}
