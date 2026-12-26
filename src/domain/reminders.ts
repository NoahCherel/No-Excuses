import { addDays, addMinutes, instant, instantDate, instantTime, isBefore, timeToMinutes, weekday } from "./dates";
import { formatTime } from "./format";
import { materializeWeek } from "./program";
import { isHeld } from "./status";
import { sortSessions } from "./today";
import type { Frequency, HourMinute, Instant, IsoDate, NotificationSettings, PausePeriod, ProgramDay, ReminderKey, ReminderStep, Session } from "./types";

/**
 * Relances (docs/BRIEF.md, « Réglage des notifications » et « Notifications à maquetter »).
 * La frise pilote les envois : une relance coupée, tombée dans la plage silencieuse ou un jour sans
 * notification ne part pas. Rien au-delà de la fréquence maximale.
 */

export function inQuietHours(time: HourMinute, from: HourMinute, to: HourMinute): boolean {
  const t = timeToMinutes(time);
  const a = timeToMinutes(from);
  const b = timeToMinutes(to);
  if (a === b) return false;
  return a < b ? t >= a && t < b : t >= a || t < b;
}

export interface SendContext {
  settings: NotificationSettings;
  paused: boolean;
  /** Durée habituelle d'une séance : elle fixe l'heure où une séance sans réponse passe manquée. */
  durationMin?: number;
}

/**
 * Minutes après l'heure prévue où part une relance. La dernière part avant que la séance passe manquée,
 * le bilan pas avant qu'elle passe À valider (T + durée + 30 min).
 */
export function offsetOf(step: ReminderStep, durationMin = 60): number {
  if (step.key === "derniere") return Math.min(step.offsetMin, durationMin);
  if (step.key === "bilan") return Math.max(step.offsetMin, durationMin + 30);
  return step.offsetMin;
}

/** Contrôles communs (permission, pause, jour coupé, plage silencieuse). */
export function canSendAt(at: Instant, ctx: SendContext, allowPaused = false): boolean {
  const s = ctx.settings;
  if (!s.enabled || s.permission !== "granted" || (!allowPaused && ctx.paused)) return false;
  if (s.mutedWeekdays.includes(weekday(instantDate(at)))) return false;
  return !inQuietHours(instantTime(at), s.quietFrom, s.quietTo);
}

/** Une relance donnée part-elle à cet instant ? */
export function canSend(key: ReminderKey, at: Instant, ctx: SendContext): boolean {
  const s = ctx.settings;
  if (!canSendAt(at, ctx)) return false;
  const step = s.scenario.find((r) => r.key === key);
  if (step && !step.enabled) return false;
  if (key === "bilan" && !s.sessionRecap) return false;
  return true;
}

/** Bilan du dimanche soir : uniquement si le réglage est actif et le créneau ouvert. */
export function canSendSunday(at: Instant, ctx: SendContext): boolean {
  return ctx.settings.sundayRecap && canSendAt(at, ctx);
}

/** Veille de reprise de pause : la seule notification autorisée pendant une pause. */
export function canSendPauseEve(at: Instant, ctx: SendContext): boolean {
  return canSendAt(at, ctx, true);
}

/** Séance du matin : son rappel tomberait dans la plage silencieuse. Sans la veille, elle passerait manquée sans un mot. */
function reminderSilenced(s: Session, settings: NotificationSettings): boolean {
  const step = settings.scenario.find((r) => r.key === "rappel");
  if (!step?.enabled || settings.mutedWeekdays.includes(weekday(s.date))) return false;
  return inQuietHours(instantTime(addMinutes(instant(s.date, s.time), step.offsetMin)), settings.quietFrom, settings.quietTo);
}

/** Déplacer une relance de quelques minutes, sans sortir de ses bornes : l'écart à enregistrer. */
export function shiftStep(step: ReminderStep, delta: number, durationMin = 60): number {
  const min = step.key === "bilan" ? durationMin + 30 : -120;
  const max = step.key === "derniere" ? durationMin : Math.max(120, durationMin + 60);
  return Math.min(Math.max(offsetOf(step, durationMin) + delta, min), max);
}

/** Quand part la première relance d'une séance : « à 18 h », « la veille à 20 h », ou null si aucune ne part. */
export function reminderWhen(s: Session, settings: NotificationSettings): string | null {
  const step = settings.scenario.find((r) => r.key === "rappel");
  if (!step) return null;
  const at = addMinutes(instant(s.date, s.time), step.offsetMin);
  if (canSend("rappel", at, { settings, paused: false })) return `à ${formatTime(instantTime(at))}`;
  const eve = `${addDays(s.date, -1)}T20:00`;
  return reminderSilenced(s, settings) && canSendAt(eve, { settings, paused: false }) ? "la veille à 20 h" : null;
}

export interface EveReminder {
  session: Session;
  /** Son rappel du jour même ne partira pas : la veille le remplace. */
  silenced: boolean;
}

/**
 * Relance de la veille, à 20 h, pour une séance de demain encore prévue : en fréquence Soutenue, s'il l'a demandée, ou quand le rappel
 * du jour même tomberait dans la plage silencieuse (séance du matin).
 * Le programme ne sert que si la semaine de demain n'existe pas encore : une séance excusée,
 * reportée ou déplacée ne revient jamais par lui.
 */
export function eveReminder(
  sessions: Session[],
  program: ProgramDay[],
  pauses: PausePeriod[],
  day: IsoDate,
  opts: { frequency: Frequency; settings: NotificationSettings; signupDate?: IsoDate },
): EveReminder | null {
  const tomorrow = addDays(day, 1);
  const list = sortSessions(materializeWeek(program, sessions, `${tomorrow}T00:00`, pauses, opts.signupDate).filter((s) => s.date === tomorrow && s.status === "prevue"));
  for (const session of list) {
    const silenced = reminderSilenced(session, opts.settings);
    if (silenced || session.eve || opts.frequency === "soutenue") return { session, silenced };
  }
  return null;
}

export interface SentReminder {
  key: ReminderKey;
  at: Instant;
}

/**
 * Relances déjà parties pour une séance, à `now`. Elles s'arrêtent à la première réponse.
 * Le bilan ne part que pour une séance confirmée ou en cours, devenue À valider.
 */
export function sentReminders(s: Session, now: Instant, ctx: SendContext): SentReminder[] {
  const start = instant(s.date, s.time);
  const stop = s.status === "prevue" || (s.status === "manquee" && s.autoMissed && !s.answeredAt) ? null : s.answeredAt ?? null;
  const steps = ctx.settings.scenario
    .filter((r) => r.key !== "bilan")
    .slice()
    .sort((a, b) => a.offsetMin - b.offsetMin);
  const out: SentReminder[] = [];
  for (const r of steps) {
    const at = addMinutes(start, offsetOf(r, ctx.durationMin));
    if (isBefore(now, at)) continue;
    if (stop && !isBefore(at, stop)) continue;
    if (!canSend(r.key, at, ctx)) continue;
    out.push({ key: r.key, at });
  }
  const bilan = ctx.settings.scenario.find((r) => r.key === "bilan");
  if (bilan && s.status === "a_valider") {
    const at = addMinutes(start, offsetOf(bilan, ctx.durationMin));
    if (!isBefore(now, at) && canSend("bilan", at, ctx)) out.push({ key: "bilan", at });
  }
  return out.slice(0, ctx.settings.maxPerDay);
}

export type Intensity = NotificationSettings["intensity"] | "perso";

const INTENSITY: Record<NotificationSettings["intensity"], ReminderKey[]> = {
  legere: ["rappel", "bilan"],
  normale: ["rappel", "confirmation", "relance", "derniere", "bilan"],
  insistante: ["rappel", "confirmation", "relance", "insist", "derniere", "bilan"],
};

/** Légère : rappel et bilan. Normale : tout le scénario. Insistante : une relance de plus à T + 30 min. */
export function applyIntensity(scenario: ReminderStep[], intensity: NotificationSettings["intensity"]): ReminderStep[] {
  return scenario.map((r) => ({ ...r, enabled: INTENSITY[intensity].includes(r.key) }));
}

export function intensityOf(scenario: ReminderStep[]): Intensity {
  const on = scenario.filter((r) => r.enabled).map((r) => r.key).sort().join();
  const hit = (Object.keys(INTENSITY) as NotificationSettings["intensity"][]).find((k) => INTENSITY[k].slice().sort().join() === on);
  return hit ?? "perso";
}

/** Relances actives au-delà de la fréquence maximale : les dernières ne partiront pas. */
export function overDailyMax(settings: NotificationSettings): boolean {
  return settings.scenario.filter((r) => r.enabled).length > settings.maxPerDay;
}

/** Identifiants stables des traces écrites à la fois par l'app et par le serveur : une seule reste dans le fil. */
export const reminderId = (sessionId: string, key: string) => `r-${sessionId}-${key}`;
export const missedCardId = (sessionId: string) => `a-${sessionId}-manquee`;

/**
 * Cartes « Séance manquée » devenues fausses : la séance a été validée sur l'appareil (hors ligne, à la salle)
 * pendant que le serveur la notait manquée. Elles sont retirées du fil.
 */
export function staleMissedCards(sessions: Session[], thread: { id: string }[]): string[] {
  const held = new Set(sessions.filter((s) => isHeld(s.status)).map((s) => missedCardId(s.id)));
  return thread.filter((t) => held.has(t.id)).map((t) => t.id);
}
