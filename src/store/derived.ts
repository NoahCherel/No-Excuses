import { useMemo } from "react";
import {
  attendanceTrend,
  attendanceWindow,
  regularity,
  weekGoal,
  weekSummary,
  type WeekSummary,
} from "@/domain/attendance";
import { stepKey } from "@/domain/content";
import { addDays, instant, instantDate, isoWeek, weekStart } from "@/domain/dates";
import { capitalize, DAY_LONG, formatTime } from "@/domain/format";
import { bestLoads, historyOf, loadsFromSessions, type History } from "@/domain/progression";
import { withPlanned } from "@/domain/program";
import { weekdayReports } from "@/domain/reports";
import { bestStreak, consecutiveSessions, currentStreak } from "@/domain/streak";
import { currentSession, nextSession, weekSessions, yesterdayMissed } from "@/domain/today";
import { weekday } from "@/domain/dates";
import type { Exercise, Session } from "@/domain/types";
import { calendarOf, useApp, type AppState } from "./app";

/** Chiffres dérivés des séances : tout passe par domain/, rien n'est recalculé dans les composants. */

export interface Stats {
  today: string;
  weekNumber: number;
  week: Session[];
  summary: WeekSummary;
  held: number;
  goal: number;
  current: Session | null;
  missedYesterday: Session | null;
  next: Session | null;
  /** La prochaine, semaines pas encore créées comprises : pour l'annoncer, pas pour l'ouvrir. */
  upcoming: Session | null;
  /** « Mercredi, 19 h 30 » ou « Lundi prochain, 19 h 30 ». */
  nextLong: string | null;
  /** « mercredi » */
  nextDay: string | null;
  attendance8: { held: number; counted: number; rate: number | null };
  trend: number | null;
  regularity: ReturnType<typeof regularity> | null;
  streak: number;
  record: { weeks: number; from: string | null; to: string | null };
  consecutive: { count: number; since: string | null };
  mondays: { reported: number; total: number };
  last8: { label: string; held: number; failed: number; excused: number; paused: boolean }[];
  recent: Session[];
}

export function deriveStats(s: Pick<AppState, "sessions" | "now" | "profile" | "program" | "goals" | "pauses" | "firstDay">): Stats {
  const cal = calendarOf(s);
  const day = instantDate(s.now);
  const monday = weekStart(day);
  const week = weekSessions(s.sessions, day);
  const summary = weekSummary(monday, s.sessions, cal, s.now);
  const goal = Math.max(1, weekGoal(monday, s.sessions, cal).goal || summary.goal);
  const current = currentSession(s.sessions, day);
  const next = nextSession(s.sessions, s.now, current);
  // Les semaines à venir n'existent pas encore : le programme (hors pauses) dit ce qui vient vraiment.
  const upcoming = nextSession(withPlanned(s.program, s.sessions, s.now, addDays(day, 21), s.pauses), s.now, current);
  const later = !!upcoming && upcoming.date > addDays(monday, 6) && upcoming.date > addDays(day, 1);
  const nextLong = upcoming ? `${capitalize(DAY_LONG[weekday(upcoming.date)]!)}${later ? " prochain" : ""}, ${formatTime(upcoming.time)}` : null;
  const att = attendanceWindow(s.sessions, s.now, 8);
  const trend = attendanceTrend(s.sessions, s.now, 4);
  const reg4 = attendanceWindow(s.sessions, s.now, 4).rate;
  const last8 = Array.from({ length: 8 }, (_, i) => {
    const w = addDays(monday, -7 * (8 - i));
    const ws = weekSummary(w, s.sessions, cal, s.now);
    return { label: `S${isoWeek(w)}`, held: ws.held, failed: ws.failed, excused: ws.excused, paused: ws.state === "pause" };
  });
  const recent = s.sessions
    .filter((x) => x.status === "terminee" && instant(x.date, x.time) <= s.now)
    .sort((a, b) => instant(b.date, b.time).localeCompare(instant(a.date, a.time)))
    .slice(0, 3);
  return {
    today: day,
    weekNumber: isoWeek(day),
    week,
    summary,
    held: summary.held,
    goal,
    current,
    missedYesterday: current ? null : yesterdayMissed(s.sessions, day),
    next,
    nextLong,
    nextDay: upcoming ? DAY_LONG[weekday(upcoming.date)]! : null,
    upcoming,
    attendance8: { held: att.held, counted: att.counted, rate: att.rate },
    trend: trend.delta,
    regularity: reg4 === null ? null : regularity(reg4),
    streak: currentStreak(s.sessions, cal, s.now).weeks,
    record: bestStreak(s.sessions, cal, s.now),
    consecutive: consecutiveSessions(s.sessions),
    mondays: weekdayReports(s.sessions, 0, 6),
    last8,
    recent,
  };
}

export function useStats(): Stats {
  const sessions = useApp((s) => s.sessions);
  const now = useApp((s) => s.now);
  const profile = useApp((s) => s.profile);
  const program = useApp((s) => s.program);
  const goals = useApp((s) => s.goals);
  const pauses = useApp((s) => s.pauses);
  const firstDay = useApp((s) => s.firstDay);
  return useMemo(
    () => deriveStats({ sessions, now, profile, program, goals, pauses, firstDay }),
    [sessions, now, profile, program, goals, pauses, firstDay],
  );
}

/* ---------- Charges ---------- */

type LoadState = Pick<AppState, "loads" | "sessions" | "exercises" | "now">;

/** Charges semaine après semaine : celles de la démo, sinon celles des séances saisies. */
export function weeklyLoads(s: LoadState): Record<string, number[]> {
  return Object.keys(s.loads).length ? s.loads : loadsFromSessions(s.sessions, s.exercises, weekStart(instantDate(s.now)));
}

/** Base d'un record : tout ce qui a déjà été tenu, hors la séance en cours. */
export function recordLoads(s: LoadState, exceptId?: string): Record<string, number[]> {
  const out: Record<string, number[]> = { ...s.loads };
  for (const [id, v] of Object.entries(bestLoads(s.sessions, s.exercises, exceptId))) out[id] = [...(out[id] ?? []), ...v];
  return out;
}

/* ---------- Objectifs ---------- */

type LibraryState = Pick<AppState, "exercises" | "coach">;
let libraryCache: { exercises: Exercise[]; steps: Record<string, number> | undefined; value: Exercise[] } | null = null;

/** La bibliothèque, avec le pas de charge réglé par exercice. Même tableau tant que rien ne change. */
export function libraryOf(s: LibraryState): Exercise[] {
  const { steps } = s.coach;
  if (libraryCache?.exercises !== s.exercises || libraryCache.steps !== steps) {
    const value = steps && Object.keys(steps).length ? s.exercises.map((e) => {
            const step = steps[e.id] ?? steps[stepKey(e.equipment)];
            return step ? { ...e, step } : e;
          }) : s.exercises;
    libraryCache = { exercises: s.exercises, steps, value };
  }
  return libraryCache.value;
}

let historyCache: { sessions: Session[]; library: Exercise[]; value: History } | null = null;

/** Tout ce qui a été saisi, par exercice (recalculé seulement quand les séances changent). */
export function exerciseHistory(s: LibraryState & Pick<AppState, "sessions">): History {
  const library = libraryOf(s);
  if (historyCache?.sessions !== s.sessions || historyCache.library !== library) historyCache = { sessions: s.sessions, library, value: historyOf(s.sessions, library) };
  return historyCache.value;
}
