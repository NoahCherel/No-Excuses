import { exerciseOf, initialLog, kg, recap } from "@/domain/content";
import { minutesBetween } from "@/domain/dates";
import { create } from "zustand";
import type { Session, SetLog, ThreadItem } from "@/domain/types";
import { newId, sessionById, toast, useApp } from "./app";
import { recordLoads } from "./derived";
import { canPlan, proposedPlan } from "./planning";

export { canPlan };

/**
 * Mode séance : un exercice à la fois, séries préremplies, un toucher par série, repos de 90 s ;
 * la dernière série d'un exercice enchaîne sur le suivant, la dernière de la séance ouvre le récapitulatif.
 */

const get = () => useApp.getState();
const set = useApp.setState;

export const REST_SECONDS = 90;

const REST_KEY = "ne-repos";
function savedRest(): Record<string, number> {
  try {
    return JSON.parse(localStorage.getItem(REST_KEY) ?? "{}") as Record<string, number>;
  } catch {
    return {};
  }
}

/**
 * État d'écran du mode séance : l'exercice affiché (pour que le coach sache où tu en es), le saut demandé
 * par le coach, et le repos choisi par exercice (gardé sur l'appareil).
 */
export const useWorkoutUi = create<{
  focus: { sessionId: string; index: number } | null;
  skip: number;
  rest: Record<string, number>;
  /** Repos en cours : il continue quand on change d'exercice ou qu'on quitte l'écran de la séance. */
  timer: { sessionId: string; end: number; total: number } | null;
}>(() => ({
  focus: null,
  skip: 0,
  rest: savedRest(),
  timer: null,
}));

export const restOf = (exerciseId: string, rest = useWorkoutUi.getState().rest) => rest[exerciseId] ?? REST_SECONDS;

export function setRestOf(exerciseId: string, seconds: number) {
  const rest = { ...useWorkoutUi.getState().rest, [exerciseId]: seconds };
  useWorkoutUi.setState({ rest });
  try {
    localStorage.setItem(REST_KEY, JSON.stringify(rest));
  } catch {
    // Stockage indisponible : le réglage vaut pour cette séance.
  }
}

/** Applique un changement à la séance en cours (série en plus, remplacement, note…). Renvoie false s'il est refusé. */
export function editWorkout(id: string, change: (s: Session) => Session | null): boolean {
  const s = sessionById(id);
  const next = s && change(s);
  if (!next) return false;
  set((st) => ({ sessions: st.sessions.map((x) => (x.id === id ? next : x)) }));
  return true;
}


/** Accepter la séance proposée : elle devient le contenu de la séance. */
export function acceptPlan(id: string) {
  const s = sessionById(id);
  const p = s && proposedPlan(s);
  if (!s || !p) return;
  set((st) => ({ sessions: st.sessions.map((x) => (x.id === id ? { ...x, plan: { ...p, accepted: true } } : x)) }));
  toast(`Séance acceptée : ${p.name}.`);
}

/** Choisir une autre séance type : elle remplace le contenu de cette séance, pas le programme. */
export function useTemplate(id: string, templateId: string) {
  const t = get().templates.find((x) => x.id === templateId);
  if (!t) return;
  set((st) => ({
    sessions: st.sessions.map((x) =>
      x.id === id ? { ...x, templateId, plan: { templateId, name: t.name, items: t.items.map((i) => ({ ...i })), accepted: true, source: "moi" } } : x,
    ),
  }));
  toast(`Séance choisie : ${t.name}.`);
}

/** Prépare la saisie : contenu accepté et séries préremplies. Renvoie false si la séance n'a pas de contenu. */
export function prepareWorkout(id: string): boolean {
  const s = sessionById(id);
  if (!s) return false;
  const p = proposedPlan(s);
  if (!p || !p.items.length) return false;
  const plan = { ...p, accepted: true };
  const log = s.log && s.log.length === plan.items.length ? s.log : initialLog(plan, get().exercises);
  set((st) => ({ sessions: st.sessions.map((x) => (x.id === id ? { ...x, plan, log } : x)) }));
  return true;
}

export function setLog(id: string, log: SetLog[][]) {
  set((st) => ({ sessions: st.sessions.map((x) => (x.id === id ? { ...x, log } : x)) }));
}

/** Coche une série. Renvoie vrai si elle bat la meilleure charge connue pour l'exercice. */
export function completeSet(id: string, i: number, j: number): boolean {
  const s = sessionById(id);
  if (!s?.log || !s.plan) return false;
  const q = s.log[i]?.[j];
  if (!q) return false;
  const e = exerciseOf(s.plan.items[i]!.exerciseId, get().exercises);
  const best = Math.max(0, ...(recordLoads(get(), id)[e.id] ?? []));
  const already = s.log[i]!.some((z) => z.done && !z.warmup && (z.weightKg ?? 0) >= (q.weightKg ?? 0));
  setLog(
    id,
    s.log.map((l, a) => (a === i ? l.map((z, b) => (b === j ? { ...z, done: true } : z)) : l)),
  );
  // Un record n'est pas un moment fort animé : une confirmation brève, puis une phrase du coach au récapitulatif.
  if (e.kind === "force" && !q.warmup && best && (q.weightKg ?? 0) > best && !already) {
    toast(`${e.name} : ${kg(q.weightKg!)}. Jamais autant avant.`);
    return true;
  }
  return false;
}

/** Termine la séance suivie : validée en direct, carte d'action et question du coach dans le fil. */
export function finishWorkout(id: string) {
  const s = sessionById(id);
  if (!s) return;
  const st = get();
  const end = st.now;
  const durationMin = s.arrivedAt ? Math.max(1, minutesBetween(s.arrivedAt, end)) : st.profile.durationMin;
  const done = { ...s, status: "terminee" as const, proof: "direct" as const, endedAt: end, durationMin };
  set({ sessions: st.sessions.map((x) => (x.id === id ? done : x)) });
  useWorkoutUi.setState({ timer: null });
  if (!s.plan || !s.log) return;
  const r = recap(s.plan, s.log, st.exercises, recordLoads(st, id));
  const card: ThreadItem = {
    kind: "action",
    id: newId("a"),
    at: end,
    status: "terminee",
    title: "Séance terminée",
    detail: `${r.name} · ${r.done} séries sur ${r.total} · validée en direct`,
  };
  const rec = r.records[0];
  const text = `${rec ? `${rec.name} : ${kg(rec.weight)}. Tu n'avais jamais mis autant. ` : "C'est fait. "}Comment c'était, en un mot ?`;
  set((x) => ({
    thread: [...x.thread, card, { kind: "coach", id: newId("c"), at: end, text } as ThreadItem],
    suggestions: [
      { label: "Dur", intent: "f2" },
      { label: "Correct", intent: "f3" },
      { label: "Facile", intent: "f4" },
    ],
    unread: true,
  }));
}
