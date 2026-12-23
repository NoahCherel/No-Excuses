import { hardestOf } from "./content";
import { attendance, weekSummary, weeksSinceSignup, type WeekSummary } from "./attendance";
import { addDays, instantDate, isoWeek, weekday, weekStart } from "./dates";
import { excuseLocker, type Locker } from "./excuses";
import { DAY_LONG } from "./format";
import { isFailed, isHeld } from "./status";
import type { CalendarContext, Instant, IsoDate, Session, SessionStatus, Weekday } from "./types";

/** Historique : comprendre sa régularité sur la durée (4 semaines, 8 par défaut, 6 mois, tout). */

export type Period = "4" | "8" | "6m" | "all";

export interface HistoryWeek extends WeekSummary {
  label: string;
  paused: boolean;
}

/**
 * Semaines écoulées de la période, de la plus ancienne à la plus récente (la semaine en cours exclue).
 * Tant qu'aucune semaine écoulée n'a d'issue connue, la semaine en cours est la seule à lire.
 */
export function periodWeeks(sessions: Session[], ctx: CalendarContext, now: Instant, period: Period): HistoryWeek[] {
  const current = weekStart(instantDate(now));
  const weeks = weeksSinceSignup(ctx, now).map((w) => {
    const s = weekSummary(w, sessions, ctx, now);
    return { ...s, label: `S${isoWeek(w)}`, paused: s.state === "pause" };
  });
  const past = weeks.filter((w) => w.weekStart < current);
  if (!past.some((w) => w.held + w.failed)) return weeks.filter((w) => w.weekStart === current);
  const n = period === "4" ? 4 : period === "8" ? 8 : period === "6m" ? 26 : past.length;
  return past.slice(-n);
}

/**
 * Lundi de la semaine que raconte le bilan : le dimanche, celle qui s'achève ; du lundi au samedi, la précédente.
 * Jamais une semaine d'avant l'inscription.
 */
export function recapWeek(today: IsoDate, signupDate: IsoDate): IsoDate {
  const current = weekStart(today);
  const before = addDays(current, -7);
  return weekday(today) === 6 || before < weekStart(signupDate) ? current : before;
}

export interface RecapWeek {
  weekStart: IsoDate;
  label: string;
  /** Objectif atteint, manqué, encore jouable ce dimanche, ou rien à juger (pause, tout excusé). */
  result: "atteint" | "manque" | "en_cours" | "neutre";
}

/** Les semaines du bilan, jusqu'à huit, depuis l'inscription : rien avant elle n'a pu être manqué. */
export function recapStreak(sessions: Session[], ctx: CalendarContext, now: Instant, monday: IsoDate, n = 8): RecapWeek[] {
  return weeksSinceSignup(ctx, now)
    .filter((w) => w <= monday)
    .slice(-n)
    .map((w) => {
      const s = weekSummary(w, sessions, ctx, now);
      return { weekStart: w, label: `S${isoWeek(w)}`, result: s.state === "rate" || s.state === "compromis" ? "manque" : s.state === "pause" ? "neutre" : s.state };
    });
}

export interface Kpis {
  planned: number;
  held: number;
  missed: number;
  abandoned: number;
  reported: number;
  excused: number;
  perWeek: number;
  rate: number | null;
  counted: number;
  from: IsoDate;
  to: IsoDate;
}

export function kpis(sessions: Session[], weeks: HistoryWeek[]): Kpis {
  const from = weeks[0]?.weekStart ?? "";
  const to = weeks.length ? addDays(weeks.at(-1)!.weekStart, 6) : "";
  const list = sessions.filter((s) => s.date >= from && s.date <= to);
  const a = attendance(sessions, from, to);
  const active = weeks.filter((w) => !w.paused).length;
  return {
    planned: list.filter((s) => s.status !== "reportee").length,
    held: a.held,
    missed: list.filter((s) => s.status === "manquee").length,
    abandoned: list.filter((s) => s.status === "abandonnee").length,
    reported: list.filter((s) => s.status === "reportee").length,
    excused: a.excused,
    perWeek: active ? a.held / active : 0,
    rate: a.rate,
    counted: a.counted,
    from,
    to,
  };
}

/** Assiduité sur 4 semaines glissantes, semaine par semaine (les semaines en pause sont sautées). */
export function rollingAttendance(sessions: Session[], ctx: CalendarContext, now: Instant, weeks: HistoryWeek[]): { label: string; pct: number }[] {
  const all = weeksSinceSignup(ctx, now).map((w) => weekSummary(w, sessions, ctx, now));
  return weeks
    .filter((w) => !w.paused)
    .flatMap((w) => {
      const idx = all.findIndex((x) => x.weekStart === w.weekStart);
      const window = all.slice(0, idx + 1).filter((x) => x.state !== "pause").slice(-4);
      const held = window.reduce((n, x) => n + x.held, 0);
      const counted = window.reduce((n, x) => n + x.held + x.failed, 0);
      return counted ? [{ label: w.label, pct: Math.round((held / counted) * 100) }] : [];
    });
}

/** Assiduité mois par mois sur les semaines de la période. */
export function monthlyAttendance(sessions: Session[], weeks: HistoryWeek[]): { month: number; pct: number }[] {
  const months: number[] = [];
  for (const w of weeks) {
    const m = Number(w.weekStart.slice(5, 7)) - 1;
    if (!months.includes(m)) months.push(m);
  }
  const from = weeks[0]?.weekStart ?? "";
  const to = weeks.length ? addDays(weeks.at(-1)!.weekStart, 6) : "";
  return months
    .map((m) => {
      const list = sessions.filter((s) => s.date >= from && s.date <= to && Number(s.date.slice(5, 7)) - 1 === m);
      const held = list.filter((s) => isHeld(s.status)).length;
      const counted = held + list.filter((s) => isFailed(s.status)).length;
      return { month: m, pct: counted ? Math.round((held / counted) * 100) : -1 };
    })
    .filter((x) => x.pct >= 0);
}

/** Couleur de rôle d'un pourcentage : Régulier, Fragile, En décrochage. */
export function rateTone(pct: number): "accent" | "tension" | "echec" {
  return pct >= 85 ? "accent" : pct >= 60 ? "tension" : "echec";
}

/** Lecture du coach sur le casier, en une phrase. */
export function lockerVerdict(locker: Locker): string {
  if (!locker.total) return "";
  const byDay = new Map<Weekday, number>();
  for (const r of locker.rows) for (const e of r.entries) byDay.set(weekday(e.date), (byDay.get(weekday(e.date)) ?? 0) + 1);
  const [day, n] = [...byDay].sort((a, b) => b[1] - a[1])[0]!;
  const top = locker.rows[0]!;
  if (n * 2 >= locker.total) {
    return top.reason === "Fatigue" ? `Ton problème n'est pas la fatigue. C'est le ${DAY_LONG[day]}.` : `Ton problème a un jour : le ${DAY_LONG[day]}.`;
  }
  return `Ton excuse préférée : ${top.reason.toLowerCase()}. ${top.count} fois.`;
}

export function periodLocker(sessions: Session[], weeks: HistoryWeek[], period: Period): Locker {
  // Au-delà de 8 semaines, le casier montre tout ce qui a été relevé.
  if (period === "6m" || period === "all") return excuseLocker(sessions);
  return excuseLocker(sessions, weeks[0]?.weekStart, weeks.length ? addDays(weeks.at(-1)!.weekStart, 6) : undefined);
}

export type ListFilter = "all" | Extract<SessionStatus, "terminee" | "manquee" | "abandonnee" | "reportee" | "excusee">;

/** Séances de la période, de la plus récente à la plus ancienne, filtrables par statut. */
export function periodSessions(sessions: Session[], from: IsoDate, to: IsoDate, filter: ListFilter): Session[] {
  return sessions
    .filter((s) => s.date >= from && s.date <= to && (filter === "all" || s.status === filter))
    .sort((a, b) => (b.date + b.time).localeCompare(a.date + a.time));
}

/** Ce qui s'est passé, en une ligne : preuve, nouvelle date, raison, motif. */
export function sessionLine(s: Session, all: Session[]): string {
  switch (s.status) {
    case "terminee":
      return s.proof === "apres" ? "déclarée après coup" : "validée en direct";
    case "reportee": {
      const t = all.find((x) => x.reportedFrom === s.id);
      return t ? `vers ${t.date === addDays(s.date, 1) ? "le lendemain" : DAY_LONG[weekday(t.date)]}` : "reportée";
    }
    case "abandonnee":
      return `raison : ${(s.reasonText ?? s.reason ?? "non relevée").toLowerCase()}`;
    case "manquee":
      return s.autoMissed !== false ? "sans réponse aux relances" : "ratée déclarée";
    case "excusee":
      return `motif : ${(s.motive ?? "non relevé").toLowerCase()}${s.flagged ? " · signalée" : ""}`;
    default:
      return "pas encore jouée";
  }
}

/** Progression d'un exercice : charges des semaines passées, plus la meilleure charge saisie cette semaine. */
export function loadSeries(id: string, loads: Record<string, number[]>, sessions: Session[], from: IsoDate, assisted = false): number[] {
  const series = (loads[id] ?? []).slice();
  const week: number[] = [];
  for (const s of sessions) {
    if (s.status !== "terminee" || !s.plan || !s.log || s.date < from) continue;
    s.plan.items.forEach((it, k) => {
      if (it.exerciseId !== id) return;
      for (const q of s.log![k] ?? []) if (q.done && !q.warmup) week.push(q.weightKg ?? 0);
    });
  }
  if (week.length && series.length) series.push(hardestOf({ assisted }, week));
  return series;
}

/** Citation de l'excuse, avec les mots de la personne. */
export function excuseQuote(reason: string, text?: string): string {
  switch (reason) {
    case "Report au lendemain":
      return "J'irai demain.";
    case "Fatigue":
      return "Je suis crevé.";
    case "Manque de temps":
      return "Pas le temps.";
    case "Manque de motivation":
      return "Pas envie.";
    default:
      return text ?? reason;
  }
}
