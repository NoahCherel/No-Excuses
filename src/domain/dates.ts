import type { HourMinute, Instant, IsoDate, Weekday } from "./types";

/** Calendrier sans fuseau : toutes les dates sont locales, comptées en jours et en minutes depuis l'époque. */

const MS_PER_DAY = 86_400_000;
export const MINUTES_PER_DAY = 1440;

const pad = (n: number) => String(n).padStart(2, "0");

export function dayNumber(date: IsoDate): number {
  const [y, m, d] = date.split("-").map(Number) as [number, number, number];
  return Math.round(Date.UTC(y, m - 1, d) / MS_PER_DAY);
}

export function fromDayNumber(n: number): IsoDate {
  const d = new Date(n * MS_PER_DAY);
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
}

export function addDays(date: IsoDate, days: number): IsoDate {
  return fromDayNumber(dayNumber(date) + days);
}

export function daysBetween(from: IsoDate, to: IsoDate): number {
  return dayNumber(to) - dayNumber(from);
}

/** 0 = lundi … 6 = dimanche. */
export function weekday(date: IsoDate): Weekday {
  // Le 1er janvier 1970 était un jeudi (3).
  return (((dayNumber(date) + 3) % 7) + 7) % 7 as Weekday;
}

/** Lundi de la semaine qui contient la date. */
export function weekStart(date: IsoDate): IsoDate {
  return addDays(date, -weekday(date));
}

/** Numéro de semaine ISO 8601 (S46 pour le 9 novembre 2026). */
export function isoWeek(date: IsoDate): number {
  const thursday = addDays(date, 3 - weekday(date));
  const jan1 = `${thursday.slice(0, 4)}-01-01`;
  return Math.floor(daysBetween(jan1, thursday) / 7) + 1;
}

export function timeToMinutes(time: HourMinute): number {
  const [h, m] = time.split(":").map(Number) as [number, number];
  return h * 60 + m;
}

export function minutesToTime(minutes: number): HourMinute {
  const m = ((minutes % MINUTES_PER_DAY) + MINUTES_PER_DAY) % MINUTES_PER_DAY;
  return `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;
}

export function instant(date: IsoDate, time: HourMinute): Instant {
  return `${date}T${time}`;
}

export function instantDate(at: Instant): IsoDate {
  return at.slice(0, 10);
}

export function instantTime(at: Instant): HourMinute {
  return at.slice(11, 16);
}

/** Minutes écoulées depuis l'époque, pour comparer des instants. */
export function toMinutes(at: Instant): number {
  return dayNumber(instantDate(at)) * MINUTES_PER_DAY + timeToMinutes(instantTime(at));
}

export function fromMinutes(total: number): Instant {
  const day = Math.floor(total / MINUTES_PER_DAY);
  return instant(fromDayNumber(day), minutesToTime(total - day * MINUTES_PER_DAY));
}

export function addMinutes(at: Instant, minutes: number): Instant {
  return fromMinutes(toMinutes(at) + minutes);
}

export function minutesBetween(from: Instant, to: Instant): number {
  return toMinutes(to) - toMinutes(from);
}

export function isBefore(a: Instant, b: Instant): boolean {
  return toMinutes(a) < toMinutes(b);
}

/**
 * Instant local (« AAAA-MM-JJTHH:mm ») d'une date réelle, dans un fuseau donné
 * (celui de l'appareil par défaut ; le serveur passe celui du profil).
 */
export function localInstant(d: Date = new Date(), timeZone?: string): Instant {
  const opts = {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  } as const;
  let fmt: Intl.DateTimeFormat;
  try {
    fmt = new Intl.DateTimeFormat("en-CA", { ...opts, timeZone });
  } catch {
    fmt = new Intl.DateTimeFormat("en-CA", { ...opts, timeZone: "Europe/Paris" });
  }
  const parts = fmt.formatToParts(d);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "00";
  return `${get("year")}-${get("month")}-${get("day")}T${get("hour")}:${get("minute")}`;
}
