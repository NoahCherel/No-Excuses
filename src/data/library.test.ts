import { describe, expect, it } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { bumpLoad, defaultItem, dose, EQUIPMENTS, exerciseNamed, exerciseOf, loadStep, loadText, MUSCLES, NICKNAMES, plain, searchExercises, stepChoices, withLoad } from "@/domain/content";
import { bestEstimated1RM, startItem } from "@/domain/progression";
import { exerciseStats } from "@/domain/goals";
import { warmupSets } from "@/domain/workout";
import { mk } from "@/domain/__fixtures__/session";
import { alternatives } from "@/domain/similar";
import { exercises } from "./library";
import { MISTAKES } from "./mistakes";
import { JOINT_NAMES, MUSCLE_NAMES } from "./anatomy";

type Raw = { m: [string, number][]; e: [string, string, string][]; j: [string, number][]; s: number };
const motions = JSON.parse(readFileSync("src/data/motions.json", "utf8")) as Record<string, Raw>;

const of = (id: string) => exerciseOf(id, exercises);
const list = (ok: (e: (typeof exercises)[number]) => boolean) => exercises.filter((e) => !ok(e)).map((e) => e.id);

describe("bibliothèque complète", () => {
  it("chaque exercice est complet : conseil en phrases, muscles et matériel connus", () => {
    expect(exercises.length).toBe(735);
    expect(new Set(exercises.map((e) => e.id)).size).toBe(exercises.length);
    expect(list((e) => /^[A-ZÉÈÀÊÎÔ].+[.]$/.test(e.tip) && e.tip.length > 30 && e.tip.length < 170)).toEqual([]);
    expect(list((e) => MUSCLES.includes(e.muscle) && e.secondary.every((m) => MUSCLES.includes(m) && m !== e.muscle) && new Set(e.secondary).size === e.secondary.length)).toEqual([]);
    expect(list((e) => EQUIPMENTS.includes(e.equipment))).toEqual([]);
    // Une charge de départ partout où il y en a une ; jamais à l'élastique ni aux sangles.
    expect(list((e) => e.kind !== "force" || ["Poids du corps", "Élastique", "Sangles"].includes(e.equipment) || !!e.refKg)).toEqual([]);
    expect(exercises.filter((e) => ["Élastique", "Sangles"].includes(e.equipment) && e.refKg).map((e) => e.id)).toEqual([]);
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

  it("chaque groupe et chaque matériel ont de quoi choisir", () => {
    for (const m of MUSCLES) expect(exercises.filter((e) => e.muscle === m).length, m).toBeGreaterThanOrEqual(5);
    for (const q of EQUIPMENTS) expect(exercises.filter((e) => e.equipment === q).length, q).toBeGreaterThanOrEqual(8);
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
    const loads = exercises.filter((e) => e.equipment === "Kettlebell" && e.kind === "force").flatMap((e) => [0.4, 0.6, 0.94, 1, 1.3].map((f) => startItem(e, f).weightKg!));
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

describe("démonstrations 3D", () => {
  it("chaque exercice a son mouvement à lui, avec ses fichiers pour les deux corps", () => {
    expect(list((e) => !!e.motion && !!motions[e.motion])).toEqual([]);
    expect(new Set(exercises.map((e) => e.motion)).size).toBe(exercises.length);
    expect(Object.keys(motions).filter((id) => !exercises.some((e) => e.motion === id))).toEqual([]);
    const missing = exercises.flatMap((e) => ["male", "female"].flatMap((sex) => [`clips/${sex}/${e.motion}.bin`, `thumbs/${sex}/${e.motion}.webp`])).filter((f) => !existsSync(`public/3d/${f}`));
    expect(missing).toEqual([]);
  });

  it("muscles, articulations et erreurs ont tous un texte français, sans reste", () => {
    const all = Object.values(motions);
    const labels = new Set(all.flatMap((m) => m.e.map(([, region, label]) => `${region}|${label}`)));
    expect([...labels].filter((k) => !MISTAKES[k])).toEqual([]);
    expect(Object.keys(MISTAKES).filter((k) => !labels.has(k))).toEqual([]);
    expect([...new Set(all.flatMap((m) => m.m.map((x) => x[0])))].filter((n) => !MUSCLE_NAMES[n])).toEqual([]);
    expect([...new Set(all.flatMap((m) => m.j.map((x) => x[0])))].filter((n) => !(n in JOINT_NAMES))).toEqual([]);
  });

  it("le muscle principal de la fiche est bien celui que la démonstration met en couleur", () => {
    const names: Record<string, string[]> = {
      Pectoraux: ["Chest"], Dos: ["Lats", "Upper Back"], Trapèzes: ["Traps", "Neck"], Lombaires: ["Lower Back"], Épaules: ["Front Delts", "Side Delts", "Rear Delts"], Biceps: ["Biceps"], Triceps: ["Triceps"],
      "Avant-bras": ["Forearms"], Quadriceps: ["Quads", "Hip Flexors"], Ischios: ["Hamstrings"], Fessiers: ["Glutes", "Abductors"], Adducteurs: ["Adductors"], Mollets: ["Calves", "Tibialis"], Abdos: ["Core", "Obliques"],
    };
    expect(list((e) => e.muscle === "Cardio" || motions[e.motion!]!.m.some(([n, share]) => share >= 0.7 && names[e.muscle]!.includes(n)))).toEqual([]);
  });

  it("machine prise : des remplaçants du même muscle, sur un autre matériel", () => {
    const near = (id: string) => alternatives(of(id), exercises).map((e) => e.id);
    expect(near("pr").length).toBe(6);
    expect(alternatives(of("dc"), exercises).every((e) => e.muscle === "Pectoraux" && e.move === "Pousser" && e.id !== "dc")).toBe(true);
    expect(new Set(alternatives(of("dc"), exercises).map((e) => e.equipment)).size).toBeGreaterThanOrEqual(3);
    expect(near("tv")).toContain("tr");
    // Les étirements sont rares pour certains muscles : ceux-là restent entre eux.
    expect(exercises.filter((e) => e.move !== "Mobilité" && alternatives(e, exercises).length < 3).map((e) => e.id)).toEqual([]);
    expect(exercises.filter((e) => e.move === "Mobilité").flatMap((e) => alternatives(e, exercises)).every((e) => e.move === "Mobilité")).toBe(true);
    // Un étirement ne remplace jamais une série de travail.
    expect(alternatives(of("sq"), exercises).some((e) => e.move === "Mobilité")).toBe(false);
  });
});
