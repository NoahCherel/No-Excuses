import { describe, expect, it } from "vitest";
import { mk } from "@/domain/__fixtures__/session";
import { NOTICE, R, type ReplyContext } from "./replies";

const ctx = (p: Partial<ReplyContext> = {}): ReplyContext => ({
  held: 1,
  goal: 3,
  streak: 4,
  pct: 83,
  next: "mercredi, 19 h 30",
  mondays: { reported: 4, total: 6 },
  excuses: { total: 8, byReason: { Fatigue: 3, "Manque de temps": 1 } },
  ...p,
});
const TARGET = "mardi 19 h 30";

describe("report : le coach ne cite que du vrai", () => {
  it("les chiffres du casier, quand il y en a", () => {
    expect(R.reportPitch("Fatigue", mk({ date: "2026-11-11" }), ctx(), TARGET, "à 18 h")).toBe(
      "Fatigue : 3 de tes 8 dernières excuses. Besoin de repos, ou besoin d'une excuse ? Si tu reportes, c'est mardi 19 h 30, et je te relance à 18 h.",
    );
  });

  it("première excuse : pas de « 0 de tes 1 dernières »", () => {
    for (const r of ["Fatigue", "Manque de temps", "Report au lendemain"] as const) {
      const t = R.reportPitch(r, mk(), ctx({ excuses: { total: 0, byReason: {} } }), TARGET, "à 18 h");
      expect(t).not.toMatch(/\d+ de tes/);
      expect(t).toContain("Si tu reportes, c'est mardi 19 h 30");
    }
    expect(R.reportPitch("Fatigue", mk(), ctx({ excuses: { total: 1, byReason: { Fatigue: 1 } } }), TARGET, "à 18 h")).not.toMatch(/1 de tes 1/);
  });

  it("« Demain, c'était déjà ta réponse lundi dernier » seulement si c'est vrai", () => {
    expect(R.reportPitch("Report au lendemain", mk(), ctx({ tomorrowLastWeek: true }), TARGET, "à 18 h")).toMatch(/^Demain, c'était déjà ta réponse lundi dernier\./);
    expect(R.reportPitch("Report au lendemain", mk(), ctx(), TARGET, "à 18 h")).not.toContain("lundi dernier");
  });

  it("annonce la relance qui partira vraiment, ou aucune", () => {
    expect(R.reportPitch("Fatigue", mk(), ctx(), "mardi 7 h", "la veille à 20 h")).toContain("je te relance la veille à 20 h.");
    expect(R.reportPitch("Fatigue", mk(), ctx(), TARGET, null)).toMatch(/Si tu reportes, c'est mardi 19 h 30\.$/);
    expect(R.reported(mk({ date: "2026-11-10" }), null)).toBe("C'est noté. Mardi, 19 h 30. Celle-là, tu la tiens.");
  });
});

describe("singuliers et moments", () => {
  it("une semaine tenue n'est pas « une semaines tenues »", () => {
    expect(R.done(3, 3, 1)).toBe("3 sur 3. Semaine tenue. Comment c'était, en un mot ?");
    expect(R.done(3, 3, 4)).toBe("3 sur 3. Quatre semaines tenues. Ce n'est plus un coup de chance. Comment c'était, en un mot ?");
  });

  it("malade avant une séance du matin", () => {
    expect(R.sick(mk())).toContain("Tu ne t'entraînes pas ce soir.");
    expect(R.sick(mk({ time: "07:00" }))).toContain("Tu ne t'entraînes pas ce matin.");
  });

  it("la limite d'usage se lève à minuit : pas d'heure inventée", () => {
    expect(NOTICE.limit).not.toContain("8 h");
  });
});

describe("séance excusée", () => {
  it("sans série ni séance à venir : ni « 0 semaine », ni date inventée", () => {
    expect(R.excused(0, null)).toBe("C'est fait. Repos. Ta série ne bouge pas. On reprend quand ça ira.");
    expect(R.excused(1, "mercredi, 19 h 30")).toBe("C'est fait. Repos. Ta série reste à 1 semaine. On reprend mercredi, 19 h 30, si ça va.");
  });
});
