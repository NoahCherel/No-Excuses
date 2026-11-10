import { describe, expect, it } from "vitest";
import { chatMessages, cleanReply, systemPrompt, type CoachRequest } from "./coach";

const req: CoachRequest = {
  message: "J'ai pas trop envie ce soir",
  context: "0 sur 3 cette semaine. 83 % sur 8 semaines, série de 4 semaines. Prochaine : lundi, 19 h 30.",
  personality: "lucide",
  tone: "direct",
  firstName: "Léo",
  commitment: "Je m'engage à 3 séances par semaine. Pas de négociation le soir même.",
  memories: ["Reporte souvent le lundi : 4 des 6 derniers"],
  history: [{ role: "assistant", content: "Lundi, 19 h 30. Tu y vas ?" }],
};

describe("coach IA", () => {
  it("le prompt porte la voix, les chiffres réels, l'engagement et la santé d'abord", () => {
    const p = systemPrompt(req);
    expect(p).toContain("Le Lucide");
    expect(p).toContain("Ton direct");
    expect(p).toContain("83 % sur 8 semaines");
    expect(p).toContain("Pas de négociation le soir même.");
    expect(p).toContain("Santé d'abord");
    expect(p).toContain("Reporte souvent le lundi");
  });

  it("l'historique récent précède le message", () => {
    const m = chatMessages(req);
    expect(m.map((x) => x.role)).toEqual(["system", "assistant", "user"]);
  });

  it("la réponse est nettoyée : sans emoji, sans raisonnement, quatre phrases au plus", () => {
    expect(cleanReply("<think>réfléchir</think>Pas envie 💪. C'est 1 sur 8. Tu y vas ? Ou tu reportes ? Cinquième phrase.")).toBe(
      "Pas envie. C'est 1 sur 8. Tu y vas ? Ou tu reportes ?",
    );
    expect(cleanReply("Allez !!!")).toBe("Allez !");
  });
});
