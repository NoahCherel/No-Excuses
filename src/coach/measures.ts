import { measureError } from "@/domain/physique";
import type { Measure, MeasureKey } from "@/domain/types";

/**
 * « Je pèse 78,4 kg », « tour de bras 38 cm » : reconnu ici, sans IA. Règle du projet : le poids et les mensurations
 * ne partent jamais à l'IA, ni comme message, ni dans l'historique. Le reste de la phrase, lui, peut y aller.
 */

const NUMBER = "(\\d{2,3}(?:[.,]\\d)?)";
const WEIGHT = [
  new RegExp(`\\bje p[eè]se(?: (?:maintenant|d[ée]sormais|enfin|toujours|environ|encore|ce matin|aujourd'hui))* ${NUMBER}(?: ?(?:kg|kilos?))?(?![\\d,.]*\\d)`, "i"),
  new RegExp(`\\b(?:mon poids|(?:ma |la )?pes[ée]e|poids du (?:jour|matin))(?: (?:est|du jour|du matin|ce matin|aujourd'hui|actuel))* ?(?:de |à |: ?)?${NUMBER}(?: ?(?:kg|kilos?))?`, "i"),
  new RegExp(`^je (?:fais|suis à) ${NUMBER} ?(?:kg|kilos?)(?: (?:maintenant|ce matin|aujourd'hui|sur la balance))?[ .!]*$`, "i"),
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
