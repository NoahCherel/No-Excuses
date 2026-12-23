import { describe, expect, it } from "vitest";
import { BODY, FIG, JN, ZONE } from "@/components/exercise/figures";
import { bumpLoad, defaultItem, dose, EQUIPMENTS, exerciseNamed, exerciseOf, loadStep, loadText, MUSCLES, NICKNAMES, plain, searchExercises, stepChoices, withLoad } from "@/domain/content";
import { bestEstimated1RM, startItem } from "@/domain/progression";
import { exerciseStats } from "@/domain/goals";
import { warmupSets } from "@/domain/workout";
import { mk } from "@/domain/__fixtures__/session";
import { exercises } from "./library";

const of = (id: string) => exerciseOf(id, exercises);
const list = (ok: (e: (typeof exercises)[number]) => boolean) => exercises.filter((e) => !ok(e)).map((e) => e.id);

describe("bibliothèque complète", () => {
  it("chaque exercice est complet : dessin à lui, conseil en phrases, muscles et matériel connus", () => {
    expect(exercises.length).toBeGreaterThan(280);
    expect(new Set(exercises.map((e) => e.id)).size).toBe(exercises.length);
    expect(list((e) => !!FIG[e.id]?.a && !!FIG[e.id]?.b)).toEqual([]);
    expect(list((e) => /^[A-ZÉÈÀÊÎÔ].+[.]$/.test(e.tip) && e.tip.length > 30 && e.tip.length < 170)).toEqual([]);
    expect(list((e) => MUSCLES.includes(e.muscle) && e.secondary.every((m) => MUSCLES.includes(m) && m !== e.muscle) && new Set(e.secondary).size === e.secondary.length)).toEqual([]);
    expect(list((e) => EQUIPMENTS.includes(e.equipment))).toEqual([]);
    // Une charge de départ partout où il y en a une ; jamais à l'élastique.
    expect(list((e) => e.kind !== "force" || ["Poids du corps", "Élastique"].includes(e.equipment) || !!e.refKg)).toEqual([]);
    expect(exercises.filter((e) => e.equipment === "Élastique" && e.refKg).map((e) => e.id)).toEqual([]);
  });

  it("deux exercices n'ont jamais le même nom, à un accent, un pluriel ou un mot de liaison près", () => {
    const key = (n: string) =>
      plain(n)
        .split(/[^a-z0-9]+/)
        .filter((w) => w && !["a", "la", "le", "les", "au", "aux", "l", "de", "du", "des", "sur", "avec"].includes(w))
        .map((w) => w.replace(/s$/, ""))
        .sort()
        .join(" ");
    const seen = new Map<string, string>();
    const twins = exercises.filter((e) => {
      const k = key(e.name);
      const dup = seen.has(k);
      seen.set(k, e.name);
      return dup;
    });
    expect(twins.map((e) => e.name)).toEqual([]);
  });

  it("chaque groupe a de quoi choisir, et se voit sur le dessin et la carte du corps", () => {
    for (const m of MUSCLES) {
      expect(exercises.filter((e) => e.muscle === m).length, m).toBeGreaterThanOrEqual(5);
      expect(ZONE[m], m).toBeTruthy();
      if (m !== "Cardio") expect(BODY.some((z) => z[0] === m), m).toBe(true);
    }
    for (const q of EQUIPMENTS) expect(exercises.filter((e) => e.equipment === q).length, q).toBeGreaterThanOrEqual(8);
  });

  it("les dessins restent dans leur cadre", () => {
    const out = Object.entries(FIG)
      .filter(([, f]) => [f.a, f.b].some((p) => p.trim().split(" ").some((q) => q !== "-" && (([x, y]) => !(x! >= 0 && x! <= 120 && y! >= 0 && y! <= 100))(q.split(",").map(Number)))))
      .map(([id]) => id);
    expect(out).toEqual([]);
    // Les charges aussi : une barre ne sort pas par le haut.
    const at = (p: string, joint: string) => p.trim().split(" ")[JN.indexOf(joint)]!.split(",").map(Number) as [number, number];
    const cut = Object.entries(FIG).filter(([, f]) => (f.g ?? []).some(([j, r]) => [f.a, f.b].some((p) => at(p, j as string)[1] - (r as number) < -1.5)));
    expect(cut.map(([id]) => id)).toEqual([]);
  });

  it("les surnoms visent des exercices qui existent, et les mots de salle trouvent le bon", () => {
    expect(Object.keys(NICKNAMES).filter((id) => !exercises.some((e) => e.id === id))).toEqual([]);
    const first = (q: string) => searchExercises(exercises, q)[0]?.id;
    expect(first("power clean")).toBe("epp");
    expect(first("turkish get up")).toBe("tgu");
    expect(first("glute ham")).toBe("ghr");
    expect(first("copenhague")).toBe("cop");
    expect(first("wrist curl")).toBe("fpo");
    expect(first("floor press")).toBe("dso");
    for (const w of ["trapeze", "avant bras", "adducteurs", "lombaires", "kettlebell", "elastique"]) expect(searchExercises(exercises, w).length, w).toBeGreaterThanOrEqual(5);
  });

  it("des phrases ordinaires ne désignent pas un exercice", () => {
    for (const t of ["ça marche", "je m'arrache ce soir", "la course au temps", "j'ai marché une heure", "je saute la séance", "c'était clean", "c'est du sprint"]) expect(exerciseNamed(t, exercises)?.name ?? null, t).toBeNull();
  });
});

describe("nouveau matériel", () => {
  it("kettlebell : de 4 en 4 kg ; élastique : sans charge, et ça se dit", () => {
    expect(of("kbs").equipment).toBe("Kettlebell");
    expect(loadStep(of("kbs"), 16)).toBe(4);
    expect(bumpLoad(of("kbs"), 16, 1)).toBe(20);
    expect(stepChoices(of("kbs"))).toContain(4);
    expect(stepChoices(of("dc"))).not.toContain(4);
    expect(defaultItem(of("kbs")).weightKg).toBe(16);
    expect(defaultItem(of("cel")).weightKg).toBe(0);
    expect(loadText(of("cel"), 0)).toBe("à l'élastique");
    expect(withLoad(of("cel"), 0)).toBe("à l'élastique");
    expect(dose(defaultItem(of("cel")), of("cel"))).toBe("3 × 10");
  });

  it("une kettlebell part toujours d'un poids qui existe, à tous les niveaux", () => {
    const loads = exercises.filter((e) => e.equipment === "Kettlebell").flatMap((e) => [0.4, 0.6, 0.94, 1, 1.3].map((f) => startItem(e, f).weightKg!));
    expect(loads.filter((w) => w < 4 || w % 4 !== 0)).toEqual([]);
    expect(startItem(of("kbs"), 1).weightKg).toBe(16);
  });

  it("mouvements lestés : la charge est le lest, sans faux 1RM ni échauffement calculé", () => {
    expect(defaultItem(of("trl")).weightKg).toBe(10);
    expect(warmupSets(of("trl"), 20)).toEqual([]);
    const s = mk({ id: "a", date: "2026-11-02", status: "terminee", plan: { name: "Dos", items: [{ exerciseId: "trl", sets: 1, reps: 5, weightKg: 20 }] }, log: [[{ reps: 5, weightKg: 20, done: true }]] });
    expect(bestEstimated1RM([s], exercises, "trl")).toBeNull();
    expect(exerciseStats([s], exercises, "trl").records.map((r) => r.label)).toEqual(["Charge", "Répétitions"]);
  });

  it("dips assistés : moins d'aide, c'est mieux", () => {
    expect(of("dipas").assisted).toBe(true);
  });
});

describe("groupes plus justes", () => {
  it("shrugs, lombaires, adduction et prise ont leur vrai groupe", () => {
    expect(["shr", "shrb"].map((id) => of(id).muscle)).toEqual(["Trapèzes", "Trapèzes"]);
    expect(of("lomb").muscle).toBe("Lombaires");
    expect(of("add").muscle).toBe("Adducteurs");
    expect(["cpro", "fw", "sus"].map((id) => of(id).muscle)).toEqual(["Avant-bras", "Avant-bras", "Avant-bras"]);
    expect(of("sdtc").secondary).toContain("Lombaires");
  });
});
