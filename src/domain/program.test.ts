import { describe, expect, it } from "vitest";
import { mk } from "./__fixtures__/session";
import { applyProgram, materializeWeek, moveProgramDay, plannedWeek, withPlanned } from "./program";
import type { ProgramDay } from "./types";

const PROGRAM: ProgramDay[] = [
  { weekday: 0, time: "19:30", templateId: "t1" },
  { weekday: 2, time: "19:30", templateId: "t2" },
  { weekday: 4, time: "19:30", templateId: "t3" },
];
let n = 0;
const id = () => `n${n++}`;

describe("« Toutes les suivantes » : le lundi passe au mardi", () => {
  it("le programme change et les séances à plus de 24 h suivent", () => {
    const sessions = [mk({ date: "2026-11-16" }), mk({ date: "2026-11-18" })];
    const r = moveProgramDay(PROGRAM, sessions, 0, 1, "19:30", "2026-11-09T18:12");
    expect(r.program.map((p) => p.weekday)).toEqual([1, 2, 4]);
    expect(r.program[0]).toMatchObject({ weekday: 1, templateId: "t1" });
    expect(r.sessions[0]!.date).toBe("2026-11-17");
    expect(r.sessions[1]!.date).toBe("2026-11-18");
    expect(r.from).toBe("2026-11-17");
  });

  it("une séance à moins de 24 h ne bouge pas", () => {
    const today = mk({ date: "2026-11-09" });
    const r = moveProgramDay(PROGRAM, [today], 0, 1, "19:30", "2026-11-09T18:12");
    expect(r.sessions[0]!.date).toBe("2026-11-09");
    expect(r.from).toBe("2026-11-17");
  });

  it("refusé si le jour d'arrivée est déjà au programme", () => {
    expect(moveProgramDay(PROGRAM, [], 0, 2, "19:30", "2026-11-09T18:12").program).toBe(PROGRAM);
  });

  it("les séances reportées, exceptionnelles ou déjà jouées ne bougent pas", () => {
    const list = [mk({ date: "2026-11-16", extra: true }), mk({ date: "2026-11-16", status: "confirmee" })];
    const r = moveProgramDay(PROGRAM, list, 0, 1, "19:30", "2026-11-09T18:12");
    expect(r.sessions.map((s) => s.date)).toEqual(["2026-11-16", "2026-11-16"]);
  });
});

describe("programme enregistré", () => {
  it("vaut pour toutes les séances à venir ; celles à moins de 24 h ne bougent pas", () => {
    const sessions = [mk({ date: "2026-11-09" }), mk({ date: "2026-11-11" }), mk({ date: "2026-11-13" })];
    const next: ProgramDay[] = [
      { weekday: 0, time: "19:30" },
      { weekday: 3, time: "18:00" },
    ];
    const out = applyProgram(next, sessions, "2026-11-09T18:12", id);
    expect(out.map((s) => `${s.date} ${s.time}`).sort()).toEqual(["2026-11-09 19:30", "2026-11-12 18:00"]);
  });

  it("crée des identifiants stables (deux appareils, une seule séance), sauf si l'identifiant est déjà pris", () => {
    const next: ProgramDay[] = [{ weekday: 3, time: "18:00" }, { weekday: 4, time: "18:00" }];
    // La séance du vendredi a été déplacée au mardi et garde son identifiant : il n'est pas réutilisé.
    const moved = mk({ id: "s-2026-11-13", date: "2026-11-10", time: "12:00", status: "confirmee" });
    const out = applyProgram(next, [moved], "2026-11-09T18:12", id);
    expect(out.find((s) => s.date === "2026-11-12")!.id).toBe("s-2026-11-12");
    expect(out.find((s) => s.date === "2026-11-13")!.id).toMatch(/^n\d+$/);
    expect(new Set(out.map((s) => s.id)).size).toBe(out.length);
  });
});

describe("semaines à venir", () => {
  it("se déduisent du programme, sauf en pause", () => {
    expect(plannedWeek(PROGRAM, "2026-11-16").map((s) => s.date)).toEqual(["2026-11-16", "2026-11-18", "2026-11-20"]);
    expect(plannedWeek(PROGRAM, "2026-11-16", [{ from: "2026-11-16", to: "2026-11-18", motive: "Vacances" }]).map((s) => s.date)).toEqual(["2026-11-20"]);
  });

  it("une nouvelle semaine se crée une seule fois, avec des identifiants stables", () => {
    const once = materializeWeek(PROGRAM, [], "2026-11-16T08:00");
    expect(once.map((s) => s.id)).toEqual(["s-2026-11-16", "s-2026-11-18", "s-2026-11-20"]);
    expect(materializeWeek(PROGRAM, once, "2026-11-17T08:00")).toBe(once);
  });

  it("la semaine d'inscription ne reçoit que les séances d'après l'inscription", () => {
    expect(materializeWeek(PROGRAM, [], "2026-11-18T22:00", [], "2026-11-18").map((s) => s.date)).toEqual(["2026-11-20"]);
    expect(materializeWeek(PROGRAM, [], "2026-11-21T10:00", [], "2026-11-20")).toEqual([]);
  });

  it("une séance en plus ajoutée à l'avance n'empêche pas la semaine du programme de naître", () => {
    const extra = { id: "e-2026-11-19-1", date: "2026-11-19", time: "12:00", status: "prevue" as const, extra: true };
    expect(materializeWeek(PROGRAM, [extra], "2026-11-16T08:00").map((s) => s.id)).toEqual(["e-2026-11-19-1", "s-2026-11-16", "s-2026-11-18", "s-2026-11-20"]);
  });
});

describe("une semaine naît même si une séance venue d'ailleurs y est déjà", () => {
  const reported = { id: "r1", date: "2026-11-17", time: "19:30", status: "prevue" as const, reportedFrom: "s-2026-11-13" };

  it("un report de vendredi à mardi laisse naître lundi, mercredi et vendredi", () => {
    expect(materializeWeek(PROGRAM, [reported], "2026-11-16T00:05").map((s) => s.id)).toEqual(["r1", "s-2026-11-16", "s-2026-11-18", "s-2026-11-20"]);
  });

  it("une séance déplacée depuis une autre semaine ne la bloque pas non plus", () => {
    const moved = mk({ id: "s-2026-11-13", date: "2026-11-17", moved: true });
    expect(materializeWeek(PROGRAM, [moved], "2026-11-16T00:05")).toHaveLength(4);
  });

  it("semaine déjà entamée : seules les séances à venir sont créées, aucune manquée n'apparaît", () => {
    expect(materializeWeek(PROGRAM, [reported], "2026-11-19T10:00").map((s) => s.date)).toEqual(["2026-11-17", "2026-11-20"]);
  });

  it("le jour que la séance reportée occupe n'est pas doublé", () => {
    const monday = { ...reported, date: "2026-11-16" };
    expect(materializeWeek(PROGRAM, [monday], "2026-11-16T00:05").map((s) => s.date)).toEqual(["2026-11-16", "2026-11-18", "2026-11-20"]);
  });

  it("une semaine dont toutes les séances ont été déplacées ailleurs ne renaît pas", () => {
    const gone = [mk({ id: "s-2026-11-16", date: "2026-11-24", moved: true })];
    expect(materializeWeek([PROGRAM[0]!], gone, "2026-11-16T00:05")).toBe(gone);
  });
});

describe("séances prévues des semaines pas encore nées", () => {
  it("complète les semaines à venir, sans toucher à celles qui existent", () => {
    const now = [mk({ id: "s-2026-11-09" }), mk({ id: "s-2026-11-11", date: "2026-11-11" })];
    expect(withPlanned(PROGRAM, now, "2026-11-09T18:12", "2026-11-20").map((s) => s.date)).toEqual(["2026-11-09", "2026-11-11", "2026-11-16", "2026-11-18", "2026-11-20"]);
  });
});

describe("programme enregistré : ce qui était préparé reste", () => {
  const plan = { name: "Ma séance", items: [], accepted: true };

  it("une séance personnalisée garde son contenu et suit la nouvelle heure", () => {
    const fri = mk({ id: "s-2026-11-13", date: "2026-11-13", plan });
    const out = applyProgram(PROGRAM.map((p) => ({ ...p, time: "18:00" as const })), [fri], "2026-11-09T18:12", id);
    expect(out.find((s) => s.date === "2026-11-13")).toMatchObject({ id: "s-2026-11-13", time: "18:00", plan: { name: "Ma séance" } });
  });

  it("une séance déplacée reste où elle est, sans doublon sur son jour d'origine", () => {
    const moved = mk({ id: "s-2026-11-13", date: "2026-11-12", time: "12:00", moved: true });
    const out = applyProgram(PROGRAM, [moved], "2026-11-09T18:12", id);
    expect(out.map((s) => `${s.date} ${s.time}`).sort()).toEqual(["2026-11-11 19:30", "2026-11-12 12:00"]);
  });

  it("une séance déplacée disparaît si son jour quitte le programme", () => {
    const moved = mk({ id: "s-2026-11-13", date: "2026-11-12", moved: true });
    expect(applyProgram(PROGRAM.slice(0, 2), [moved], "2026-11-09T18:12", id).map((s) => s.date)).toEqual(["2026-11-11"]);
  });

  it("une semaine future déjà ouverte suit le programme en entier", () => {
    const next = ["2026-11-16", "2026-11-18", "2026-11-20"].map((date) => mk({ id: `s-${date}`, date, ...(date === "2026-11-18" ? { plan } : {}) }));
    const out = applyProgram([{ weekday: 1, time: "19:30" }, { weekday: 2, time: "19:30" }], next, "2026-11-09T18:12", id).filter((s) => s.date >= "2026-11-16");
    expect(out.map((s) => s.date).sort()).toEqual(["2026-11-17", "2026-11-18"]);
    expect(out.find((s) => s.date === "2026-11-18")!.plan).toEqual(plan);
  });

  it("rien n'est créé pendant une pause", () => {
    const out = applyProgram(PROGRAM, [], "2026-11-09T08:00", id, { pauses: [{ from: "2026-11-09", to: "2026-11-12", motive: "Vacances" }] });
    expect(out.map((s) => s.date)).toEqual(["2026-11-13"]);
  });

  it("reprise de pause : la séance de ce soir revient aussi", () => {
    expect(applyProgram(PROGRAM, [], "2026-11-09T18:12", id, { noticeMin: 0 }).map((s) => s.date)).toEqual(["2026-11-09", "2026-11-11", "2026-11-13"]);
  });
});

describe("identifiants et semaines", () => {
  const now = "2026-11-09T08:00";

  it("un jour rajouté ne reprend pas l'identifiant d'une séance passée à un autre jour", () => {
    const born = materializeWeek(PROGRAM, [], now);
    const later = moveProgramDay(PROGRAM, born, 2, 3, "19:30", now);
    const out = applyProgram([...later.program, { weekday: 2, time: "19:30", templateId: "t2" }], later.sessions, now, id);
    expect(out.map((s) => s.date)).toEqual(["2026-11-09", "2026-11-11", "2026-11-12", "2026-11-13"]);
    expect(new Set(out.map((s) => s.id)).size).toBe(4);
    expect(out.find((s) => s.date === "2026-11-12")!.id).toBe("s-2026-11-11");
  });

  it("une séance à l'identifiant neuf, déplacée dans une autre semaine, ne la bloque pas", () => {
    const moved = mk({ id: "p-abc", date: "2026-11-17", moved: true });
    expect(materializeWeek(PROGRAM, [moved], "2026-11-16T00:05").map((s) => s.date)).toEqual(["2026-11-17", "2026-11-16", "2026-11-18", "2026-11-20"]);
  });
});
