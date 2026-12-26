import { describe, expect, it } from "vitest";
import { categoryOf, memoriesForCoach, sameFact, withoutMissed } from "./memory";
import type { Memory } from "./types";

const fact = (id: string, text: string, date: string, origin = "Détectée"): Memory => ({ id, category: "Habitudes", text, origin, date });
const today = "2026-11-09";

describe("mémoire envoyée au coach", () => {
  it("garde les observations les plus récentes, pas les plus anciennes", () => {
    const list = Array.from({ length: 30 }, (_, i) => fact(`m${i}`, `Fait numéro ${i}`, `2026-10-${String(i + 1).padStart(2, "0")}`));
    const sent = memoriesForCoach(list, today);
    expect(sent).toHaveLength(20);
    expect(sent[0]).toContain("Fait numéro 29");
    expect(sent.join()).not.toContain("Fait numéro 9 ");
  });

  it("ce qu'il a dit ou corrigé lui-même passe avant ce que le coach a cru voir", () => {
    const list = [fact("dit", "S'entraîne chez lui", "2026-03-02", "Déclarée"), ...Array.from({ length: 25 }, (_, i) => fact(`m${i}`, `Vu ${i}`, "2026-11-01"))];
    expect(memoriesForCoach(list, today)[0]).toBe("dit | S'entraîne chez lui | dit par lui, lun. 2 mars");
  });

  it("dit d'où vient chaque observation, et de quand", () => {
    expect(memoriesForCoach([fact("m1", "Plus motivé en soirée", "2026-11-06")], today)).toEqual(["m1 | Plus motivé en soirée | remarqué par toi, ven. 6 nov."]);
  });

  it("un engagement d'une semaine finie ne compte plus", () => {
    const list = [
      fact("vieux", "Engagement pour la semaine 45 : 3 sur 3, comme prévu", "2026-11-01", "Déclarée"),
      fact("bon", "Engagement pour la semaine 46 : lundi à l'heure, sans report", "2026-11-08", "Déclarée"),
      fact("an-dernier", "Engagement pour la semaine 46 : sac prêt", "2025-11-09", "Déclarée"),
    ];
    expect(memoriesForCoach(list, today).map((x) => x.split(" ")[0])).toEqual(["bon"]);
  });

  it("une séance manquée n'est pas un trait de caractère : les excuses la portent déjà", () => {
    expect(memoriesForCoach([fact("m", "Lun. 2 nov. manquée : fatigue", "2026-11-03")], today)).toEqual([]);
  });

  it("la séance a eu lieu finalement : l'observation tombe", () => {
    const list = [fact("a", "Dim. 8 nov. manquée : fatigue", today), fact("b", "Plus motivé en soirée", today)];
    expect(withoutMissed(list, "2026-11-08").map((m) => m.id)).toEqual(["b"]);
  });
});

describe("ce qui entre en mémoire", () => {
  it("le même fait, écrit autrement, n'est pas retenu deux fois", () => {
    expect(sameFact("A un rack à la maison.", "a un rack à la  maison")).toBe(true);
    expect(sameFact("A un rack à la maison", "N'a plus de rack à la maison")).toBe(false);
  });

  it("range une observation dans la bonne catégorie", () => {
    expect(categoryOf("Excuse la plus fréquente : la fatigue")).toBe("Excuses");
    expect(categoryOf("Pas de barre à la maison, seulement des haltères")).toBe("Contraintes");
    expect(categoryOf("S'entraîne chez lui avec des haltères jusqu'au 20 novembre")).toBe("Contraintes");
    expect(categoryOf("Tient mieux quand le sac est prêt")).toBe("Ce qui marche");
    expect(categoryOf("Au printemps, court le dimanche")).toBe("Habitudes");
  });
});
