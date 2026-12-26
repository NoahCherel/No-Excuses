import { describe, expect, it } from "vitest";
import { measureSaid } from "./measures";

describe("mesures dites au coach", () => {
  it.each([
    ["Je pèse 78,4 kg ce matin", { poids: 78.4 }],
    ["je pese 80", { poids: 80 }],
    ["Mon poids est de 77.5 kg", { poids: 77.5 }],
    ["je suis à 79 kg", { poids: 79 }],
    ["tour de bras 38 cm", { bras: 38 }],
    ["je pèse 78 kg et mon tour de taille fait 84 cm", { poids: 78, taille: 84 }],
    ["mes cuisses 58,5 cm, mes mollets 38 cm", { cuisses: 58.5, mollets: 38 }],
  ])("« %s »", (text, values) => expect(measureSaid(text)?.values).toEqual(values));

  it.each(["je suis à 80 kg au développé couché", "mets le squat à 70 kg", "je pèse mes mots", "je fais 60 kg au squat, tu proposes quoi ?", "je pèse 999 kg", "j'ai soulevé 100 kg", "ma séance fait 60 min"])("« %s » n'est pas une mesure", (text) =>
    expect(measureSaid(text)).toBeNull(),
  );

  it("le reste de la phrase peut partir à l'IA, sans le chiffre", () => {
    expect(measureSaid("Je pèse 78 kg, combien de protéines je dois manger par jour ?")?.rest).toBe("combien de protéines je dois manger par jour ?");
    expect(measureSaid("Je pèse 78 kg voilà")?.rest).toBe("");
  });
});
