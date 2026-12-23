import { describe, expect, it } from "vitest";
import { exercises } from "@/data/library";
import { mk } from "./__fixtures__/session";
import { beforeAfter, behindMuscles, gapText, measureError, measureSeries, measureText, measureTrend, parseMeasure, photosOf, typicalSets, weekSets, WEEK_SETS, withMeasure } from "./physique";
import type { Measure, PlanItem, SetLog, Template } from "./types";

const done = (n: number, reps = 10): SetLog[] => Array.from({ length: n }, () => ({ reps, weightKg: 20, done: true }));
const bench = (sets: number): PlanItem[] => [{ exerciseId: "dc", sets, reps: 10, weightKg: 60 }];
const held = (date: string, sets: number) => mk({ id: `s-${date}`, date, status: "terminee", plan: { name: "Pecs", items: bench(sets) }, log: [done(sets)] });

describe("séries par muscle sur la semaine", () => {
  const templates: Template[] = [{ id: "t1", name: "Pecs", items: bench(4) }];

  it("compte les séances tenues de la période, un muscle qui aide pour une demi-série", () => {
    const sessions = [held("2026-11-02", 4), held("2026-11-08", 2), held("2026-11-09", 5), mk({ id: "m", date: "2026-11-04", status: "manquee", plan: { name: "Pecs", items: bench(8) } })];
    expect(weekSets(sessions, templates, exercises, "2026-11-02")).toEqual({ Pectoraux: 6, Triceps: 3, Épaules: 3 });
  });

  it("une séance tenue sans rien saisir compte pour ce qui était prévu", () => {
    expect(weekSets([mk({ id: "a", date: "2026-11-04", status: "terminee", templateId: "t1" })], templates, exercises, "2026-11-02")).toEqual({ Pectoraux: 4, Triceps: 2, Épaules: 2 });
  });

  it("l'habitude : moyenne des semaines entraînées parmi les 4 dernières complètes", () => {
    // Semaine en cours (9 nov.) et semaines sans séance : hors du calcul.
    const sessions = [held("2026-11-09", 20), held("2026-11-02", 8), held("2026-10-19", 4), held("2026-10-05", 30)];
    expect(typicalSets(sessions, templates, exercises, "2026-11-11")).toEqual({ weeks: 2, counts: { Pectoraux: 6, Triceps: 3, Épaules: 3 } });
    expect(typicalSets([held("2026-11-09", 20)], templates, exercises, "2026-11-11")).toBeNull();
  });

  it("à renforcer : les trois plus loin du repère, jamais un petit groupe ni le cardio", () => {
    expect(WEEK_SETS).toBe(10);
    const all = { Pectoraux: 12, Dos: 10, Épaules: 9.6, Biceps: 6, Triceps: 7, Quadriceps: 10, Ischios: 9, Fessiers: 11, Mollets: 3, Abdos: 4 };
    expect(behindMuscles(all)).toEqual([
      { muscle: "Mollets", sets: 3 },
      { muscle: "Abdos", sets: 4 },
      { muscle: "Biceps", sets: 6 },
    ]);
    // 9,6 s'affiche « 10 séries » : le repère est atteint.
    expect(behindMuscles({ ...all, Mollets: 10, Abdos: 10, Biceps: 10, Triceps: 10, Ischios: 10 })).toEqual([]);
  });
});

describe("mesures", () => {
  const list: Measure[] = [
    { id: "m-2026-10-12", date: "2026-10-12", values: { poids: 76.4, taille: 84 } },
    { id: "m-2026-11-02", date: "2026-11-02", values: { poids: 77.2 } },
  ];

  it("une ligne par jour : ressaisir le même jour complète, sans rien effacer", () => {
    const out = withMeasure(list, { date: "2026-11-02", values: { bras: 35 } });
    expect(out).toHaveLength(2);
    expect(out[1]).toEqual({ id: "m-2026-11-02", date: "2026-11-02", values: { poids: 77.2, bras: 35 } });
    expect(withMeasure(list, { date: "2026-10-20", values: { poids: 76.8 } }).map((m) => m.date)).toEqual(["2026-10-12", "2026-10-20", "2026-11-02"]);
  });

  it("corriger une mesure : ce qui est vidé disparaît, une date changée la déplace", () => {
    expect(withMeasure(list, { date: "2026-10-12", values: { poids: 76 } }, "m-2026-10-12")[0]!.values).toEqual({ poids: 76 });
    const moved = withMeasure(list, { date: "2026-11-02", values: { taille: 83 } }, "m-2026-10-12");
    expect(moved).toEqual([{ id: "m-2026-11-02", date: "2026-11-02", values: { poids: 77.2, taille: 83 } }]);
  });

  it("la saisie accepte la virgule et refuse ce qui n'a pas de sens", () => {
    expect(parseMeasure("poids", " 78,45 ")).toBe(78.5);
    expect(parseMeasure("poids", "78.4 kg")).toBe(78.4);
    expect(parseMeasure("poids", "")).toBeNull();
    expect(measureError("poids", "")).toBeNull();
    expect(measureError("poids", "7,8")).toBe("Entre 30 et 300 kg.");
    expect(measureError("bras", "350")).toBe("Entre 15 et 80 cm.");
    expect(measureError("bras", "abc")).toBe("Un nombre, par exemple 35.");
    expect(measureError("bras", "35,2")).toBeNull();
  });

  it("la courbe et la tendance, sans jugement", () => {
    const s = measureSeries(list, "poids");
    expect(s).toEqual([
      { date: "2026-10-12", value: 76.4 },
      { date: "2026-11-02", value: 77.2 },
    ]);
    expect(measureText("poids", 77.2)).toBe("77,2 kg");
    expect(measureText("taille", 84)).toBe("84 cm");
    expect(measureTrend("poids", s)).toBe("+ 0,8 kg depuis le 12 oct.");
    expect(measureTrend("poids", [...s].reverse().map((p, i) => ({ ...p, date: s[i]!.date })))).toBe("− 0,8 kg depuis le 12 oct.");
    expect(measureTrend("poids", [s[0]!, { date: "2026-11-02", value: 76.4 }])).toBe("Stable depuis le 12 oct.");
    expect(measureTrend("taille", measureSeries(list, "taille"))).toBeNull();
    expect(measureSeries(list, "poids", "2026-10-20")).toHaveLength(1);
  });

  it("d'une année à l'autre, la date porte son année", () => {
    expect(measureTrend("poids", [{ date: "2025-12-01", value: 80 }, { date: "2026-11-02", value: 78 }])).toBe("− 2 kg depuis le 1 déc. 2025");
  });
});

describe("photos avant et après", () => {
  const p = (id: string, date: string, pose: "face" | "profil" | "dos") => ({ id, date, pose });
  const photos = [p("c", "2026-11-02", "face"), p("a", "2026-03-02", "face"), p("b", "2026-07-06", "face"), p("d", "2026-11-02", "dos")];

  it("compare la première et la dernière de la même pose", () => {
    expect(photosOf(photos, "face").map((x) => x.id)).toEqual(["a", "b", "c"]);
    expect(beforeAfter(photos, "face")).toMatchObject({ before: { id: "a" }, after: { id: "c" } });
    expect(beforeAfter(photos, "dos")).toBeNull();
    // Deux essais le même jour ne font pas un avant et un après.
    expect(beforeAfter([p("x", "2026-11-02", "dos"), p("y", "2026-11-02", "dos")], "dos")).toBeNull();
  });

  it("dit le temps entre les deux", () => {
    expect([gapText("2026-11-01", "2026-11-02"), gapText("2026-11-01", "2026-11-09"), gapText("2026-10-01", "2026-11-05"), gapText("2026-03-02", "2026-11-02"), gapText("2024-11-02", "2026-11-02")]).toEqual(["1 jour", "8 jours", "5 semaines", "8 mois", "2 ans"]);
  });
});
