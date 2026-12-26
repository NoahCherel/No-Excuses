import { addDays, daysBetween, instant, instantDate, isBefore, minutesBetween, weekday } from "./dates";
import { sessionStart, transition, type TransitionError } from "./transitions";
import type { Demand, ExcuseReason, HourMinute, Instant, IsoDate, Session, Weekday } from "./types";

/** Déplacer plus de 24 h avant l'heure est une simple modification ; à moins de 24 h, c'est un report. */
export const MOVE_NOTICE_MIN = 1440;
/** Une même séance se reporte 2 fois au maximum. */
export const MAX_REPORTS = 2;
/** La nouvelle date doit tomber dans les 7 jours. */
export const REPORT_WINDOW_DAYS = 7;
/** Fenêtre de comptage des reports pour la confrontation. */
export const CONFRONTATION_WINDOW_DAYS = 14;

export type ChangeKind = "deplacement" | "report";

export function changeKind(s: Session, now: Instant): ChangeKind {
  return minutesBetween(now, sessionStart(s)) > MOVE_NOTICE_MIN ? "deplacement" : "report";
}

export function canReport(s: Session): boolean {
  return (s.status === "prevue" || s.status === "confirmee") && (s.reportCount ?? 0) < MAX_REPORTS;
}

export interface ReportRequest {
  to: { date: IsoDate; time: HourMinute };
  reason?: ExcuseReason;
  reasonText?: string;
}

export type ReportError = "max_atteint" | "date_passee" | "hors_delai" | TransitionError;
export type ReportWarning = "jour_occupe";

export interface ReportCheck {
  errors: ReportError[];
  warnings: ReportWarning[];
}

export function checkReport(s: Session, req: ReportRequest, now: Instant, sessions: Session[]): ReportCheck {
  const errors: ReportError[] = [];
  const warnings: ReportWarning[] = [];
  if (s.status !== "prevue" && s.status !== "confirmee") errors.push("transition_interdite");
  if ((s.reportCount ?? 0) >= MAX_REPORTS) errors.push("max_atteint");
  if (!req.reason) errors.push("raison_requise");
  else if (req.reason === "Autre" && !req.reasonText?.trim()) errors.push("texte_requis");
  if (!isBefore(now, instant(req.to.date, req.to.time))) errors.push("date_passee");
  else if (daysBetween(s.date, req.to.date) > REPORT_WINDOW_DAYS || daysBetween(s.date, req.to.date) < 0) {
    errors.push("hors_delai");
  }
  if (sessions.some((x) => x.id !== s.id && x.date === req.to.date && x.status !== "reportee")) {
    warnings.push("jour_occupe");
  }
  return { errors, warnings };
}

export type ReportResult =
  | { ok: true; trace: Session; created: Session }
  | { ok: false; errors: ReportError[] };

/** Un report laisse une trace Reportée sur le créneau d'origine et recrée la séance, Prévue, à la nouvelle date. */
export function applyReport(
  s: Session,
  req: ReportRequest,
  now: Instant,
  sessions: Session[],
  newId: string,
): ReportResult {
  const { errors } = checkReport(s, req, now, sessions);
  if (errors.length) return { ok: false, errors };
  const res = transition(
    s,
    { type: "reporter", to: req.to, reason: req.reason as ExcuseReason, reasonText: req.reasonText },
    now,
  );
  if (!res.ok) return { ok: false, errors: [res.error] };
  const created: Session = {
    id: newId,
    date: req.to.date,
    time: req.to.time,
    status: "prevue",
    reportedFrom: s.id,
    // « Hier, tu as dit mardi » : le coach cite le jour où ça s'est décidé.
    reportedAt: now,
    reportCount: (s.reportCount ?? 0) + 1,
    reason: req.reason,
    reasonText: req.reasonText,
    extra: s.extra,
    templateId: s.templateId,
    // Le contenu préparé suit la séance.
    ...(s.plan ? { plan: s.plan } : {}),
    ...(s.memo ? { memo: s.memo } : {}),
    ...(s.eve ? { eve: true } : {}),
  };
  return { ok: true, trace: res.session, created };
}

export interface ReportOption {
  date: IsoDate;
  time: HourMinute;
}

/**
 * Propositions rapides : demain à la même heure, trois jours plus tard, puis samedi et dimanche 10 h.
 * Uniquement des jours libres, dans les 7 jours.
 */
export function reportOptions(s: Session, sessions: Session[], weekendTime: HourMinute = "10:00"): ReportOption[] {
  const busy = (date: IsoDate) => sessions.some((x) => x.id !== s.id && x.date === date && x.status !== "reportee");
  const nextWeekday = (target: Weekday) => addDays(s.date, ((target - weekday(s.date) + 7) % 7) || 7);
  const candidates: ReportOption[] = [
    { date: addDays(s.date, 1), time: s.time },
    { date: addDays(s.date, 3), time: s.time },
    { date: nextWeekday(5), time: weekendTime },
    { date: nextWeekday(6), time: weekendTime },
  ];
  const out: ReportOption[] = [];
  for (const c of candidates) {
    if (daysBetween(s.date, c.date) > REPORT_WINDOW_DAYS || busy(c.date)) continue;
    if (out.some((o) => o.date === c.date)) continue;
    out.push(c);
  }
  return out.sort((a, b) => daysBetween(b.date, a.date));
}

const THRESHOLD: Record<Demand, number> = { souple: 3, normale: 2, stricte: 1 };

/** Seuil de la confrontation : 3e report en 14 jours (Souple), 2e (Normale), chaque report (Stricte). */
export function confrontationThreshold(demand: Demand): number {
  return THRESHOLD[demand];
}

/** Reports faits dans les 14 jours précédant `now`. */
export function reportsInWindow(sessions: Session[], now: Instant, days = CONFRONTATION_WINDOW_DAYS): number {
  const today = instantDate(now);
  return sessions.filter((x) => {
    if (x.status !== "reportee") return false;
    const d = daysBetween(x.reportedAt ? instantDate(x.reportedAt) : x.date, today);
    return d >= 0 && d < days;
  }).length;
}

export interface Confrontation {
  /** Rang du report en cours dans la fenêtre : 2 pour « Deuxième report en 14 jours ». */
  rank: number;
  needed: boolean;
}

export function confrontation(sessions: Session[], now: Instant, demand: Demand): Confrontation {
  const rank = reportsInWindow(sessions, now) + 1;
  return { rank, needed: rank >= confrontationThreshold(demand) };
}

/** Séances d'origine (ni recréées par un report, ni exceptionnelles) dont l'issue est connue. */
function plannedOriginals(sessions: Session[]): Session[] {
  return sessions.filter(
    (x) => !x.reportedFrom && !x.extra && !["prevue", "confirmee", "en_cours", "a_valider"].includes(x.status),
  );
}

/** « 4 reports sur tes 6 derniers lundis » */
export function weekdayReports(sessions: Session[], day: Weekday, last: number): { reported: number; total: number } {
  const list = plannedOriginals(sessions)
    .filter((x) => weekday(x.date) === day)
    .sort((a, b) => daysBetween(b.date, a.date))
    .slice(-last);
  return { reported: list.filter((x) => x.status === "reportee").length, total: list.length };
}
