import type { Demand, Frequency, Personality, Tone } from "@/domain/types";

/** Réglages du coach : quatre réglages indépendants, à trois niveaux chacun. */

export const PERSONALITIES: [Personality, string, string][] = [
  ["lucide", "Le Lucide", "Cite tes chiffres et pose une question."],
  ["sergent", "Le Sergent", "Donne des ordres courts."],
  ["mentor", "Le Mentor", "Explique et propose."],
];

export const TONES: [Tone, string, string][] = [
  ["pose", "Posé", "Factuel, sans pression."],
  ["direct", "Direct", "Une question, pas de détour."],
  ["sansfiltre", "Sans filtre", "Tes chiffres, en face. Jamais sur toi."],
];

export const DEMANDS: [Demand, string, string][] = [
  ["souple", "Souple", "Confrontation au 3e report en 14 jours."],
  ["normale", "Normale", "Confrontation au 2e report en 14 jours."],
  ["stricte", "Stricte", "Confrontation à chaque report."],
];

export const FREQUENCIES: [Frequency, string, string][] = [
  ["min", "Minimale", "Je t'écris les jours de séance."],
  ["normale", "Normale", "Aussi le lendemain d'une séance manquée, et le bilan du dimanche."],
  ["soutenue", "Soutenue", "Aussi la veille de chaque séance."],
];

/** La même relance de 18 h, selon la personnalité et le ton. */
export const PREVIEW: Record<Personality, Record<Tone, string>> = {
  lucide: {
    pose: "Ta séance est à 19 h 30. Tu confirmes ?",
    direct: "19 h 30. Tu y vas, oui ou non ?",
    sansfiltre: "19 h 30. Quatre lundis reportés sur six. Ne m'en fais pas un cinquième.",
  },
  sergent: {
    pose: "19 h 30. Sac prêt, départ à 19 h.",
    direct: "19 h 30. Tu te lèves. Tu y vas.",
    sansfiltre: "19 h 30. Pas de discussion. Sac, porte, salle.",
  },
  mentor: {
    pose: "Ta séance est à 19 h 30. Prépare ton sac maintenant, c'est ce qui marche pour toi. Tu confirmes ?",
    direct: "19 h 30. Tes lundis glissent : 4 sur 6. Pars à 19 h, ça règle la moitié du problème. Tu y vas ?",
    sansfiltre: "19 h 30. Quatre lundis sur six reportés : c'est devenu une habitude. On la casse ce soir ?",
  },
};

export const labelOf = <K extends string>(list: [K, string, string][], k: K) => list.find((x) => x[0] === k)?.[1] ?? "";

export const SPORT_GOALS = ["Reprendre une routine", "Perdre du poids", "Prendre du muscle", "Garder la forme", "Autre"] as const;
export const PAUSE_MOTIVES = ["Vacances", "Blessure", "Maladie", "Autre"] as const;

/** « Je m'engage à 3 séances par semaine. Pas de négociation le soir même. » */
export function commitmentText(n: number, extra = true, own = ""): string {
  const o = own.trim();
  const own2 = o ? ` ${o.charAt(0).toUpperCase()}${o.slice(1)}${/[.!?]$/.test(o) ? "" : "."}` : "";
  return `Je m'engage à ${n} séance${n > 1 ? "s" : ""} par semaine.${extra ? " Pas de négociation le soir même." : ""}${own2}`;
}

/** Nouvel objectif signé : seul le nombre change, le reste de l'engagement (ses propres mots) est gardé. */
export function resignedText(prev: string, n: number): string {
  const head = /^Je m'engage à \d+ séances? par semaine\./;
  return head.test(prev) ? prev.replace(head, commitmentText(n, false)) : commitmentText(n);
}
