import { eveSessionNotification, MISSED_NEXT_DAY, notificationFor, pauseResumeEveNotification, sundayNotification } from "@/coach/lines";
import { weekSummary } from "@/domain/attendance";
import { addDays, instantDate, instantTime, minutesBetween, timeToMinutes, weekday, weekStart } from "@/domain/dates";
import { formatDate } from "@/domain/format";
import { resumeDay, startingPause } from "@/domain/pauses";
import { materializeWeek } from "@/domain/program";
import { canSend, canSendAt, canSendPauseEve, canSendSunday, eveReminder, missedCardId, reminderId, sentReminders } from "@/domain/reminders";
import { currentStreak } from "@/domain/streak";
import { currentSession, yesterdayMissed } from "@/domain/today";
import { advance } from "@/domain/transitions";
import type { CalendarContext, Frequency, GoalChange, Instant, IsoDate, NotificationSettings, PausePeriod, ProgramDay, Session, ThreadItem, Tone } from "@/domain/types";

/**
 * Passage du serveur, toutes les 5 minutes, pour un utilisateur : séances de la semaine créées depuis le
 * programme, transitions automatiques (Manquée, À valider) et relances dues. Pur : le serveur applique le résultat.
 * Les identifiants sont les mêmes que ceux de l'app ouverte : rien n'est écrit en double.
 */

export interface TickInput {
  now: Instant;
  sessions: Session[];
  notifications: NotificationSettings;
  frequency: Frequency;
  paused: boolean;
  /** Date de reprise de la pause en cours (si en pause). */
  pauseUntil?: IsoDate | null;
  durationMin: number;
  /** Relances déjà parties : « idSéance:clé ». */
  sent: Set<string>;
  /** Programme du compte : sans lui, aucune séance n'est créée. */
  program?: ProgramDay[];
  goals?: GoalChange[];
  pauses?: PausePeriod[];
  signupDate?: IsoDate;
  /** Ton du coach, utilisé si notifications.tone est null. */
  tone?: Tone;
  /** Série calculée côté serveur uniquement dans la fenêtre du bilan dominical. */
  streak?: number;
}

export interface Push {
  sessionId: string;
  key: string;
  title: string;
  body: string;
  url: string;
}

export interface TickResult {
  updates: Session[];
  thread: ThreadItem[];
  pushes: Push[];
  /** Vrai si la date de reprise de la pause est atteinte et que le serveur doit lever profiles.pause. */
  clearPause?: boolean;
}

/** Une relance en retard de plus de 15 minutes (serveur arrêté, par exemple) n'a plus de sens : on la saute. */
const FRESHNESS_MIN = 15;

/** Fenêtre du bilan du dimanche soir (dimanche, 19 h 00 à 19 h 15). */
export function isSundayRecapWindow(now: Instant): boolean {
  const day = instantDate(now);
  if (weekday(day) !== 6) return false;
  const min = timeToMinutes(instantTime(now));
  return min >= 1140 && min <= 1140 + FRESHNESS_MIN;
}

/** Série de semaines tenues, utilisée par tick uniquement le dimanche à 19 h. */
export function sundayStreak(sessions: Session[], ctx: CalendarContext, now: Instant): number {
  return currentStreak(sessions, ctx, now).weeks;
}

/** En pause aujourd'hui ? La pause du compte, ou une pause prévue dont le jour est venu. */
export function pauseNow(paused: boolean, until: IsoDate | null, pauses: PausePeriod[], day: IsoDate): { paused: boolean; pauseUntil: IsoDate | null; clearPause: boolean } {
  const clearPause = !!(paused && until && day >= until);
  if (paused && !clearPause) return { paused: true, pauseUntil: until, clearPause };
  const due = startingPause(pauses, day);
  return { paused: !!due, pauseUntil: due ? resumeDay(due) : null, clearPause };
}

export function planTick(input: TickInput): TickResult {
  const { now } = input;
  const day = instantDate(now);
  const timing = { durationMin: input.durationMin };
  const updates: Session[] = [];
  const thread: ThreadItem[] = [];
  const pushes: Push[] = [];

  // Une pause prévue commence sans que l'app soit ouverte ; la pause finit le jour de reprise.
  const { paused, pauseUntil, clearPause } = pauseNow(input.paused, input.pauseUntil ?? null, input.pauses ?? [], day);
  const effectiveTone: Tone = input.notifications.tone ?? input.tone ?? "direct";

  // Nouvelle semaine : les séances naissent du programme, même si l'app n'a pas été ouverte.
  const base = input.program && !paused ? materializeWeek(input.program, input.sessions, now, input.pauses, input.signupDate) : input.sessions;
  const known = new Set(input.sessions);

  const sessions = base.map((s) => {
    const next = advance(s, now, timing);
    if (next !== s || !known.has(s)) {
      updates.push(next);
      if (next.status === "manquee" && s.status === "prevue") {
        thread.push({ kind: "action", id: missedCardId(s.id), at: next.missedAt ?? now, status: "manquee", title: "Séance manquée", detail: `${formatDate(next.date)} · sans réponse aux relances` });
      }
    }
    return next;
  });

  const ctx = { settings: input.notifications, paused, durationMin: input.durationMin };

  // Veille de fin de pause, à 19 h : unique notification autorisée pendant une pause.
  if (paused && pauseUntil && day === addDays(pauseUntil, -1)) {
    const eveAt = `${day}T19:00`;
    const pid = `pause-${pauseUntil}`;
    if (
      timeToMinutes(instantTime(now)) >= 1140 &&
      minutesBetween(eveAt, now) <= FRESHNESS_MIN &&
      !input.sent.has(`${pid}:veille`) &&
      canSendPauseEve(eveAt, ctx)
    ) {
      const n = pauseResumeEveNotification(pauseUntil);
      pushes.push({ sessionId: pid, key: "veille", ...n, url: "/" });
      thread.push({ kind: "coach", id: reminderId(pid, "veille"), at: eveAt, tag: "Relance", text: `${n.title} ${n.body}` });
    }
  }

  const cur = currentSession(sessions, day);
  if (cur && ["prevue", "confirmee", "en_cours", "a_valider"].includes(cur.status)) {
    for (const r of sentReminders(cur, now, ctx)) {
      const key = `${cur.id}:${r.key}`;
      if (input.sent.has(key) || minutesBetween(r.at, now) > FRESHNESS_MIN) continue;
      const n = notificationFor(r.key, cur, r.at, effectiveTone, input.durationMin);
      pushes.push({ sessionId: cur.id, key: r.key, title: n.title, body: n.body, url: "/interpellation" });
      thread.push({ kind: "coach", id: reminderId(cur.id, r.key), at: r.at, tag: "Relance", text: `${n.title} ${n.body}` });
    }
  }

  // Le lendemain d'une manquée, à 9 h (fréquence Normale ou Soutenue).
  const missed = yesterdayMissed(sessions, day);
  const nine = `${day}T09:00`;
  if (
    missed &&
    !cur &&
    input.frequency !== "min" &&
    timeToMinutes(instantTime(now)) >= 540 &&
    minutesBetween(nine, now) <= FRESHNESS_MIN &&
    !input.sent.has(`${missed.id}:hier`) &&
    canSend("relance", nine, ctx)
  ) {
    pushes.push({ sessionId: missed.id, key: "hier", ...MISSED_NEXT_DAY, url: "/coach" });
    thread.push({ kind: "coach", id: reminderId(missed.id, "hier"), at: nine, tag: "Relance", text: `${MISSED_NEXT_DAY.title} ${MISSED_NEXT_DAY.body}` });
  }

  // La veille d'une séance prévue, à 20 h (y compris le dimanche soir pour le lundi) : fréquence Soutenue, ou séance du matin.
  if (!paused) {
    const eve = eveReminder(sessions, input.program ?? [], input.pauses ?? [], day, { frequency: input.frequency, settings: input.notifications, signupDate: input.signupDate });
    const nextSession = eve?.session;
    const eightPm = `${day}T20:00`;
    if (
      nextSession &&
      timeToMinutes(instantTime(now)) >= 1200 &&
      minutesBetween(eightPm, now) <= FRESHNESS_MIN &&
      !input.sent.has(`${nextSession.id}:veille`) &&
      canSendAt(eightPm, ctx)
    ) {
      const n = eveSessionNotification(nextSession, effectiveTone, eve.silenced);
      pushes.push({ sessionId: nextSession.id, key: "veille", ...n, url: "/seances" });
      thread.push({ kind: "coach", id: reminderId(nextSession.id, "veille"), at: eightPm, tag: "Relance", text: `${n.title} ${n.body}` });
    }
  }

  // Bilan du dimanche soir, à 19 h (fréquence Normale ou Soutenue, si activé).
  if (!paused && input.frequency !== "min" && isSundayRecapWindow(now)) {
    const monday = weekStart(day);
    const wid = `w-${monday}`;
    const sevenPm = `${day}T19:00`;
    if (!input.sent.has(`${wid}:dimanche`) && canSendSunday(sevenPm, ctx)) {
      const cal: CalendarContext = {
        signupDate: input.signupDate ?? monday,
        program: input.program ?? [],
        goals: input.goals ?? [],
        pauses: input.pauses ?? [],
      };
      const sum = weekSummary(monday, sessions, cal, now);
      const n = sundayNotification(sum.held, sum.goal, input.streak ?? 0);
      pushes.push({ sessionId: wid, key: "dimanche", ...n, url: "/bilan-hebdo" });
      thread.push({ kind: "coach", id: reminderId(wid, "dimanche"), at: sevenPm, tag: "Relance", text: `${n.title} ${n.body}` });
    }
  }

  return { updates, thread, pushes, ...(clearPause ? { clearPause: true } : {}) };
}

/**
 * Identifiants des séances du programme, cette semaine et la suivante : à charger en plus de la fenêtre. Une séance
 * déplacée hors de la semaine existe toujours ; sans elle, le passage la recréerait et écraserait son déplacement.
 */
export function weekIds(now: Instant): string[] {
  const monday = weekStart(instantDate(now));
  return Array.from({ length: 14 }, (_, i) => `s-${addDays(monday, i)}`);
}

/**
 * Fenêtre de séances utile au passage : d'avant-hier à demain (le délai « À valider » court 24 h),
 * élargie à la semaine en cours pour savoir si ses séances existent déjà.
 */
export function tickWindow(now: Instant): { from: string; to: string } {
  const day = instantDate(now);
  const monday = weekStart(day);
  const from = addDays(day, -2);
  const to = addDays(day, 1);
  const sunday = addDays(monday, 6);
  return { from: from < monday ? from : monday, to: to > sunday ? to : sunday };
}
