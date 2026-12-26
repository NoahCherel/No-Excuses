import { describe, expect, it } from "vitest";
import { coachAdjustments, exercises, loadProgression, program, templates } from "@/data/mock";
import { mk } from "./__fixtures__/session";
import { adjustWith } from "./goals";
import { adjustmentNotes, bumpLoad, defaultItem, exerciseNamed, dose, estimatedDuration, exerciseOf, formatVolume, initialLog, kg, loadStep, loadText, muscleCounts, moveItem, musclesOf, planOf, planState, recap, searchExercises, shortList, typedLoad } from "./content";

const t1 = templates[0]!;

describe("bibliothèque et séances types", () => {
  it("une grande bibliothèque et trois séances types de six exercices", () => {
    expect(exercises.length).toBeGreaterThanOrEqual(300);
    expect(new Set(exercises.map((e) => e.id)).size).toBe(exercises.length);
    expect(exercises.filter((e) => e.kind === "force" && !["Poids du corps", "Élastique", "Sangles"].includes(e.equipment) && !e.refKg).map((e) => e.id)).toEqual([]);
    expect(templates.map((t) => [t.name, t.items.length])).toEqual([
      ["Haut du corps", 6],
      ["Jambes", 6],
      ["Complet et cardio", 6],
    ]);
  });

  it("doses : force, gainage en secondes, cardio en durée et intensité", () => {
    expect(dose(t1.items[0]!, exerciseOf("dc", exercises))).toBe("4 × 8 · 60 kg");
    expect(dose({ exerciseId: "ga", sets: 3, seconds: 45 }, exerciseOf("ga", exercises))).toBe("3 × 45 s");
    expect(dose({ exerciseId: "ra", minutes: 15, intensity: "Modéré" }, exerciseOf("ra", exercises))).toBe("15 min · modéré");
    expect(kg(62.5)).toBe("62,5 kg");
    expect(kg(1.25)).toBe("1,25 kg");
    expect(kg(61.25)).toBe("61,25 kg");
    expect(kg(60)).toBe("60 kg");
  });

  it("durée estimée et muscles", () => {
    expect(estimatedDuration(t1.items, exercises)).toBe("1 h");
    expect(musclesOf(t1.items, exercises)).toBe("Pectoraux, dos, épaules, triceps");
  });

  it("exercice ajouté : 3 × 10 à 20 kg, sans charge au poids du corps", () => {
    expect(defaultItem(exerciseOf("dc", exercises))).toEqual({ exerciseId: "dc", sets: 3, reps: 10, weightKg: 20 });
    expect(defaultItem(exerciseOf("tr", exercises)).weightKg).toBe(0);
  });
});

describe("séance du jour proposée par le coach", () => {
  const monday = mk({ templateId: "t1" });

  it("part de la séance type du jour, avec les ajustements de charge justifiés", () => {
    const p = planOf(monday, program, templates, adjustWith(coachAdjustments), true)!;
    expect(p.name).toBe("Haut du corps");
    expect(planState(p)).toBe("Proposée par le coach");
    expect(p.items[0]).toMatchObject({ weightKg: 62.5, previousWeightKg: 60 });
    expect(adjustmentNotes(p, exercises)[0]).toBe("Développé couché : 62,5 kg au lieu de 60 kg. 4 × 8 tenues à 60 kg deux lundis de suite.");
  });

  it("sans IA, la séance type s'affiche telle quelle", () => {
    const p = planOf(monday, program, templates, adjustWith({}), false)!;
    expect(planState(p)).toBe("Séance type");
    expect(p.items[0]!.weightKg).toBe(60);
  });

  it("une séance exceptionnelle n'a pas de contenu par défaut", () => {
    expect(planOf(mk({ extra: true, date: "2026-11-10" }), program, templates, adjustWith(coachAdjustments), true)).toBeNull();
  });
});

describe("saisie et récapitulatif", () => {
  it("séries préremplies, cardio en une ligne", () => {
    const log = initialLog(templates[2]!, exercises);
    expect(log[0]).toHaveLength(3);
    expect(log[5]).toEqual([{ minutes: 15, done: false }]);
  });

  it("volume, charges jamais atteintes et muscles", () => {
    const p = { ...t1, items: t1.items.map((i, k) => (k === 0 ? { ...i, weightKg: 62.5 } : i)) };
    const log = initialLog(p, exercises, true);
    const r = recap(p, log, exercises, loadProgression);
    expect(r.done).toBe(r.total);
    expect(r.records).toEqual([{ exerciseId: "dc", name: "Développé couché", weight: 62.5, previous: 60 }]);
    expect(formatVolume(r.volume)).toBe(`${(4 * 8 * 62.5 + 4 * 8 * 50 + 3 * 10 * 35 + 3 * 10 * 45 + 3 * 12 * 8 + 3 * 12 * 20).toLocaleString("fr-FR").replace(/\s/g, " ")} kg`);
    expect(r.order.slice(0, 2)).toEqual(["Épaules", "Dos"]);
  });

  it("un exercice passé apparaît comme passé, et des séries d'échauffement seules ne comptent ni en volume ni en record", () => {
    const log = initialLog(t1, exercises);
    expect(recap(t1, log, exercises, loadProgression).items[0]!.summary).toBe("Passé");
    const warmLog = initialLog(t1, exercises);
    warmLog[0] = [{ reps: 10, weightKg: 90, warmup: true, done: true }];
    const r = recap(t1, warmLog, exercises, loadProgression);
    expect(r.volume).toBe(0);
    expect(r.records).toEqual([]);
    expect(r.items[0]!.summary).toBe("1 série d'échauffement");
  });

  it("le muscle principal compte une série, chaque secondaire une demie", () => {
    expect(muscleCounts([{ exerciseId: "dc", sets: 4 }], exercises)).toEqual({ Pectoraux: 4, Triceps: 2, Épaules: 2 });
  });
});

describe("exercice nommé dans une question", () => {
  it("retrouve l'exercice, sans tenir compte des accents ni de la casse", () => {
    expect(exerciseNamed("Comment bien faire un squat ?", exercises)?.id).toBe("sq");
    expect(exerciseNamed("explique le developpe couche", exercises)?.id).toBe("dc");
    expect(exerciseNamed("c'est quoi une traction ?", exercises)?.id).toBe("tr");
  });

  it("le nom le plus précis l'emporte, et rien ne sort d'une phrase sans exercice", () => {
    expect(exerciseNamed("comment on fait le squat goblet", exercises)?.id).toBe("gsq");
    expect(exerciseNamed("J'ai pas envie ce soir", exercises)).toBeNull();
  });
});

describe("ordre des exercices", () => {
  it("monte et descend d'un cran, sans sortir de la liste", () => {
    expect(moveItem(["a", "b", "c"], 1, -1)).toEqual(["b", "a", "c"]);
    expect(moveItem(["a", "b", "c"], 1, 1)).toEqual(["a", "c", "b"]);
    const same = ["a", "b"];
    expect(moveItem(same, 0, -1)).toBe(same);
    expect(moveItem(same, 1, 1)).toBe(same);
  });
});

describe("la liste envoyée au coach", () => {
  it("garde de quoi répondre : les siens, ceux dont on parle, puis ce que la question vise", () => {
    const list = shortList(exercises, new Set(["suspension-row"]), "je m'entraîne à la maison");
    expect(list[0]!.id).toBe("suspension-row");
    expect(list.length).toBeLessThanOrEqual(400);
    expect(shortList(exercises, new Set(), "des exercices aux sangles ?")[0]!.equipment).toBe("Sangles");
    // Trop court pour tout prendre : les classiques d'abord, jamais un inconnu.
    expect(shortList(exercises, new Set(), "", 10).every((e) => e.classic)).toBe(true);
  });
});

describe("recherche d'exercices", () => {
  const names = (q: string) => searchExercises(exercises, q).map((e) => e.name);
  const ids = (q: string) => searchExercises(exercises, q).map((e) => e.id);

  it("sans accents ni majuscules, et dans n'importe quel ordre", () => {
    expect(ids("DEVELOPPE couche")[0]).toBe("dc");
    expect(ids("couché développé")).toContain("dc");
    expect(names("souleve").every((n) => /soulevé/i.test(n))).toBe(true);
    expect(names("souleve").length).toBeGreaterThan(1);
  });

  it("par surnom, même incomplet", () => {
    expect(ids("bench")[0]).toBe("dc");
    expect(ids("ben")).toContain("dc");
    expect(ids("deadlift")).toContain("sdtc");
    expect(ids("pull up")).toContain("tr");
    expect(ids("pullup")).toContain("tr");
  });

  it("par muscle et par matériel, sans confondre dos et abdos", () => {
    const back = searchExercises(exercises, "dos");
    expect(back.some((e) => e.muscle === "Dos")).toBe(true);
    // « Dos rond, dos creux » : le mot est dans le nom, c'est de la mobilité.
    expect(back.filter((e) => e.muscle === "Abdos" && e.move !== "Mobilité")).toEqual([]);
    const shoulders = searchExercises(exercises, "épaule haltères").filter((e) => e.classic);
    expect(shoulders.slice(0, 8).every((e) => e.muscle === "Épaules" && e.equipment === "Haltères")).toBe(true);
    // Un surnom qui contient le mot passe après ceux dont c'est le groupe.
    expect(shoulders.at(-1)!.id).toBe("shr");
    expect(searchExercises(exercises, "haussement d'épaules")[0]!.id).toBe("shr");
    expect(searchExercises(exercises, "fesses").some((e) => e.muscle === "Fessiers")).toBe(true);
  });

  it("le nom passe avant le muscle ; rien de tapé rend tout, dans l'ordre", () => {
    expect(names("squat")[0]).toMatch(/^Squat/);
    expect(searchExercises(exercises, "  ")).toEqual(exercises);
    expect(searchExercises(exercises, "zzz")).toEqual([]);
  });
});

describe("poids du corps", () => {
  it("ne s'écrit jamais « 0 kg »", () => {
    expect(loadText({}, 0)).toBe("poids du corps");
    expect(loadText({ assisted: true }, 0)).toBe("sans aide");
    expect(loadText({}, 60)).toBe("60 kg");
  });
});

describe("régler une charge : mêmes pas et mêmes limites partout", () => {
  const dc = exerciseOf("dc", exercises);
  const el = exerciseOf("el", exercises);
  it("un kilo aux haltères, 2,5 kg ailleurs, entre 0 et 400 kg", () => {
    expect([bumpLoad(dc, 60, 1), bumpLoad(dc, 60, -1), bumpLoad(el, 8, 1), bumpLoad(el, 8, -1)]).toEqual([62.5, 57.5, 9, 7]);
    expect([bumpLoad(dc, 0, -1), bumpLoad(dc, 400, 1)]).toEqual([0, 400]);
  });
  it("au clavier : au quart de kilo, dans les mêmes limites", () => {
    expect([typedLoad(61.3), typedLoad(-4), typedLoad(900)]).toEqual([61.25, 0, 400]);
  });
});

describe("un seul pas de charge", () => {
  it("celui de l'exercice s'il est réglé ; sinon 1 kg aux haltères et sous 10 kg à la poulie, 2,5 kg ailleurs", () => {
    const at = (id: string, w: number, step?: number) => loadStep({ ...exerciseOf(id, exercises), ...(step ? { step } : {}) }, w);
    expect([at("el", 8), at("elp", 6), at("elp", 12.5), at("dc", 60), at("tr", 0), at("tr", 5)]).toEqual([1, 1, 2.5, 2.5, 2.5, 2.5]);
    expect([at("el", 8, 2), at("elp", 6, 2.5), at("pr", 120, 10)]).toEqual([2, 2.5, 10]);
  });
  it("les boutons − et + le suivent, et se rejoignent autour de 10 kg", () => {
    const pr = { ...exerciseOf("pr", exercises), step: 10 };
    expect([bumpLoad(pr, 120, 1), bumpLoad(pr, 120, -1), bumpLoad(pr, 5, -1)]).toEqual([130, 110, 0]);
    const elp = exerciseOf("elp", exercises);
    expect([bumpLoad(elp, 9, 1), bumpLoad(elp, 10, -1), bumpLoad(elp, 10, 1)]).toEqual([10, 9, 12.5]);
  });
});

describe("récapitulatif : objectifs et échauffement", () => {
  const goal = { kind: "reps", base: 8, sets: 2, reps: 9, repsMax: 10, weightKg: 60 } as const;
  const item = { exerciseId: "dc", sets: 2, reps: 9, weightKg: 60, goal };
  const set = (reps: number, p = {}) => ({ reps, weightKg: 60, done: true, ...p });
  it("l'échauffement ne compte pas dans les séries", () => {
    const r = recap({ name: "A", items: [item] }, [[set(8, { warmup: true, weightKg: 30 }), set(8, { warmup: true, weightKg: 40, done: false }), set(9), set(9)]], exercises, {});
    expect([r.done, r.total]).toEqual([2, 2]);
  });
  it("compte les objectifs atteints, sans compter les exercices qui n'en ont pas", () => {
    const items = [item, { ...item, exerciseId: "rb" }, { exerciseId: "dm", sets: 1, reps: 8, weightKg: 30 }];
    const r = recap({ name: "A", items }, [[set(9), set(9)], [set(9), set(8)], [set(8)]], exercises, {});
    expect(r.goals).toEqual({ reached: 1, total: 2 });
    expect(r.items.map((x) => x.reached)).toEqual([true, false, undefined]);
  });
});
