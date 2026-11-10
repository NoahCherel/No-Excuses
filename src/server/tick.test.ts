import { describe, expect, it } from "vitest";
import { notificationSettings } from "@/data/mock";
import { mk } from "@/domain/__fixtures__/session";
import { planTick, type TickInput } from "./tick";

let n = 0;
const id = () => `n${n++}`;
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
    const r = planTick(input(), id);
    expect(r.pushes).toEqual([{ sessionId: "lun", key: "rappel", title: "19 h 30, toujours d'actualité ?", body: "Sac prêt ou excuse prête ? Réponds maintenant.", url: "/interpellation" }]);
    expect(r.thread[0]).toMatchObject({ kind: "coach", tag: "Relance", at: "2026-11-09T18:00" });
    expect(planTick(input({ sent: new Set(["lun:rappel"]) }), id).pushes).toEqual([]);
  });

  it("une relance en retard de plus de 15 minutes est sautée", () => {
    expect(planTick(input({ now: "2026-11-09T18:40" }), id).pushes).toEqual([]);
  });

  it("rien quand la séance est confirmée, en pause ou en plage silencieuse", () => {
    expect(planTick(input({ now: "2026-11-09T19:02", sessions: [mk({ id: "lun", status: "confirmee", answeredAt: "2026-11-09T18:30" })] }), id).pushes).toEqual([]);
    expect(planTick(input({ paused: true }), id).pushes).toEqual([]);
    expect(planTick(input({ notifications: { ...notificationSettings, quietFrom: "17:00" } }), id).pushes).toEqual([]);
  });

  it("passe la séance en Manquée à T + 1 h 30, avec une carte dans le fil", () => {
    const r = planTick(input({ now: "2026-11-09T21:01", sent: new Set(["lun:rappel", "lun:confirmation", "lun:relance", "lun:derniere"]) }), id);
    expect(r.updates[0]).toMatchObject({ id: "lun", status: "manquee", autoMissed: true });
    expect(r.thread[0]).toMatchObject({ kind: "action", title: "Séance manquée" });
  });

  it("le lendemain à 9 h : « Hier n'a pas eu lieu. »", () => {
    const missed = mk({ id: "lun", status: "manquee", missedAt: "2026-11-09T21:00" });
    const r = planTick(input({ now: "2026-11-10T09:03", sessions: [missed] }), id);
    expect(r.pushes[0]).toMatchObject({ key: "hier", title: "Hier n'a pas eu lieu.", url: "/coach" });
    expect(planTick(input({ now: "2026-11-10T09:03", sessions: [missed], frequency: "min" }), id).pushes).toEqual([]);
  });

  it("le bilan part pour une séance confirmée restée sans bilan", () => {
    const s = mk({ id: "lun", status: "confirmee", answeredAt: "2026-11-09T18:30" });
    const r = planTick(input({ now: "2026-11-09T21:02", sessions: [s], sent: new Set(["lun:rappel"]) }), id);
    expect(r.updates[0]!.status).toBe("a_valider");
    expect(r.pushes.map((p) => p.key)).toEqual(["bilan"]);
  });
});
