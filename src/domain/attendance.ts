import { addDays, daysBetween, instantDate, weekday, weekStart } from "./dates";
import { isFailed, isHeld, isOpen } from "./status";
import type { CalendarContext, Instant, IsoDate, Session, Weekday } from "./types";

/** Règles de calcul (docs/BRIEF.md, « Règles de calcul et de comportement »). */

const inRange = (date: IsoDate, from: IsoDate, to: IsoDate) =>
  daysBetween(from, date) >= 0 && daysBetween(date, to) >= 0;

export interface AttendanceCount {
  held: number;
  failed: number;
  excused: number;
  /** Séances comptabilisées : tenues + ratées. */
  counted: number;
  /** Part tenue, de 0 à 100, ou null si rien n'est encore comptabilisé. */
  rate: number | null;
}

/**
 * Assiduité = terminées ÷ (prévues − excusées), sur les seules séances dont l'issue est connue.
 * Une trace de report ne compte pas : c'est la séance recréée qui compte, là où elle tombe.
 */
export function attendance(sessions: Session[], from: IsoDate, to: IsoDate): AttendanceCount {
  let held = 0;
  let failed = 0;
  let excused = 0;
  for (const s of sessions) {
    if (!inRange(s.date, from, to)) continue;
    if (isHeld(s.status)) held++;
    else if (isFailed(s.status)) failed++;
    else if (s.status === "excusee") excused++;
  }
  const counted = held + failed;
  return { held, failed, excused, counted, rate: counted ? (held / counted) * 100 : null };
}

/**
 * Assiduité sur les N dernières semaines écoulées, plus ce qui est déjà joué dans la semaine en cours.
 * Tant que la semaine en cours n'a aucune issue connue, on retombe sur les N semaines pleines.
 */
export function attendanceWindow(sessions: Session[], now: Instant, weeks: number): AttendanceCount {
  const today = instantDate(now);
  return attendance(sessions, addDays(weekStart(today), -7 * weeks), today);
}

export interface AttendanceTrend {
  recent: number | null;
  previous: number | null;
  /** Écart en points entre les pourcentages arrondis affichés. */
  delta: number | null;
}

/** Tendance des 4 dernières semaines par rapport aux 4 précédentes (« + 33 points »). */
export function attendanceTrend(sessions: Session[], now: Instant, weeks = 4): AttendanceTrend {
  const today = instantDate(now);
  const cut = addDays(weekStart(today), -7 * weeks);
  const recent = attendance(sessions, cut, today).rate;
  const previous = attendance(sessions, addDays(cut, -7 * weeks), addDays(cut, -1)).rate;
  const delta = recent === null || previous === null ? null : Math.round(recent) - Math.round(previous);
  return { recent, previous, delta };
}

export type RegularityKey = "regulier" | "fragile" | "decrochage";

export interface Regularity {
  key: RegularityKey;
  label: "Régulier" | "Fragile" | "En décrochage";
}

/** Régulier à partir de 85 %, Fragile de 60 à 84 %, En décrochage sous 60 %. */
export function regularity(rate: number): Regularity {
  const pct = Math.round(rate);
  if (pct >= 85) return { key: "regulier", label: "Régulier" };
  if (pct >= 60) return { key: "fragile", label: "Fragile" };
  return { key: "decrochage", label: "En décrochage" };
}

/** Indicateur de régularité : assiduité des 4 dernières semaines. */
export function regularityNow(sessions: Session[], now: Instant): Regularity | null {
  const rate = attendanceWindow(sessions, now, 4).rate;
  return rate === null ? null : regularity(rate);
}

function inPause(date: IsoDate, ctx: CalendarContext): boolean {
  return ctx.pauses.some((p) => inRange(date, p.from, p.to));
}

/** Objectif hebdomadaire en vigueur : une modification s'applique à partir de son lundi. */
export function baseGoal(week: IsoDate, ctx: CalendarContext): number {
  const changes = ctx.goals.filter((g) => daysBetween(g.from, week) >= 0).sort((a, b) => daysBetween(b.from, a.from));
  return changes.at(-1)?.goal ?? ctx.program.length;
}

export interface WeekGoal {
  goal: number;
  /** Semaine entièrement en pause : ne compte ni dans l'assiduité ni dans la série. */
  paused: boolean;
  /** Semaine antérieure à l'inscription. */
  beforeSignup: boolean;
}

/**
 * Objectif d'une semaine. Semaine d'inscription : les séances restantes au programme ; le jour même ne compte
 * que si sa séance existe (inscrit après l'heure, elle n'a jamais été créée).
 * Les jours du programme en pause et les séances excusées réduisent l'objectif.
 */
export function weekGoal(week: IsoDate, sessions: Session[], ctx: CalendarContext): WeekGoal {
  const monday = weekStart(week);
  const signupWeek = weekStart(ctx.signupDate);
  if (daysBetween(signupWeek, monday) < 0) return { goal: 0, paused: false, beforeSignup: true };

  const days = ctx.program.map((p) => addDays(monday, p.weekday));
  const live = days.filter((d) => !inPause(d, ctx));
  const paused = days.length > 0 && live.length === 0;

  let goal = monday === signupWeek
    ? Math.min(baseGoal(monday, ctx), live.filter((d) => d > ctx.signupDate || (d === ctx.signupDate && sessions.some((s) => s.date === d && !s.extra))).length)
    : baseGoal(monday, ctx) - (days.length - live.length);

  const excused = sessions.filter((s) => s.status === "excusee" && inRange(s.date, monday, addDays(monday, 6))).length;
  goal = Math.max(0, goal - excused);
  return { goal, paused, beforeSignup: false };
}

export type WeekState = "atteint" | "en_cours" | "compromis" | "rate" | "pause" | "neutre";

export interface WeekSummary {
  weekStart: IsoDate;
  goal: number;
  held: number;
  failed: number;
  excused: number;
  reported: number;
  /** Séances encore ouvertes (prévue, confirmée, en cours, à valider). */
  open: number;
  achieved: boolean;
  state: WeekState;
}

/**
 * Bilan d'une semaine. Une séance exceptionnelle compte comme prévue et peut dépasser l'objectif (« 4 sur 3 »).
 * Une séance reportée compte dans la semaine où elle est finalement tenue ; la semaine d'origine garde son objectif.
 */
export function weekSummary(week: IsoDate, sessions: Session[], ctx: CalendarContext, now: Instant): WeekSummary {
  const monday = weekStart(week);
  const sunday = addDays(monday, 6);
  const { goal, paused, beforeSignup } = weekGoal(monday, sessions, ctx);
  const list = sessions.filter((s) => inRange(s.date, monday, sunday));
  const held = list.filter((s) => isHeld(s.status)).length;
  const failed = list.filter((s) => isFailed(s.status)).length;
  const excused = list.filter((s) => s.status === "excusee").length;
  const reported = list.filter((s) => s.status === "reportee").length;
  const open = list.filter((s) => isOpen(s.status)).length;
  const achieved = goal > 0 && held >= goal;
  const finished = daysBetween(sunday, instantDate(now)) > 0;

  let state: WeekState;
  if (paused) state = "pause";
  else if (beforeSignup || goal === 0) state = "neutre";
  else if (achieved) state = "atteint";
  else if (finished) state = "rate";
  else if (held + open < goal) state = "compromis";
  else state = "en_cours";

  return { weekStart: monday, goal, held, failed, excused, reported, open, achieved, state };
}

/** Lundis de la semaine d'inscription jusqu'à la semaine de `now`, dans l'ordre. */
export function weeksSinceSignup(ctx: CalendarContext, now: Instant): IsoDate[] {
  const out: IsoDate[] = [];
  const last = weekStart(instantDate(now));
  for (let w = weekStart(ctx.signupDate); daysBetween(w, last) >= 0; w = addDays(w, 7)) out.push(w);
  return out;
}

/** Fréquence moyenne : séances tenues par semaine écoulée hors pause, sur les N dernières semaines. */
export function averagePerWeek(sessions: Session[], ctx: CalendarContext, now: Instant, weeks: number): number | null {
  const current = weekStart(instantDate(now));
  let held = 0;
  let counted = 0;
  for (let i = weeks; i >= 1; i--) {
    const w = addDays(current, -7 * i);
    const s = weekSummary(w, sessions, ctx, now);
    if (s.state === "pause" || weekGoal(w, sessions, ctx).beforeSignup) continue;
    held += s.held;
    counted++;
  }
  return counted ? held / counted : null;
}

export interface WeekdayHold {
  weekday: Weekday;
  held: number;
  total: number;
}

/**
 * Séances tenues le jour prévu, par jour du programme. On regarde les séances d'origine
 * (ni recréées par un report, ni exceptionnelles) dont l'issue est connue, hors excusées.
 */
export function heldOnPlannedDay(sessions: Session[], from: IsoDate, to: IsoDate, days: Weekday[]): WeekdayHold[] {
  const originals = sessions.filter(
    (s) => inRange(s.date, from, to) && !s.reportedFrom && !s.extra && !isOpen(s.status) && s.status !== "excusee",
  );
  return days.map((d) => {
    const list = originals.filter((s) => weekday(s.date) === d);
    return { weekday: d, held: list.filter((s) => isHeld(s.status)).length, total: list.length };
  });
}
