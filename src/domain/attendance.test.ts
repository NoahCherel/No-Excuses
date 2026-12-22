import { describe, expect, it } from "vitest";
import { ctx, mk, week } from "./__fixtures__/session";
import {
  attendance,
  attendanceTrend,
  averagePerWeek,
  heldOnPlannedDay,
  regularity,
  weekGoal,
  weekSummary,
} from "./attendance";

const NOW = "2026-11-09T18:12";
const MON = "2026-11-02";

describe("assiduité", () => {
  it("terminées ÷ (prévues − excusées)", () => {
    const a = attendance(week(MON, ["terminee", "excusee", "manquee"]), MON, "2026-11-08");
    expect(a).toMatchObject({ held: 1, failed: 1, excused: 1, counted: 2, rate: 50 });
  });

  it("seules les séances dont l'issue est connue entrent dans le calcul", () => {
    const list = [...week(MON, ["terminee", "prevue", "confirmee"]), mk({ date: "2026-11-03", status: "a_valider" }), mk({ date: "2026-11-04", status: "en_cours" })];
    expect(attendance(list, MON, "2026-11-08")).toMatchObject({ counted: 1, rate: 100 });
  });

  it("une abandonnée et une manquée comptent comme ratées", () => {
    expect(attendance(week(MON, ["terminee", "abandonnee", "manquee"]), MON, "2026-11-08").rate).toBeCloseTo(33.33, 1);
  });

  it("un report ne compte que pour une séance prévue", () => {
    const list = [mk({ date: MON, status: "reportee" }), mk({ date: "2026-11-03", status: "terminee", reportedFrom: "x" })];
    expect(attendance(list, MON, "2026-11-08")).toMatchObject({ counted: 1, held: 1 });
  });

  it("aucune issue connue : pas de pourcentage", () => {
    expect(attendance(week(MON, ["prevue"]), MON, "2026-11-08").rate).toBeNull();
  });

  it("tendance : 4 dernières semaines contre les 4 précédentes, en points arrondis", () => {
    const list = [
      ...week("2026-09-14", ["terminee", "manquee", "terminee"]),
      ...week("2026-09-21", ["terminee", "terminee", "terminee"]),
      ...week("2026-09-28", ["manquee", "terminee", "manquee"]),
      ...week("2026-10-05", ["terminee", "terminee", "abandonnee"]),
      ...week("2026-10-12", ["terminee", "terminee", "terminee"]),
    ];
    const t = attendanceTrend(list, NOW, 4);
    expect(t.recent).toBe(100);
    expect(Math.round(t.previous!)).toBe(67);
    expect(t.delta).toBe(33);
  });
});

describe("régularité", () => {
  it.each([
    [100, "Régulier"],
    [85, "Régulier"],
    [84.6, "Régulier"],
    [84, "Fragile"],
    [60, "Fragile"],
    [59, "En décrochage"],
  ])("%s %% → %s", (rate, label) => {
    expect(regularity(rate).label).toBe(label);
  });
});

describe("objectif de la semaine", () => {
  it("vaut par défaut le nombre de jours du programme", () => {
    expect(weekGoal(MON, [], ctx({ goals: [] })).goal).toBe(3);
  });

  it("une séance excusée réduit l'objectif de sa semaine", () => {
    expect(weekGoal(MON, week(MON, ["terminee", "excusee", "terminee"]), ctx()).goal).toBe(2);
  });

  it("semaine d'inscription : les séances restantes au programme", () => {
    // Inscrit le mercredi avant l'heure : la séance du soir existe, elle compte.
    expect(weekGoal("2026-03-04", [mk({ date: "2026-03-04" })], ctx({ signupDate: "2026-03-04" })).goal).toBe(2);
    // Inscrit après l'heure : la séance du jour n'a jamais existé, l'objectif ne la réclame pas.
    expect(weekGoal("2026-03-04", [], ctx({ signupDate: "2026-03-04" })).goal).toBe(1);
    expect(weekGoal("2026-03-07", [], ctx({ signupDate: "2026-03-07" })).goal).toBe(0);
  });

  it("une modification d'objectif s'applique à partir de son lundi", () => {
    const c = ctx({ goals: [{ from: "2026-03-02", goal: 3 }, { from: "2026-11-16", goal: 2 }] });
    expect(weekGoal(MON, [], c).goal).toBe(3);
    expect(weekGoal("2026-11-16", [], c).goal).toBe(2);
  });

  it("une semaine en pause n'a pas d'objectif", () => {
    const c = ctx({ pauses: [{ from: "2026-08-03", to: "2026-08-16", motive: "Vacances" }] });
    expect(weekGoal("2026-08-03", [], c)).toMatchObject({ paused: true });
    expect(weekSummary("2026-08-10", [], c, NOW).state).toBe("pause");
  });

  it("une pause en milieu de semaine retire les jours concernés", () => {
    const c = ctx({ pauses: [{ from: "2026-08-05", to: "2026-08-20", motive: "Blessure" }] });
    expect(weekGoal("2026-08-03", [], c)).toMatchObject({ goal: 1, paused: false });
  });
});

describe("bilan de la semaine", () => {
  it("une séance exceptionnelle compte comme prévue et peut dépasser l'objectif : « 4 sur 3 »", () => {
    const list = [...week(MON, ["terminee", "terminee", "terminee"]), mk({ date: "2026-11-07", status: "terminee", extra: true })];
    const w = weekSummary(MON, list, ctx(), NOW);
    expect([w.held, w.goal, w.achieved]).toEqual([4, 3, true]);
  });

  it("une séance exceptionnelle peut rattraper une semaine", () => {
    const list = [...week(MON, ["terminee", "manquee", "terminee"]), mk({ date: "2026-11-07", status: "terminee", extra: true })];
    expect(weekSummary(MON, list, ctx(), NOW).achieved).toBe(true);
  });

  it("une séance reportée compte dans la semaine où elle est tenue ; la semaine d'origine garde son objectif", () => {
    const list = [
      ...week(MON, ["terminee", "terminee"]),
      mk({ date: "2026-11-06", status: "reportee" }),
      mk({ date: "2026-11-10", status: "terminee", reportedFrom: "x" }),
    ];
    const origin = weekSummary(MON, list, ctx(), NOW);
    expect([origin.held, origin.goal, origin.state]).toEqual([2, 3, "rate"]);
    expect(weekSummary("2026-11-09", list, ctx(), "2026-11-11T08:00").held).toBe(1);
  });

  it("semaine compromise : l'objectif n'est plus atteignable avec les séances restantes", () => {
    const list = week("2026-11-09", ["manquee", "abandonnee", "prevue"]);
    expect(weekSummary("2026-11-09", list, ctx(), "2026-11-11T22:00").state).toBe("compromis");
  });

  it("semaine en cours encore jouable", () => {
    expect(weekSummary("2026-11-09", week("2026-11-09", ["prevue", "prevue", "prevue"]), ctx(), NOW).state).toBe("en_cours");
  });
});

describe("indicateurs secondaires", () => {
  it("fréquence moyenne : séances tenues par semaine écoulée, hors pause", () => {
    const c = ctx({ signupDate: "2026-10-19", pauses: [{ from: "2026-10-26", to: "2026-11-01", motive: "Vacances" }] });
    const list = [...week("2026-10-19", ["terminee", "terminee", "manquee"]), ...week("2026-11-02", ["terminee", "terminee", "terminee"])];
    expect(averagePerWeek(list, c, NOW, 8)).toBe(2.5);
  });

  it("par jour : séances tenues le jour prévu, hors excusées et hors séances recréées", () => {
    const list = [
      mk({ date: "2026-10-26", status: "reportee" }),
      mk({ date: "2026-10-27", status: "terminee", reportedFrom: "x" }),
      mk({ date: "2026-11-02", status: "terminee" }),
      mk({ date: "2026-10-28", status: "excusee" }),
      mk({ date: "2026-11-04", status: "terminee" }),
    ];
    expect(heldOnPlannedDay(list, "2026-10-26", "2026-11-08", [0, 2])).toEqual([
      { weekday: 0, held: 1, total: 2 },
      { weekday: 2, held: 1, total: 1 },
    ]);
  });
});
