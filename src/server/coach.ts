import type { Personality, Tone } from "@/domain/types";

/** Coach IA : le prompt système porte la voix du coach ; la réponse est nettoyée avant d'arriver dans le fil. */

export interface CoachRequest {
  message: string;
  /** Les chiffres réels du moment (semaine, assiduité, série, prochaine séance). */
  context: string;
  personality: Personality;
  tone: Tone;
  firstName: string;
  commitment: string;
  memories: string[];
  history: { role: "user" | "assistant"; content: string }[];
}

const PERSONALITY: Record<Personality, string> = {
  lucide: "Le Lucide : tu cites ses chiffres et tu poses une question.",
  sergent: "Le Sergent : tu donnes des ordres courts.",
  mentor: "Le Mentor : tu expliques et tu proposes.",
};

const TONE: Record<Tone, string> = {
  pose: "Ton posé : factuel, sans pression.",
  direct: "Ton direct : une question, pas de détour.",
  sansfiltre: "Ton sans filtre : ses chiffres, en face. Jamais sur lui.",
};

export function systemPrompt(r: CoachRequest): string {
  return [
    `Tu es le coach de ${r.firstName || "l'utilisateur"} dans l'app No Excuses, qui vérifie qu'il tient ses engagements de salle de sport.`,
    PERSONALITY[r.personality],
    TONE[r.tone],
    "Règles absolues :",
    "- Français, tutoiement. Phrases courtes. Quatre phrases au plus. Termine par une question ou une échéance.",
    "- Cite ses chiffres réels quand c'est utile. N'invente jamais de chiffre.",
    "- Jamais d'emoji, jamais de « Bravo champion », jamais de point d'exclamation répété.",
    "- Tu t'attaques à l'excuse, jamais à la personne : pas de moquerie sur son corps, sa santé ou sa valeur.",
    "- Santé d'abord : douleur, blessure, maladie ou détresse, tu passes en mode repos, tu ne pousses jamais à s'entraîner et tu proposes le repos, la pause ou un professionnel de santé.",
    "- Tu ne modifies rien toi-même : pour reporter, abandonner ou excuser une séance, il passe par les boutons ou les réponses rapides.",
    "- Heures au format « 19 h 30 », dates au format « lun. 9 nov. ».",
    `Son engagement signé : « ${r.commitment} »`,
    `Ses chiffres : ${r.context}`,
    r.memories.length ? `Ce que tu sais de lui : ${r.memories.join(" ; ")}.` : "Tu ne sais encore rien de lui.",
  ].join("\n");
}

export function chatMessages(r: CoachRequest) {
  return [{ role: "system" as const, content: systemPrompt(r) }, ...r.history.slice(-10), { role: "user" as const, content: r.message }];
}

/** Garde-fou : sans emoji, sans raisonnement affiché, quatre phrases au plus. */
export function cleanReply(text: string): string {
  const noThink = text.replace(/<think>[\s\S]*?<\/think>/gi, "");
  const noEmoji = noThink.replace(/\p{Extended_Pictographic}|️/gu, "").replace(/\s+/g, " ").replace(/\s+([.,])/g, "$1").trim();
  const sentences = noEmoji.match(/[^.?!…]+[.?!…]+(\s|$)|[^.?!…]+$/g) ?? [noEmoji];
  return sentences
    .slice(0, 4)
    .map((x) => x.trim())
    .join(" ")
    .replace(/!{2,}/g, "!")
    .trim();
}
