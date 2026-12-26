import { describe, expect, it } from "vitest";
import { notificationSettings } from "@/data/mock";
import { localInstant } from "@/domain/dates";
import { mk } from "@/domain/__fixtures__/session";
import { pauseNow, planTick, tickWindow, weekIds, type TickInput } from "./tick";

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

  it("envoie le bilan du dimanche à 19 h une seule fois, sauf si désactivé ou en fréquence minimale", () => {
    const program = [
      { weekday: 0 as const, time: "19:30" },
      { weekday: 2 as const, time: "19:30" },
      { weekday: 4 as const, time: "19:30" },
    ];
    const done = [
      mk({ id: "s1", date: "2026-11-09", status: "terminee" }),
      mk({ id: "s2", date: "2026-11-11", status: "terminee" }),
      mk({ id: "s3", date: "2026-11-13", status: "terminee" }),
    ];
    const r = planTick(input({ now: "2026-11-15T19:03", sessions: done, program, signupDate: "2026-03-02", streak: 5 }));
    expect(r.pushes).toEqual([
      { sessionId: "w-2026-11-09", key: "dimanche", title: "Ta semaine : 3 sur 3.", body: "5 semaines de suite. Ton bilan est prêt.", url: "/bilan-hebdo" },
    ]);
    // Semaine non atteinte (2/3) : n'annonce pas la série précédente.
    const missedGoal = planTick(input({ now: "2026-11-15T19:03", sessions: done.slice(0, 2), program, signupDate: "2026-03-02", streak: 4 }));
    expect(missedGoal.pushes[0]).toMatchObject({ title: "Ta semaine : 2 sur 3.", body: "Ton bilan est prêt." });
    expect(r.thread[0]!.id).toBe("r-w-2026-11-09-dimanche");
    expect(planTick(input({ now: "2026-11-15T19:05", sessions: done, program, sent: new Set(["w-2026-11-09:dimanche"]) })).pushes).toEqual([]);
    expect(planTick(input({ now: "2026-11-15T19:03", sessions: done, program, frequency: "min" })).pushes).toEqual([]);
    expect(planTick(input({ now: "2026-11-15T19:03", sessions: done, program, notifications: { ...notificationSettings, sundayRecap: false } })).pushes).toEqual([]);
  });

  it("envoie la veille de la reprise de pause à 19 h, puis lève la pause automatiquement le jour J", () => {
    const eve = planTick(input({ now: "2026-11-15T19:02", sessions: [], paused: true, pauseUntil: "2026-11-16" }));
    expect(eve.clearPause).toBeUndefined();
    expect(eve.pushes).toHaveLength(1);
    expect(eve.pushes[0]).toMatchObject({ sessionId: "pause-2026-11-16", key: "veille", title: "Reprise demain.", url: "/" });

    const program = [{ weekday: 0 as const, time: "19:30" }];
    const resume = planTick(input({ now: "2026-11-16T08:00", sessions: [], paused: true, pauseUntil: "2026-11-16", program }));
    expect(resume.clearPause).toBe(true);
    expect(resume.updates.map((s) => s.id)).toEqual(["s-2026-11-16"]);
  });

  it("en fréquence Soutenue, écrit la veille d'une séance prévue à 20 h (y compris dimanche soir pour lundi)", () => {
    const tomorrow = mk({ id: "mar", date: "2026-11-10", time: "19:30", status: "prevue" });
    const r = planTick(input({ now: "2026-11-09T20:04", sessions: [tomorrow], frequency: "soutenue" }));
    expect(r.pushes).toHaveLength(1);
    expect(r.pushes[0]).toMatchObject({ sessionId: "mar", key: "veille", title: "Demain, 19 h 30.", url: "/seances" });
    expect(planTick(input({ now: "2026-11-09T20:04", sessions: [tomorrow], frequency: "normale" })).pushes).toEqual([]);
    // Dimanche 20 h : détecte le lundi suivant depuis le programme même non matérialisé.
    const sun = planTick(input({ now: "2026-11-15T20:03", sessions: [], program: [{ weekday: 0 as const, time: "19:30" }], frequency: "soutenue" }));
    expect(sun.pushes[0]).toMatchObject({ sessionId: "s-2026-11-16", key: "veille", title: "Demain, 19 h 30." });
  });

  it("séance du matin : le rappel tombe dans la plage silencieuse, il part la veille à 20 h", () => {
    const early = mk({ id: "mar", date: "2026-11-10", time: "07:00", status: "prevue" });
    const r = planTick(input({ now: "2026-11-09T20:04", sessions: [early] }));
    expect(r.pushes).toEqual([
      { sessionId: "mar", key: "veille", title: "Demain, 7 h.", body: "Je ne t'écris pas la nuit. Ton sac est prêt, ton réveil est réglé ?", url: "/seances" },
    ]);
    expect(planTick(input({ now: "2026-11-09T20:04", sessions: [early], sent: new Set(["mar:veille"]) })).pushes).toEqual([]);
    // Relances coupées, ou rappel désactivé sur la frise : rien ne part.
    expect(planTick(input({ now: "2026-11-09T20:04", sessions: [early], notifications: { ...notificationSettings, enabled: false } })).pushes).toEqual([]);
    const off = notificationSettings.scenario.map((x) => (x.key === "rappel" ? { ...x, enabled: false } : x));
    expect(planTick(input({ now: "2026-11-09T20:04", sessions: [early], notifications: { ...notificationSettings, scenario: off } })).pushes).toEqual([]);
  });

  it("deux séances demain : la relance de la veille vise celle du matin", () => {
    const list = [mk({ id: "soir", date: "2026-11-10", time: "19:30" }), mk({ id: "matin", date: "2026-11-10", time: "07:00" })];
    expect(planTick(input({ now: "2026-11-09T20:04", sessions: list })).pushes.map((p) => p.sessionId)).toEqual(["matin"]);
  });

  it("les séances de la semaine se cherchent aussi par identifiant : déplacées plus loin, elles ne renaissent pas", () => {
    expect(weekIds("2026-11-15T20:03")).toEqual([
      "s-2026-11-09", "s-2026-11-10", "s-2026-11-11", "s-2026-11-12", "s-2026-11-13", "s-2026-11-14", "s-2026-11-15",
      "s-2026-11-16", "s-2026-11-17", "s-2026-11-18", "s-2026-11-19", "s-2026-11-20", "s-2026-11-21", "s-2026-11-22",
    ]);
  });

  it("pas de relance de veille pour une séance excusée ou déplacée, même si le programme la prévoit", () => {
    const program = [{ weekday: 1 as const, time: "19:30" }];
    const at = (sessions: ReturnType<typeof mk>[]) => planTick(input({ now: "2026-11-09T20:04", sessions, program, frequency: "soutenue" })).pushes;
    expect(at([mk({ id: "s-2026-11-10", date: "2026-11-10", status: "excusee", motive: "Maladie" })])).toEqual([]);
    expect(at([mk({ id: "s-2026-11-10", date: "2026-11-12", status: "prevue" })])).toEqual([]);
  });

  it("adapte le texte des relances au ton choisi (Posé / Sans filtre)", () => {
    const pose = planTick(input({ tone: "pose" }));
    const raw = planTick(input({ notifications: { ...notificationSettings, tone: "sansfiltre" } }));
    expect(pose.pushes[0]!.title).toBe("Séance prévue à 19 h 30.");
    expect(raw.pushes[0]!.title).toBe("19 h 30. Pas de négociation.");
  });
});

describe("séance de plus d'une heure", () => {
  it("le bilan part à l'heure où la séance devient À valider, et l'heure limite annoncée est la vraie", () => {
    const base = { durationMin: 90, notifications: { ...structuredClone(notificationSettings), quietFrom: "23:30" } };
    const s = mk({ id: "lun", status: "confirmee", answeredAt: "2026-11-09T18:30" });
    expect(planTick(input({ ...base, now: "2026-11-09T21:32", sessions: [s] })).pushes.map((p) => p.key)).toEqual(["bilan"]);
    const last = planTick(input({ ...base, now: "2026-11-09T20:31", sent: new Set(["lun:rappel", "lun:confirmation", "lun:relance"]) }));
    expect(last.pushes[0]!.body).toBe("Sans réponse à 21 h 30, je note cette séance comme manquée.");
  });
});

describe("pause prévue", () => {
  const pauses = [{ from: "2026-11-20", to: "2026-11-30", motive: "Vacances" as const, planned: true }];
  const program = [{ weekday: 4 as const, time: "19:30" }];

  it("commence le jour dit, même si l'app n'est pas ouverte, et prévient la veille de la reprise", () => {
    expect(pauseNow(false, null, pauses, "2026-11-19")).toMatchObject({ paused: false });
    expect(pauseNow(false, null, pauses, "2026-11-20")).toEqual({ paused: true, pauseUntil: "2026-12-01", clearPause: false });
    const eve = planTick(input({ now: "2026-11-30T19:02", sessions: [], pauses, program }));
    expect(eve.pushes).toMatchObject([{ key: "veille", title: "Reprise demain." }]);
  });

  it("aucune séance ne naît et aucune relance ne part pendant", () => {
    const r = planTick(input({ now: "2026-11-27T18:02", sessions: [mk({ id: "ven", date: "2026-11-27" })], pauses, program }));
    expect(r.pushes).toEqual([]);
    expect(planTick(input({ now: "2026-11-23T08:00", sessions: [], pauses, program })).updates).toEqual([]);
  });

  it("le pense-bête est dans le rappel", () => {
    expect(planTick(input({ sessions: [mk({ id: "lun", memo: "Prendre ta ceinture" })] })).pushes[0]!.body).toBe("Pense-bête : Prendre ta ceinture. Tu y vas ?");
  });
});
