import { describe, expect, it } from "vitest";
import { exercises } from "@/data/library";
import { PROGRAMS } from "@/data/programs";
import { estimatedDuration, muscleCounts } from "./content";
import { WEEK_SETS } from "./physique";
import { installProgram, recommendProgram, scheduleOf } from "./programs";
import type { ProgramDay } from "./types";

const byId = (id: string) => PROGRAMS.find((p) => p.id === id)!;
const minutes = (label: string) => (label.includes("h") ? Number(label.split(" h")[0]) * 60 + (Number(label.split("h ")[1]?.replace(" min", "")) || 0) : Number(label.replace(" min", "")));

describe("catalogue de programmes", () => {
  it("chaque séance n'utilise que des exercices connus, sans doublon, et dure entre 20 minutes et 1 h 15", () => {
    const known = new Set(exercises.map((e) => e.id));
    const ids = PROGRAMS.flatMap((p) => p.templates.map((t) => t.id));
    expect(new Set(ids).size).toBe(ids.length);
    for (const p of PROGRAMS) {
      for (const t of p.templates) {
        expect(t.items.every((i) => known.has(i.exerciseId)), t.name).toBe(true);
        expect(new Set(t.items.map((i) => i.exerciseId)).size, t.name).toBe(t.items.length);
        const m = minutes(estimatedDuration(t.items, exercises));
        expect(m, `${t.name} : ${m} min`).toBeGreaterThanOrEqual(20);
        expect(m, `${t.name} : ${m} min`).toBeLessThanOrEqual(75);
      }
    }
  });

  it("corps entier et recomposition travaillent tout le corps sur la semaine", () => {
    for (const id of ["corps-entier", "recomposition", "haut-bas", "pousser-tirer-jambes"]) {
      const worked = muscleCounts(byId(id).templates.flatMap((t) => t.items), exercises);
      for (const m of ["Pectoraux", "Dos", "Épaules", "Biceps", "Triceps", "Quadriceps", "Ischios", "Fessiers", "Abdos"]) expect(worked[m] ?? 0, `${id} : ${m}`).toBeGreaterThan(0);
    }
  });

  it("la recomposition finit ses séances de force par du cardio", () => {
    const rc = byId("recomposition");
    for (const t of rc.templates.slice(0, 3)) expect(exercises.find((e) => e.id === t.items.at(-1)!.exerciseId)!.kind).toBe("cardio");
  });
});

describe("programmes pour construire son physique", () => {
  /** Séries par muscle sur une semaine de `days` séances. */
  const week = (id: string, days: number) => muscleCounts(scheduleOf(byId(id), days).flatMap((t) => t.items), exercises);
  const gear = (id: string) => [...new Set(byId(id).templates.flatMap((t) => t.items.map((i) => exercises.find((e) => e.id === i.exerciseId)!.equipment)))].sort();

  it("chacun donne à ce qu'il promet au moins les 10 séries du repère, dès son plus petit nombre de séances", () => {
    const promises: [string, string[]][] = [
      ["dos-epaules", ["Dos", "Épaules"]],
      ["haut-du-corps", ["Dos", "Épaules"]],
      ["fessiers-jambes", ["Fessiers", "Quadriceps"]],
    ];
    for (const [id, muscles] of promises) for (const m of muscles) expect(week(id, Math.min(...byId(id).days))[m] ?? 0, `${id} : ${m}`).toBeGreaterThanOrEqual(WEEK_SETS);
    for (const m of ["Pectoraux", "Biceps", "Triceps"]) expect(week("haut-du-corps", 4)[m], m).toBeGreaterThanOrEqual(8);
  });

  it("aucun n'oublie le reste du corps", () => {
    for (const id of ["dos-epaules", "haut-du-corps", "fessiers-jambes", "force", "halteres", "poids-du-corps"]) {
      const w = week(id, 3);
      for (const m of ["Pectoraux", "Dos", "Épaules", "Quadriceps", "Ischios", "Fessiers"]) expect(w[m] ?? 0, `${id} : ${m}`).toBeGreaterThanOrEqual(3);
    }
  });

  it("haltères seuls et poids du corps tiennent leur parole sur le matériel", () => {
    expect(gear("halteres")).toEqual(["Haltères", "Poids du corps"]);
    expect(gear("poids-du-corps")).toEqual(["Poids du corps"]);
  });

  it("la force : chaque séance s'ouvre sur deux mouvements lourds à 6 répétitions au plus", () => {
    for (const t of byId("force").templates) for (const i of t.items.slice(0, 2)) expect(i.reps, `${t.name} : ${i.exerciseId}`).toBeLessThanOrEqual(6);
  });
});

describe("programme conseillé", () => {
  it("un débutant commence par tout le corps, ou les machines pour reprendre", () => {
    expect(recommendProgram("Reprendre une routine", 3, "debutant")).toBe("machines");
    expect(recommendProgram("Prendre du muscle", 5, "debutant")).toBe("corps-entier");
    expect(recommendProgram("Perdre du poids", 3, "debutant")).toBe("perte-de-poids");
  });

  it("ensuite, l'objectif et le nombre de jours décident", () => {
    expect(recommendProgram("Prendre du muscle", 3, "intermediaire")).toBe("corps-entier");
    expect(recommendProgram("Prendre du muscle", 4, "intermediaire")).toBe("haut-bas");
    expect(recommendProgram("Prendre du muscle", 6, "confirme")).toBe("pousser-tirer-jambes");
    expect(recommendProgram("Perdre du poids", 4, "intermediaire")).toBe("recomposition");
    expect(recommendProgram("Garder la forme", 2, "intermediaire")).toBe("corps-entier");
    expect(recommendProgram("Autre", 1, "confirme")).toBe("corps-entier");
  });

  it("le programme conseillé existe toujours", () => {
    for (const goal of ["Reprendre une routine", "Perdre du poids", "Prendre du muscle", "Garder la forme", "Autre"])
      for (let d = 1; d <= 7; d++) for (const l of ["debutant", "intermediaire", "confirme"] as const) expect(byId(recommendProgram(goal, d, l)), `${goal} ${d} ${l}`).toBeDefined();
  });
});

describe("mise en place d'un programme", () => {
  const week: ProgramDay[] = [
    { weekday: 4, time: "19:30", templateId: "t3" },
    { weekday: 0, time: "19:30", templateId: "t1" },
    { weekday: 2, time: "18:00", templateId: "t2" },
  ];

  it("les séances tournent quand il y a plus de jours que de séances", () => {
    expect(scheduleOf(byId("pousser-tirer-jambes"), 5).map((t) => t.name)).toEqual(["Pousser", "Tirer", "Jambes", "Pousser", "Tirer"]);
    expect(scheduleOf(byId("corps-entier"), 2).map((t) => t.id)).toEqual(["ce-a", "ce-b"]);
  });

  it("les jours reçoivent les séances dans l'ordre de la semaine, les heures ne bougent pas", () => {
    const mine = [{ id: "perso", name: "La mienne", items: [] }];
    const out = installProgram(byId("corps-entier"), mine, week);
    expect(out.program).toEqual([
      { weekday: 4, time: "19:30", templateId: "ce-c" },
      { weekday: 0, time: "19:30", templateId: "ce-a" },
      { weekday: 2, time: "18:00", templateId: "ce-b" },
    ]);
    expect(out.templates.map((t) => t.id)).toEqual(["perso", "ce-a", "ce-b", "ce-c"]);
  });

  it("réinstaller un programme remplace ses séances au lieu de les doubler", () => {
    const once = installProgram(byId("express"), [], week);
    const twice = installProgram(byId("express"), once.templates, once.program);
    expect(twice.templates.map((t) => t.id)).toEqual(["ex-a", "ex-b", "ex-c"]);
  });
});
