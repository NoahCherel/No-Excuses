import { addDays, addMinutes, instant, instantDate, instantTime, isBefore, minutesBetween, minutesToTime, timeToMinutes, weekStart } from "./dates";
import { isHeld, isOpen } from "./status";
import type { HourMinute, Instant, IsoDate, Session } from "./types";

/** Lecture de la journée : séance du jour, manquée d'hier, prochaine séance, situation du haut de l'accueil. */

const byTime = (a: Session, b: Session) => instant(a.date, a.time).localeCompare(instant(b.date, b.time));

export function sortSessions(list: Session[]): Session[] {
  return list.slice().sort(byTime);
}

export function weekSessions(sessions: Session[], today: IsoDate): Session[] {
  const monday = weekStart(today);
  const sunday = addDays(monday, 6);
  return sortSessions(sessions.filter((s) => s.date >= monday && s.date <= sunday));
}

/**
 * Séance du jour : la première encore ouverte, sinon la dernière jouée ; une trace de report ne sert qu'en dernier recours.
 * Une séance commencée la veille et pas encore finie reste la séance du moment après minuit.
 */
export function currentSession(sessions: Session[], today: IsoDate): Session | null {
  const late = sessions.find((s) => s.status === "en_cours" && s.date === addDays(today, -1));
  if (late) return late;
  const list = sortSessions(sessions.filter((s) => s.date === today));
  return list.find((s) => isOpen(s.status)) ?? list.filter((s) => s.status !== "reportee").at(-1) ?? list[0] ?? null;
}

/** Séance manquée la veille (pour le constat du lendemain). */
export function yesterdayMissed(sessions: Session[], today: IsoDate): Session | null {
  const y = addDays(today, -1);
  return sessions.find((s) => s.date === y && s.status === "manquee") ?? null;
}

/** Prochaine séance Prévue après `now`, hors séance du jour indiquée. */
export function nextSession(sessions: Session[], now: Instant, exclude?: Session | null): Session | null {
  return (
    sortSessions(sessions).find(
      (s) => s.status === "prevue" && s !== exclude && s.id !== exclude?.id && isBefore(now, instant(s.date, s.time)),
    ) ?? null
  );
}

/** Séance recréée par le report d'une trace. */
export function reportedTarget(sessions: Session[], trace: Session): Session | null {
  return sessions.find((s) => s.reportedFrom === trace.id) ?? null;
}

export type HomeMode =
  | "pause"
  | "premier"
  | "prevue"
  | "confirmee"
  | "en_cours"
  | "a_valider"
  | "terminee"
  | "reportee"
  | "abandonnee"
  | "manquee"
  | "excusee"
  | "objectif"
  | "compromise"
  | "repos";

export interface HomeInput {
  week: Session[];
  current: Session | null;
  missedYesterday: Session | null;
  paused: boolean;
  firstDay: boolean;
  held: number;
  goal: number;
}

/** Le premier jour s'achève à minuit du jour d'inscription, ou dès la première séance tenue. */
export function stillFirstDay(flag: boolean, today: IsoDate, signupDate: IsoDate, sessions: Session[]): boolean {
  return flag && today <= signupDate && !sessions.some((s) => isHeld(s.status));
}

/** Situation du haut de l'accueil (docs/BRIEF.md, « Accueil »). */
export function homeMode(i: HomeInput): HomeMode {
  if (i.paused) return "pause";
  if (i.firstDay) return "premier";
  if (i.held >= i.goal && i.goal > 0 && (!i.current || i.current.status === "terminee")) return "objectif";
  if (i.current) return i.current.status;
  if (i.missedYesterday) return "manquee";
  const open = i.week.filter((s) => isOpen(s.status)).length;
  if (i.week.length && i.held + open < i.goal) return "compromise";
  return "repos";
}

/** Phase de relance d'une séance Prévue : 0 calme, 1 rappel, 2 confirmation, 3 relance, 4 dernière vérification, 5 manquée (T + durée + 30 min). */
export type ReminderPhase = 0 | 1 | 2 | 3 | 4 | 5;

export function reminderPhase(s: Pick<Session, "date" | "time">, now: Instant, durationMin = 60): ReminderPhase {
  const r = minutesBetween(instant(s.date, s.time), now);
  if (r < -90) return 0;
  if (r < -30) return 1;
  if (r < 0) return 2;
  if (r < Math.min(60, durationMin)) return 3;
  if (r < durationMin + 30) return 4;
  return 5;
}

export interface AddOption {
  date: IsoDate;
  time: HourMinute;
}

/**
 * Heure proposée pour une séance ajoutée : 19 h 30 en semaine, 10 h le week-end. Aujourd'hui, jamais une heure passée :
 * 19 h 30, ou en soirée la demi-heure d'après la suivante, jamais après 22 h 30 (null : trop tard).
 */
export function suggestedTime(date: IsoDate, now: Instant): HourMinute | null {
  if (date !== instantDate(now)) return date >= addDays(weekStart(date), 5) ? "10:00" : "19:30";
  const minutes = timeToMinutes(instantTime(now));
  const t = minutes < 1140 ? 1170 : (Math.floor(minutes / 30) + 2) * 30;
  return t > 1350 ? null : minutesToTime(t);
}

/** Créneaux pour une séance exceptionnelle cette semaine : jours libres jusqu'à dimanche. */
export function addOptions(sessions: Session[], now: Instant): AddOption[] {
  const today = instantDate(now);
  const sunday = addDays(weekStart(today), 6);
  const out: AddOption[] = [];
  for (let d = today; d <= sunday; d = addDays(d, 1)) {
    if (sessions.some((s) => s.date === d)) continue;
    const time = suggestedTime(d, now);
    if (time) out.push({ date: d, time });
  }
  return out;
}

/** Limite de correction d'une manquée : 24 h après qu'elle a été notée (T + durée + 30 min quand personne n'a répondu). */
export function correctionDeadline(s: Session, durationMin: number): Instant {
  return addMinutes(s.missedAt ?? addMinutes(instant(s.date, s.time), durationMin + 30), 1440);
}

/**
 * Jours où déclarer une séance faite hors planning : les 7 derniers jours, sans séance ce jour-là,
 * jamais avant l'inscription. Un jour qui a une séance garde ses propres parcours (« En fait, je l'ai faite »).
 */
export function doneDays(sessions: Session[], today: IsoDate, signupDate?: IsoDate): IsoDate[] {
  const out: IsoDate[] = [];
  for (let k = 1; k <= 7; k++) {
    const d = addDays(today, -k);
    if (signupDate && d < signupDate) break;
    if (!sessions.some((s) => s.date === d)) out.push(d);
  }
  return out;
}
