import { measureError } from "@/domain/physique";
import type { Measure, MeasureKey } from "@/domain/types";

/**
 * « Je pèse 78,4 kg », « tour de bras 38 cm » : reconnu ici, sans IA. Règle du projet : le poids et les mensurations
 * ne partent jamais à l'IA, ni comme message, ni dans l'historique. Le reste de la phrase, lui, peut y aller.
 */

const NUMBER = "(\\d{2,3}(?:[.,]\\d)?)";
const WEIGHT = [
  new RegExp(`\\bje p[eè]se(?: (?:maintenant|d[ée]sormais|enfin|toujours|environ|encore|ce matin|aujourd'hui))* ${NUMBER}(?: ?(?:kg|kilos?))?(?![\\d,.]*\\d)`, "i"),
  new RegExp(`\\b(?:mon poids|(?:ma |la )?pes[ée]e|poids du (?:jour|matin))(?:,? (?:c'est|est|fait|du jour|du matin|ce matin|aujourd'hui|actuel))* ?(?:de |à |: ?)?${NUMBER}(?: ?(?:kg|kilos?))?`, "i"),
  new RegExp(`^je (?:fais|suis à) ${NUMBER} ?(?:kg|kilos?)(?: (?:maintenant|ce matin|aujourd'hui|sur la balance))?[ .!]*$`, "i"),
  new RegExp(`\\b${NUMBER} ?(?:kg|kilos?) (?:ce matin )?(?:sur|à) la balance\\b`, "i"),
];
const PARTS: Record<string, MeasureKey> = { taille: "taille", epaule: "epaules", poitrine: "poitrine", bras: "bras", cuisse: "cuisses", hanche: "hanches", mollet: "mollets" };
const ROUND = new RegExp(`\\b(?:(?:mon|mes|ma|le|les|la) )?(?:tour (?:de |des |d'))?(taille|[ée]paules?|poitrine|bras|cuisses?|hanches?|mollets?)(?: (?:est|sont|fait|font|ce matin|aujourd'hui))* ?(?:de |à |: ?)?${NUMBER} ?cm\\b`, "gi");

const num = (t: string) => Number(t.replace(",", "."));

export interface SaidMeasure {
  values: Measure["values"];
  /** La phrase sans ses mesures : ce qu'il reste à répondre, ou vide. */
  rest: string;
}

/** Les mesures données dans un message, ou null. Une valeur impossible n'est pas une mesure. */
export function measureSaid(text: string): SaidMeasure | null {
  const values: Measure["values"] = {};
  let rest = text;
  const keep = (key: MeasureKey, raw: string, whole: string) => {
    if (measureError(key, raw)) return;
    values[key] = Math.round(num(raw) * 10) / 10;
    rest = rest.replace(whole, " ");
  };
  const w = WEIGHT.map((re) => re.exec(text)).find(Boolean);
  if (w) keep("poids", w[1]!, w[0]);
  for (const m of text.matchAll(ROUND)) keep(PARTS[m[1]!.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/(?<!bra)s$/, "")]!, m[2]!, m[0]);
  if (!Object.keys(values).length) return null;
  rest = rest.replace(/\s+/g, " ").replace(/^[\s,.;:!-]+|^(et|puis|donc|alors) |[\s,;:-]+$/gi, "").trim();
  return { values, rest: rest.split(" ").filter((x) => /\p{L}{2,}/u.test(x)).length >= 3 ? rest : "" };
}

const REPS = "(\\d{1,2})(?: ?r[ée]p(?:s|[ée]titions?)?)?";
const LOAD = "(\\d{1,3}(?:[.,]\\d{1,2})?) ?(?:kg|kilos?)?";
const SET_DONE = [
  new RegExp(`^(?:ok |voil[àa] |hop )?(?:c'est )?(?:la )?(?:s[ée]rie )?(?:est )?(?:faite?|bon|finie?|termin[ée]e?|valid[ée]e?|coch[ée]e?)(?:[ ,:]+${REPS}(?: ?(?:à|a|@) ?${LOAD})?)?[ .!]*$`, "i"),
  new RegExp(`^(?:j'ai fait |fait )?${REPS} ?(?:à|a|@) ?${LOAD}[ .!]*$`, "i"),
];

/** « C'est bon », « c'est fini » : un accord ou la fin de la séance, pas une série. */
const VAGUE = /\b(bon|finie?|termin[ée]e?)[ .!]*$/i;

/** « Série faite », « 8 à 62,5 » : la série à l'écran, sans attendre l'IA. Null si la phrase dit autre chose, ou peut le dire. */
export function setSaid(text: string): { reps?: number; weightKg?: number } | null {
  const m = SET_DONE.map((re) => re.exec(text.trim())).find(Boolean);
  if (!m || (!m[1] && VAGUE.test(text) && !/s[ée]rie/i.test(text))) return null;
  // « 8 à 10 » seul est une fourchette de répétitions, pas 8 fois 10 kg.
  if (/^\d{1,2} ?(?:à|a) ?\d{1,2}[ .!]*$/i.test(text.trim()) && num(m[2]!) <= 20) return null;
  return { ...(m[1] ? { reps: Number(m[1]) } : {}), ...(m[2] ? { weightKg: num(m[2]) } : {}) };
}
