import { describe, expect, it } from "vitest";
import { STATUS_ORDER, statusMeta } from "./status";

describe("les neuf statuts", () => {
  it("chacun a un libellé, une couleur de rôle, une icône et une case", () => {
    const table = STATUS_ORDER.map((k) => {
      const m = statusMeta(k);
      return [m.label, m.tone, m.icon, m.weekCase];
    });
    expect(table).toEqual([
      ["Prévue", "neutre", "Circle", "contour"],
      ["Confirmée", "accent", "CircleCheck", "contour"],
      ["En cours", "accent", "Timer", "contour-anime"],
      ["À valider", "tension", "CircleHelp", "contour"],
      ["Terminée", "accent", "Check", "pleine"],
      ["Reportée", "tension", "ArrowRight", "pointilles"],
      ["Abandonnée", "echec", "Ban", "pleine"],
      ["Manquée", "echec", "X", "pleine"],
      ["Excusée", "neutre", "Minus", "hachuree"],
    ]);
  });

  it("effet sur l'assiduité : tenue, ratée, retirée, neutre ou en attente", () => {
    expect(STATUS_ORDER.map((k) => statusMeta(k).outcome)).toEqual([
      "en_attente", "en_attente", "en_attente", "en_attente", "tenue", "trace", "ratee", "ratee", "exclue",
    ]);
  });

  it("action principale de chaque statut", () => {
    expect(STATUS_ORDER.map((k) => statusMeta(k).primaryAction)).toEqual([
      "J'y vais",
      "J'arrive à la salle",
      "Séance terminée",
      "Je l'ai faite",
      "Voir le bilan",
      "Voir la nouvelle séance",
      "Ajouter une séance de rattrapage",
      "En parler au coach",
      "Voir la raison",
    ]);
  });
});
