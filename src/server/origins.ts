const productionOrigin = "https://trailblazer-eta.vercel.app";

export function siteOrigin(host: string | null) {
  if (host === new URL(productionOrigin).host) return productionOrigin;
  if (host && host === process.env.VERCEL_URL) return `https://${host}`;
  if (host && /^(?:localhost|127\.0\.0\.1)(?::\d{1,5})?$/.test(host) && !process.env.VERCEL) {
    return `http://${host}`;
  }
  return null;
}

export function safeNext(value: unknown) {
  if (typeof value !== "string") return "/trips";
  return /^\/(?:trips(?:\/[a-z0-9-]+){0,2}|join\/[a-f0-9]{64}|invitations|profile)$/.test(value)
    ? value : "/trips";
}
