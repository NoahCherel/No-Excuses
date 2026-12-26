import { dayNumber, timeToMinutes, weekday } from "./dates";
import type { HourMinute, IsoDate } from "./types";

export const DAY_SHORT = ["lun.", "mar.", "mer.", "jeu.", "ven.", "sam.", "dim."] as const;
export const DAY_LONG = ["lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi", "dimanche"] as const;
export const MONTH_SHORT = ["janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."] as const;
export const MONTH_LONG = [
  "janvier", "février", "mars", "avril", "mai", "juin",
  "juillet", "août", "septembre", "octobre", "novembre", "décembre",
] as const;

const NBSP = " ";

export function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function parts(date: IsoDate) {
  const d = new Date(dayNumber(date) * 86_400_000);
  return { day: d.getUTCDate(), month: d.getUTCMonth(), year: d.getUTCFullYear() };
}

/**
 * Texte à l'écran, sans signe orphelin en début de ligne : « ? », « : », « kg » restent collés à leur mot (espace insécable).
 * Les textes eux-mêmes gardent des espaces simples : l'IA et la recherche les lisent mieux.
 */
export const typo = (text: string): string =>
  text
    .replace(/ (?=[?!:;»→])/g, NBSP)
    .replace(/« /g, `«${NBSP}`)
    .replace(/ × (?=\d)/g, `${NBSP}×${NBSP}`)
    .replace(/(\d) (?=(?:h|kg|min|s|cm|km|m|g|%|×|séries?|jours?|séances?|exercices?|semaines?)(?![\p{L}]))/gu, `$1${NBSP}`)
    .replace(/(\d\u00a0(?:h|×)) (?=\d)/g, `$1${NBSP}`);

/** Termine une phrase : « jusqu'au dim. 8 nov. » ne prend pas de second point. */
export const endDot = (s: string) => (s.endsWith(".") ? s : `${s}.`);

/** « lun. 9 nov. » */
export function formatDate(date: IsoDate): string {
  const { day, month } = parts(date);
  return `${DAY_SHORT[weekday(date)]} ${day} ${MONTH_SHORT[month]}`;
}

/** « lun. 9 nov. 2026 » */
export function formatDateYear(date: IsoDate): string {
  const { day, month, year } = parts(date);
  return `${DAY_SHORT[weekday(date)]} ${day} ${MONTH_SHORT[month]} ${year}`;
}

/** « 9 nov. » */
export function formatDayMonth(date: IsoDate): string {
  const { day, month } = parts(date);
  return `${day} ${MONTH_SHORT[month]}`;
}

/** « lundi 9 novembre » */
export function formatDateLong(date: IsoDate): string {
  const { day, month } = parts(date);
  return `${DAY_LONG[weekday(date)]} ${day} ${MONTH_LONG[month]}`;
}

/** « 19 h 30 », « 19 h » */
export function formatTime(time: HourMinute): string {
  const m = timeToMinutes(time);
  const h = Math.floor(m / 60);
  const r = m % 60;
  return r ? `${h} h ${String(r).padStart(2, "0")}` : `${h} h`;
}

/** Quand se joue une séance du jour : « ce matin », « aujourd'hui » ou « ce soir ». */
export function momentOf(time: HourMinute): "ce matin" | "aujourd'hui" | "ce soir" {
  return time >= "18:00" ? "ce soir" : time < "12:00" ? "ce matin" : "aujourd'hui";
}

/** « 54 min », « 1 h 07 », « 2 h » */
export function formatDuration(minutes: number): string {
  if (minutes < 60) return `${minutes} min`;
  const h = Math.floor(minutes / 60);
  const r = minutes % 60;
  return r ? `${h} h ${String(r).padStart(2, "0")}` : `${h} h`;
}

/** « 1 séance », « 3 séances » : zéro et un au singulier. */
export const plural = (n: number, one: string, many: string): string => `${n} ${n > 1 ? many : one}`;

/** « Développé couché, Squat et Rowing barre » */
export const listOf = (names: string[]): string => (names.length < 2 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} et ${names.at(-1)}`);

/** « 83 % » (espace insécable) */
export function formatPercent(value: number): string {
  return `${Math.round(value)}${NBSP}%`;
}

/** « + 33 points », « − 5 points », « 0 point » */
export function formatPoints(delta: number): string {
  const n = Math.round(delta);
  if (n === 0) return "0 point";
  const unit = Math.abs(n) > 1 ? "points" : "point";
  return `${n > 0 ? "+" : "−"} ${Math.abs(n)} ${unit}`;
}

/** « 2,4 » */
export function formatDecimal(value: number, digits = 1): string {
  return value.toFixed(digits).replace(".", ",");
}

/** « 4 sur 3 » */
export function formatCount(held: number, goal: number): string {
  return `${held} sur ${goal}`;
}
