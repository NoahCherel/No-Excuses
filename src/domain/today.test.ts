import { describe, expect, it } from "vitest";
import { mk } from "./__fixtures__/session";
import { addOptions, correctionDeadline, currentSession, doneDays, homeMode, nextSession, reminderPhase, stillFirstDay, suggestedTime, yesterdayMissed, type HomeInput } from "./today";
import type { Session } from "./types";

const base = (p: Partial<HomeInput> = {}): HomeInput => ({
  week: [],
  current: null,
  missedYesterday: null,
  paused: false,
  firstDay: false,
  held: 0,
  goal: 3,
  ...p,
});

describe("haut de l'accueil : la situation", () => {
  it("mode pause et premier jour passent avant tout", () => {
    expect(homeMode(base({ paused: true, current: mk() }))).toBe("pause");
    expect(homeMode(base({ firstDay: true, current: mk() }))).toBe("premier");
  });

  it("le premier jour s'achève à minuit ou dès la première séance tenue", () => {
    expect(stillFirstDay(true, "2026-11-09", "2026-11-09", [mk()])).toBe(true);
    expect(stillFirstDay(true, "2026-11-10", "2026-11-09", [])).toBe(false);
    expect(stillFirstDay(true, "2026-11-09", "2026-11-09", [mk({ status: "terminee" })])).toBe(false);
    expect(stillFirstDay(false, "2026-11-09", "2026-11-09", [])).toBe(false);
  });

  it("la séance du jour donne son statut", () => {
    for (const status of ["prevue", "confirmee", "en_cours", "a_valider", "terminee", "reportee", "abandonnee", "manquee", "excusee"] as const) {
      expect(homeMode(base({ current: mk({ status }), held: 0 }))).toBe(status);
    }
  });

  it("objectif atteint : « 3 sur 3 », quand la séance du jour est terminée ou absente", () => {
    expect(homeMode(base({ held: 3, current: mk({ status: "terminee" }) }))).toBe("objectif");
    expect(homeMode(base({ held: 3 }))).toBe("objectif");
    expect(homeMode(base({ held: 3, current: mk({ status: "prevue" }) }))).toBe("prevue");
  });

  it("lendemain d'une manquée : le constat", () => {
    expect(homeMode(base({ missedYesterday: mk({ status: "manquee" }) }))).toBe("manquee");
  });

  it("semaine compromise : l'objectif n'est plus atteignable avec les séances restantes", () => {
    const week = [mk({ status: "manquee" }), mk({ status: "abandonnee" }), mk({ status: "prevue" })];
    expect(homeMode(base({ week }))).toBe("compromise");
  });

  it("jour de repos sinon", () => {
    expect(homeMode(base({ week: [mk({ status: "terminee" }), mk(), mk()], held: 1 }))).toBe("repos");
  });
});

describe("lecture de la journée", () => {
  it("la séance du jour préfère la séance recréée à la trace de report", () => {
    const trace = mk({ status: "reportee" });
    const extra = mk({ time: "21:00" });
    expect(currentSession([trace, extra], "2026-11-09")).toBe(extra);
    expect(currentSession([trace], "2026-11-09")).toBe(trace);
  });

  it("après minuit, la séance commencée la veille reste la séance du moment", () => {
    const late = mk({ id: "hier", date: "2026-11-09", time: "22:30", status: "en_cours" });
    const today = mk({ id: "auj", date: "2026-11-10", time: "19:30" });
    expect(currentSession([late, today], "2026-11-10")).toBe(late);
    expect(currentSession([{ ...late, status: "terminee" }, today], "2026-11-10")).toBe(today);
  });

  it("la manquée d'hier", () => {
    const m = mk({ date: "2026-11-09", status: "manquee" });
    expect(yesterdayMissed([m], "2026-11-10")).toBe(m);
  });

  it("la prochaine séance prévue, hors séance du jour", () => {
    const mon = mk();
    const wed = mk({ date: "2026-11-11" });
    expect(nextSession([mon, wed], "2026-11-09T18:12", mon)).toBe(wed);
  });
});

describe("phases de relance (séance à 19 h 30)", () => {
  it.each([
    ["17:59", 0],
    ["18:00", 1],
    ["18:59", 1],
    ["19:00", 2],
    ["19:30", 3],
    ["20:30", 4],
    ["21:00", 5],
  ])("à %s : phase %s", (t, p) => {
    expect(reminderPhase(mk(), `2026-11-09T${t}`)).toBe(p);
  });
});

describe("ajouter une séance cette semaine", () => {
  it("jours libres jusqu'à dimanche : 19 h 30 en semaine, 10 h le week-end", () => {
    const list = [mk(), mk({ date: "2026-11-11" }), mk({ date: "2026-11-13" })];
    expect(addOptions(list, "2026-11-10T08:00")).toEqual([
      { date: "2026-11-10", time: "19:30" },
      { date: "2026-11-12", time: "19:30" },
      { date: "2026-11-14", time: "10:00" },
      { date: "2026-11-15", time: "10:00" },
    ]);
  });

  it("aujourd'hui en soirée : la demi-heure d'après la suivante, jamais après 22 h 30", () => {
    expect(addOptions([], "2026-11-12T19:10")[0]).toEqual({ date: "2026-11-12", time: "20:00" });
    expect(addOptions([], "2026-11-12T22:00")[0]?.date).toBe("2026-11-13");
  });
});

describe("séance faite hors planning", () => {
  it("les 7 derniers jours sans séance, jamais avant l'inscription", () => {
    const s = [mk({ date: "2026-11-06" }), mk({ date: "2026-11-04" })];
    expect(doneDays(s, "2026-11-09")).toEqual(["2026-11-08", "2026-11-07", "2026-11-05", "2026-11-03", "2026-11-02"]);
    expect(doneDays(s, "2026-11-09", "2026-11-05")).toEqual(["2026-11-08", "2026-11-07", "2026-11-05"]);
  });
});

describe("deux séances le même jour", () => {
  const am = (status: Session["status"]) => mk({ id: "matin", time: "09:00", status });
  const pm = (status: Session["status"]) => mk({ id: "soir", time: "19:30", status });

  it("la première finie, l'accueil passe à la suivante", () => {
    expect(currentSession([am("terminee"), pm("prevue")], "2026-11-09")!.id).toBe("soir");
    expect(currentSession([am("manquee"), pm("confirmee")], "2026-11-09")!.id).toBe("soir");
  });

  it("tant que la première est ouverte, c'est elle", () => {
    expect(currentSession([am("a_valider"), pm("prevue")], "2026-11-09")!.id).toBe("matin");
  });

  it("les deux finies : la dernière", () => {
    expect(currentSession([am("terminee"), pm("terminee")], "2026-11-09")!.id).toBe("soir");
  });
});

describe("heure proposée pour une séance ajoutée", () => {
  it("19 h 30 en semaine, 10 h le week-end", () => {
    expect(suggestedTime("2026-11-11", "2026-11-09T18:12")).toBe("19:30");
    expect(suggestedTime("2026-11-14", "2026-11-09T18:12")).toBe("10:00");
  });

  it("aujourd'hui : jamais une heure déjà passée", () => {
    expect(suggestedTime("2026-11-09", "2026-11-09T19:40")).toBe("20:30");
    expect(suggestedTime("2026-11-09", "2026-11-09T22:40")).toBeNull();
  });
});

describe("phase de relance selon la durée", () => {
  it("dernière vérification jusqu'à l'heure où la séance passe manquée", () => {
    const at = (t: string, min?: number) => reminderPhase(mk(), `2026-11-09T${t}`, min);
    expect([at("21:20", 120), at("22:00", 120)]).toEqual([4, 5]);
    expect([at("19:55", 30), at("20:05", 30), at("20:30", 30)]).toEqual([3, 4, 5]);
  });
});

describe("limite de correction", () => {
  it("24 h après la manquée, la même que celle qui s'applique vraiment", () => {
    expect(correctionDeadline(mk({ status: "manquee", missedAt: "2026-11-09T21:00" }), 60)).toBe("2026-11-10T21:00");
    // Déclarée non faite le lendemain midi : le délai repart de là.
    expect(correctionDeadline(mk({ status: "manquee", missedAt: "2026-11-10T12:00" }), 60)).toBe("2026-11-11T12:00");
  });
});
