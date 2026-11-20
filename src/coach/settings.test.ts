import { describe, expect, it } from "vitest";
import { commitmentText, resignedText } from "./settings";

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
