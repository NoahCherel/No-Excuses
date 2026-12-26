import { plain } from "./content";
import { addDays, isoWeek } from "./dates";
import { formatDate } from "./format";
import type { IsoDate, Memory, MemoryCategory } from "./types";

/** Mémoire du coach : ce qui y entre, et ce que l'IA en lit. */

/** Observations envoyées à l'IA : de quoi le connaître sans noyer le reste. */
const SENT = 20;

const flat = (text: string) => plain(text).replace(/[^a-z0-9]+/g, " ").trim();

/** Le même fait, à la casse, aux accents et à la ponctuation près. */
export const sameFact = (a: string, b: string): boolean => flat(a) === flat(b);

/** Rayon où ranger une observation retenue par le coach. */
export function categoryOf(text: string): MemoryCategory {
  const t = flat(text);
  if (/\b(manqu\w+|excuses?|pretextes?|fatigue|flemme|motivation|manque de temps)\b/.test(t)) return "Excuses";
  if (/\b(maison|domicile|chez (lui|elle|soi)|materiel|travail\w*|boulot|horaires?|enfants?|seulement|uniquement|pas de|n a pas|ne peut|deplacements?)\b/.test(t)) return "Contraintes";
  if (/\b(mieux|aime|prefere|marche|motive)\b/.test(t)) return "Ce qui marche";
  return "Habitudes";
}

const COMMITMENT = /^Engagement pour la semaine (\d+) :/;
export const isCommitment = (m: Memory) => COMMITMENT.test(m.text);

const MISSED = /^\S+ \d+(er)? \S+ manquée :/i;
/** « Lun. 9 nov. manquée : fatigue ». */
export const missedFact = (date: IsoDate, reason: string) => `${formatDate(date)} manquée : ${reason}`.replace(/^./, (c) => c.toUpperCase());

/** La séance de ce jour a eu lieu finalement : la mémoire ne dit plus qu'elle a été manquée. */
export const withoutMissed = (list: Memory[], date: IsoDate): Memory[] => list.filter((m) => !m.text.startsWith(missedFact(date, "")));

/** Encore vrai aujourd'hui ? Un engagement vaut une semaine ; une séance manquée est déjà comptée avec les excuses. */
function stillTrue(m: Memory, today: IsoDate): boolean {
  if (MISSED.test(m.text)) return false;
  const week = COMMITMENT.exec(m.text)?.[1];
  return !week || (m.date > addDays(today, -14) && [isoWeek(today), isoWeek(addDays(today, 7))].includes(Number(week)));
}

const said = (m: Memory) => !m.origin.startsWith("Détectée");

/** Ce que l'IA lit, daté et sourcé : ce qu'il a dit lui-même d'abord, puis le plus récent. */
export function memoriesForCoach(list: Memory[], today: IsoDate): string[] {
  return list
    .filter((m) => stillTrue(m, today))
    .sort((a, b) => Number(said(b)) - Number(said(a)) || b.date.localeCompare(a.date))
    .slice(0, SENT)
    .map((m) => `${m.id} | ${m.text} | ${said(m) ? "dit par lui" : "remarqué par toi"}, ${formatDate(m.date)}`);
}
