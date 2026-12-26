import { describe, expect, it } from "vitest";
import { calendar, DEMO_NOW, loadProgression, sessions } from "@/data/mock";
import { mk } from "./__fixtures__/session";
import { formatDecimal } from "./format";
import { kpis, lockerVerdict, loadSeries, monthlyAttendance, periodLocker, periodSessions, periodWeeks, rateTone, rollingAttendance, sessionLine } from "./history";

const weeks8 = periodWeeks(sessions, calendar, DEMO_NOW, "8");

describe("indicateurs de l'historique (8 semaines)", () => {
  it("S38 à S45, semaines complètes jusqu'au dim. 8 nov.", () => {
    expect(weeks8.map((w) => w.label)).toEqual(["S38", "S39", "S40", "S41", "S42", "S43", "S44", "S45"]);
  });

  it("prévues 24, effectuées 19, manquées 3, abandonnées 1, reportées 5, excusées 1, 2,4 par semaine, 83 %", () => {
    const k = kpis(sessions, weeks8);
    expect([k.planned, k.held, k.missed, k.abandoned, k.reported, k.excused]).toEqual([24, 19, 3, 1, 5, 1]);
    expect(formatDecimal(k.perWeek)).toBe("2,4");
    expect(Math.round(k.rate!)).toBe(83);
    expect([k.from, k.to]).toEqual(["2026-09-14", "2026-11-08"]);
  });

  it("première semaine : sans semaine écoulée jouée, la semaine en cours se lit", () => {
    const cal = { ...calendar, signupDate: "2026-11-02" };
    const fresh = [mk({ id: "a", date: "2026-11-09", status: "terminee" }), mk({ id: "b", date: "2026-11-10", status: "terminee" })];
    const w = periodWeeks(fresh, cal, DEMO_NOW, "8");
    expect(w.map((x) => [x.weekStart, x.held])).toEqual([["2026-11-09", 2]]);
    expect(periodWeeks([], cal, DEMO_NOW, "8").every((x) => !x.held && !x.failed)).toBe(true);
  });

  it("toute la période : 36 semaines, dont 2 en pause, et 78 séances", () => {
    const all = periodWeeks(sessions, calendar, DEMO_NOW, "all");
    expect(all).toHaveLength(36);
    expect(all.filter((w) => w.paused)).toHaveLength(2);
    expect(kpis(sessions, all).held).toBe(78);
  });
});

describe("courbes", () => {
  it("assiduité sur 4 semaines glissantes : 100 % en S45", () => {
    expect(rollingAttendance(sessions, calendar, DEMO_NOW, weeks8).at(-1)).toEqual({ label: "S45", pct: 100 });
  });

  it("par mois : septembre, octobre, novembre", () => {
    expect(monthlyAttendance(sessions, weeks8).map((m) => m.month)).toEqual([8, 9, 10]);
  });

  it("couleurs : 85 % et plus réussite, 60 à 84 orange, sinon rouge", () => {
    expect([rateTone(100), rateTone(83), rateTone(50)]).toEqual(["accent", "tension", "echec"]);
  });
});

describe("casier et lecture du coach", () => {
  it("« Ton problème n'est pas la fatigue. C'est le lundi. »", () => {
    expect(lockerVerdict(periodLocker(sessions, weeks8, "8"))).toBe("Ton problème n'est pas la fatigue. C'est le lundi.");
  });

  it("sans excuse, pas de lecture", () => {
    expect(lockerVerdict({ total: 0, rows: [] })).toBe("");
  });
});

describe("liste des séances", () => {
  it("filtrable par statut, de la plus récente à la plus ancienne", () => {
    const list = periodSessions(sessions, "2026-09-14", "2026-11-08", "reportee");
    expect(list.map((s) => s.date)).toEqual(["2026-11-02", "2026-10-12", "2026-10-05", "2026-09-28", "2026-09-18"]);
  });

  it("une ligne par séance : preuve, nouvelle date, raison, motif", () => {
    const by = (id: string) => sessions.find((s) => s.id === id)!;
    expect(sessionLine(by("s-2026-11-03"), sessions)).toBe("déclarée après coup");
    expect(sessionLine(by("s-2026-11-02"), sessions)).toBe("vers le lendemain");
    expect(sessionLine(by("s-2026-10-09"), sessions)).toBe("raison : fatigue");
    expect(sessionLine(by("s-2026-10-28"), sessions)).toBe("motif : maladie");
  });
});

describe("progression des charges", () => {
  it("8 semaines de charges, plus la meilleure saisie de la semaine", () => {
    expect(loadSeries("dc", loadProgression, [], "2026-11-09")).toEqual([50, 52.5, 52.5, 55, 55, 57.5, 60, 60]);
    const done = { id: "x", date: "2026-11-09", time: "19:30", status: "terminee" as const, plan: { name: "H", items: [{ exerciseId: "dc" }] }, log: [[{ weightKg: 62.5, done: true }]] };
    expect(loadSeries("dc", loadProgression, [done], "2026-11-09").at(-1)).toBe(62.5);
    // Une série d'échauffement plus lourde ne compte pas.
    const warm = { ...done, log: [[{ weightKg: 70, done: true, warmup: true }, { weightKg: 62.5, done: true }]] };
    expect(loadSeries("dc", loadProgression, [warm], "2026-11-09").at(-1)).toBe(62.5);
  });

  it("exercice assisté : la meilleure saisie de la semaine est la plus petite aide", () => {
    const done = { id: "x", date: "2026-11-09", time: "19:30", status: "terminee" as const, plan: { name: "D", items: [{ exerciseId: "tra" }] }, log: [[{ weightKg: 25, done: true }, { weightKg: 20, done: true }]] };
    expect(loadSeries("tra", { tra: [30, 27.5] }, [done], "2026-11-09", true).at(-1)).toBe(20);
  });
});

describe("courbe sans séance jouée", () => {
  it("aucune séance sur 4 semaines : pas de point, et surtout pas 100 %", () => {
    const cal = { ...calendar, signupDate: "2026-10-05", pauses: [] };
    const list = [mk({ id: "c", date: "2026-11-02", status: "terminee" })];
    expect(rollingAttendance(list, cal, DEMO_NOW, periodWeeks(list, cal, DEMO_NOW, "8"))).toEqual([{ label: "S45", pct: 100 }]);
  });
});
