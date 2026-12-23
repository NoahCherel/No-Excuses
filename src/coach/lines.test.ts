import { describe, expect, it } from "vitest";
import { mk } from "@/domain/__fixtures__/session";
import {
  compromisedLine,
  confirmedLine,
  countdown,
  doneLine,
  excusedLine,
  goalReachedLine,
  lineSize,
  missedLine,
  notificationFor,
  plannedLine,
  recordLine,
  reportedLine,
} from "./lines";

const MONDAY = { reported: 4, total: 6 };

describe("répliques du brief", () => {
  it("jour de séance", () => {
    expect(plannedLine(mk(), 0, "2026-11-09T17:00", MONDAY)).toBe("Lundi. Ton jour préféré pour trouver une excuse. 19 h 30, c'est noté.");
  });

  it("observation : 4 reports sur tes 6 derniers lundis", () => {
    expect(plannedLine(mk(), 1, "2026-11-09T18:12", MONDAY)).toBe("4 reports sur tes 6 derniers lundis. Ce soir, tu y vas ?");
  });

  it("pas de réponse", () => {
    expect(plannedLine(mk(), 3, "2026-11-09T19:35", MONDAY)).toBe("Silence radio. Ta séance commence. Tu y vas ou tu m'expliques.");
  });

  it("confirmation", () => {
    expect(confirmedLine(mk(), 60)).toBe("Noté. Je te laisse tranquille jusqu'à 21 h. Ensuite, tu me rends des comptes.");
  });

  it("séance terminée", () => {
    expect(doneLine(mk({ proof: "direct" }), 1, 3)).toBe("C'est fait. 1 sur 3 cette semaine. Comment c'était, en un mot ?");
  });

  it("séance manquée", () => {
    expect(missedLine(mk(), "Mercredi, 19 h 30")).toBe("Lundi n'a pas eu lieu. On ne le rattrape pas en parlant. Mercredi, 19 h 30.");
  });

  it("vraie contrainte : registre du repos", () => {
    expect(excusedLine("Maladie", "vendredi")).toBe("Malade, ça ne se discute pas. Repos. Ta série ne bouge pas. On reprend vendredi si ça va.");
    expect(excusedLine("Blessure", "vendredi")).toContain("professionnel");
  });

  it("régularité", () => {
    expect(goalReachedLine(3, 3, 4)).toBe("3 sur 3. Quatre semaines tenues. Ce n'est plus un coup de chance. Ne change rien.");
  });

  it("report : rang dans les 14 jours", () => {
    expect(reportedLine({ date: "2026-11-10", time: "19:30" }, 2)).toBe("Reportée à mardi, 19 h 30. Deuxième report en 14 jours. Celle-là, tu la tiens.");
  });
});

describe("notifications (séance à 19 h 30)", () => {
  const s = mk();
  it.each([
    ["rappel", "2026-11-09T18:00", "19 h 30, toujours d'actualité ?", "Sac prêt ou excuse prête ? Réponds maintenant."],
    ["confirmation", "2026-11-09T19:00", "Tu pars quand ?", "Dans 30 minutes, c'est l'heure. Dis-moi si tu y vas."],
    ["relance", "2026-11-09T19:30", "Silence radio.", "Ta séance commence. Tu y vas ou tu m'expliques."],
    ["derniere", "2026-11-09T20:30", "Dernière chance pour ce soir.", "Sans réponse à 21 h, je note cette séance comme manquée."],
    ["bilan", "2026-11-09T21:00", "Alors, c'est fait ?", "Valide ta séance, ça prend 5 secondes."],
  ] as const)("%s", (key, at, title, body) => {
    expect(notificationFor(key, s, at)).toEqual({ title, body });
  });

  it("jour d'une séance reportée", () => {
    expect(notificationFor("rappel", mk({ date: "2026-11-10", reportedFrom: "x", reportedAt: "2026-11-09T18:41" }), "2026-11-10T18:00")).toEqual({
      title: "Séance reportée : c'est ce soir.",
      body: "Hier, tu as dit mardi. On est mardi. 19 h 30.",
    });
  });

  it("titre de 50 caractères et corps de 120 au plus", () => {
    for (const key of ["rappel", "confirmation", "relance", "insist", "derniere", "bilan"] as const) {
      const n = notificationFor(key, s, "2026-11-09T18:00");
      expect(n.title.length).toBeLessThanOrEqual(50);
      expect(n.body.length).toBeLessThanOrEqual(120);
    }
  });
});

describe("voix du coach", () => {
  const all = [
    plannedLine(mk(), 0, "2026-11-09T17:00", MONDAY),
    plannedLine(mk(), 4, "2026-11-09T20:35", MONDAY),
    confirmedLine(mk(), 60),
    missedLine(mk(), "Mercredi, 19 h 30"),
    excusedLine("Imprévu sérieux", "mercredi"),
    compromisedLine(3, "vendredi"),
    goalReachedLine(3, 3, 5),
  ];
  it("quatre phrases au plus, sans emoji ni « Bravo champion »", () => {
    for (const l of all) {
      expect(l.split(/[.?!](\s|$)/).filter((x) => x && x.trim()).length).toBeLessThanOrEqual(4);
      expect(l).not.toMatch(/\p{Extended_Pictographic}/u);
      expect(l.toLowerCase()).not.toContain("champion");
    }
  });

  it("taille de la réplique : 56, 46, 40 ou 36 selon la longueur", () => {
    expect(lineSize("Tu y vas ou tu m'expliques.")).toBe(56);
    expect(lineSize("4 reports sur tes 6 derniers lundis. Ce soir, tu y vas ?")).toBe(46);
    expect(lineSize("x".repeat(80))).toBe(40);
    expect(lineSize("x".repeat(120))).toBe(36);
  });

  it("compte à rebours", () => {
    expect(countdown(78)).toBe("dans 1 h 18");
    expect(countdown(-5)).toBe("commencée depuis 5 min");
  });
});

describe("charge jamais atteinte", () => {
  it("dit le record, et l'aide en moins pour un exercice assisté", () => {
    expect(recordLine({ name: "Développé couché" }, 62.5)).toBe("Développé couché : 62,5 kg. Tu n'avais jamais mis autant.");
    expect(recordLine({ name: "Tractions assistées", assisted: true }, 20)).toBe("Tractions assistées : 20 kg d'aide. Tu n'en avais jamais eu aussi peu.");
  });
});

describe("le bon moment de la journée", () => {
  const am = mk({ time: "07:00" });
  const noon = mk({ time: "12:30" });

  it("« ce soir » seulement le soir", () => {
    expect(plannedLine(am, 1, "2026-11-09T05:45", MONDAY)).toBe("4 reports sur tes 6 derniers lundis. Ce matin, tu y vas ?");
    expect(plannedLine(noon, 4, "2026-11-09T13:35", MONDAY)).toBe("Dernière chance pour aujourd'hui. Sans réponse à 14 h, je la note manquée.");
    expect(notificationFor("derniere", am, "2026-11-09T08:00").title).toBe("Dernière chance pour ce matin.");
    expect(notificationFor("rappel", noon, "2026-11-09T11:00", "pose").body).toBe("Tu confirmes que tu maintiens aujourd'hui ?");
    expect(notificationFor("rappel", mk({ time: "07:00", reportedFrom: "x" }), "2026-11-09T05:30").title).toBe("Séance reportée : c'est ce matin.");
  });

  it("« Hier, tu as dit » seulement si c'était hier", () => {
    const friday = mk({ date: "2026-11-13", reportedFrom: "x", reportedAt: "2026-11-09T18:20" });
    expect(notificationFor("rappel", friday, "2026-11-13T18:00").body).toBe("Tu avais dit vendredi. On est vendredi. 19 h 30.");
    expect(plannedLine(friday, 1, "2026-11-13T18:10", MONDAY)).toBe("Tu avais dit vendredi. On est vendredi. 19 h 30.");
    expect(plannedLine(mk({ date: "2026-11-10", reportedFrom: "x", reportedAt: "2026-11-09T18:20" }), 1, "2026-11-10T18:10", MONDAY)).toBe("Hier, tu as dit mardi. On est mardi. 19 h 30.");
    // Report d'avant cette version : la date n'est pas connue, on ne l'invente pas.
    expect(plannedLine(mk({ date: "2026-11-10", reportedFrom: "x" }), 1, "2026-11-10T18:10", MONDAY)).toMatch(/^Tu avais dit mardi/);
  });

  it("l'heure limite annoncée suit la durée de la séance", () => {
    expect(notificationFor("derniere", mk(), "2026-11-09T20:30", "direct", 120).body).toBe("Sans réponse à 22 h, je note cette séance comme manquée.");
    expect(plannedLine(mk(), 4, "2026-11-09T20:20", MONDAY, 45)).toContain("Sans réponse à 20 h 45");
  });
});
