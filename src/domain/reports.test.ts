import { describe, expect, it } from "vitest";
import { mk } from "./__fixtures__/session";
import {
  applyReport,
  canReport,
  changeKind,
  checkReport,
  confrontation,
  confrontationThreshold,
  reportOptions,
  reportsInWindow,
  weekdayReports,
} from "./reports";

const NOW = "2026-11-09T18:12";
const TUE = { date: "2026-11-10", time: "19:30" };

describe("déplacement ou report", () => {
  it("plus de 24 h avant l'heure : simple déplacement, sans raison à donner", () => {
    expect(changeKind(mk({ date: "2026-11-11" }), NOW)).toBe("deplacement");
  });

  it("à moins de 24 h : c'est un report", () => {
    expect(changeKind(mk(), NOW)).toBe("report");
    expect(changeKind(mk({ date: "2026-11-10", time: "18:12" }), NOW)).toBe("report");
  });
});

describe("règles du report", () => {
  it("un report exige une raison", () => {
    expect(checkReport(mk(), { to: TUE }, NOW, []).errors).toContain("raison_requise");
  });

  it("« Autre » exige un texte libre", () => {
    expect(checkReport(mk(), { to: TUE, reason: "Autre" }, NOW, []).errors).toContain("texte_requis");
  });

  it("la nouvelle date tombe dans les 7 jours", () => {
    expect(checkReport(mk(), { to: { date: "2026-11-16", time: "19:30" }, reason: "Fatigue" }, NOW, []).errors).toEqual([]);
    expect(checkReport(mk(), { to: { date: "2026-11-17", time: "19:30" }, reason: "Fatigue" }, NOW, []).errors).toContain("hors_delai");
  });

  it("la nouvelle date est dans le futur", () => {
    expect(checkReport(mk(), { to: { date: "2026-11-09", time: "18:00" }, reason: "Fatigue" }, NOW, []).errors).toContain("date_passee");
  });

  it("une même séance se reporte 2 fois au maximum", () => {
    const twice = mk({ date: "2026-11-11", reportCount: 2 });
    expect(canReport(twice)).toBe(false);
    expect(checkReport(twice, { to: { date: "2026-11-12", time: "19:30" }, reason: "Fatigue" }, NOW, []).errors).toContain("max_atteint");
    expect(canReport(mk({ reportCount: 1 }))).toBe(true);
  });

  it("deux séances le même jour : avertissement, pas blocage", () => {
    const other = mk({ date: "2026-11-10" });
    const c = checkReport(mk(), { to: TUE, reason: "Fatigue" }, NOW, [other]);
    expect(c.errors).toEqual([]);
    expect(c.warnings).toEqual(["jour_occupe"]);
  });

  it("un report laisse une trace Reportée et recrée la séance, Prévue, à la nouvelle date", () => {
    const s = mk({ id: "lun" });
    const r = applyReport(s, { to: TUE, reason: "Fatigue" }, NOW, [s], "mar");
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.trace).toMatchObject({ id: "lun", status: "reportee", reportedTo: TUE, reportedAt: NOW, reason: "Fatigue" });
    expect(r.created).toMatchObject({ id: "mar", date: "2026-11-10", status: "prevue", reportedFrom: "lun", reportCount: 1 });
  });

  it("le deuxième report d'une même séance porte son compteur à 2", () => {
    const s = mk({ date: "2026-11-10", reportCount: 1 });
    const r = applyReport(s, { to: { date: "2026-11-11", time: "19:30" }, reason: "Fatigue" }, NOW, [s], "x");
    expect(r.ok && r.created.reportCount).toBe(2);
  });
});

describe("propositions rapides", () => {
  it("demain même heure en premier, puis jours libres dans les 7 jours", () => {
    const mon = mk({ id: "a" });
    const wed = mk({ date: "2026-11-11" });
    const fri = mk({ date: "2026-11-13" });
    expect(reportOptions(mon, [mon, wed, fri])).toEqual([
      { date: "2026-11-10", time: "19:30" },
      { date: "2026-11-12", time: "19:30" },
      { date: "2026-11-14", time: "10:00" },
      { date: "2026-11-15", time: "10:00" },
    ]);
  });
});

describe("confrontation", () => {
  it("seuil selon l'exigence : Souple au 3e report, Normale au 2e, Stricte à chaque report", () => {
    expect(confrontationThreshold("souple")).toBe(3);
    expect(confrontationThreshold("normale")).toBe(2);
    expect(confrontationThreshold("stricte")).toBe(1);
  });

  it("compte les reports des 14 derniers jours", () => {
    const old = mk({ date: "2026-10-26", status: "reportee" });
    const recent = mk({ date: "2026-11-02", status: "reportee", reportedAt: "2026-11-02T18:41" });
    expect(reportsInWindow([old, recent], NOW)).toBe(1);
  });

  it("Normale : premier report sans confrontation, deuxième avec", () => {
    expect(confrontation([], NOW, "normale")).toEqual({ rank: 1, needed: false });
    expect(confrontation([mk({ date: "2026-11-02", status: "reportee" })], NOW, "normale")).toEqual({ rank: 2, needed: true });
  });

  it("Souple : pas de confrontation au deuxième ; Stricte : dès le premier", () => {
    const one = [mk({ date: "2026-11-02", status: "reportee" })];
    expect(confrontation(one, NOW, "souple").needed).toBe(false);
    expect(confrontation([], NOW, "stricte").needed).toBe(true);
  });

  it("« 4 reports sur tes 6 derniers lundis » : séances d'origine du jour, issue connue", () => {
    const mondays = ["2026-09-28", "2026-10-05", "2026-10-12", "2026-10-19", "2026-10-26", "2026-11-02"];
    const st = ["reportee", "reportee", "reportee", "terminee", "terminee", "reportee"] as const;
    const list = mondays.map((date, i) => mk({ date, status: st[i] }));
    list.push(mk({ date: "2026-09-21", status: "reportee" })); // 7e lundi : hors des 6 derniers
    list.push(mk({ date: "2026-11-03", status: "terminee", reportedFrom: "x" })); // séance recréée : ignorée
    list.push(mk({ date: "2026-11-09", status: "prevue" })); // à venir : ignorée
    expect(weekdayReports(list, 0, 6)).toEqual({ reported: 4, total: 6 });
  });
});

describe("contenu d'une séance reportée", () => {
  it("le contenu préparé suit la séance à sa nouvelle date", () => {
    const plan = { name: "Ma séance", items: [{ exerciseId: "dc", sets: 3, reps: 8, weightKg: 50 }], accepted: true };
    const s = mk({ plan });
    const r = applyReport(s, { to: { date: "2026-11-10", time: "19:30" }, reason: "Fatigue" }, "2026-11-09T18:12", [s], "r1");
    expect(r.ok && r.created.plan).toEqual(plan);
  });
});

describe("mémoire du report", () => {
  it("la séance recréée retient le jour où tu l'as décidé", () => {
    const r = applyReport(mk(), { to: TUE, reason: "Fatigue" }, NOW, [], "new");
    expect(r.ok && r.created.reportedAt).toBe(NOW);
  });
});
