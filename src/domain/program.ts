import { addDays, daysBetween, instant, minutesBetween, weekStart } from "./dates";
import type { HourMinute, Instant, IsoDate, PausePeriod, ProgramDay, Session, Weekday } from "./types";

/**
 * Programme habituel : jours et heures. Une modification vaut pour toutes les séances à venir ;
 * celles à moins de 24 h ne bougent pas.
 */

const sortProgram = (p: ProgramDay[]) => p.slice().sort((a, b) => a.weekday - b.weekday);

/** Une séance « du programme » : prévue, ni exceptionnelle, ni recréée par un report. */
const isProgramSession = (s: Session) => s.status === "prevue" && !s.extra && !s.reportedFrom;

const farEnough = (s: Session, now: Instant) => minutesBetween(now, instant(s.date, s.time)) > 1440;

export interface ProgramChange {
  program: ProgramDay[];
  sessions: Session[];
  /** Première date concernée par le changement. */
  from: IsoDate | null;
}

/** « Toutes les suivantes » : un jour du programme passe à un autre jour (et éventuellement une autre heure). */
export function moveProgramDay(
  program: ProgramDay[],
  sessions: Session[],
  from: Weekday,
  to: Weekday,
  time: HourMinute,
  now: Instant,
): ProgramChange {
  const day = program.find((p) => p.weekday === from);
  if (!day || program.some((p) => p.weekday === to && to !== from)) return { program, sessions, from: null };
  const next = sortProgram(program.map((p) => (p.weekday === from ? { ...p, weekday: to, time } : p)));
  let first: IsoDate | null = null;
  const moved = sessions.map((s) => {
    if (!isProgramSession(s) || !farEnough(s, now)) return s;
    const monday = weekStart(s.date);
    if (daysBetween(monday, s.date) !== from) return s;
    const date = addDays(monday, to);
    if (sessions.some((x) => x.date === date && x.id !== s.id && x.status !== "reportee")) return s;
    if (!first || date < first) first = date;
    return { ...s, date, time };
  });
  // Si aucune séance existante n'a bougé, la semaine en cours garde son créneau : le changement part de la suivante.
  if (!first) {
    let d = addDays(weekStart(now.slice(0, 10)), 7 + to);
    while (minutesBetween(now, instant(d, time)) <= 1440) d = addDays(d, 7);
    first = d;
  }
  return { program: next, sessions: moved, from: first };
}

/** Programme enregistré : les séances à venir (à plus de 24 h) suivent le nouveau programme. */
export function applyProgram(program: ProgramDay[], sessions: Session[], now: Instant, newId: () => string): Session[] {
  const kept = sessions.filter((s) => !(isProgramSession(s) && farEnough(s, now)));
  const monday = weekStart(now.slice(0, 10));
  const created: Session[] = [];
  for (const p of sortProgram(program)) {
    const date = addDays(monday, p.weekday);
    // Identifiant stable, comme materializeWeek : deux appareils créent la même ligne, pas un doublon.
    // Pris par une séance gardée (déplacée dans la semaine) : un identifiant neuf.
    const id = kept.some((x) => x.id === `s-${date}`) ? newId() : `s-${date}`;
    const s: Session = { id, date, time: p.time, status: "prevue", templateId: p.templateId };
    if (!farEnough(s, now)) continue;
    if (kept.some((x) => x.date === date)) continue;
    created.push(s);
  }
  return [...kept, ...created];
}

/**
 * Séances d'une semaine future, déduites du programme (pour l'affichage du calendrier).
 * Les semaines en pause n'en ont pas.
 */
export function plannedWeek(program: ProgramDay[], monday: IsoDate, pauses: PausePeriod[] = []): Session[] {
  return sortProgram(program)
    .map((p) => ({ date: addDays(monday, p.weekday), p }))
    .filter(({ date }) => !pauses.some((x) => date >= x.from && date <= x.to))
    .map(({ date, p }) => ({ id: `prog-${date}`, date, time: p.time, status: "prevue" as const, templateId: p.templateId }));
}

/**
 * Crée les séances de la semaine de `now` si elle n'en a encore aucune (passage à une nouvelle semaine).
 * Identifiants stables (« s-AAAA-MM-JJ ») : l'app et le serveur créent les mêmes séances, sans doublon.
 * Rien n'est créé jusqu'au jour d'inscription inclus : la semaine d'inscription ne compte que les séances restantes.
 */
export function materializeWeek(program: ProgramDay[], sessions: Session[], now: Instant, pauses: PausePeriod[] = [], signupDate?: IsoDate): Session[] {
  const monday = weekStart(now.slice(0, 10));
  const sunday = addDays(monday, 6);
  // Une séance en plus (ajoutée à l'avance) ne compte pas : la semaine du programme reste à créer.
  if (sessions.some((s) => s.date >= monday && s.date <= sunday && !s.extra)) return sessions;
  const ids = new Set(sessions.map((s) => s.id));
  const created = plannedWeek(program, monday, pauses)
    .filter((s) => !signupDate || s.date > signupDate)
    .map((s) => ({ ...s, id: `s-${s.date}` }))
    .filter((s) => !ids.has(s.id));
  return created.length ? [...sessions, ...created] : sessions;
}
