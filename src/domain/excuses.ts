import { daysBetween, instantDate, weekday } from "./dates";
import type { ConstraintMotive, ExcuseReason, Instant, IsoDate, Session, Weekday } from "./types";

export const EXCUSE_REASONS: readonly ExcuseReason[] = [
  "Fatigue",
  "Manque de temps",
  "Manque de motivation",
  "Report au lendemain",
  "Autre",
];

export const CONSTRAINT_MOTIVES: readonly ConstraintMotive[] = ["Maladie", "Blessure", "Déplacement", "Imprévu sérieux"];

/** Les excusées sur 30 jours : les deux premières passent sans discussion. */
export const EXCUSED_WINDOW_DAYS = 30;
export const EXCUSED_FREE = 2;

export type ExcuseKind = "Reportée" | "Abandonnée" | "Manquée";

export interface ExcuseEntry {
  reason: ExcuseReason;
  text?: string;
  date: IsoDate;
  kind: ExcuseKind;
  sessionId: string;
}

/**
 * Excuses qui alimentent le casier : raison d'un report, d'un abandon, ou donnée après coup à une manquée.
 * Une séance excusée (vraie contrainte) n'y figure jamais.
 */
export function excuseEntries(sessions: Session[]): ExcuseEntry[] {
  const out: ExcuseEntry[] = [];
  for (const s of sessions) {
    if (s.status === "reportee" && s.reason) {
      out.push({ reason: s.reason, text: s.reasonText, date: s.date, kind: "Reportée", sessionId: s.id });
    } else if (s.status === "abandonnee" && s.reason) {
      out.push({ reason: s.reason, text: s.reasonText, date: s.date, kind: "Abandonnée", sessionId: s.id });
    } else if (s.status === "manquee" && s.lateExcuse) {
      out.push({ reason: s.lateExcuse, text: s.lateExcuseText, date: s.date, kind: "Manquée", sessionId: s.id });
    }
  }
  // Du plus récent au plus ancien.
  return out.sort((a, b) => daysBetween(a.date, b.date));
}

export interface LockerRow {
  reason: ExcuseReason;
  count: number;
  lastDate: IsoDate;
  /** Jour le plus touché, null s'il y a égalité. */
  worstWeekday: Weekday | null;
  entries: ExcuseEntry[];
}

export interface Locker {
  total: number;
  rows: LockerRow[];
}

/** Casier « Mes excuses récurrentes » sur une période, du plus fréquent au plus rare. */
export function excuseLocker(sessions: Session[], from?: IsoDate, to?: IsoDate): Locker {
  const entries = excuseEntries(sessions).filter(
    (e) => (!from || daysBetween(from, e.date) >= 0) && (!to || daysBetween(e.date, to) >= 0),
  );
  const rows: LockerRow[] = [];
  for (const reason of EXCUSE_REASONS) {
    const list = entries.filter((e) => e.reason === reason);
    if (!list.length) continue;
    const byDay = new Map<Weekday, number>();
    for (const e of list) byDay.set(weekday(e.date), (byDay.get(weekday(e.date)) ?? 0) + 1);
    const max = Math.max(...byDay.values());
    const top = [...byDay].filter(([, n]) => n === max);
    rows.push({
      reason,
      count: list.length,
      lastDate: list[0]!.date,
      worstWeekday: top.length === 1 ? top[0]![0] : null,
      entries: list,
    });
  }
  rows.sort((a, b) => b.count - a.count || EXCUSE_REASONS.indexOf(a.reason) - EXCUSE_REASONS.indexOf(b.reason));
  return { total: entries.length, rows };
}

/** Nombre d'excuses données un jour de semaine précis (« Fatigue 3, dont 2 un lundi »). */
export function countOnWeekday(row: LockerRow, day: Weekday): number {
  return row.entries.filter((e) => weekday(e.date) === day).length;
}

export interface ExcusedReview {
  /** Rang de la nouvelle séance excusée sur 30 jours. */
  rank: number;
  /** À partir de la troisième, le coach demande des précisions et propose le mode pause. */
  needsDetails: boolean;
}

export function excusedReview(sessions: Session[], now: Instant): ExcusedReview {
  const today = instantDate(now);
  const recent = sessions.filter((s) => {
    if (s.status !== "excusee") return false;
    const d = daysBetween(s.date, today);
    return d >= 0 && d < EXCUSED_WINDOW_DAYS;
  }).length;
  const rank = recent + 1;
  return { rank, needsDetails: rank > EXCUSED_FREE };
}
