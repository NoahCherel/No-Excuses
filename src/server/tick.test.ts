import { describe, expect, it } from "vitest";
import { notificationSettings } from "@/data/mock";
import { localInstant } from "@/domain/dates";
import { mk } from "@/domain/__fixtures__/session";
import { planTick, tickWindow, type TickInput } from "./tick";

const input = (p: Partial<TickInput> = {}): TickInput => ({
  now: "2026-11-09T18:02",
  sessions: [mk({ id: "lun" })],
  notifications: structuredClone(notificationSettings),
  frequency: "normale",
  paused: false,
  durationMin: 60,
  sent: new Set(),
  ...p,
});

describe("passage du serveur", () => {
  it("envoie le rappel de 18 h une seule fois", () => {
    const r = planTick(input());
    expect(r.pushes).toEqual([{ sessionId: "lun", key: "rappel", title: "19 h 30, toujours d'actualité ?", body: "Sac prêt ou excuse prête ? Réponds maintenant.", url: "/interpellation" }]);
    expect(r.thread[0]).toMatchObject({ kind: "coach", tag: "Relance", at: "2026-11-09T18:00" });
    expect(planTick(input({ sent: new Set(["lun:rappel"]) })).pushes).toEqual([]);
  });

  it("une relance en retard de plus de 15 minutes est sautée", () => {
    expect(planTick(input({ now: "2026-11-09T18:40" })).pushes).toEqual([]);
  });

  it("rien quand la séance est confirmée, en pause ou en plage silencieuse", () => {
    expect(planTick(input({ now: "2026-11-09T19:02", sessions: [mk({ id: "lun", status: "confirmee", answeredAt: "2026-11-09T18:30" })] })).pushes).toEqual([]);
    expect(planTick(input({ paused: true })).pushes).toEqual([]);
    expect(planTick(input({ notifications: { ...notificationSettings, quietFrom: "17:00" } })).pushes).toEqual([]);
  });

  it("passe la séance en Manquée à T + 1 h 30, avec une carte dans le fil", () => {
    const r = planTick(input({ now: "2026-11-09T21:01", sent: new Set(["lun:rappel", "lun:confirmation", "lun:relance", "lun:derniere"]) }));
    expect(r.updates[0]).toMatchObject({ id: "lun", status: "manquee", autoMissed: true });
    expect(r.thread[0]).toMatchObject({ kind: "action", title: "Séance manquée" });
  });

  it("le lendemain à 9 h : « Hier n'a pas eu lieu. »", () => {
    const missed = mk({ id: "lun", status: "manquee", missedAt: "2026-11-09T21:00" });
    const r = planTick(input({ now: "2026-11-10T09:03", sessions: [missed] }));
    expect(r.pushes[0]).toMatchObject({ key: "hier", title: "Hier n'a pas eu lieu.", url: "/coach" });
    expect(planTick(input({ now: "2026-11-10T09:03", sessions: [missed], frequency: "min" })).pushes).toEqual([]);
  });

  it("le bilan part pour une séance confirmée restée sans bilan", () => {
    const s = mk({ id: "lun", status: "confirmee", answeredAt: "2026-11-09T18:30" });
    const r = planTick(input({ now: "2026-11-09T21:02", sessions: [s], sent: new Set(["lun:rappel"]) }));
    expect(r.updates[0]!.status).toBe("a_valider");
    expect(r.pushes.map((p) => p.key)).toEqual(["bilan"]);
  });

  it("écrit les mêmes identifiants que l'app : deux passages, une seule carte", () => {
    expect(planTick(input()).thread[0]!.id).toBe("r-lun-rappel");
    const r = planTick(input({ now: "2026-11-09T21:01", sent: new Set(["lun:rappel", "lun:confirmation", "lun:relance", "lun:derniere"]) }));
    expect(r.thread[0]!.id).toBe("a-lun-manquee");
  });

  it("crée les séances de la semaine depuis le programme, même si l'app n'a pas été ouverte", () => {
    const program = [
      { weekday: 0 as const, time: "19:30" },
      { weekday: 2 as const, time: "19:30" },
    ];
    const r = planTick(input({ now: "2026-11-16T08:00", sessions: [], program }));
    expect(r.updates.map((s) => s.id)).toEqual(["s-2026-11-16", "s-2026-11-18"]);
    expect(planTick(input({ now: "2026-11-16T08:05", sessions: r.updates, program })).updates).toEqual([]);
    expect(planTick(input({ now: "2026-11-16T08:00", sessions: [], program, paused: true })).updates).toEqual([]);
  });

  it("la fenêtre couvre toute la semaine en cours", () => {
    expect(tickWindow("2026-11-09T18:00")).toEqual({ from: "2026-11-07", to: "2026-11-15" });
    expect(tickWindow("2026-11-15T18:00")).toEqual({ from: "2026-11-09", to: "2026-11-16" });
  });

  it("retombe sur Europe/Paris si le fuseau horaire du profil est invalide", () => {
    const d = new Date("2026-11-09T17:02:00Z");
    expect(localInstant(d, "Fuseau/Invalide")).toBe(localInstant(d, "Europe/Paris"));
  });
});
