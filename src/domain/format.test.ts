import { describe, expect, it } from "vitest";
import { addDays, isoWeek, minutesBetween, weekday, weekStart } from "./dates";
import { capitalize, endDot, formatCount, formatDate, formatDateLong, formatDateYear, formatDecimal, formatDuration, formatPercent, formatPoints, formatTime, typo } from "./format";

describe("semaine", () => {
  it("commence le lundi et finit le dimanche", () => {
    expect(weekday("2026-11-09")).toBe(0);
    expect(weekday("2026-11-15")).toBe(6);
    expect(weekStart("2026-11-15")).toBe("2026-11-09");
    expect(weekStart("2026-11-16")).toBe("2026-11-16");
  });

  it("numérote les semaines selon l'ISO : le 9 novembre 2026 est en S46, le 2 mars en S10", () => {
    expect(isoWeek("2026-11-09")).toBe(46);
    expect(isoWeek("2026-03-02")).toBe(10);
  });

  it("calcule à travers les mois et le changement d'heure", () => {
    expect(addDays("2026-10-31", 1)).toBe("2026-11-01");
    expect(minutesBetween("2026-10-24T19:30", "2026-10-25T19:30")).toBe(1440);
  });
});

describe("formats français", () => {
  it("heures : « 19 h 30 », « 19 h », « 9 h 05 »", () => {
    expect(formatTime("19:30")).toBe("19 h 30");
    expect(formatTime("19:00")).toBe("19 h");
    expect(formatTime("09:05")).toBe("9 h 05");
  });

  it("dates : « lun. 9 nov. », « mar. 29 sept. »", () => {
    expect(formatDate("2026-11-09")).toBe("lun. 9 nov.");
    expect(formatDate("2026-09-29")).toBe("mar. 29 sept.");
    expect(formatDateYear("2026-03-02")).toBe("lun. 2 mars 2026");
    expect(formatDateYear("2027-11-09")).toBe("mar. 9 nov. 2027");
    expect(capitalize(formatDate("2026-11-06"))).toBe("Ven. 6 nov.");
    expect(formatDateLong("2026-11-09")).toBe("lundi 9 novembre");
  });

  it("une phrase qui finit sur une date abrégée ne prend pas de second point", () => {
    expect(endDot(formatDate("2026-11-08"))).toBe("dim. 8 nov.");
    expect(endDot(formatDate("2026-03-02"))).toBe("lun. 2 mars.");
  });

  it("durées : « 54 min », « 1 h 07 »", () => {
    expect(formatDuration(54)).toBe("54 min");
    expect(formatDuration(67)).toBe("1 h 07");
    expect(formatDuration(120)).toBe("2 h");
  });

  it("chiffres : « 83 % », « + 33 points », « 2,4 », « 4 sur 3 »", () => {
    expect(formatPercent(82.6)).toBe("83 %");
    expect(formatPoints(33)).toBe("+ 33 points");
    expect(formatPoints(-1)).toBe("− 1 point");
    expect(formatDecimal(2.375)).toBe("2,4");
    expect(formatCount(4, 3)).toBe("4 sur 3");
  });
});

describe("heure réelle", () => {
  it("instant local dans un fuseau donné", async () => {
    const { localInstant } = await import("./dates");
    expect(localInstant(new Date("2026-11-09T17:12:30Z"), "Europe/Paris")).toBe("2026-11-09T18:12");
    expect(localInstant(new Date("2026-07-01T22:30:00Z"), "Europe/Paris")).toBe("2026-07-02T00:30");
  });
});

describe("typographie à l'écran", () => {
  it("les signes et les unités restent collés à leur mot", () => {
    expect(typo("Tu y vas ? « Oui » : 4 × 8 à 62,5 kg, 19 h 30, 3 séances.")).toBe("Tu y vas\u00a0? «\u00a0Oui\u00a0»\u00a0: 4\u00a0×\u00a08 à 62,5\u00a0kg, 19\u00a0h\u00a030, 3\u00a0séances.");
    expect(typo("9 h du matin, 2 grands verres")).toBe("9\u00a0h du matin, 2 grands verres");
  });
});
