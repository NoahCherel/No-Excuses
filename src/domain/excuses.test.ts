import { describe, expect, it } from "vitest";
import { mk } from "./__fixtures__/session";
import { CONSTRAINT_MOTIVES, EXCUSE_REASONS, excusedReview, excuseEntries, excuseLocker } from "./excuses";

const NOW = "2026-11-09T18:12";

describe("raisons et motifs", () => {
  it("raisons proposées : Fatigue, Manque de temps, Manque de motivation, Report au lendemain, Autre", () => {
    expect(EXCUSE_REASONS).toEqual(["Fatigue", "Manque de temps", "Manque de motivation", "Report au lendemain", "Autre"]);
  });

  it("motifs d'une vraie contrainte : maladie, blessure, déplacement, imprévu sérieux", () => {
    expect(CONSTRAINT_MOTIVES).toEqual(["Maladie", "Blessure", "Déplacement", "Imprévu sérieux"]);
  });
});

describe("casier des excuses", () => {
  it("se nourrit des reports, des abandons et des raisons données après coup aux manquées", () => {
    const list = [
      mk({ date: "2026-11-02", status: "reportee", reason: "Fatigue" }),
      mk({ date: "2026-10-30", status: "abandonnee", reason: "Manque de temps" }),
      mk({ date: "2026-10-28", status: "manquee", lateExcuse: "Manque de motivation" }),
      mk({ date: "2026-10-26", status: "manquee" }),
    ];
    expect(excuseEntries(list).map((e) => [e.kind, e.reason])).toEqual([
      ["Reportée", "Fatigue"],
      ["Abandonnée", "Manque de temps"],
      ["Manquée", "Manque de motivation"],
    ]);
  });

  it("une séance excusée n'y figure jamais", () => {
    expect(excuseEntries([mk({ status: "excusee", motive: "Maladie" })])).toEqual([]);
  });

  it("la raison d'une séance recréée par un report n'est pas comptée deux fois", () => {
    const list = [
      mk({ id: "a", date: "2026-11-02", status: "reportee", reason: "Fatigue" }),
      mk({ date: "2026-11-03", status: "terminee", reason: "Fatigue", reportedFrom: "a" }),
    ];
    expect(excuseLocker(list).total).toBe(1);
  });

  it("par raison : bâtons de comptage, dernière date et jour le plus touché", () => {
    const list = [
      mk({ date: "2026-09-28", status: "reportee", reason: "Fatigue" }),
      mk({ date: "2026-10-09", status: "abandonnee", reason: "Fatigue" }),
      mk({ date: "2026-10-12", status: "reportee", reason: "Fatigue" }),
      mk({ date: "2026-10-02", status: "manquee", lateExcuse: "Manque de temps" }),
    ];
    const locker = excuseLocker(list);
    expect(locker.rows[0]).toMatchObject({ reason: "Fatigue", count: 3, lastDate: "2026-10-12", worstWeekday: 0 });
    expect(locker.rows[1]).toMatchObject({ reason: "Manque de temps", count: 1, worstWeekday: 4 });
  });

  it("jour le plus touché : aucun en cas d'égalité", () => {
    const list = [mk({ date: "2026-11-02", status: "reportee", reason: "Fatigue" }), mk({ date: "2026-11-04", status: "reportee", reason: "Fatigue" })];
    expect(excuseLocker(list).rows[0]!.worstWeekday).toBeNull();
  });

  it("se filtre par période", () => {
    const list = [mk({ date: "2026-08-03", status: "reportee", reason: "Fatigue" }), mk({ date: "2026-11-02", status: "reportee", reason: "Fatigue" })];
    expect(excuseLocker(list, "2026-09-14", "2026-11-08").total).toBe(1);
  });
});

describe("séances excusées sur 30 jours", () => {
  it("les deux premières passent sans discussion", () => {
    expect(excusedReview([], NOW)).toEqual({ rank: 1, needsDetails: false });
    expect(excusedReview([mk({ date: "2026-10-28", status: "excusee" })], NOW)).toEqual({ rank: 2, needsDetails: false });
  });

  it("à partir de la troisième, le coach demande des précisions", () => {
    const list = [mk({ date: "2026-10-14", status: "excusee" }), mk({ date: "2026-10-28", status: "excusee" })];
    expect(excusedReview(list, NOW)).toEqual({ rank: 3, needsDetails: true });
  });

  it("une excusée de plus de 30 jours ne compte plus", () => {
    const list = [mk({ date: "2026-10-09", status: "excusee" }), mk({ date: "2026-10-28", status: "excusee" })];
    expect(excusedReview(list, NOW).needsDetails).toBe(false);
  });
});
