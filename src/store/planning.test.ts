import { beforeEach, describe, expect, it } from "vitest";
import { addDays, instantDate } from "@/domain/dates";
import { addExtra, applyTime, doReport, sessionById, useApp } from "./app";
import { demoStatus, preset } from "./demo";
import { deriveStats } from "./derived";
import { materialize, renameSession, reportChoices, saveProgram, weekView } from "./planning";
import { cancelPause, resumeNow, setPause } from "./settings";

const st = () => useApp.getState();
/** Pause qui commence aujourd'hui, pour tant de jours. */
const startPause = (motive: Parameters<typeof setPause>[0], days: number) => {
  const today = instantDate(st().now);
  setPause(motive, today, addDays(today, days - 1));
};
const from = (d: string) =>
  st()
    .sessions.filter((s) => s.date >= d)
    .map((s) => `${s.date} ${s.status}`)
    .sort();

beforeEach(() => preset());

describe("semaine à venir au calendrier", () => {
  it("une séance en plus s'ajoute au programme, elle ne le masque pas", () => {
    addExtra("2026-11-17", "19:30");
    expect(weekView("2026-11-16").map((s) => s.date)).toEqual(["2026-11-16", "2026-11-17", "2026-11-18", "2026-11-20"]);
  });

  it("un report qui tombe la semaine suivante la complète, et la semaine naît entière", () => {
    applyTime("2026-11-13T18:12");
    doReport("s-2026-11-13", { to: { date: "2026-11-17", time: "19:30" }, reason: "Fatigue" });
    expect(weekView("2026-11-16").map((s) => s.date)).toEqual(["2026-11-16", "2026-11-17", "2026-11-18", "2026-11-20"]);
    applyTime("2026-11-16T00:05");
    expect(from("2026-11-16")).toHaveLength(4);
  });

  it("ouvrir une séance d'une semaine à venir ne double rien", () => {
    addExtra("2026-11-17", "19:30");
    const wed = weekView("2026-11-16").find((s) => s.date === "2026-11-18")!;
    expect(materialize(wed).id).toBe("s-2026-11-18");
    expect(weekView("2026-11-16").map((s) => s.date)).toEqual(["2026-11-16", "2026-11-17", "2026-11-18", "2026-11-20"]);
  });
});

describe("jours proposés pour un report", () => {
  it("un jour pris par le programme de la semaine suivante n'est pas proposé comme libre", () => {
    applyTime("2026-11-13T18:12");
    // Vendredi + 3 jours = lundi 16 : le programme y a déjà une séance, même si la semaine n'est pas encore née.
    expect(reportChoices(sessionById("s-2026-11-13")!).map((o) => o.date)).toEqual(["2026-11-14", "2026-11-15"]);
  });
});

describe("séance ajoutée", () => {
  it("jamais à une heure déjà passée : elle serait manquée aussitôt", () => {
    applyTime("2026-11-10T21:30");
    expect(addExtra("2026-11-10", "19:30")).toBeNull();
    expect(from("2026-11-10").filter((x) => x.startsWith("2026-11-10"))).toEqual([]);
  });
});

describe("programme enregistré", () => {
  it("une séance personnalisée garde son contenu", () => {
    renameSession("s-2026-11-13", "Ma séance");
    saveProgram({ 0: "19:30", 2: "19:30", 4: "19:30" }, 75);
    expect(sessionById("s-2026-11-13")?.plan?.name).toBe("Ma séance");
  });

  it("en pause, aucune séance n'est recréée", () => {
    startPause("Vacances", 14);
    saveProgram({ 0: "19:30", 2: "19:30", 5: "10:00" }, 60);
    expect(from("2026-11-09")).toEqual([]);
  });
});

describe("pause", () => {
  it("suspend aussi les séances confirmées et les séances en plus", () => {
    demoStatus("confirmee");
    addExtra("2026-11-12", "19:30");
    startPause("Blessure", 7);
    expect(from("2026-11-09")).toEqual([]);
  });

  it("reprendre aussitôt rend la semaine telle qu'elle était, séance du soir et contenu compris", () => {
    demoStatus("confirmee");
    renameSession("s-2026-11-13", "Ma séance");
    const before = from("2026-11-09");
    startPause("Vacances", 14);
    resumeNow(true);
    expect(from("2026-11-09")).toEqual(before);
    expect(sessionById("s-2026-11-13")?.plan?.name).toBe("Ma séance");
    expect(deriveStats(st()).summary).toMatchObject({ goal: 3, open: 3, state: "en_cours" });
    expect(st().pauses.filter((p) => p.from >= "2026-11-09")).toEqual([]);
  });

  it("reprise après l'heure de la séance du jour : elle ne revient pas, et l'objectif ne la réclame pas", () => {
    startPause("Vacances", 14);
    applyTime("2026-11-09T21:30");
    resumeNow(true);
    expect(from("2026-11-09")).toEqual(["2026-11-11 prevue", "2026-11-13 prevue"]);
    expect(deriveStats(st()).summary).toMatchObject({ goal: 2, state: "en_cours" });
  });

  it("reprise en cours de pause : seules les séances à venir reviennent", () => {
    startPause("Vacances", 14);
    applyTime("2026-11-12T10:00");
    resumeNow(true);
    expect(from("2026-11-09")).toEqual(["2026-11-13 prevue"]);
    expect(deriveStats(st()).summary).toMatchObject({ goal: 1, state: "en_cours" });
  });
});

describe("séance du matin", () => {
  it("app ouverte la veille à 20 h : le rappel s'affiche, même en fréquence Normale", () => {
    useApp.setState((s) => ({ now: "2026-11-10T19:59", sessions: s.sessions.map((x) => (x.id === "s-2026-11-11" ? { ...x, time: "07:00" } : x)) }));
    applyTime("2026-11-10T20:00");
    expect(st().banner).toMatchObject({ title: "Demain, 7 h.", to: "seances" });
  });

  it("séance du soir : pas de relance la veille en fréquence Normale", () => {
    useApp.setState({ now: "2026-11-10T19:59" });
    applyTime("2026-11-10T20:00");
    expect(st().banner).toBeNull();
  });
});

describe("pause prolongée ou refaite", () => {
  it("les séances déjà de côté restent de côté, une seule période court", () => {
    const extra = { id: "x-1", date: "2026-11-12", time: "12:00", status: "prevue", extra: true } as const;
    useApp.setState((s) => ({ sessions: [...s.sessions, extra] }));
    startPause("Vacances", 14);
    startPause("Maladie", 7);
    const open = st().pauses.filter((p) => p.to >= "2026-11-09");
    expect(open).toEqual([{ from: "2026-11-09", to: "2026-11-15", motive: "Maladie" }]);
    expect(st().pause!.suspended!.some((x) => x.id === "x-1")).toBe(true);
    resumeNow(true);
    expect(st().sessions.filter((x) => x.id === "x-1")).toHaveLength(1);
    expect(st().pauses.filter((p) => p.to >= "2026-11-09")).toEqual([]);
  });

  it("une pause raccourcie rend les séances qui n'y sont plus", () => {
    const extra = { id: "x-2", date: "2026-11-19", time: "12:00", status: "prevue", extra: true } as const;
    useApp.setState((s) => ({ sessions: [...s.sessions, extra] }));
    startPause("Vacances", 14);
    expect(st().sessions.some((x) => x.id === "x-2")).toBe(false);
    startPause("Vacances", 3);
    expect(st().sessions.some((x) => x.id === "x-2")).toBe(true);
    expect(st().pause!.suspended!.some((x) => x.id === "x-2")).toBe(false);
  });
});

describe("pause prévue", () => {
  const planned = () => st().pauses.filter((p) => p.planned);

  it("met de côté les séances de ses dates, puis commence et finit toute seule", () => {
    setPause("Vacances", "2026-11-11", "2026-11-15");
    expect(st().pause).toBeNull();
    expect(planned()).toHaveLength(1);
    expect(from("2026-11-09")).toEqual(["2026-11-09 prevue"]);
    applyTime("2026-11-11T08:00");
    expect(st().pause).toMatchObject({ motive: "Vacances", until: "2026-11-16" });
    expect(planned()).toEqual([]);
    applyTime("2026-11-16T08:00");
    expect(st().pause).toBeNull();
    expect(from("2026-11-16")).toEqual(["2026-11-16 prevue", "2026-11-18 prevue", "2026-11-20 prevue"]);
  });

  it("annulée avant, elle rend ses séances telles quelles", () => {
    renameSession("s-2026-11-13", "Ma séance");
    const before = from("2026-11-09");
    setPause("Vacances", "2026-11-11", "2026-11-15");
    cancelPause("2026-11-11");
    expect(from("2026-11-09")).toEqual(before);
    expect(sessionById("s-2026-11-13")?.plan?.name).toBe("Ma séance");
    expect(planned()).toEqual([]);
  });

  it("plus tard dans l'année : les semaines naissent sans les jours de pause", () => {
    setPause("Vacances", "2026-11-20", "2026-11-30");
    applyTime("2026-11-16T00:05");
    expect(from("2026-11-16")).toEqual(["2026-11-16 prevue", "2026-11-18 prevue"]);
    expect(weekView("2026-11-23")).toEqual([]);
  });
});
