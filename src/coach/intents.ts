import { momentOf } from "@/domain/format";
import type { Session } from "@/domain/types";
import { healthSignal } from "./health";

export { healthSignal };

/**
 * Reconnaissance du texte libre par mots-clés (repli sans IA) et réponses rapides.
 * Les réponses rapides sont formulées comme des messages et déclenchent les mêmes actions que les boutons.
 */

export type Intent =
  | "go"
  | "go2"
  | "report"
  | "rr_fatigue"
  | "rr_temps"
  | "rr_demain"
  | "report_ok"
  | "nope"
  | "drop"
  | "sick"
  | "hurt"
  | "distress"
  | "urgent"
  | "unsure"
  | "not_health"
  | "excuse_ok"
  | "excuse_force"
  | "keep"
  | "arrive"
  | "free"
  | "done"
  | "f2"
  | "f3"
  | "f4"
  | "missed"
  | "did"
  | "r_fatigue"
  | "r_temps"
  | "r_envie"
  | "status"
  | "plan"
  | "plan_today"
  | "lighten"
  | "harder"
  | "explain"
  | "edit_plan"
  | "add"
  | "first"
  | "resume"
  | "pause"
  | "other";

export interface Suggestion {
  label: string;
  intent: Intent;
}

const s = (label: string, intent: Intent): Suggestion => ({ label, intent });

/** Santé d'abord : la douleur, la blessure et la maladie sont reconnues avant tout le reste. */
export function parseIntent(text: string): Intent {
  return healthSignal(text) ?? parseTopic(text);
}

/** Le sujet du message, santé mise à part : aussi utilisé quand le coach a demandé et que ce n'était pas une douleur. */
export function parseTopic(text: string): Intent {
  const t = text.toLowerCase();
  if (/crev|fatigu|épuis/.test(t)) return "rr_fatigue";
  if (/demain/.test(t)) return "rr_demain";
  if (/report|plus tard|déplac/.test(t)) return "report";
  if (/n.irai pas|abandon|pas envie/.test(t)) return "nope";
  if (/j.y vais|^oui|^ok/.test(t)) return "go";
  if (/all[eè]ge|plus l[eé]ger|trop lourd|plus court/.test(t)) return "lighten";
  if (/trop facile|trop l[eé]ger|plus lourd|monte la charge/.test(t)) return "harder";
  if (/expli|comment .{0,14}(faire|fait|fais)\b|technique|[aà] quoi [cç]a sert/.test(t)) return "explain";
  if (/remplace|change[rz]? (un|l'|d')|modifie[rz]? (ma|la) s[eé]ance|enl[eè]ve|retire|ajoute[rz]? (un|du|des)/.test(t)) return "edit_plan";
  if (/je fais quoi|programme du jour|exercice|au menu/.test(t)) return "plan_today";
  if (/j.en suis|bilan|chiffre/.test(t)) return "status";
  return "other";
}

/** Maladie, blessure, douleur ou détresse, même en cas de doute : ce texte ne part jamais à l'IA, ni comme message, ni dans l'historique, les mémoires ou les notes. */
export function mentionsHealth(text: string): boolean {
  return healthSignal(text) !== null;
}

/** Accord ou refus en un mot, quand une proposition attend. */
export const YES = /^(oui|ouais|ok|okay|d'accord|dac|vas[- ]?y|go|j'accepte|accepte|accept[ée]e?|c'est bon|parfait|nickel|fais[- ]le|valide|top|carr[ée]ment)( (oui|vas[- ]?y|merci|coach|parfait|go|fais[- ]le|c'est bon|j'accepte))?[ .!]*$/i;
export const NO = /^(non|nan|nope|je refuse|refuse|laisse tomber|annule|pas [çc]a|oublie)( (merci|coach|laisse tomber|oublie))?[ .!]*$/i;
/** « Tu sais faire quoi ? » : la liste vient de l'app, elle ne s'invente pas. */
export const HELP = /^(aide|help|\?)[ ?!.]*$|\b(tu (sais|peux) faire quoi|(qu'est[- ]ce que|que|quoi) (tu |)(sais|peux)[- ]?(tu )?(faire|m'aider)|[àa] quoi tu sers|comment (tu marches|[çc]a marche ici|t'utiliser))/i;

export const MISSED_REPLIES: Suggestion[] = [
  s("En fait, je l'ai faite", "did"),
  s("J'étais crevé", "r_fatigue"),
  s("Pas eu le temps", "r_temps"),
  s("Pas envie", "r_envie"),
];

export interface QuickContext {
  current: Session | null;
  missedYesterday: Session | null;
  paused: boolean;
  firstDay: boolean;
  /** L'utilisateur n'a encore rien écrit dans le fil. */
  silent: boolean;
  hasPlan: boolean;
}

/** Réponses rapides selon la séance du jour (docs/BRIEF.md, « Coach »). */
export function quickReplies(c: QuickContext): Suggestion[] {
  if (c.firstDay && c.silent) return [s("Pas de routine", "first"), s("Je visais trop haut", "first"), s("Seul, je lâche", "first")];
  if (c.paused) return [s("Reprendre maintenant", "resume"), s("Où j'en suis ?", "status")];
  const st = c.current?.status;
  const plan = c.hasPlan ? [s(`Je fais quoi ${momentOf(c.current?.time ?? "19:30")} ?`, "plan_today")] : [];
  if (st === "prevue") return [s("J'y vais", "go"), s("Je reporte", "report"), s("Je n'irai pas", "nope"), ...plan];
  if (st === "confirmee") return [s("Je suis à la salle", "arrive"), ...plan, ...(c.hasPlan ? [s("Allège ma séance", "lighten"), s("Change un exercice", "edit_plan")] : []), s("Finalement, je reporte", "report")];
  if (st === "en_cours") return [s("Séance terminée", "done")];
  if (st === "a_valider") return [s("Séance terminée", "done"), s("J'ai raté ma séance", "missed")];
  const m = st === "manquee" ? c.current : c.missedYesterday;
  if (m && !m.lateExcuse) return MISSED_REPLIES;
  return [s("Où j'en suis ?", "status"), s("Modifier mon planning", "plan"), s("Ajouter une séance", "add")];
}
