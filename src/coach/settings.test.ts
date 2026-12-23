import { describe, expect, it } from "vitest";
import { commitmentText, preview, resignedText } from "./settings";

describe("engagement re-signé", () => {
  it("seul le nombre change ; la phrase choisie et ses propres mots restent", () => {
    const mine = commitmentText(3, false, "le sac est prêt la veille");
    expect(resignedText(mine, 4)).toBe("Je m'engage à 4 séances par semaine. Le sac est prêt la veille.");
    expect(resignedText(commitmentText(3), 1)).toBe("Je m'engage à 1 séance par semaine. Pas de négociation le soir même.");
  });

  it("un texte d'une autre forme repart de l'engagement par défaut", () => {
    expect(resignedText("Autre chose", 2)).toBe(commitmentText(2));
  });
});

describe("aperçu d'une relance", () => {
  it("prend la vraie heure et les vrais lundis ; sans historique, aucun chiffre inventé", () => {
    expect(preview("mentor", "direct", { time: "19:30", mondays: { reported: 4, total: 6 } })).toBe("19 h 30. Tes lundis glissent : 4 sur 6. Pars à 19 h, ça règle la moitié du problème. Tu y vas ?");
    expect(preview("lucide", "sansfiltre", { time: "19:30", mondays: { reported: 4, total: 6 } })).toBe("19 h 30. Quatre lundis reportés sur six. Ne m'en fais pas un cinquième.");
    for (const p of ["lucide", "sergent", "mentor"] as const)
      for (const t of ["pose", "direct", "sansfiltre"] as const) {
        const text = preview(p, t, { time: "07:00", mondays: { reported: 0, total: 0 } });
        expect(text).toContain("7 h");
        expect(text).not.toMatch(/lundi|19 h|ce soir/i);
      }
  });
});
