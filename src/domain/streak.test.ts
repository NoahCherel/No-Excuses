import { describe, expect, it } from "vitest";
import { ctx, mk, week } from "./__fixtures__/session";
import { bestStreak, consecutiveSessions, currentStreak } from "./streak";

const NOW = "2026-11-09T18:12";
const C = ctx({ signupDate: "2026-10-05" });

describe("série", () => {
  it("compte les semaines consécutives avec l'objectif atteint", () => {
    const list = [
      ...week("2026-10-05", ["terminee", "manquee", "terminee"]),
      ...week("2026-10-12", ["terminee", "terminee", "terminee"]),
      ...week("2026-10-19", ["terminee", "terminee", "terminee"]),
      ...week("2026-10-26", ["terminee", "terminee", "terminee"]),
      ...week("2026-11-02", ["terminee", "terminee", "terminee"]),
    ];
    expect(currentStreak(list, C, NOW)).toEqual({ weeks: 4, from: "2026-10-12", to: "2026-11-08" });
  });

  it("une semaine ratée casse la série", () => {
    const list = [...week("2026-10-26", ["terminee", "terminee", "terminee"]), ...week("2026-11-02", ["terminee", "abandonnee", "terminee"])];
    expect(currentStreak(list, C, NOW).weeks).toBe(0);
  });

  it("une séance excusée ne casse pas la série : elle réduit l'objectif", () => {
    const list = [...week("2026-10-26", ["terminee", "terminee", "terminee"]), ...week("2026-11-02", ["terminee", "excusee", "terminee"])];
    expect(currentStreak(list, C, NOW).weeks).toBe(2);
  });

  it("une semaine en pause ne compte pas et ne casse pas la série", () => {
    const c = ctx({ signupDate: "2026-10-05", pauses: [{ from: "2026-10-26", to: "2026-11-01", motive: "Vacances" }] });
    const list = [...week("2026-10-19", ["terminee", "terminee", "terminee"]), ...week("2026-11-02", ["terminee", "terminee", "terminee"])];
    expect(currentStreak(list, c, NOW).weeks).toBe(2);
  });

  it("la semaine en cours n'entre dans la série qu'une fois atteinte", () => {
    const base = week("2026-11-02", ["terminee", "terminee", "terminee"]);
    expect(currentStreak([...base, ...week("2026-11-09", ["terminee", "prevue", "prevue"])], C, NOW).weeks).toBe(1);
    expect(currentStreak([...base, ...week("2026-11-09", ["terminee", "terminee", "terminee"])], C, "2026-11-13T21:00").weeks).toBe(2);
  });

  it("record : la plus longue série, avec ses dates", () => {
    const list = [
      ...week("2026-10-05", ["terminee", "terminee", "terminee"]),
      ...week("2026-10-12", ["terminee", "terminee", "terminee"]),
      ...week("2026-10-19", ["terminee", "terminee", "terminee"]),
      ...week("2026-10-26", ["manquee", "terminee", "terminee"]),
      ...week("2026-11-02", ["terminee", "terminee", "terminee"]),
    ];
    expect(bestStreak(list, C, NOW)).toEqual({ weeks: 3, from: "2026-10-05", to: "2026-10-25" });
  });
});

describe("séances d'affilée", () => {
  it("compte les séances tenues depuis la dernière manquée ou abandonnée", () => {
    const list = [...week("2026-10-26", ["terminee", "manquee", "terminee"]), ...week("2026-11-02", ["terminee", "terminee", "terminee"])];
    expect(consecutiveSessions(list)).toEqual({ count: 4, since: "2026-10-30" });
  });

  it("une abandonnée casse aussi la suite", () => {
    expect(consecutiveSessions(week("2026-11-02", ["terminee", "abandonnee", "terminee"])).count).toBe(1);
  });

  it("une excusée, une trace de report et une séance à venir ne cassent pas la suite", () => {
    const list = [
      ...week("2026-11-02", ["terminee", "excusee", "reportee"]),
      mk({ date: "2026-11-07", status: "terminee", reportedFrom: "x" }),
      mk({ date: "2026-11-09", status: "prevue" }),
    ];
    expect(consecutiveSessions(list).count).toBe(2);
  });
});
