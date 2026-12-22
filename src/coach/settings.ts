import { minutesToTime, timeToMinutes } from "@/domain/dates";
import { formatTime, momentOf } from "@/domain/format";
import type { Demand, Frequency, HourMinute, Personality, Tone } from "@/domain/types";
import { weeksWord } from "./lines";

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

export interface PreviewData {
  /** Heure habituelle de séance. */
  time: HourMinute;
  /** Lundis reportés, sur les derniers lundis. */
  mondays: { reported: number; total: number };
}

/** La même relance, selon la personnalité et le ton, avec sa vraie heure. Les lundis ne sont cités que s'ils sont vrais. */
export function preview(personality: Personality, tone: Tone, { time, mondays }: PreviewData): string {
  const h = formatTime(time);
  const leave = formatTime(minutesToTime(timeToMinutes(time) - 30));
  const slip = mondays.reported >= 2;
  const n = weeksWord(mondays.reported);
  const total = weeksWord(mondays.total).toLowerCase();
  const all: Record<Personality, Record<Tone, string>> = {
    lucide: {
      pose: `Ta séance est à ${h}. Tu confirmes ?`,
      direct: `${h}. Tu y vas, oui ou non ?`,
      sansfiltre: slip ? `${h}. ${n} lundis reportés sur ${total}. Ne m'en fais pas ${NTH[mondays.reported + 1] ?? "un de plus"}.` : `${h}. Pas de négociation. Sac prêt ou excuse prête ?`,
    },
    sergent: {
      pose: `${h}. Sac prêt, départ à ${leave}.`,
      direct: `${h}. Tu te lèves. Tu y vas.`,
      sansfiltre: `${h}. Pas de discussion. Sac, porte, salle.`,
    },
    mentor: {
      pose: `Ta séance est à ${h}. Prépare ton sac maintenant, c'est la moitié du travail. Tu confirmes ?`,
      direct: slip ? `${h}. Tes lundis glissent : ${mondays.reported} sur ${mondays.total}. Pars à ${leave}, ça règle la moitié du problème. Tu y vas ?` : `${h}. Pars à ${leave}, ça règle la moitié du problème. Tu y vas ?`,
      sansfiltre: slip ? `${h}. ${n} lundis sur ${total} reportés : c'est devenu une habitude. On la casse ${momentOf(time)} ?` : `${h}. Une séance sautée en appelle une autre. Tu y vas ?`,
    },
  };
  return all[personality][tone];
}

const NTH: Record<number, string> = { 3: "un troisième", 4: "un quatrième", 5: "un cinquième", 6: "un sixième" };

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
