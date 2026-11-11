import { demoMode } from "@/api/mode";
import { coachAdjustments } from "@/data/mock";
import { realAdjustments } from "./derived";
import { planOf } from "@/domain/content";
import { addDays, instantDate, weekday, weekStart } from "@/domain/dates";
import { DAY_LONG, formatDate, formatTime } from "@/domain/format";
import { PROGRAMS } from "@/data/programs";
import { applyProgram, moveProgramDay, plannedWeek } from "@/domain/program";
import { installProgram, recommendProgram } from "@/domain/programs";
import { loadFactor, scaleByFactor, startItem, type Level } from "@/domain/progression";
import type { Exercise, HourMinute, IsoDate, PlanItem, ProgramDay, Session, Template, Weekday } from "@/domain/types";
import { closeSheet, newId, openSheet, snapshotUndo, toast, useApp, type AppState, type Undo } from "./app";

/** Planning et contenu : toutes ces actions restent possibles sans passer par le coach. */

const get = () => useApp.getState();
const set = useApp.setState;

let toastTimer: ReturnType<typeof setTimeout> | undefined;
type Patch = Partial<AppState> | ((s: AppState) => Partial<AppState>);
function commitWithUndo(patch: Patch, message: string, before: Undo) {
  set(patch);
  set({ sheet: null });
  clearTimeout(toastTimer);
  set({ toast: { id: Date.now(), message, undo: before } });
  toastTimer = setTimeout(() => set({ toast: null }), 5000);
}

/** Séances d'une semaine : réelles si elles existent, sinon déduites du programme (semaines à venir). */
export function weekView(monday: IsoDate): Session[] {
  const s = get();
  const sunday = addDays(monday, 6);
  const real = s.sessions.filter((x) => x.date >= monday && x.date <= sunday);
  if (real.length || monday <= weekStart(instantDate(s.now))) return real;
  if (s.firstDay && monday < weekStart(s.profile.signupDate)) return [];
  return plannedWeek(s.program, monday, s.pauses);
}

/** Avant d'agir sur une semaine future, ses séances deviennent réelles. Renvoie la séance réelle correspondante. */
export function materialize(v: Session): Session {
  if (!v.id.startsWith("prog-")) return v;
  const monday = weekStart(v.date);
  // Mêmes identifiants que ceux que l'app et le serveur donnent à la semaine quand elle commence.
  const created = plannedWeek(get().program, monday, get().pauses).map((x) => ({ ...x, id: `s-${x.date}` }));
  set((s) => ({ sessions: [...s.sessions, ...created.filter((c) => !s.sessions.some((y) => y.id === c.id))] }));
  return created.find((x) => x.date === v.date && x.time === v.time) ?? created[0]!;
}

export function openFiche(v: Session) {
  const s = materialize(v);
  openSheet({ kind: "fiche", id: s.id });
}

/** « Cette séance seulement », plus de 24 h avant : simple modification, sans raison. */
export function moveOne(id: string, date: IsoDate, time: HourMinute) {
  const before = snapshotUndo();
  commitWithUndo(
    (s) => ({ sessions: s.sessions.map((x) => (x.id === id ? { ...x, date, time, moved: true } : x)) }),
    `Séance déplacée : ${formatDate(date)}, ${formatTime(time)}.`,
    before,
  );
}

/** « Toutes les suivantes » : le programme change. */
export function moveAll(from: Weekday, to: Weekday, time: HourMinute) {
  const s = get();
  const before = snapshotUndo();
  const change = moveProgramDay(s.program, s.sessions, from, to, time, s.now);
  commitWithUndo({ program: change.program, sessions: change.sessions }, `Programme modifié : le ${DAY_LONG[from]} passe au ${DAY_LONG[to]}.`, before);
}

export function addExtraOn(date: IsoDate, time: HourMinute) {
  const before = snapshotUndo();
  const created: Session = { id: newId("x"), date, time, status: "prevue", extra: true };
  commitWithUndo((s) => ({ sessions: [...s.sessions, created] }), `Séance ajoutée : ${formatDate(date)}, ${formatTime(time)}.`, before);
}

/** Programme habituel : jours, heures et durée. Il vaut pour toutes les séances à venir. */
export function saveProgram(days: Partial<Record<Weekday, HourMinute>>, durationMin: number) {
  const s = get();
  const before = snapshotUndo();
  const program: ProgramDay[] = (Object.keys(days) as unknown as string[])
    .map(Number)
    .sort((a, b) => a - b)
    .map((d) => ({ weekday: d as Weekday, time: days[d as Weekday]!, templateId: s.program.find((p) => p.weekday === d)?.templateId }));
  const sessions = applyProgram(program, s.sessions, s.now, () => newId("p"));
  commitWithUndo(
    (st) => ({ program, sessions, profile: { ...st.profile, durationMin } }),
    "Programme enregistré. Il vaut pour toutes les séances à venir.",
    before,
  );
  const goal = currentGoal();
  if (program.length && program.length !== goal) openSheet({ kind: "mismatch" });
}

export function currentGoal(): number {
  const s = get();
  return s.goals.at(-1)?.goal ?? s.program.length;
}

/** Changer l'objectif s'applique le lundi suivant (et se signe dans Paramètres). */
export function setNextGoal(goal: number) {
  const s = get();
  const from = addDays(weekStart(instantDate(s.now)), 7);
  set({ goals: [...s.goals.filter((g) => g.from < from), { from, goal }], sheet: null });
}

/* ---------- Séances types ---------- */

export function createTemplate(): string {
  const id = newId("t");
  set((s) => ({ templates: [...s.templates, { id, name: "Nouvelle séance", items: [] }] }));
  return id;
}

export function updateTemplate(id: string, patch: Partial<Template>) {
  set((s) => ({ templates: s.templates.map((t) => (t.id === id ? { ...t, ...patch } : t)) }));
}

export function deleteTemplate(id: string) {
  set((s) => ({
    templates: s.templates.filter((t) => t.id !== id),
    program: s.program.map((p) => (p.templateId === id ? { ...p, templateId: undefined } : p)),
  }));
  toast("Séance type supprimée.");
}

/** Rattache (ou détache) une séance type à un jour du programme. */
export function toggleTemplateDay(day: Weekday, templateId: string) {
  const s = get();
  const next = s.program.find((p) => p.weekday === day)?.templateId === templateId ? undefined : templateId;
  set({
    program: s.program.map((p) => (p.weekday === day ? { ...p, templateId: next } : p)),
    // Les séances à venir de ce jour suivent, sauf celles dont le contenu a déjà été choisi.
    sessions: s.sessions.map((x) => (x.status === "prevue" && !x.extra && !x.plan && weekday(x.date) === day ? { ...x, templateId: next } : x)),
  });
  toast("Enregistré.");
}

/* ---------- Exercices d'une séance type ou d'une séance ---------- */

export interface ItemsTarget {
  kind: "tpl" | "session";
  id: string;
}

export function itemsOf(t: ItemsTarget): PlanItem[] {
  const s = get();
  if (t.kind === "tpl") return s.templates.find((x) => x.id === t.id)?.items ?? [];
  const x = s.sessions.find((y) => y.id === t.id);
  return x ? (proposedPlan(x)?.items ?? []) : [];
}

export function proposedPlan(x: Session) {
  const s = get();
  // Démo : les ajustements fictifs du coach. Vrai compte : la progression calculée sur les séances saisies.
  if (!demoMode) return planOf(x, s.program, s.templates, realAdjustments(s), true);
  const coach = s.conditions.ia && !s.conditions.offline && !s.conditions.limit;
  return planOf(x, s.program, s.templates, coachAdjustments, coach);
}

/** Modifier les exercices d'une séance la marque « ajustée » (proposition du coach) ou « choisie par toi ». */
export function putItems(t: ItemsTarget, items: PlanItem[]) {
  if (t.kind === "tpl") return updateTemplate(t.id, { items });
  const s = get();
  const x = s.sessions.find((y) => y.id === t.id);
  const p = x && proposedPlan(x);
  if (!x || !p) return;
  const source = p.source === "coach" || p.source === "coach+" ? "coach+" : "moi";
  set({ sessions: s.sessions.map((y) => (y.id === t.id ? { ...y, plan: { ...p, items, accepted: true, source } } : y)) });
}

export function addExerciseTo(t: ItemsTarget, e: Exercise) {
  putItems(t, [...itemsOf(t), startItem(e, loadFactor(get().templates, get().exercises))]);
  toast(`${e.name} : ajouté.`);
}

/* ---------- Bibliothèque ---------- */

export function createExercise(name: string, muscle: Exercise["muscle"], equipment: Exercise["equipment"]) {
  const e: Exercise = {
    id: newId("e"),
    name,
    muscle,
    secondary: [],
    equipment,
    kind: muscle === "Cardio" ? "cardio" : "force",
    level: 1,
    tip: "Ton exercice. La consigne, c'est toi qui la connais.",
    own: true,
  };
  set((s) => ({ exercises: [...s.exercises, e], sheet: null }));
  toast("Exercice créé.");
}

export function deleteExercise(id: string) {
  set((s) => ({
    exercises: s.exercises.filter((e) => e.id !== id),
    templates: s.templates.map((t) => ({ ...t, items: t.items.filter((i) => i.exerciseId !== id) })),
  }));
  closeSheet();
  toast("Exercice supprimé.");
}

/* ---------- Programmes prêts à l'emploi ---------- */

/** Niveau déduit des charges actuelles du compte. */
export function currentLevel(): Level {
  const s = get();
  const f = loadFactor(s.templates, s.exercises);
  return f < 0.75 ? "debutant" : f < 1.2 ? "intermediaire" : "confirme";
}

/** Programme conseillé pour ce compte : son objectif, son nombre de séances, son niveau. */
export function recommendedProgram(): string {
  const s = get();
  return recommendProgram(s.profile.sportGoal, s.program.length, currentLevel());
}

/**
 * Met un programme en place : ses séances types sont ajoutées, réglées sur les charges du compte, et placées
 * sur les jours du programme. Les séances à venir pas encore préparées suivent ; les autres ne bougent pas.
 */
export function installReadyProgram(id: string) {
  const s = get();
  const p = PROGRAMS.find((x) => x.id === id);
  if (!p) return;
  const scaled = scaleByFactor(p.templates, s.exercises, loadFactor(s.templates, s.exercises));
  const out = installProgram(p, s.templates, s.program, scaled);
  const byDay = new Map(out.program.map((d) => [d.weekday, d.templateId]));
  const today = instantDate(s.now);
  set({
    templates: out.templates,
    program: out.program,
    sessions: s.sessions.map((x) => (x.status === "prevue" && !x.plan && !x.extra && !x.reportedFrom && x.date >= today && byDay.has(weekday(x.date)) ? { ...x, templateId: byDay.get(weekday(x.date)) } : x)),
    sheet: null,
  });
  toast(s.program.length ? `${p.name} : en place sur tes ${s.program.length} jours.` : `${p.name} : séances types ajoutées.`);
}
