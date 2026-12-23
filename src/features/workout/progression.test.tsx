// @vitest-environment jsdom
import { act, fireEvent, screen, within } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { mk } from "@/domain/__fixtures__/session";
import type { PlanItem, Session, SetLog } from "@/domain/types";
import { applyTime, closeSheet, openSheet, useApp } from "@/store/app";
import { actionContext, chat, coachTiming } from "@/store/coach";
import { nextGoals, proposedPlan, templateFromSession } from "@/store/planning";
import { swapInWorkout } from "@/domain/workout";
import { editWorkout, useWorkoutUi } from "@/store/workout";
import { monday, renderApp } from "@/test/render";

beforeAll(() => {
  coachTiming.typing = 0;
  Element.prototype.scrollIntoView = () => {};
});
afterEach(() => {
  vi.useRealTimers();
});

const click = (name: string | RegExp) => fireEvent.click(screen.getAllByRole("button", { name })[0]!);
const spaces = (t: string | null | undefined) => (t ?? "").replace(/\s/g, " ");

const done = (id: string, date: string, items: PlanItem[], sets: SetLog[][]): Session => mk({ id, date, status: "terminee", templateId: "t1", plan: { name: "Haut du corps", items }, log: sets });
const reps = (w: number, list: number[]): SetLog[] => list.map((r) => ({ reps: r, weightKg: w, done: true }));
const dc = { exerciseId: "dc", sets: 4, reps: 8, weightKg: 60 };
const rb = { exerciseId: "rb", sets: 4, reps: 8, weightKg: 50 };

/** Ouvre l'app avec des séances déjà saisies. */
function open(path: string, past: Session[], now = "2026-11-09T18:12") {
  renderApp(path, now);
  act(() => useApp.setState((s) => ({ loads: {}, sessions: [...s.sessions.filter((x) => x.date >= "2026-11-09"), ...past] })));
}
function enter(past: Session[]) {
  open("/", past);
  click("J'y vais");
  act(() => applyTime("2026-11-09T19:32"));
  click("J'arrive à la salle");
}
const lastWeek = [done("a", "2026-11-02", [dc, rb], [reps(60, [8, 8, 8, 8]), reps(50, [10, 10, 10, 10])])];

describe("objectif du jour, en séance", () => {
  it("dit quoi viser, ce qui change et la suite, puis le coche une fois atteint", () => {
    enter(lastWeek);
    const goal = screen.getByRole("group", { name: "Objectif du jour" });
    expect(spaces(goal.textContent)).toContain("4 × 9 à 60 kg");
    expect(spaces(goal.textContent)).toContain("+ 1 rép.");
    expect(goal).toHaveTextContent("À 10 partout, la charge monte.");
    expect(monday().log![0]!.every((q) => q.reps === 9 && q.weightKg === 60)).toBe(true);
    for (const n of [1, 2, 3]) click(`Série ${n} faite`);
    expect(goal).not.toHaveTextContent("Atteint");
    click("Série 4, puis suivant");
    click(/^Développé couché, 4 sur 4/);
    expect(screen.getByRole("group", { name: "Objectif du jour" })).toHaveTextContent("Atteint");
  });

  it("l'échauffement se calcule en un toucher, et se numérote à part", () => {
    enter(lastWeek);
    click("Calculer l'échauffement");
    expect(monday().log![0]!.map((q) => [!!q.warmup, q.weightKg])).toEqual([[true, 30], [true, 40], [true, 50], [false, 60], [false, 60], [false, 60], [false, 60]]);
    click("Charge : plus");
    expect(monday().log![0]!.map((q) => q.weightKg)).toEqual([32.5, 40, 50, 60, 60, 60, 60]);
    click("Échauffement 1 fait");
    expect(screen.getByRole("button", { name: "Échauffement 1, fait. Toucher pour modifier." })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Échauffement 2, à faire. Toucher pour régler seul." })).toBeInTheDocument();
    click("Échauffement 2 fait");
    click("Retirer l'échauffement restant");
    expect(screen.getByRole("button", { name: "Série 1 faite" })).toBeInTheDocument();
  });

  it("le pas de charge se règle, et les boutons le suivent", () => {
    enter(lastWeek);
    click("Pas de charge : 2,5 kg. Toucher pour changer.");
    expect(useApp.getState().coach.steps).toEqual({ dc: 5 });
    click("Charge : plus");
    expect(monday().log![0]![0]!.weightKg).toBe(65);
  });

  it("gainage : le chrono laisse le temps de se placer, sonne, coche la série et note le temps tenu", () => {
    vi.useFakeTimers({ now: new Date("2026-11-09T19:32:00") });
    const ga: PlanItem = { exerciseId: "ga", sets: 3, seconds: 45 };
    open("/", []);
    act(() => useApp.setState((s) => ({ sessions: s.sessions.map((x) => (x.id === "s-2026-11-09" ? { ...x, status: "confirmee", plan: { name: "Gainage", items: [ga], accepted: true } } : x)) })));
    act(() => applyTime("2026-11-09T19:32"));
    click("J'arrive à la salle");
    click("Lancer le chrono, 45 secondes");
    expect(screen.getByRole("timer", { name: "Chrono" })).toHaveTextContent("En place");
    act(() => void vi.advanceTimersByTime(25_000));
    expect(screen.getByRole("timer", { name: "Chrono" })).toHaveTextContent("0:25");
    act(() => void vi.advanceTimersByTime(26_000));
    expect(monday().log![0]![0]).toMatchObject({ done: true, seconds: 45 });
    expect(useWorkoutUi.getState().timer).not.toBeNull();
    // Lâché avant la fin : le temps tenu est noté, pas celui prévu.
    click("Lancer le chrono, 45 secondes");
    act(() => void vi.advanceTimersByTime(35_000));
    click("Arrêter le chrono");
    expect(monday().log![0]![1]).toMatchObject({ done: true, seconds: 30 });
    expect(monday().log![0]![2]).toMatchObject({ done: false, seconds: 45 });
  });

  it("« passe à la suite » pendant le chrono : il s'arrête, rien ne se coche", () => {
    vi.useFakeTimers({ now: new Date("2026-11-09T19:32:00") });
    const items: PlanItem[] = [{ exerciseId: "ga", sets: 3, seconds: 45 }, { exerciseId: "gal", sets: 3, seconds: 45 }];
    open("/", []);
    act(() => useApp.setState((s) => ({ sessions: s.sessions.map((x) => (x.id === "s-2026-11-09" ? { ...x, status: "confirmee", plan: { name: "Gainage", items, accepted: true } } : x)) })));
    act(() => applyTime("2026-11-09T19:32"));
    click("J'arrive à la salle");
    click("Lancer le chrono, 45 secondes");
    act(() => useWorkoutUi.setState((u) => ({ skip: u.skip + 1 })));
    act(() => void vi.advanceTimersByTime(60_000));
    expect(monday().log!.flat().some((q) => q.done)).toBe(false);
  });

  it("gainage remplacé pendant le chrono : le nouvel exercice ne se coche pas tout seul", () => {
    vi.useFakeTimers({ now: new Date("2026-11-09T19:32:00") });
    const items: PlanItem[] = [{ exerciseId: "ga", sets: 3, seconds: 45 }, { exerciseId: "gal", sets: 3, seconds: 45 }];
    open("/", []);
    act(() => useApp.setState((s) => ({ sessions: s.sessions.map((x) => (x.id === "s-2026-11-09" ? { ...x, status: "confirmee", plan: { name: "Gainage", items, accepted: true } } : x)) })));
    act(() => applyTime("2026-11-09T19:32"));
    click("J'arrive à la salle");
    click("Lancer le chrono, 45 secondes");
    act(() => void editWorkout("s-2026-11-09", (s) => swapInWorkout(s, 0, "cr", useApp.getState().exercises)));
    expect(screen.queryByRole("timer", { name: "Chrono" })).toBeNull();
    act(() => void vi.advanceTimersByTime(60_000));
    expect(monday().log!.flat().some((q) => q.done)).toBe(false);
  });
});

describe("récapitulatif", () => {
  it("compte les objectifs atteints et annonce la prochaine fois", () => {
    const goal = { kind: "reps", base: 8, sets: 4, reps: 9, repsMax: 10, weightKg: 60 } as const;
    const s = done("s-2026-11-09", "2026-11-09", [{ ...dc, reps: 9, goal }, { ...rb, goal: { ...goal, reps: 9, weightKg: 50 } }], [reps(60, [10, 10, 10, 10]), reps(50, [8, 8, 8, 7])]);
    renderApp("/", "2026-11-09T21:00");
    act(() => useApp.setState((x) => ({ loads: {}, sessions: [...x.sessions.filter((y) => y.id !== s.id), s] })));
    act(() => openSheet({ kind: "contenu", id: s.id }));
    click("Voir le récapitulatif");
    expect(screen.getByText(/Objectifs atteints : 1 sur 2\./)).toBeInTheDocument();
    expect(screen.getByText("1 : très dur · 5 : très facile. Tenue et facile, la charge monte plus vite.")).toBeInTheDocument();
    expect(spaces(screen.getByText(/^Prochaine fois : 4 × 8 à 62,5/).textContent)).toBe("Prochaine fois : 4 × 8 à 62,5 kg");
    expect(screen.getByText(/^Prochaine fois : 4 × 8 à 50/)).toBeInTheDocument();
  });
});

describe("titre du récapitulatif", () => {
  it("les deux-points restent collés au nom de l'exercice, jamais seuls en début de ligne", () => {
    const s = done("s-2026-11-09", "2026-11-09", [rb], [reps(52.5, [8, 8, 8, 8])]);
    renderApp("/", "2026-11-09T21:00");
    act(() => useApp.setState((x) => ({ loads: {}, sessions: [...x.sessions.filter((y) => y.date >= "2026-11-09" && y.id !== s.id), ...lastWeek, s] })));
    act(() => openSheet({ kind: "contenu", id: s.id }));
    click("Voir le récapitulatif");
    expect(screen.getByRole("heading", { level: 1 }).textContent).toMatch(/^Rowing barre\u00a0:/);
  });
});

describe("stagnation", () => {
  const flat = ["2026-10-26", "2026-10-28", "2026-11-02", "2026-11-04"].map((d, k) => done(`f${k}`, d, [dc, rb], [reps(60, [8, 8, 7, 7]), reps(50, [8, 8, 7, 7])]));

  it("la séance allégée est proposée, jamais imposée ; elle s'annule", () => {
    open("/", flat);
    expect(screen.getByText(/2 exercices stagnent/)).toBeInTheDocument();
    const before = proposedPlan(monday())!;
    act(() => openSheet({ kind: "contenu", id: "s-2026-11-09" }));
    expect(screen.getByRole("dialog")).toHaveTextContent("Développé couché et Rowing barre n'avancent plus depuis trois séances.");
    expect(monday().plan).toBeUndefined();
    click("Alléger cette séance");
    expect(monday().plan).toMatchObject({ light: true, accepted: true });
    expect(monday().plan!.items[0]).toMatchObject({ exerciseId: "dc", sets: 3 });
    click("Annuler");
    expect(proposedPlan(monday())).toEqual(before);
  });

  it("le coach le sait, avec les objectifs ; il ne reçoit rien de plus sur la santé", () => {
    open("/", flat);
    const line = actionContext().exercises!.find((x) => x.startsWith("dc |"))!;
    expect(spaces(line)).toContain("objectif 4 × 8 à 57,5 kg (Séries incomplètes à 60 kg deux séances de suite)");
    expect(line).toContain("stagne depuis 3 séances");
  });
});

describe("fiche d'un exercice", () => {
  it("montre les records, les séances et la prochaine fois", () => {
    open("/seances", lastWeek);
    act(() => openSheet({ kind: "exo", exerciseId: "rb" }));
    const sheet = within(screen.getByRole("dialog"));
    expect(sheet.getByText("Tes records")).toBeInTheDocument();
    expect(sheet.getByText("1RM estimé")).toBeInTheDocument();
    expect(spaces(sheet.getByText(/^Prochaine fois/).textContent)).toBe("Prochaine fois : 4 × 8 à 52,5 kg.");
    expect(spaces(screen.getByRole("dialog").textContent)).toContain("50 kg × 10, 10, 10, 10");
    fireEvent.click(sheet.getByRole("button", { name: "5 kg" }));
    expect(useApp.getState().coach.steps).toEqual({ rb: 5 });
    expect(spaces(sheet.getByText(/^Prochaine fois/).textContent)).toBe("Prochaine fois : 4 × 8 à 55 kg.");
  });

  it("jamais joué : le dit simplement", () => {
    open("/seances", []);
    act(() => openSheet({ kind: "exo", exerciseId: "rb" }));
    expect(screen.getByText("Rien de saisi encore. Ta première séance donne ta référence.")).toBeInTheDocument();
  });
});

describe("ce qui reste quand la séance change", () => {
  it("une séance type tirée d'une séance garde la dose de départ, pas l'objectif du jour", () => {
    open("/", lastWeek);
    act(() => templateFromSession("s-2026-11-09"));
    expect(useApp.getState().templates.at(-1)!.items[0]).toEqual({ exerciseId: "dc", sets: 4, reps: 8, weightKg: 60 });
  });

  it("changer la dose à la main retire l'objectif calculé ; le pas réglé vaut aussi à la préparation", () => {
    open("/seances", lastWeek);
    act(() => openSheet({ kind: "itemEdit", target: { kind: "session", id: "s-2026-11-09" }, index: 0 }));
    expect(spaces(screen.getByRole("dialog").textContent)).toContain("Objectif : 4 × 9 à 60 kg. 4 × 8 tenues à 60 kg la dernière fois. À 10 partout, la charge monte.");
    click("5 kg");
    click("Charge : plus");
    expect(monday().plan!.items[0]).toEqual({ exerciseId: "dc", sets: 4, reps: 9, weightKg: 65 });
  });

  it("après une séance allégée, pas de « prochaine fois » tirée de ses charges basses", () => {
    const light = { ...done("s-2026-11-09", "2026-11-09", [dc], [reps(50, [8, 8, 8])]), plan: { name: "Haut du corps", items: [dc], light: true } };
    open("/", [...lastWeek]);
    act(() => useApp.setState((s) => ({ sessions: [...s.sessions.filter((x) => x.id !== light.id), light] })));
    expect(nextGoals(monday())).toEqual([null]);
  });

  it("le coach annonce l'objectif, ou propose d'alléger quand ça stagne", async () => {
    open("/coach", lastWeek);
    act(() => chat("Je fais quoi ce soir ?", "plan_today"));
    await screen.findByText(/Rowing barre à 52,5 kg : 4 × 10 tenues à 50 kg la dernière fois\./);
  });
});

describe("à l'élastique, en séance", () => {
  it("des répétitions, et aucun réglage de charge", () => {
    open("/", []);
    act(() => useApp.setState((s) => ({ sessions: s.sessions.map((x) => (x.id === "s-2026-11-09" ? { ...x, status: "confirmee", plan: { name: "Bras", items: [{ exerciseId: "cel", sets: 3, reps: 12, weightKg: 0 }], accepted: true } } : x)) })));
    act(() => openSheet({ kind: "itemEdit", target: { kind: "session", id: "s-2026-11-09" }, index: 0 }));
    expect(screen.queryByRole("button", { name: "Charge : plus" })).toBeNull();
    expect(screen.queryByText("Pas de charge")).toBeNull();
    act(() => closeSheet());
    act(() => applyTime("2026-11-09T19:32"));
    click("J'arrive à la salle");
    expect(screen.getByRole("button", { name: /^Série 1, à faire/ })).toHaveTextContent("12 rép.");
    expect(screen.queryByRole("button", { name: "Charge : plus" })).toBeNull();
    expect(screen.queryByRole("button", { name: /^Pas de charge/ })).toBeNull();
    click("Répétitions : plus");
    expect(monday().log![0]![0]!.reps).toBe(13);
  });
});
