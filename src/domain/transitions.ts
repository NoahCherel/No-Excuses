import { addMinutes, instant, isBefore, minutesBetween, toMinutes } from "./dates";
import type {
  ConstraintMotive,
  ExcuseReason,
  Feel,
  HourMinute,
  Instant,
  IsoDate,
  Session,
  SessionStatus,
} from "./types";

/**
 * Transitions de statut (docs/BRIEF.md, « Statuts de séance et règles »).
 * T = heure prévue. Les délais supposent une durée habituelle de 1 h et suivent la durée réglée dans le profil.
 */

export const DEFAULT_DURATION_MIN = 60;
/** 24 h : délai de validation, de correction et de verrouillage. */
export const DAY_MIN = 1440;

export interface Timing {
  durationMin: number;
}

const DEFAULT_TIMING: Timing = { durationMin: DEFAULT_DURATION_MIN };

export function sessionStart(s: Pick<Session, "date" | "time">): Instant {
  return instant(s.date, s.time);
}

/** T + 1 h 30 pour une durée de 1 h : sans réponse, Prévue devient Manquée, Confirmée devient À valider. */
export function noShowDeadline(s: Session, timing: Timing = DEFAULT_TIMING): Instant {
  return addMinutes(sessionStart(s), timing.durationMin + 30);
}

/** 3 h après l'arrivée pour une durée de 1 h : sans fin signalée, En cours devient À valider. */
export function inProgressDeadline(s: Session, timing: Timing = DEFAULT_TIMING): Instant | null {
  return s.arrivedAt ? addMinutes(s.arrivedAt, timing.durationMin + 120) : null;
}

/** Une séance passée ne se modifie plus au-delà de 24 h. */
export function lockDeadline(s: Session, timing: Timing = DEFAULT_TIMING): Instant {
  const base = [noShowDeadline(s, timing), s.missedAt, s.endedAt]
    .filter((x): x is Instant => !!x)
    .reduce((a, b) => (isBefore(a, b) ? b : a));
  return addMinutes(base, DAY_MIN);
}

export function isLocked(s: Session, now: Instant, timing: Timing = DEFAULT_TIMING): boolean {
  return !isBefore(now, lockDeadline(s, timing));
}

export type SessionEvent =
  | { type: "confirmer" }
  | { type: "reporter"; to: { date: IsoDate; time: HourMinute }; reason: ExcuseReason; reasonText?: string }
  | { type: "abandonner"; reason: ExcuseReason; reasonText?: string }
  | { type: "excuser"; motive: ConstraintMotive; detail?: string }
  | { type: "arriver" }
  | { type: "terminer"; feel?: Feel; note?: string }
  | { type: "declarer_faite"; durationMin?: number; feel?: Feel; note?: string }
  | { type: "declarer_non_faite" }
  | { type: "corriger_faite"; durationMin?: number; feel?: Feel; note?: string }
  | { type: "corriger_excusee"; motive: ConstraintMotive; detail?: string }
  | { type: "donner_raison"; reason: ExcuseReason; reasonText?: string };

export type TransitionError =
  | "transition_interdite"
  | "raison_requise"
  | "texte_requis"
  | "motif_requis"
  | "delai_depasse";

export type TransitionResult = { ok: true; session: Session } | { ok: false; error: TransitionError };

/** Statuts de départ autorisés pour chaque événement. */
const FROM: Record<SessionEvent["type"], readonly SessionStatus[]> = {
  confirmer: ["prevue"],
  reporter: ["prevue", "confirmee"],
  abandonner: ["prevue", "confirmee"],
  excuser: ["prevue", "confirmee"],
  arriver: ["confirmee"],
  terminer: ["en_cours"],
  declarer_faite: ["a_valider"],
  declarer_non_faite: ["a_valider"],
  corriger_faite: ["manquee"],
  corriger_excusee: ["manquee"],
  donner_raison: ["manquee"],
};

export function allowedEvents(status: SessionStatus): SessionEvent["type"][] {
  return (Object.keys(FROM) as SessionEvent["type"][]).filter((k) => FROM[k].includes(status));
}

function reasonError(reason: ExcuseReason | undefined, text: string | undefined): TransitionError | null {
  if (!reason) return "raison_requise";
  if (reason === "Autre" && !text?.trim()) return "texte_requis";
  return null;
}

const ok = (session: Session): TransitionResult => ({ ok: true, session });
const fail = (error: TransitionError): TransitionResult => ({ ok: false, error });

export function transition(
  s: Session,
  event: SessionEvent,
  now: Instant,
  timing: Timing = DEFAULT_TIMING,
): TransitionResult {
  if (!FROM[event.type].includes(s.status)) return fail("transition_interdite");

  switch (event.type) {
    case "confirmer":
      return ok({ ...s, status: "confirmee", confirmedAt: now, answeredAt: s.answeredAt ?? now });

    case "reporter": {
      const err = reasonError(event.reason, event.reasonText);
      if (err) return fail(err);
      return ok({
        ...s,
        status: "reportee",
        reportedTo: event.to,
        reportedAt: now,
        answeredAt: s.answeredAt ?? now,
        reason: event.reason,
        reasonText: event.reasonText,
      });
    }

    case "abandonner": {
      const err = reasonError(event.reason, event.reasonText);
      if (err) return fail(err);
      return ok({ ...s, status: "abandonnee", reason: event.reason, reasonText: event.reasonText, answeredAt: s.answeredAt ?? now });
    }

    case "excuser":
      if (!event.motive) return fail("motif_requis");
      return ok({ ...s, status: "excusee", motive: event.motive, motiveDetail: event.detail, answeredAt: s.answeredAt ?? now });

    case "arriver":
      return ok({ ...s, status: "en_cours", arrivedAt: now });

    case "terminer":
      return ok({
        ...s,
        status: "terminee",
        proof: "direct",
        endedAt: now,
        durationMin: s.arrivedAt ? Math.max(1, minutesBetween(s.arrivedAt, now)) : timing.durationMin,
        feel: event.feel,
        note: event.note,
      });

    case "declarer_faite":
      return ok({
        ...s,
        status: "terminee",
        proof: "apres",
        durationMin: event.durationMin ?? timing.durationMin,
        feel: event.feel,
        note: event.note,
      });

    case "declarer_non_faite":
      return ok({ ...s, status: "manquee", autoMissed: false, missedAt: now });

    case "corriger_faite":
      if (!canCorrect(s, now)) return fail("delai_depasse");
      return ok({
        ...s,
        status: "terminee",
        proof: "apres",
        durationMin: event.durationMin ?? timing.durationMin,
        feel: event.feel,
        note: event.note,
      });

    case "corriger_excusee":
      if (!canCorrect(s, now)) return fail("delai_depasse");
      if (!event.motive) return fail("motif_requis");
      return ok({ ...s, status: "excusee", motive: event.motive, motiveDetail: event.detail });

    case "donner_raison": {
      if (isLocked(s, now, timing)) return fail("delai_depasse");
      const err = reasonError(event.reason, event.reasonText);
      if (err) return fail(err);
      return ok({ ...s, lateExcuse: event.reason, lateExcuseText: event.reasonText });
    }
  }
}

/** Une séance Manquée se corrige pendant 24 h. */
export function canCorrect(s: Session, now: Instant): boolean {
  if (s.status !== "manquee" || !s.missedAt) return false;
  return minutesBetween(s.missedAt, now) <= DAY_MIN;
}

/**
 * Transitions automatiques dues au passage du temps, appliquées jusqu'à stabilité.
 * Prévue → Manquée et Confirmée → À valider à T + 1 h 30 ; En cours → À valider 3 h après l'arrivée ;
 * À valider → Manquée sans réponse sous 24 h.
 */
export function advance(s: Session, now: Instant, timing: Timing = DEFAULT_TIMING): Session {
  let cur = s;
  for (;;) {
    const next = step(cur, now, timing);
    if (next === cur) return cur;
    cur = next;
  }
}

function step(s: Session, now: Instant, timing: Timing): Session {
  const reached = (at: Instant) => toMinutes(now) >= toMinutes(at);
  switch (s.status) {
    case "prevue": {
      const at = noShowDeadline(s, timing);
      return reached(at) ? { ...s, status: "manquee", autoMissed: true, missedAt: at } : s;
    }
    case "confirmee": {
      const at = noShowDeadline(s, timing);
      return reached(at) ? { ...s, status: "a_valider", awaitingSince: at } : s;
    }
    case "en_cours": {
      const at = inProgressDeadline(s, timing);
      return at && reached(at) ? { ...s, status: "a_valider", awaitingSince: at } : s;
    }
    case "a_valider": {
      if (!s.awaitingSince) return s;
      const at = addMinutes(s.awaitingSince, DAY_MIN);
      return reached(at) ? { ...s, status: "manquee", autoMissed: true, missedAt: at } : s;
    }
    default:
      return s;
  }
}
