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

/** Date d'origine d'une séance née du programme (« s-AAAA-MM-JJ »), même déplacée depuis. */
const originOf = (s: Session): IsoDate | null => (s.extra || s.reportedFrom ? null : (/^s-(\d{4}-\d{2}-\d{2})$/.exec(s.id)?.[1] ?? null));

const inWeek = (date: IsoDate, monday: IsoDate) => date >= monday && date <= addDays(monday, 6);

/**
 * La semaine a déjà reçu les séances de son programme. Une séance en plus, reportée ou déplacée depuis une
 * autre semaine ne compte pas : elle ne doit pas empêcher les autres de naître.
 */
const isBorn = (sessions: Session[], monday: IsoDate) =>
  sessions.some((s) => {
    const origin = originOf(s);
    return origin ? inWeek(origin, monday) : inWeek(s.date, monday) && !s.extra && !s.reportedFrom && !s.moved;
  });

export interface ApplyOptions {
  /** Aucune séance n'est créée pendant une pause. */
  pauses?: PausePeriod[];
  /** Délai minimum avant une séance créée : 24 h, ou 0 à la reprise d'une pause (celle de ce soir revient). */
  noticeMin?: number;
}

/**
 * Programme enregistré : les séances à venir (à plus de 24 h) suivent le nouveau programme, cette semaine et dans
 * les semaines à venir déjà ouvertes. Ce qui était préparé reste : contenu personnalisé, séance déplacée.
 */
export function applyProgram(program: ProgramDay[], sessions: Session[], now: Instant, newId: () => string, opts: ApplyOptions = {}): Session[] {
  const { pauses = [], noticeMin = 1440 } = opts;
  const onDay = (date: IsoDate) => program.some((p) => p.weekday === daysBetween(weekStart(date), date));
  const free = sessions.filter((s) => isProgramSession(s) && farEnough(s, now));
  // Déplacée à la main : elle reste, sauf si son jour d'origine quitte le programme.
  const moved = free.filter((s) => s.moved && onDay(originOf(s) ?? s.date));
  const kept = [...sessions.filter((s) => !free.includes(s)), ...moved];
  const pool = free.filter((s) => !s.moved);

  const current = weekStart(now.slice(0, 10));
  const later = [...new Set(sessions.map((s) => weekStart(s.date)))].filter((w) => w > current && isBorn(sessions, w)).sort();
  const out: Session[] = [];
  for (const monday of [current, ...later]) {
    for (const { date, time, templateId } of plannedWeek(program, monday, pauses)) {
      if (kept.some((x) => x.moved && originOf(x) === date)) continue;
      const soon = minutesBetween(now, instant(date, time)) <= noticeMin;
      const same = pool.find((s) => s.date === date);
      if (same) {
        out.push({ ...same, time: soon ? same.time : time, templateId: same.plan ? same.templateId : templateId });
        continue;
      }
      if (soon || kept.some((x) => x.date === date)) continue;
      // Identifiant stable, comme materializeWeek : deux appareils créent la même ligne, pas un doublon.
      // Pris par une séance gardée ou reprise (déplacée dans la semaine) : un identifiant neuf.
      const id = [...kept, ...pool.filter((x) => onDay(x.date))].some((x) => x.id === `s-${date}`) ? newId() : `s-${date}`;
      out.push({ id, date, time, status: "prevue", templateId });
    }
  }
  return [...kept, ...out];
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

/** Séances du programme qui manquent à une semaine : aucune si elle est déjà née, ni sur un jour déjà pris. */
export function missingSessions(program: ProgramDay[], sessions: Session[], monday: IsoDate, pauses: PausePeriod[] = []): Session[] {
  if (isBorn(sessions, monday)) return [];
  const taken = new Set(sessions.filter((s) => !s.extra && s.status !== "reportee").map((s) => s.date));
  return plannedWeek(program, monday, pauses).filter((s) => !taken.has(s.date));
}

/** Les séances, complétées par celles que le programme prévoit jusqu'à `until` dans les semaines pas encore nées. */
export function withPlanned(program: ProgramDay[], sessions: Session[], now: Instant, until: IsoDate, pauses: PausePeriod[] = []): Session[] {
  const out = sessions.slice();
  for (let w = addDays(weekStart(now.slice(0, 10)), 7); w <= until; w = addDays(w, 7)) out.push(...missingSessions(program, sessions, w, pauses).filter((s) => s.date <= until));
  return out;
}

/**
 * Crée les séances de la semaine de `now` si le programme ne les a pas encore posées (passage à une nouvelle semaine).
 * Identifiants stables (« s-AAAA-MM-JJ ») : l'app et le serveur créent les mêmes séances, sans doublon.
 * Rien n'est créé jusqu'au jour d'inscription inclus : la semaine d'inscription ne compte que les séances restantes.
 */
export function materializeWeek(program: ProgramDay[], sessions: Session[], now: Instant, pauses: PausePeriod[] = [], signupDate?: IsoDate): Session[] {
  const monday = weekStart(now.slice(0, 10));
  const ids = new Set(sessions.map((s) => s.id));
  // Semaine déjà entamée avec une séance venue d'ailleurs : on ne crée que la suite, jamais une séance déjà manquée.
  const started = sessions.some((s) => inWeek(s.date, monday) && !s.extra);
  const created = missingSessions(program, sessions, monday, pauses)
    .filter((s) => !signupDate || s.date > signupDate)
    .filter((s) => !started || minutesBetween(now, instant(s.date, s.time)) > 0)
    .map((s) => ({ ...s, id: `s-${s.date}` }))
    .filter((s) => !ids.has(s.id));
  return created.length ? [...sessions, ...created] : sessions;
}
