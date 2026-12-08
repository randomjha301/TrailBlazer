function localClock(timeZone: string) {
  return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" });
}

function clockValue(formatter: Intl.DateTimeFormat, ms: number) {
  const parts = Object.fromEntries(formatter.formatToParts(ms).map(({ type, value }) => [type, value]));
  return `${parts.year.padStart(4, "0")}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}:${parts.second}`;
}

export function localDateInput(iso: string, timeZone: string) {
  return clockValue(localClock(timeZone), Date.parse(iso)).slice(0, 16);
}

export function participationInstant(value: string, timeZone: string, original: string | null) {
  if (original && value === localDateInput(original, timeZone)) return original;
  return localTimeChoices(value, timeZone)[0] ?? null;
}

export function localTimeChoices(value: string, timeZone: string) {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) return [];
  const wallTime = Date.parse(`${value}:00Z`);
  if (!Number.isFinite(wallTime) || new Date(wallTime).toISOString().slice(0, 16) !== value) return [];

  const formatter = localClock(timeZone);
  const timeSamples = [wallTime - 129_600_000, wallTime, wallTime + 129_600_000];
  const matches = timeSamples.map((sample) => wallTime - (Date.parse(`${clockValue(formatter, sample)}Z`) - sample))
    .filter((instant) => clockValue(formatter, instant).slice(0, 16) === value);
  return Array.from(new Set(matches)).sort((a, b) => a - b).map((instant) => new Date(instant).toISOString());
}

export function participationStatus(joined: string, left: string | null, asOf: string, status: string) {
  const now = Date.parse(asOf);
  if (left && Date.parse(left) <= now) return "Participation ended";
  if (status === "completed" || status === "settlement_pending") return "Trip ended";
  return Date.parse(joined) > now ? "Starts later" : "Participating";
}
