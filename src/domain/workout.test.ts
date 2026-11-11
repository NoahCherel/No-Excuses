import { describe, expect, it } from "vitest";
import { exercises, templates } from "@/data/mock";
import { mk } from "./__fixtures__/session";
import { initialLog } from "./content";
import { addSet, focusText, removeSet, setNote, setRemaining, swapChoices, swapInWorkout } from "./workout";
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
    expect(focusText(noted, 0, exercises)).toBe("Développé couché (dc), exercice 1 sur 6, série 1 sur 4, 8 × 60 kg, note : Épaule qui tire");
  });
});
