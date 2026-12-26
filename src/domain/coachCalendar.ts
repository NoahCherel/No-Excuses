import { addDays, daysBetween, weekday } from "./dates";
import { DAY_LONG } from "./format";
import type { IsoDate, Weekday } from "./types";

/** Les dates, vues par le coach : l'IA lit un calendrier au lieu de compter les jours, et le jour qu'elle nomme est vérifié. */

/** « lundi 2026-11-09 (aujourd'hui) ; mardi 2026-11-10 (demain) ; … » */
export function calendarText(today: IsoDate, days = 21): string {
  return Array.from({ length: days }, (_, i) => {
    const d = addDays(today, i);
    return `${DAY_LONG[weekday(d)]} ${d}${i === 0 ? " (aujourd'hui)" : i === 1 ? " (demain)" : ""}`;
  }).join(" ; ");
}

/** « jeudi », « Jeu. » ou 3 : le jour de la semaine, ou null. */
export function weekdayNamed(v: unknown): Weekday | null {
  if (typeof v === "number") return Number.isInteger(v) && v >= 0 && v <= 6 ? (v as Weekday) : null;
  if (typeof v !== "string") return null;
  const t = v.trim().toLowerCase();
  if (/^[0-6]$/.test(t)) return Number(t) as Weekday;
  const k = t.length < 3 ? -1 : DAY_LONG.findIndex((d) => t.startsWith(d) || d.startsWith(t.replace(/\.$/, "")));
  return k < 0 ? null : (k as Weekday);
}

/**
 * Le jour dit (« jeudi ») l'emporte sur une date mal comptée : la date de ce jour la plus proche, à venir
 * (ou passée, pour une séance déjà faite). Sans jour reconnu, la date reste telle quelle.
 */
export function dateFor(date: IsoDate, day: unknown, today: IsoDate, when: "avenir" | "passe" = "avenir"): IsoDate {
  const wd = weekdayNamed(day);
  if (wd === null || weekday(date) === wd) return date;
  const after = addDays(date, (wd - weekday(date) + 7) % 7);
  const near = [addDays(after, -7), after].sort((a, b) => Math.abs(daysBetween(a, date)) - Math.abs(daysBetween(b, date)));
  return near.find((d) => (when === "avenir" ? d >= today : d <= today)) ?? near[0]!;
}
