import { weekSummary } from "./attendance";
import { addDays, instantDate, weekStart } from "./dates";
import { isHeld } from "./status";
import { bestStreak, currentStreak } from "./streak";
import type { CalendarContext, Instant, Session } from "./types";

/**
 * Moments forts : quatre événements seulement méritent une animation unique et une phrase du coach.
 * Objectif de la semaine atteint, record de série battu, première séance tenue après une série cassée,
 * et les 10e, 25e, 50e et 100e séances.
 */

export type Milestone =
  | { kind: "objectif"; held: number; goal: number; streak: number }
  | { kind: "record"; weeks: number }
  | { kind: "reprise" }
  | { kind: "palier"; count: number };

export const COUNT_STEPS = [10, 25, 50, 100];

/** Moment fort déclenché par le passage de `before` à `after` (une séance qui vient d'être tenue). */
export function milestoneOf(before: Session[], after: Session[], ctx: CalendarContext, now: Instant): Milestone | null {
  const heldBefore = before.filter((s) => isHeld(s.status)).length;
  const heldAfter = after.filter((s) => isHeld(s.status)).length;
  if (heldAfter <= heldBefore) return null;

  const monday = weekStart(instantDate(now));
  const wBefore = weekSummary(monday, before, ctx, now);
  const wAfter = weekSummary(monday, after, ctx, now);
  const streakAfter = currentStreak(after, ctx, now).weeks;
  const recordBefore = bestStreak(before, ctx, now).weeks;

  if (wAfter.achieved && !wBefore.achieved && streakAfter > Math.max(1, recordBefore)) return { kind: "record", weeks: streakAfter };
  if (wAfter.achieved && !wBefore.achieved) return { kind: "objectif", held: wAfter.held, goal: wAfter.goal, streak: streakAfter };
  const step = COUNT_STEPS.find((n) => heldBefore < n && heldAfter >= n);
  if (step) return { kind: "palier", count: step };

  // Première séance tenue après une série cassée : la semaine précédente a raté son objectif.
  const prev = weekSummary(addDays(monday, -7), after, ctx, now);
  if (wBefore.held === 0 && wAfter.held === 1 && prev.state === "rate") return { kind: "reprise" };
  return null;
}

/** La phrase du coach : sobre, sans s'enthousiasmer. */
export function milestoneLine(m: Milestone): string {
  switch (m.kind) {
    case "objectif":
      return m.streak >= 2 ? `${m.held} sur ${m.goal}. ${m.streak} semaines de suite. Ce n'est plus un coup de chance.` : `${m.held} sur ${m.goal}. Semaine tenue. C'est ce que tu avais signé.`;
    case "record":
      return `${m.weeks} semaines de suite. Ton record. Personne ne te l'a donné.`;
    case "reprise":
      return "La série était cassée. Tu es revenu. C'est la seule chose qui compte.";
    case "palier":
      return `${m.count}e séance tenue. ${m.count} fois, tu y es allé. Continue.`;
  }
}

export function milestoneTitle(m: Milestone): string {
  switch (m.kind) {
    case "objectif":
      return `${m.held} sur ${m.goal}`;
    case "record":
      return `${m.weeks} semaines`;
    case "reprise":
      return "De retour";
    case "palier":
      return `${m.count}e séance`;
  }
}
