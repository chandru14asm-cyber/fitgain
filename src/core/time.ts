/**
 * Date/time helpers. All "day" keys are ISO dates (YYYY-MM-DD) in the user's
 * time zone (default Asia/Kolkata). Day arithmetic is done on the key itself
 * via UTC so it never shifts with the device's local zone or DST.
 */
export const DEFAULT_TZ = "Asia/Kolkata";
let currentTz = DEFAULT_TZ;

export function setTimeZone(tz: string) {
  try {
    new Intl.DateTimeFormat("en-CA", { timeZone: tz });
    currentTz = tz;
  } catch {
    currentTz = DEFAULT_TZ;
  }
}
export function getTimeZone() {
  return currentTz;
}

/** YYYY-MM-DD of the given instant in the configured zone. */
export function dateKey(d: Date = new Date(), tz = currentTz): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: tz,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(d);
  const get = (t: string) => parts.find((p) => p.type === t)!.value;
  return `${get("year")}-${get("month")}-${get("day")}`;
}

export const todayKey = () => dateKey(new Date());

/** Minutes since local midnight in the configured zone. */
export function minutesNow(d: Date = new Date(), tz = currentTz): number {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: tz,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(d);
  const h = Number(parts.find((p) => p.type === "hour")!.value);
  const m = Number(parts.find((p) => p.type === "minute")!.value);
  return h * 60 + m;
}

/** "HH:MM" in the configured zone. */
export function hhmmNow(d: Date = new Date(), tz = currentTz) {
  const m = minutesNow(d, tz);
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
}

export function parseKey(key: string): Date {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(key)) throw new Error(`Invalid date key: ${key}`);
  return new Date(`${key}T00:00:00Z`);
}

export function addDays(key: string, n: number): string {
  const d = parseKey(key);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export function diffDays(a: string, b: string): number {
  return Math.round((parseKey(a).getTime() - parseKey(b).getTime()) / 86400000);
}

/** 0 = Sunday … 6 = Saturday */
export function weekday(key: string): number {
  return parseKey(key).getUTCDay();
}

/** Monday of the week containing `key`. */
export function weekStart(key: string): string {
  const wd = weekday(key);
  return addDays(key, wd === 0 ? -6 : 1 - wd);
}

export function rangeKeys(from: string, to: string): string[] {
  const out: string[] = [];
  for (let k = from; k <= to; k = addDays(k, 1)) out.push(k);
  return out;
}

export function timeToMinutes(t: string): number {
  const m = /^(\d{1,2}):(\d{2})$/.exec(t);
  if (!m) return 0;
  return Number(m[1]) * 60 + Number(m[2]);
}

export function minutesToTime(min: number): string {
  const m = ((Math.round(min) % 1440) + 1440) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
}

/** 13:30 -> 1:30 PM */
export function formatTime12(t: string): string {
  const min = timeToMinutes(t);
  const h = Math.floor(min / 60);
  const m = min % 60;
  const ap = h >= 12 ? "PM" : "AM";
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${String(m).padStart(2, "0")} ${ap}`;
}

export const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
export const WEEKDAYS_SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export function formatDay(key: string, opts: Intl.DateTimeFormatOptions = { day: "numeric", month: "short" }) {
  return new Intl.DateTimeFormat("en-IN", { ...opts, timeZone: "UTC" }).format(parseKey(key));
}

/** Sleep duration in minutes between bedtime and wake time (crosses midnight). */
export function sleepMinutes(bed: string, wake: string): number {
  const b = timeToMinutes(bed);
  const w = timeToMinutes(wake);
  let d = w - b;
  if (d <= 0) d += 1440;
  return d;
}

export function uid(prefix = ""): string {
  const r =
    typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID()
      : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  return prefix ? `${prefix}_${r}` : r;
}

/** YYYY-MM-DD of a Date in the phone's local calendar (for native date pickers). */
export function localKey(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
/** Local Date at noon for a key (safe for pickers across time zones). */
export function keyToLocalDate(key: string): Date {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(y, m - 1, d, 12);
}
/** HH:MM of a Date in local time (for native time pickers). */
export function localHM(d: Date): string {
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}
export function hmToLocalDate(hm: string): Date {
  const [h, m] = hm.split(":").map(Number);
  const d = new Date();
  d.setHours(h, m, 0, 0);
  return d;
}

/** Epoch ms for a local date + "HH:MM" in the configured zone (DST-safe). */
export function zonedEpoch(key: string, hm: string, tz = currentTz): number {
  const [h, m] = hm.split(":").map(Number);
  const [y, mo, d] = key.split("-").map(Number);
  const wall = Date.UTC(y, mo - 1, d, h, m);
  // offset of the zone at (approximately) that instant, applied twice to settle across DST edges
  let t = wall;
  for (let i = 0; i < 2; i++) {
    const parts = new Intl.DateTimeFormat("en-GB", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date(t));
    const g = (x: string) => Number(parts.find((p) => p.type === x)!.value);
    const asUtc = Date.UTC(g("year"), g("month") - 1, g("day"), g("hour"), g("minute"));
    t = wall - (asUtc - t);
  }
  return t;
}
