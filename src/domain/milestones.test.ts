import { describe, expect, it } from "vitest";
import { calendar, sessions } from "@/data/mock";
import { ctx, mk, week } from "./__fixtures__/session";
import { milestoneLine, milestoneOf } from "./milestones";
import type { Session } from "./types";

const finish = (list: Session[], id: string) => list.map((s) => (s.id === id ? { ...s, status: "terminee" as const } : s));

describe("moments forts", () => {
  it("objectif de la semaine atteint", () => {
    // S46 : lun. et mer. tenues, la séance de vendredi fait 3 sur 3 et porte la série à 5 (record : 6).
    const list = finish(finish(sessions, "s-2026-11-09"), "s-2026-11-11");
    const m = milestoneOf(list, finish(list, "s-2026-11-13"), calendar, "2026-11-13T20:41");
    expect(m).toEqual({ kind: "objectif", held: 3, goal: 3, streak: 5 });
    expect(milestoneLine(m!)).toBe("3 sur 3. 5 semaines de suite. Ce n'est plus un coup de chance.");
  });

  it("record de série battu", () => {
    const c = ctx({ signupDate: "2026-10-26" });
    const before = [...week("2026-10-26", ["terminee", "terminee", "terminee"]), ...week("2026-11-02", ["terminee", "terminee", "prevue"])];
    const after = finish(before, before[5]!.id);
    expect(milestoneOf(before, after, c, "2026-11-06T21:00")).toEqual({ kind: "record", weeks: 2 });
  });

  it("première séance tenue après une série cassée", () => {
    const c = ctx({ signupDate: "2026-10-26" });
    const before = [...week("2026-10-26", ["terminee", "terminee", "terminee"]), ...week("2026-11-02", ["manquee", "terminee", "abandonnee"]), ...week("2026-11-09", ["prevue", "prevue", "prevue"])];
    const after = finish(before, before[6]!.id);
    expect(milestoneOf(before, after, c, "2026-11-09T21:00")).toEqual({ kind: "reprise" });
  });

  it("10e, 25e, 50e et 100e séances", () => {
    const c = ctx({ signupDate: "2026-09-28" });
    const before = [
      ...week("2026-09-28", ["terminee", "terminee", "manquee"]),
      ...week("2026-10-05", ["terminee", "terminee", "manquee"]),
      ...week("2026-10-12", ["terminee", "terminee", "manquee"]),
      ...week("2026-10-19", ["terminee", "terminee", "manquee"]),
      ...week("2026-10-26", ["terminee", "manquee", "manquee"]),
      ...week("2026-11-02", ["prevue", "prevue", "prevue"]),
    ];
    const after = finish(before, before[15]!.id);
    expect(milestoneOf(before, after, c, "2026-11-04T21:00")).toEqual({ kind: "palier", count: 10 });
  });

  it("rien de plus : pas de confettis à répétition", () => {
    const list = finish(sessions, "s-2026-11-09");
    expect(milestoneOf(sessions, list, calendar, "2026-11-09T20:41")).toBeNull();
  });
});

describe("première semaine tenue", () => {
  it("est un objectif atteint, pas « 1 semaines de suite »", () => {
    const cal = { ...calendar, signupDate: "2026-11-09", pauses: [], goals: [] };
    const s = ["2026-11-09", "2026-11-11", "2026-11-13"].map((date, i) => mk({ id: `n${i}`, date, status: "terminee" }));
    const before = s.map((x, i) => (i === 2 ? { ...x, status: "en_cours" as const } : x));
    const m = milestoneOf(before, s, cal, "2026-11-13T21:00");
    expect(m).toEqual({ kind: "objectif", held: 3, goal: 3, streak: 1 });
    expect(milestoneLine(m!)).toBe("3 sur 3. Semaine tenue. C'est ce que tu avais signé.");
  });
});
