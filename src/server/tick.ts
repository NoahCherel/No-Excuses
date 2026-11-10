import { MISSED_NEXT_DAY, notificationFor } from "@/coach/lines";
import { addDays, instantDate, instantTime, minutesBetween, timeToMinutes } from "@/domain/dates";
import { formatDate } from "@/domain/format";
import { canSend, sentReminders } from "@/domain/reminders";
import { currentSession, yesterdayMissed } from "@/domain/today";
import { advance } from "@/domain/transitions";
import type { Frequency, Instant, NotificationSettings, Session, ThreadItem } from "@/domain/types";

/**
 * Passage du serveur, toutes les 5 minutes, pour un utilisateur : transitions automatiques
 * (Manquée, À valider) et relances dues. Pur : le serveur n'a qu'à appliquer le résultat.
 */

export interface TickInput {
  now: Instant;
  sessions: Session[];
  notifications: NotificationSettings;
  frequency: Frequency;
  paused: boolean;
  durationMin: number;
  /** Relances déjà parties : « idSéance:clé ». */
  sent: Set<string>;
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
}

/** Une relance en retard de plus de 15 minutes (serveur arrêté, par exemple) n'a plus de sens : on la saute. */
const FRESHNESS_MIN = 15;

export function planTick(input: TickInput, newId: () => string): TickResult {
  const { now } = input;
  const timing = { durationMin: input.durationMin };
  const updates: Session[] = [];
  const thread: ThreadItem[] = [];
  const pushes: Push[] = [];

  const sessions = input.sessions.map((s) => {
    const next = advance(s, now, timing);
    if (next !== s) {
      updates.push(next);
      if (next.status === "manquee" && s.status === "prevue") {
        thread.push({ kind: "action", id: newId(), at: next.missedAt ?? now, status: "manquee", title: "Séance manquée", detail: `${formatDate(next.date)} · sans réponse aux relances` });
      }
    }
    return next;
  });

  const ctx = { settings: input.notifications, paused: input.paused };
  const day = instantDate(now);
  const cur = currentSession(sessions, day);
  if (cur && ["prevue", "confirmee", "en_cours", "a_valider"].includes(cur.status)) {
    for (const r of sentReminders(cur, now, ctx)) {
      const key = `${cur.id}:${r.key}`;
      if (input.sent.has(key) || minutesBetween(r.at, now) > FRESHNESS_MIN) continue;
      const n = notificationFor(r.key, cur, r.at);
      pushes.push({ sessionId: cur.id, key: r.key, title: n.title, body: n.body, url: "/interpellation" });
      thread.push({ kind: "coach", id: newId(), at: r.at, tag: "Relance", text: `${n.title} ${n.body}` });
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
    thread.push({ kind: "coach", id: newId(), at: nine, tag: "Relance", text: `${MISSED_NEXT_DAY.title} ${MISSED_NEXT_DAY.body}` });
  }

  return { updates, thread, pushes };
}

/** Fenêtre de séances utile au passage : avant-hier à demain (le délai « À valider » court 24 h). */
export function tickWindow(now: Instant): { from: string; to: string } {
  const day = instantDate(now);
  return { from: addDays(day, -2), to: addDays(day, 1) };
}
