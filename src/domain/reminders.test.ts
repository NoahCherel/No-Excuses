import { describe, expect, it } from "vitest";
import { notificationSettings } from "@/data/mock";
import { mk } from "./__fixtures__/session";
import { applyIntensity, canSend, inQuietHours, intensityOf, overDailyMax, reminderWhen, sentReminders, shiftStep } from "./reminders";
import type { NotificationSettings } from "./types";

const settings = (p: Partial<NotificationSettings> = {}): NotificationSettings => ({ ...structuredClone(notificationSettings), ...p });
const ctx = (p: Partial<NotificationSettings> = {}, paused = false) => ({ settings: settings(p), paused });

describe("plages silencieuses", () => {
  it("de 22 h à 8 h, à cheval sur minuit", () => {
    expect(inQuietHours("22:00", "22:00", "08:00")).toBe(true);
    expect(inQuietHours("07:59", "22:00", "08:00")).toBe(true);
    expect(inQuietHours("08:00", "22:00", "08:00")).toBe(false);
    expect(inQuietHours("19:30", "22:00", "08:00")).toBe(false);
  });

  it("dans la journée", () => {
    expect(inQuietHours("13:00", "12:00", "14:00")).toBe(true);
  });
});

describe("une relance part-elle ?", () => {
  it("rien quand les relances sont coupées, la permission refusée ou en pause", () => {
    expect(canSend("rappel", "2026-11-09T18:00", ctx({ enabled: false }))).toBe(false);
    expect(canSend("rappel", "2026-11-09T18:00", ctx({ permission: "denied" }))).toBe(false);
    expect(canSend("rappel", "2026-11-09T18:00", ctx({}, true))).toBe(false);
    expect(canSend("rappel", "2026-11-09T18:00", ctx())).toBe(true);
  });

  it("une relance coupée sur la frise ne part pas", () => {
    expect(canSend("insist", "2026-11-09T20:00", ctx())).toBe(false);
  });

  it("une relance qui tombe dans la plage silencieuse ne part pas", () => {
    expect(canSend("rappel", "2026-11-09T18:00", ctx({ quietFrom: "17:00", quietTo: "08:00" }))).toBe(false);
  });

  it("jours sans notification", () => {
    expect(canSend("rappel", "2026-11-09T18:00", ctx({ mutedWeekdays: [0] }))).toBe(false);
  });

  it("le bilan de séance se désactive", () => {
    expect(canSend("bilan", "2026-11-09T21:00", ctx({ sessionRecap: false }))).toBe(false);
  });
});

describe("relances envoyées pour une séance à 19 h 30", () => {
  it("sans réponse : 18 h, 19 h, 19 h 30, 20 h 30", () => {
    expect(sentReminders(mk(), "2026-11-09T20:35", ctx()).map((r) => r.at.slice(11))).toEqual(["18:00", "19:00", "19:30", "20:30"]);
  });

  it("si je confirme, les relances s'arrêtent", () => {
    const s = mk({ status: "confirmee", answeredAt: "2026-11-09T18:40" });
    expect(sentReminders(s, "2026-11-09T20:35", ctx()).map((r) => r.key)).toEqual(["rappel"]);
  });

  it("le bilan ne part que pour une séance À valider", () => {
    const s = mk({ status: "a_valider", answeredAt: "2026-11-09T18:40" });
    expect(sentReminders(s, "2026-11-09T21:05", ctx()).map((r) => r.key)).toEqual(["rappel", "bilan"]);
  });

  it("jamais au-delà de la fréquence maximale", () => {
    expect(sentReminders(mk(), "2026-11-09T20:35", ctx({ maxPerDay: 2 }))).toHaveLength(2);
  });
});

describe("intensité", () => {
  it("Légère : rappel et bilan ; Normale : tout ; Insistante : une relance de plus à T + 30", () => {
    const s = settings();
    expect(intensityOf(s.scenario)).toBe("normale");
    expect(applyIntensity(s.scenario, "legere").filter((r) => r.enabled).map((r) => r.key)).toEqual(["rappel", "bilan"]);
    expect(applyIntensity(s.scenario, "insistante").find((r) => r.key === "insist")?.enabled).toBe(true);
    expect(intensityOf(s.scenario.map((r) => (r.key === "derniere" ? { ...r, enabled: false } : r)))).toBe("perso");
  });

  it("signale un scénario qui dépasse la fréquence maximale", () => {
    expect(overDailyMax(settings({ maxPerDay: 4 }))).toBe(true);
    expect(overDailyMax(settings())).toBe(false);
  });
});

describe("les relances suivent la durée de la séance", () => {
  const long = (min: number) => ({ ...ctx(), durationMin: min });

  it("séance de 2 h : « c'est fait ? » part quand elle passe À valider, pas une heure avant", () => {
    const s = mk({ status: "a_valider", answeredAt: "2026-11-09T18:30" });
    expect(sentReminders(s, "2026-11-09T22:01", { ...ctx({ quietFrom: "23:00" }), durationMin: 120 }).at(-1)).toEqual({ key: "bilan", at: "2026-11-09T22:00" });
    expect(sentReminders(s, "2026-11-09T21:05", long(60)).at(-1)).toEqual({ key: "bilan", at: "2026-11-09T21:00" });
  });

  it("séance de 30 min : la dernière relance part avant qu'elle soit manquée", () => {
    expect(sentReminders(mk(), "2026-11-09T20:05", long(30)).at(-1)).toEqual({ key: "derniere", at: "2026-11-09T20:00" });
  });

  it("dit quand la relance d'une séance partira : à 18 h, la veille, ou jamais", () => {
    expect(reminderWhen(mk(), settings())).toBe("à 18 h");
    expect(reminderWhen(mk({ time: "07:00" }), settings())).toBe("la veille à 20 h");
    expect(reminderWhen(mk(), settings({ enabled: false }))).toBeNull();
    expect(reminderWhen(mk(), settings({ permission: "denied" }))).toBeNull();
    expect(reminderWhen(mk(), settings({ mutedWeekdays: [0] }))).toBeNull();
  });
});

describe("déplacer une relance sur la frise", () => {
  const step = (key: string) => settings().scenario.find((r) => r.key === key)!;
  it("par quart d'heure, de T - 2 h à T + 2 h", () => {
    expect(shiftStep(step("rappel"), 15, 60)).toBe(-75);
    expect(shiftStep({ ...step("rappel"), offsetMin: -120 }, -15, 60)).toBe(-120);
  });

  it("le bilan jamais avant que la séance soit à valider, la dernière jamais après", () => {
    expect(shiftStep(step("bilan"), -15, 120)).toBe(150);
    expect(shiftStep(step("bilan"), 15, 120)).toBe(165);
    expect(shiftStep(step("derniere"), 15, 60)).toBe(60);
  });
});
