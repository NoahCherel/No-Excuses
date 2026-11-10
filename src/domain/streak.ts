import { addDays, instant, instantDate, weekStart } from "./dates";
import { isFailed, isHeld } from "./status";
import { weekSummary, weeksSinceSignup, type WeekSummary } from "./attendance";
import type { CalendarContext, Instant, IsoDate, Session } from "./types";

/**
 * Série = semaines consécutives avec l'objectif atteint.
 * Une semaine en pause ou sans objectif (tout excusé) ne compte pas et ne casse pas la série.
 * La semaine en cours n'entre dans la série que lorsqu'elle est atteinte.
 */

export interface Streak {
  weeks: number;
  /** Lundi de la première semaine. */
  from: IsoDate | null;
  /** Dimanche de la dernière semaine. */
  to: IsoDate | null;
}

const EMPTY: Streak = { weeks: 0, from: null, to: null };

function summaries(sessions: Session[], ctx: CalendarContext, now: Instant): WeekSummary[] {
  return weeksSinceSignup(ctx, now).map((w) => weekSummary(w, sessions, ctx, now));
}

const skipped = (w: WeekSummary) => w.state === "pause" || w.state === "neutre";

export function currentStreak(sessions: Session[], ctx: CalendarContext, now: Instant): Streak {
  const weeks = summaries(sessions, ctx, now);
  const current = weekStart(instantDate(now));
  let count = 0;
  let from: IsoDate | null = null;
  let to: IsoDate | null = null;
  for (let i = weeks.length - 1; i >= 0; i--) {
    const w = weeks[i]!;
    if (skipped(w)) continue;
    if (w.weekStart === current && !w.achieved) continue;
    if (!w.achieved) break;
    count++;
    from = w.weekStart;
    to ??= addDays(w.weekStart, 6);
  }
  return count ? { weeks: count, from, to } : EMPTY;
}

export function bestStreak(sessions: Session[], ctx: CalendarContext, now: Instant): Streak {
  const weeks = summaries(sessions, ctx, now);
  const current = weekStart(instantDate(now));
  let best = EMPTY;
  let run = EMPTY;
  for (const w of weeks) {
    if (skipped(w)) continue;
    if (w.weekStart === current && !w.achieved) continue;
    if (!w.achieved) {
      run = EMPTY;
      continue;
    }
    run = { weeks: run.weeks + 1, from: run.from ?? w.weekStart, to: addDays(w.weekStart, 6) };
    if (run.weeks > best.weeks) best = run;
  }
  return best;
}

export interface Consecutive {
  count: number;
  /** Date de la première séance de la suite. */
  since: IsoDate | null;
}

/**
 * Séances d'affilée : séances tenues sans manquée ni abandon entre elles.
 * Les excusées et les traces de report ne cassent pas la suite.
 */
export function consecutiveSessions(sessions: Session[]): Consecutive {
  const closed = sessions
    .filter((s) => isHeld(s.status) || isFailed(s.status))
    .sort((a, b) => instant(a.date, a.time).localeCompare(instant(b.date, b.time)));
  let count = 0;
  let since: IsoDate | null = null;
  for (let i = closed.length - 1; i >= 0; i--) {
    const s = closed[i]!;
    if (isFailed(s.status)) break;
    count++;
    since = s.date;
  }
  return { count, since };
}
