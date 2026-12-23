import { describe, expect, it } from "vitest";
import { exercises, templates } from "@/data/mock";
import { mk } from "./__fixtures__/session";
import { exerciseOf, initialLog } from "./content";
import { addExerciseInWorkout, addSet, focusText, moveExerciseInWorkout, nextAfterSet, removeExerciseInWorkout, removeSet, setNote, setOne, setRemaining, setName, swapChoices, swapInWorkout, toggleSuperset, toggleWarmup, toggleWarmups, warmupSets } from "./workout";
import type { Session } from "./types";

const plan = { name: "Haut du corps", items: templates[0]!.items.map((i) => ({ ...i })) };
const start = (): Session => mk({ id: "s", status: "en_cours", plan, log: initialLog(plan, exercises) });
const aligned = (s: Session) => s.plan!.items.every((it, i) => (it.sets ?? 1) === s.log![i]!.length) && s.plan!.items.length === s.log!.length;

describe("séance en cours", () => {
  it("ajoute et retire une série : le contenu et la saisie restent alignés", () => {
    const more = addSet(start(), 0, exercises)!;
    expect(more.log![0]).toHaveLength(5);
    expect(more.plan!.items[0]!.sets).toBe(5);
    expect(more.log![0]!.at(-1)).toEqual({ reps: 8, weightKg: 60, done: false });
    const less = removeSet(more, 0)!;
    expect(less.log![0]).toHaveLength(4);
    expect(aligned(more) && aligned(less)).toBe(true);
  });

  it("dix séries au plus, une au moins, et une série faite ne se retire pas", () => {
    let s = start();
    for (let k = 0; k < 10; k++) s = addSet(s, 0, exercises) ?? s;
    expect(s.log![0]).toHaveLength(10);
    let one = start();
    for (let k = 0; k < 10; k++) one = removeSet(one, 0) ?? one;
    expect(one.log![0]).toHaveLength(1);
    const done = { ...start(), log: start().log!.map((l, i) => (i === 0 ? l.map((q) => ({ ...q, done: true })) : l)) };
    expect(removeSet(done, 0)).toBeNull();
  });

  it("change les séries restantes sans toucher à celles déjà faites", () => {
    const s = start();
    const first = { ...s, log: s.log!.map((l, i) => (i === 0 ? l.map((q, j) => (j === 0 ? { ...q, done: true } : q)) : l)) };
    const out = setRemaining(first, 0, { weightKg: 55 });
    expect(out.log![0]!.map((q) => q.weightKg)).toEqual([60, 55, 55, 55]);
    expect(out.plan!.items[0]!.weightKg).toBe(55);
  });

  it("remplace un exercice pas commencé, jamais un exercice entamé ni par un doublon", () => {
    const out = swapInWorkout(start(), 0, "dih", exercises)!;
    expect(out.plan!.items[0]).toMatchObject({ exerciseId: "dih", sets: 4, reps: 8, weightKg: 10 });
    expect(swapInWorkout(start(), 0, "dih", exercises, 1)!.plan!.items[0]!.weightKg).toBe(22.5);
    expect(out.log![0]).toHaveLength(4);
    expect(aligned(out)).toBe(true);
    expect(swapInWorkout(start(), 0, "rb", exercises)).toBeNull();
    const s = start();
    const begun = { ...s, log: s.log!.map((l, i) => (i === 0 ? l.map((q, j) => (j === 0 ? { ...q, done: true } : q)) : l)) };
    expect(swapInWorkout(begun, 0, "dih", exercises)).toBeNull();
  });

  it("propose d'abord des exercices du même muscle, hors ceux de la séance", () => {
    const names = swapChoices(start(), 0, exercises);
    expect(names.length).toBeGreaterThan(0);
    expect(names[0]!.muscle).toBe("Pectoraux");
    expect(names.some((e) => e.id === "dc" || e.id === "rb")).toBe(false);
  });

  it("garde une note par exercice, et dit au coach où il en est", () => {
    const noted = setNote(start(), 0, "  Épaule qui tire  ");
    expect(noted.plan!.items[0]!.note).toBe("Épaule qui tire");
    expect(setNote(noted, 0, "").plan!.items[0]).not.toHaveProperty("note");
    expect(focusText(noted, 0, exercises)).toBe("Développé couché (dc), exercice 1 sur 6, série 1 sur 4, 8 × 60 kg");
  });

  it("modifie une seule série (même déjà faite) et bascule une série en échauffement", () => {
    const s = setOne(start(), 0, 0, { done: true, weightKg: 40 })!;
    const edited = setOne(s, 0, 0, { reps: 10, weightKg: 42.5 })!;
    expect(edited.log![0]!.map((q) => [q.reps, q.weightKg, q.done])).toEqual([
      [10, 42.5, true],
      [8, 60, false],
      [8, 60, false],
      [8, 60, false],
    ]);
    const warm = toggleWarmup(edited, 0, 0, exercises)!;
    expect(warm.log![0]![0]!.warmup).toBe(true);
    expect(toggleWarmup(warm, 0, 0, exercises)!.log![0]![0]!.warmup).toBeUndefined();
  });

  it("enchaîne un superset A1 -> A2 sans repos, puis retour sur A1 avec repos", () => {
    const linked = toggleSuperset(start(), 0, exercises)!;
    expect(linked.plan!.items[0]!.superset).toBe(true);
    expect(nextAfterSet(linked, 0, 0)).toEqual({ nextIndex: 1, startRest: false, finished: false });
    const afterA1 = setOne(linked, 0, 0, { done: true })!;
    expect(nextAfterSet(afterA1, 1, 0)).toEqual({ nextIndex: 0, startRest: true, finished: false });
  });

  it("monte un exercice avec ses séries, délie le superset touché, et reste dans la séance", () => {
    const linked = toggleSuperset(start(), 0, exercises)!;
    const done = { ...linked, log: linked.log!.map((l, k) => (k === 1 ? l.map((q, j) => (j === 0 ? { ...q, done: true } : q)) : l)) };
    const moved = moveExerciseInWorkout(done, 1, -1)!;
    expect(moved.plan!.items.slice(0, 2).map((x) => x.exerciseId)).toEqual([done.plan!.items[1]!.exerciseId, done.plan!.items[0]!.exerciseId]);
    expect(moved.log![0]![0]!.done).toBe(true);
    expect(moved.plan!.items.some((x) => x.superset)).toBe(false);
    expect(aligned(moved)).toBe(true);
    expect(moveExerciseInWorkout(start(), 0, -1)).toBeNull();
  });

  it("ajoute et retire un exercice non commencé en cours de séance", () => {
    const added = addExerciseInWorkout(start(), "cb", exercises, 1)!;
    expect(added.plan!.items.at(-1)!.exerciseId).toBe("cb");
    expect(added.log).toHaveLength(added.plan!.items.length);
    const removed = removeExerciseInWorkout(added, added.plan!.items.length - 1)!;
    expect(removed.plan!.items).toHaveLength(start().plan!.items.length);
  });

  it("ne copie pas warmup lors d'un ajout de série et casse un superset si le partenaire passe en cardio", () => {
    const oneWarmup = toggleWarmup(
      { ...start(), plan: { name: "Haut", items: [{ exerciseId: "dc", sets: 1, reps: 8, weightKg: 40 }] }, log: [[{ reps: 8, weightKg: 40, done: false }]] },
      0,
      0,
      exercises,
    )!;
    const withAdded = addSet(oneWarmup, 0, exercises)!;
    expect(withAdded.log![0]![1]!.warmup).toBeUndefined();

    const linked = toggleSuperset(start(), 0, exercises)!;
    const swappedCardio = swapInWorkout(linked, 1, "ra", exercises)!;
    expect(swappedCardio.plan!.items[0]!.superset).toBeUndefined();
  });
});

describe("remplacer un exercice d'un superset", () => {
  it("le superset tient, sauf si le remplaçant est du cardio", () => {
    const s = mk({ status: "en_cours", plan: { name: "A", accepted: true, items: [{ exerciseId: "dc", sets: 3, reps: 8, weightKg: 60, superset: true }, { exerciseId: "rb", sets: 3, reps: 8, weightKg: 50 }] }, log: [[{ reps: 8, weightKg: 60, done: false }], [{ reps: 8, weightKg: 50, done: false }]] });
    expect(swapInWorkout(s, 0, "dch", exercises)!.plan!.items[0]!.superset).toBe(true);
    expect(swapInWorkout(s, 0, exercises.find((e) => e.kind === "cardio")!.id, exercises)!.plan!.items[0]!.superset).toBeUndefined();
  });
});

describe("échauffement calculé", () => {
  const sets = (id: string, w: number, step?: number) => warmupSets({ ...exerciseOf(id, exercises), ...(step ? { step } : {}) }, w).map((q) => [q.reps, q.weightKg]);
  it("monte par paliers vers la charge de travail, avec des charges qui existent", () => {
    expect(sets("dc", 100)).toEqual([[8, 50], [5, 70], [3, 85]]);
    expect(sets("dc", 62.5)).toEqual([[8, 30], [5, 42.5], [3, 52.5]]);
    expect(sets("dc", 40)).toEqual([[8, 20], [4, 30]]);
    // Deux haltères de 30 kg : 60 kg dans les mains, trois paliers.
    expect(sets("dch", 30, 2)).toEqual([[8, 14], [5, 20], [3, 24]]);
    expect(sets("el", 8)).toEqual([[10, 4]]);
  });
  it("barre à vide, poids du corps, aide ou secondes : rien à calculer", () => {
    expect([sets("dc", 20), sets("tr", 0), sets("tra", 30), sets("ga", 0)]).toEqual([[], [], [], []]);
  });

  it("s'ajoute devant, se retire tant qu'il n'est pas commencé, sans toucher aux séries de travail", () => {
    const s = toggleWarmups(start(), 0, exercises)!;
    expect(s.log![0]!.map((q) => [!!q.warmup, q.weightKg])).toEqual([[true, 30], [true, 40], [true, 50], [false, 60], [false, 60], [false, 60], [false, 60]]);
    expect(s.plan!.items[0]!.sets).toBe(4);
    expect(setRemaining(s, 0, { weightKg: 55 }).log![0]!.map((q) => q.weightKg)).toEqual([30, 40, 50, 55, 55, 55, 55]);
    expect(toggleWarmups(s, 0, exercises)!.log![0]).toEqual(start().log![0]);
    const begun = setOne(s, 0, 0, { done: true })!;
    expect(toggleWarmups(begun, 0, exercises)!.log![0]!.map((q) => !!q.warmup)).toEqual([true, false, false, false, false]);
    const working = { ...start(), log: start().log!.map((l, i) => (i === 0 ? l.map((q, j) => (j === 0 ? { ...q, done: true } : q)) : l)) };
    expect(toggleWarmups(working, 0, exercises)).toBeNull();
  });

  it("ajouter ou retirer une série ne compte que les séries de travail", () => {
    const s = toggleWarmups(start(), 0, exercises)!;
    expect(addSet(s, 0, exercises)!.plan!.items[0]!.sets).toBe(5);
    let less = s;
    for (let k = 0; k < 10; k++) less = removeSet(less, 0) ?? less;
    expect(less.log![0]!.map((q) => !!q.warmup)).toEqual([true, true, true, false]);
    expect(less.plan!.items[0]!.sets).toBe(1);
  });

  it("chaque série a son nom : l'échauffement ne décale pas les numéros", () => {
    const log = toggleWarmups(start(), 0, exercises)!.log![0]!;
    expect([0, 2, 3, 6].map((k) => setName(log, k))).toEqual(["Échauffement 1", "Échauffement 3", "Série 1", "Série 4"]);
  });
});

describe("où il en est, dit au coach", () => {
  it("l'échauffement et les séries se comptent à part, comme à l'écran", () => {
    const warm = toggleWarmups(start(), 0, exercises)!;
    const n = warm.log![0]!.filter((q) => q.warmup).length;
    expect(focusText(warm, 0, exercises)).toContain(`échauffement 1 sur ${n}, `);
    const ready: Session = { ...warm, log: warm.log!.map((l, i) => (i ? l : l.map((q) => (q.warmup ? { ...q, done: true } : q)))) };
    expect(focusText(ready, 0, exercises)).toContain("série 1 sur 4, 8 × 60 kg");
  });
});
