import { addDays, addMinutes, instant, instantDate, instantTime, isBefore, timeToMinutes, weekday } from "./dates";
import { materializeWeek } from "./program";
import { isHeld } from "./status";
import type { HourMinute, Instant, IsoDate, NotificationSettings, PausePeriod, ProgramDay, ReminderKey, ReminderStep, Session } from "./types";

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

/**
 * Séance de demain pour la relance de la veille (fréquence Soutenue), seulement si elle est encore prévue.
 * Le programme ne sert que si la semaine de demain n'existe pas encore : une séance excusée,
 * reportée ou déplacée ne revient jamais par lui.
 */
export function eveSession(sessions: Session[], program: ProgramDay[], pauses: PausePeriod[], day: IsoDate, signupDate?: IsoDate): Session | undefined {
  const tomorrow = addDays(day, 1);
  return materializeWeek(program, sessions, `${tomorrow}T00:00`, pauses, signupDate).find((s) => s.date === tomorrow && s.status === "prevue");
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
    const at = addMinutes(start, r.offsetMin);
    if (isBefore(now, at)) continue;
    if (stop && !isBefore(at, stop)) continue;
    if (!canSend(r.key, at, ctx)) continue;
    out.push({ key: r.key, at });
  }
  const bilan = ctx.settings.scenario.find((r) => r.key === "bilan");
  if (bilan && s.status === "a_valider") {
    const at = addMinutes(start, bilan.offsetMin);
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
