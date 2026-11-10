import { describe, expect, it } from "vitest";
import { calendar, DEMO_NOW, sessions } from "@/data/mock";
import {
  attendance,
  attendanceTrend,
  attendanceWindow,
  averagePerWeek,
  heldOnPlannedDay,
  regularityNow,
  weekSummary,
} from "./attendance";
import { addDays, isoWeek, weekStart } from "./dates";
import { countOnWeekday, excuseLocker } from "./excuses";
import { formatDate, formatDecimal, formatPercent, formatPoints } from "./format";
import { confrontation, weekdayReports } from "./reports";
import { bestStreak, consecutiveSessions, currentStreak } from "./streak";
import { isHeld } from "./status";

/** Chiffres du brief (« Chiffres qui en découlent »), recalculés depuis data/mock.ts. */

const monday = weekStart("2026-11-09");
const eightWeeksAgo = addDays(monday, -56);
const lastSunday = addDays(monday, -1);

describe("chiffres du brief depuis mock.ts", () => {
  it("la démo s'ouvre le lundi 9 novembre, semaine 46, à 0 sur 3", () => {
    expect(isoWeek(DEMO_NOW.slice(0, 10))).toBe(46);
    const w = weekSummary(monday, sessions, calendar, DEMO_NOW);
    expect([w.held, w.goal, w.state]).toEqual([0, 3, "en_cours"]);
  });

  it("assiduité sur 8 semaines : 83 %, soit 19 terminées sur 23 comptabilisées", () => {
    const a = attendanceWindow(sessions, DEMO_NOW, 8);
    expect(a.held).toBe(19);
    expect(a.counted).toBe(23);
    expect(formatPercent(a.rate!)).toBe("83 %");
  });

  it("tableau des 8 semaines : 24 prévues, 19 terminées, 3 manquées, 1 abandonnée, 1 excusée, 5 reports", () => {
    const weeks = Array.from({ length: 8 }, (_, i) => weekSummary(addDays(eightWeeksAgo, 7 * i), sessions, calendar, DEMO_NOW));
    const sum = (k: "held" | "failed" | "excused" | "reported") => weeks.reduce((n, w) => n + w[k], 0);
    expect(sum("held")).toBe(19);
    expect(sum("failed")).toBe(4);
    expect(sum("excused")).toBe(1);
    expect(sum("reported")).toBe(5);
    expect(sum("held") + sum("failed") + sum("excused")).toBe(24);
    const inRange = sessions.filter((s) => s.date >= eightWeeksAgo && s.date <= lastSunday);
    expect(inRange.filter((s) => s.status === "manquee")).toHaveLength(3);
    expect(inRange.filter((s) => s.status === "abandonnee")).toHaveLength(1);
    expect(weeks.map((w) => `${w.held}/${w.goal}`)).toEqual(["2/3", "3/3", "1/3", "2/3", "3/3", "3/3", "2/2", "3/3"]);
  });

  it("4 dernières semaines à 100 %, contre 67 % : + 33 points, Régulier", () => {
    const t = attendanceTrend(sessions, DEMO_NOW, 4);
    expect(formatPercent(t.recent!)).toBe("100 %");
    expect(formatPercent(t.previous!)).toBe("67 %");
    expect(formatPoints(t.delta!)).toBe("+ 33 points");
    expect(regularityNow(sessions, DEMO_NOW)?.label).toBe("Régulier");
  });

  it("série actuelle : 4 semaines, de S42 à S45", () => {
    const s = currentStreak(sessions, calendar, DEMO_NOW);
    expect(s.weeks).toBe(4);
    expect(isoWeek(s.from!)).toBe(42);
    expect(isoWeek(s.to!)).toBe(45);
  });

  it("meilleure série : 6 semaines, du 13 avril au 24 mai", () => {
    const s = bestStreak(sessions, calendar, DEMO_NOW);
    expect(s.weeks).toBe(6);
    expect(s.from).toBe("2026-04-13");
    expect(s.to).toBe("2026-05-24");
  });

  it("séances d'affilée : 11, depuis le 13 octobre", () => {
    const c = consecutiveSessions(sessions);
    expect(c.count).toBe(11);
    expect(formatDate(c.since!)).toBe("mar. 13 oct.");
  });

  it("reports : 5 sur 8 semaines, dont 4 un lundi, soit 4 des 6 derniers lundis", () => {
    const reported = sessions.filter((s) => s.status === "reportee" && s.date >= eightWeeksAgo && s.date <= lastSunday);
    expect(reported).toHaveLength(5);
    expect(reported.filter((s) => new Date(`${s.date}T12:00Z`).getUTCDay() === 1)).toHaveLength(4);
    expect(weekdayReports(sessions, 0, 6)).toEqual({ reported: 4, total: 6 });
  });

  it("tenues le jour prévu : lundi 4 sur 8, mercredi 6 sur 7, vendredi 5 sur 8", () => {
    const rows = heldOnPlannedDay(sessions, eightWeeksAgo, lastSunday, [0, 2, 4]);
    expect(rows.map((r) => `${r.held}/${r.total}`)).toEqual(["4/8", "6/7", "5/8"]);
  });

  it("fréquence moyenne : 2,4 séances par semaine", () => {
    expect(formatDecimal(averagePerWeek(sessions, calendar, DEMO_NOW, 8)!)).toBe("2,4");
  });

  it("depuis l'inscription : 78 séances terminées en 36 semaines, dont 2 de pause en août", () => {
    expect(sessions.filter((s) => isHeld(s.status))).toHaveLength(78);
    const weeks = Array.from({ length: 36 }, (_, i) => weekSummary(addDays(calendar.signupDate, 7 * i), sessions, calendar, DEMO_NOW));
    expect(weeks.filter((w) => w.state === "pause").map((w) => w.weekStart)).toEqual(["2026-08-03", "2026-08-10"]);
    expect(attendance(sessions, "2026-08-03", "2026-08-16").counted).toBe(0);
  });

  it("casier : 8 excuses, Fatigue 3 dont 2 un lundi, Manque de temps 2, Report au lendemain 2, Manque de motivation 1", () => {
    const locker = excuseLocker(sessions, eightWeeksAgo, lastSunday);
    expect(locker.total).toBe(8);
    expect(locker.rows.map((r) => [r.reason, r.count])).toEqual([
      ["Fatigue", 3],
      ["Manque de temps", 2],
      ["Report au lendemain", 2],
      ["Manque de motivation", 1],
    ]);
    expect(countOnWeekday(locker.rows[0]!, 0)).toBe(2);
    expect(locker.rows.flatMap((r) => r.entries).some((e) => e.sessionId === "s-2026-10-28")).toBe(false);
    // Le casier complet (période « Tout ») reste à 8 : les raisons n'étaient pas relevées avant S38.
    expect(excuseLocker(sessions).total).toBe(8);
  });

  it("un report ce soir déclenche la confrontation : deuxième report en 14 jours", () => {
    expect(confrontation(sessions, DEMO_NOW, "normale")).toEqual({ rank: 2, needed: true });
  });
});
