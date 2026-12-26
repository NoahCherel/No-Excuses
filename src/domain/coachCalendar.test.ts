import { describe, expect, it } from "vitest";
import { calendarText, dateFor, weekdayNamed } from "./coachCalendar";

describe("calendrier du coach", () => {
  it("donne chaque jour avec sa date, sans rien à compter", () => {
    expect(calendarText("2026-11-09", 3)).toBe("lundi 2026-11-09 (aujourd'hui) ; mardi 2026-11-10 (demain) ; mercredi 2026-11-11");
  });

  it("reconnaît un jour en toutes lettres, abrégé ou en chiffre", () => {
    expect(["jeudi", "Jeu.", "3", 3, "dim"].map(weekdayNamed)).toEqual([3, 3, 3, 3, 6]);
    expect(["je", "demain", 7, null].map(weekdayNamed)).toEqual([null, null, null, null]);
  });

  it("le jour nommé l'emporte, à la date la plus proche, jamais du mauvais côté d'aujourd'hui", () => {
    expect(dateFor("2026-11-13", "jeudi", "2026-11-09")).toBe("2026-11-12");
    expect(dateFor("2026-11-20", "jeudi", "2026-11-09")).toBe("2026-11-19");
    // Mardi déjà passé : le suivant, pas celui d'hier.
    expect(dateFor("2026-11-11", "mardi", "2026-11-11")).toBe("2026-11-17");
    // Une séance déjà faite se cherche dans le passé.
    expect(dateFor("2026-11-09", "dimanche", "2026-11-10", "passe")).toBe("2026-11-08");
    expect(dateFor("2026-11-12", undefined, "2026-11-09")).toBe("2026-11-12");
  });
});
