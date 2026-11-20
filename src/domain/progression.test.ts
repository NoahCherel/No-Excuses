import { describe, expect, it } from "vitest";
import { exercises, templates } from "@/data/mock";
import { mk } from "./__fixtures__/session";
import { adjustmentsFrom, bestEstimated1RM, bestLoads, estimated1RM, lastPerf, lastSets, loadsFromSessions, platesLabel, platesPerSide, roundLoad, scaleTemplates } from "./progression";
import type { Session, SetLog } from "./types";

/** Séance terminée avec un seul exercice de force saisi. */
function played(date: string, exerciseId: string, weight: number, reps: number[], planned = 8): Session {
  const log: SetLog[] = reps.map((r) => ({ reps: r, weightKg: weight, done: r > 0 }));
  return mk({ id: `s-${date}`, date, status: "terminee", plan: { name: "Haut", items: [{ exerciseId, sets: reps.length, reps: planned, weightKg: weight }] }, log: [log] });
}

describe("progression des charges", () => {
  it("tout tenu deux séances de suite : un cran de plus", () => {
    const a = adjustmentsFrom([played("2026-11-02", "dc", 60, [8, 8, 8, 8]), played("2026-11-09", "dc", 60, [8, 8, 8, 8])], exercises);
    expect(a.dc).toEqual({ weightKg: 62.5, why: "4 × 8 tenues à 60 kg deux séances de suite" });
  });

  it("aux haltères, le cran est d'un kilo", () => {
    const a = adjustmentsFrom([played("2026-11-02", "el", 8, [12, 12, 12], 12), played("2026-11-09", "el", 8, [12, 12, 12], 12)], exercises);
    expect(a.el!.weightKg).toBe(9);
  });

  it("deux séances incomplètes : 5 % de moins", () => {
    const a = adjustmentsFrom([played("2026-11-02", "dc", 60, [8, 6, 5, 0]), played("2026-11-09", "dc", 60, [8, 7, 6, 5])], exercises);
    expect(a.dc).toEqual({ weightKg: 57.5, why: "Séries incomplètes à 60 kg deux séances de suite" });
  });

  it("sinon, la charge de la dernière séance : la première séance sert de calibrage", () => {
    expect(adjustmentsFrom([played("2026-11-09", "dc", 42.5, [8, 8, 8, 8])], exercises).dc).toEqual({ weightKg: 42.5, why: "Ta charge de la dernière séance" });
    const mixed = adjustmentsFrom([played("2026-11-02", "dc", 60, [8, 8, 8, 8]), played("2026-11-09", "dc", 60, [8, 8, 6, 5])], exercises);
    expect(mixed.dc!.weightKg).toBe(60);
  });

  it("une séance sans saisie ou non terminée ne change rien", () => {
    expect(adjustmentsFrom([mk({ id: "a", status: "terminee" }), { ...played("2026-11-09", "dc", 60, [8, 8, 8, 8]), status: "en_cours" }], exercises)).toEqual({});
  });
});

describe("charges réelles", () => {
  const sessions = [played("2026-10-19", "dc", 50, [8, 8, 8, 8]), played("2026-11-02", "dc", 55, [8, 8, 8, 8]), played("2026-11-10", "dc", 60, [8, 8, 8, 8])];

  it("une valeur par semaine jusqu'à la semaine passée, les trous reprennent la précédente", () => {
    expect(loadsFromSessions(sessions, exercises, "2026-11-09")).toEqual({ dc: [50, 50, 55] });
    expect(loadsFromSessions(sessions, exercises, "2026-11-09", 2)).toEqual({ dc: [50, 55] });
    expect(loadsFromSessions([], exercises, "2026-11-09")).toEqual({});
  });

  it("le record se compare à tout l'historique, sauf la séance en cours", () => {
    expect(bestLoads(sessions, exercises)).toEqual({ dc: [60] });
    expect(bestLoads(sessions, exercises, "s-2026-11-10")).toEqual({ dc: [55] });
  });

  it("la dernière fois sur un exercice", () => {
    expect(lastPerf(sessions, exercises, "dc")).toEqual({ date: "2026-11-10", text: "4 × 8 à 60 kg" });
    expect(lastPerf(sessions, exercises, "dc", "s-2026-11-10")!.text).toBe("4 × 8 à 55 kg");
    expect(lastPerf(sessions, exercises, "sq")).toBeNull();
    // Ce qui a été fait, pas ce qui était prévu : 3 séries faites sur 4, à 7 ou 8 répétitions.
    expect(lastPerf([played("2026-11-12", "dc", 60, [8, 8, 7, 0])], exercises, "dc")!.text).toBe("3 × 7-8 à 60 kg");
  });
});

describe("charges de départ", () => {
  it("arrondi : 2,5 kg, ou le kilo sous 10 kg", () => {
    expect([roundLoad(61), roundLoad(31.4), roundLoad(4.4), roundLoad(0.2)]).toEqual([60, 32.5, 4, 1]);
  });

  it("le niveau règle les charges des séances types, sans toucher au reste", () => {
    const debutant = scaleTemplates(templates, exercises, "debutant");
    expect(debutant[0]!.items[0]).toMatchObject({ exerciseId: "dc", sets: 4, reps: 8, weightKg: 30 });
    expect(debutant[0]!.items[4]).toMatchObject({ exerciseId: "el", weightKg: 4 });
    expect(debutant[1]!.items[5]).toEqual(templates[1]!.items[5]);
    expect(scaleTemplates(templates, exercises, "intermediaire")).toEqual(templates);
    expect(scaleTemplates(templates, exercises, "confirme")[1]!.items[0]!.weightKg).toBe(97.5);
  });

  it("recale un compte dont les charges ont dérivé", () => {
    const mine = [{ ...templates[0]!, items: [{ exerciseId: "dc", sets: 5, reps: 5, weightKg: 100 }] }];
    expect(scaleTemplates(mine, exercises, "debutant")[0]!.items[0]).toEqual({ exerciseId: "dc", sets: 5, reps: 5, weightKg: 30 });
  });
});

describe("disques, 1RM estimé et échauffement", () => {
  it("calcule les disques par côté sur une barre de 20 kg", () => {
    expect(platesPerSide(20)).toEqual([]);
    expect(platesLabel(20)).toBe("Barre à vide (20 kg)");
    expect(platesPerSide(62.5)).toEqual([20, 1.25]);
    expect(platesLabel(62.5)).toBe("Par côté (barre 20 kg) : 20 + 1,25 kg");
    expect(platesPerSide(100)).toEqual([25, 15]);
  });

  it("estime le 1RM par Epley et ignore les séries d'échauffement pour la double progression", () => {
    expect(estimated1RM(60, 8)).toBe(75);
    expect(estimated1RM(100, 1)).toBe(100);
    const withWarmup = (date: string): Session =>
      mk({
        id: `w-${date}`,
        date,
        status: "terminee",
        plan: { name: "Haut", items: [{ exerciseId: "dc", sets: 4, reps: 8, weightKg: 60 }] },
        log: [
          [
            { reps: 10, weightKg: 20, warmup: true, done: true },
            { reps: 8, weightKg: 60, done: true },
            { reps: 8, weightKg: 60, done: true },
            { reps: 8, weightKg: 60, done: true },
          ],
        ],
      });
    const list = [withWarmup("2026-11-02"), withWarmup("2026-11-09")];
    expect(adjustmentsFrom(list, exercises).dc!.weightKg).toBe(62.5);
    expect(bestEstimated1RM(list, exercises, "dc")).toBe(75);
  });

  it("n'utilise jamais des séries d'échauffement seules pour la progression, et refuse les charges non exactes pour les disques", () => {
    const warmupOnly = mk({
      id: "w-only",
      date: "2026-11-09",
      status: "terminee",
      plan: { name: "Haut", items: [{ exerciseId: "dc", sets: 2, reps: 10, weightKg: 40 }] },
      log: [[{ reps: 10, weightKg: 40, warmup: true, done: true }, { reps: 10, weightKg: 40, warmup: true, done: true }]],
    });
    expect(adjustmentsFrom([warmupOnly], exercises)).toEqual({});
    expect(bestLoads([warmupOnly], exercises)).toEqual({});
    expect(platesPerSide(61)).toEqual([]);
    expect(platesLabel(61)).toBeNull();
  });
});

describe("séries de la dernière fois", () => {
  it("rend les séries faites de la séance la plus récente, avec sa note", () => {
    const old = played("2026-11-02", "dc", 55, [8, 8, 8]);
    const recent = played("2026-11-06", "dc", 60, [8, 8, 7, 0]);
    recent.plan!.items[0]!.note = "Épaule qui tire";
    expect(lastSets([recent, old], "dc")).toEqual({ date: "2026-11-06", sets: recent.log![0]!.slice(0, 3), note: "Épaule qui tire" });
    expect(lastSets([recent, old], "dc", recent.id)!.date).toBe("2026-11-02");
    expect(lastSets([old], "sq")).toBeNull();
  });
});
