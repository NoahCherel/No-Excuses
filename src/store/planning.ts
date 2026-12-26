import { demoMode } from "@/api/mode";
import { coachAdjustments } from "@/data/mock";
import { exerciseHistory, libraryOf } from "./derived";
import { lighten } from "@/domain/coachActions";
import { exerciseOf, planOf } from "@/domain/content";
import { adjustWith, goalText, shouldLighten, stalledExercises, withGoal } from "@/domain/goals";
import { addDays, instantDate, weekday, weekStart } from "@/domain/dates";
import { DAY_LONG, formatDate, formatTime } from "@/domain/format";
import { PROGRAMS } from "@/data/programs";
import { applyProgram, missingSessions, moveProgramDay, withPlanned } from "@/domain/program";
import { REPORT_WINDOW_DAYS, reportOptions, type ReportOption } from "@/domain/reports";
import { sortSessions } from "@/domain/today";
import { installProgram, recommendProgram } from "@/domain/programs";
import { loadFactor, scaleByFactor, startItem, type Level } from "@/domain/progression";
import type { Exercise, HourMinute, IsoDate, PlanItem, ProgramDay, Session, SessionPlan, Template, Weekday } from "@/domain/types";
import { closeSheet, commit, newId, openSheet, snapshotUndo, toast, useApp } from "./app";

/** Planning et contenu : toutes ces actions restent possibles sans passer par le coach. */

const get = () => useApp.getState();
const set = useApp.setState;

/** Séances d'une semaine : les réelles, plus celles que le programme prévoit si la semaine à venir n'est pas encore née. */
export function weekView(monday: IsoDate): Session[] {
  const s = get();
  const sunday = addDays(monday, 6);
  const real = s.sessions.filter((x) => x.date >= monday && x.date <= sunday);
  if (monday <= weekStart(instantDate(s.now))) return real;
  return sortSessions([...real, ...missingSessions(s.program, s.sessions, monday, s.pauses)]);
}

/** Jours proposés pour un report : libres pour de vrai, programme de la semaine suivante compris. */
export function reportChoices(x: Session): ReportOption[] {
  const s = get();
  return reportOptions(x, withPlanned(s.program, s.sessions, s.now, addDays(x.date, REPORT_WINDOW_DAYS), s.pauses));
}

/** Avant d'agir sur une semaine future, ses séances deviennent réelles. Renvoie la séance réelle correspondante. */
export function materialize(v: Session): Session {
  if (!v.id.startsWith("prog-")) return v;
  const monday = weekStart(v.date);
  // Mêmes identifiants que ceux que l'app et le serveur donnent à la semaine quand elle commence.
  const created = missingSessions(get().program, get().sessions, monday, get().pauses).map((x) => ({ ...x, id: `s-${x.date}` }));
  // Déjà réelle (ouverte juste avant) : on rend celle qui existe.
  if (!created.length) return get().sessions.find((x) => x.date === v.date && x.status !== "reportee") ?? v;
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
  commit(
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
  const what = from === to ? `le ${DAY_LONG[from]} passe à ${formatTime(time)}` : `le ${DAY_LONG[from]} passe au ${DAY_LONG[to]}`;
  commit({ program: change.program, sessions: change.sessions }, `Programme modifié : ${what}.`, before);
}

/** Un nouveau programme et les séances à venir qui le suivent. L'appelant l'applique et le confirme. */
export function withProgram(program: ProgramDay[]): { program: ProgramDay[]; sessions: Session[] } {
  const s = get();
  let sessions = applyProgram(program, s.sessions, s.now, () => newId("p"), { pauses: s.pauses });
  // Un jour dont la séance type change : ses séances à venir suivent.
  for (const p of program) {
    if (p.templateId !== s.program.find((x) => x.weekday === p.weekday)?.templateId) sessions = followTemplate(sessions, p.weekday, p.templateId, instantDate(s.now));
  }
  return { program, sessions };
}

/** Programme habituel : jours, heures et durée. Il vaut pour toutes les séances à venir. */
export function saveProgram(days: Partial<Record<Weekday, HourMinute>>, durationMin: number, templates?: Partial<Record<Weekday, string>>) {
  const s = get();
  const before = snapshotUndo();
  const tplOf = (d: Weekday) => (templates ? templates[d] : s.program.find((p) => p.weekday === d)?.templateId);
  const program: ProgramDay[] = (Object.keys(days) as unknown as string[])
    .map(Number)
    .sort((a, b) => a - b)
    .map((d) => ({ weekday: d as Weekday, time: days[d as Weekday]!, templateId: tplOf(d as Weekday) }));
  const next = withProgram(program);
  commit((st) => ({ ...next, profile: { ...st.profile, durationMin } }), "Programme enregistré. Il vaut pour toutes les séances à venir.", before);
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

const NEW_TEMPLATE = "Nouvelle séance";

/** Les séances à venir d'un jour suivent sa séance type, sauf celles dont le contenu est déjà choisi. */
function followTemplate(sessions: Session[], day: Weekday, templateId: string | undefined, today: IsoDate): Session[] {
  return sessions.map((x) => (x.status === "prevue" && !x.plan && !x.extra && !x.reportedFrom && x.date >= today && weekday(x.date) === day ? { ...x, templateId } : x));
}

export function createTemplate(): string {
  const id = newId("t");
  set((s) => ({ templates: [...s.templates, { id, name: NEW_TEMPLATE, items: [] }] }));
  return id;
}

/** Une séance type créée puis laissée telle quelle (sans nom ni exercice) disparaît en quittant sa fiche. */
export function dropIfUntouched(id: string) {
  const t = get().templates.find((x) => x.id === id);
  if (t && !t.items.length && t.name === NEW_TEMPLATE) set((s) => ({ templates: s.templates.filter((x) => x.id !== id) }));
}

/** Copie d'une séance type, à adapter : ni jour du programme ni séance ne changent. */
export function duplicateTemplate(id: string): string | null {
  const t = get().templates.find((x) => x.id === id);
  if (!t) return null;
  const copy = { id: newId("t"), name: `${t.name} (copie)`.slice(0, 40), items: t.items.map((i) => ({ ...i })) };
  set((s) => ({ templates: [...s.templates, copy] }));
  toast(`Copie créée : ${copy.name}.`);
  return copy.id;
}

/** Le contenu d'une séance devient une séance type (pour la refaire un autre jour). */
export function templateFromSession(sessionId: string) {
  const x = get().sessions.find((y) => y.id === sessionId);
  const p = x && proposedPlan(x);
  if (!p?.items.length) return;
  // La séance type garde la dose de départ : l'objectif du jour, lui, change à chaque séance.
  const items = p.items.map(({ previousWeightKg: _p, why: _w, note: _n, goal, ...i }) => ({ ...i, ...(goal ? (goal.seconds != null ? { seconds: goal.base } : { reps: goal.base }) : {}) }));
  const t = { id: newId("t"), name: p.name.slice(0, 40), items };
  set((s) => ({ templates: [...s.templates, t] }));
  toast(`Séance type créée : ${t.name}.`);
}

/** Une séance n'a un contenu à préparer qu'avant d'être jouée. */
export const canPlan = (status: string, hasLog: boolean) => !hasLog && ["prevue", "confirmee", "en_cours"].includes(status);

/** Renommer une séance type renomme aussi les séances à venir qui portaient son ancien nom. */
export function updateTemplate(id: string, patch: Partial<Template>) {
  set((s) => {
    const old = s.templates.find((t) => t.id === id);
    const renamed = old && patch.name !== undefined && patch.name !== old.name;
    return {
      templates: s.templates.map((t) => (t.id === id ? { ...t, ...patch } : t)),
      ...(renamed
        ? {
            sessions: s.sessions.map((x) =>
              x.plan?.templateId === id && x.plan.name === old.name && canPlan(x.status, !!x.log) ? { ...x, plan: { ...x.plan, name: patch.name! } } : x,
            ),
          }
        : {}),
    };
  });
}

export function deleteTemplate(id: string) {
  set((s) => ({
    templates: s.templates.filter((t) => t.id !== id),
    program: s.program.map((p) => (p.templateId === id ? { ...p, templateId: undefined } : p)),
    sessions: s.sessions.map((x) => (x.templateId === id && !x.plan ? { ...x, templateId: undefined } : x)),
  }));
  toast("Séance type supprimée.");
}

/** Rattache (ou détache) une séance type à un jour du programme. */
export function toggleTemplateDay(day: Weekday, templateId: string) {
  const s = get();
  const next = s.program.find((p) => p.weekday === day)?.templateId === templateId ? undefined : templateId;
  set({
    program: s.program.map((p) => (p.weekday === day ? { ...p, templateId: next } : p)),
    sessions: followTemplate(s.sessions, day, next, instantDate(s.now)),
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
  const history = exerciseHistory(s);
  const goal = (it: PlanItem) => withGoal(it, history, libraryOf(s));
  if (!demoMode) return planOf(x, s.program, s.templates, goal, true);
  // Démo : ses séances n'ont pas de saisie, les ajustements fictifs du coach en tiennent lieu jusqu'à la première.
  const coach = s.conditions.ia && !s.conditions.offline && !s.conditions.limit;
  const mock = adjustWith(coach ? coachAdjustments : {});
  return planOf(x, s.program, s.templates, (it) => (history[it.exerciseId] ? goal(it) : mock(it)), coach);
}

/** Exercices d'une séance à venir qui n'avancent plus, quand l'alléger aiderait. Vide sinon, ou si elle l'est déjà. */
export function stalledIn(x: Session): string[] {
  const s = get();
  const p = canPlan(x.status, !!x.log) ? proposedPlan(x) : null;
  if (!p || p.light) return [];
  const stalled = stalledExercises(p.items, exerciseHistory(s), libraryOf(s));
  return shouldLighten(p.items, stalled) ? stalled.map((id) => exerciseOf(id, s.exercises).name) : [];
}

/** Allège une séance à venir : proposé quand des exercices stagnent, toujours annulable. Le programme ne change pas. */
export function lightenSession(id: string) {
  const s = get();
  const x = s.sessions.find((y) => y.id === id);
  const p = x && proposedPlan(x);
  if (!p?.items.length) return;
  const plan: SessionPlan = { ...p, items: lighten(p.items, libraryOf(s)), accepted: true, light: true, source: p.source === "coach" || p.source === "coach+" ? "coach+" : "moi" };
  commit({ sessions: s.sessions.map((y) => (y.id === id ? { ...y, plan } : y)) }, "Séance allégée. La suivante repart de tes charges.", snapshotUndo());
}

/** Ce que vaudra la prochaine séance pour chaque exercice qu'on vient de jouer. Rien si on l'a rejoué depuis, ou pour une séance allégée. */
export function nextGoals(x: Session): (string | null)[] {
  const s = get();
  const library = libraryOf(s);
  const history = exerciseHistory(s);
  return (x.plan?.items ?? []).map((it) => {
    const e = exerciseOf(it.exerciseId, library);
    if (x.plan!.light || history[e.id]?.at(-1)?.date !== x.date) return null;
    const base = { ...it, reps: e.kind === "force" ? (it.goal?.base ?? it.reps) : it.reps, seconds: e.kind === "temps" ? (it.goal?.base ?? it.seconds) : it.seconds };
    return goalText(e, withGoal(base, history, library));
  });
}

/** Pas de charge d'un exercice, selon le matériel de la salle. Il suit le compte, avec les réglages du coach. */
export const setStep = (exerciseId: string, step: number) => set((s) => ({ coach: { ...s.coach, steps: { ...s.coach.steps, [exerciseId]: step } } }));

/**
 * Modifier le contenu d'une séance la marque « ajustée » (proposition du coach) ou « choisie par toi ».
 * Sans contenu prévu, elle devient une séance libre qu'on compose soi-même.
 */
function patchSessionPlan(id: string, patch: Partial<SessionPlan>) {
  const s = get();
  const x = s.sessions.find((y) => y.id === id);
  if (!x) return;
  const p: SessionPlan = proposedPlan(x) ?? { name: "Séance libre", items: [] };
  const source = p.source === "coach" || p.source === "coach+" ? "coach+" : "moi";
  set({ sessions: s.sessions.map((y) => (y.id === id ? { ...y, plan: { ...p, ...patch, accepted: true, source } } : y)) });
}

export function putItems(t: ItemsTarget, items: PlanItem[]) {
  if (t.kind === "tpl") return updateTemplate(t.id, { items });
  patchSessionPlan(t.id, { items });
}

/** Nom d'une seule séance (le programme et la séance type ne changent pas). */
export function renameSession(id: string, name: string) {
  patchSessionPlan(id, { name });
}

export function addExerciseTo(t: ItemsTarget, e: Exercise) {
  if (itemsOf(t).some((i) => i.exerciseId === e.id)) return toast(`${e.name} : déjà dans la séance. Ajoute-lui une série.`);
  putItems(t, [...itemsOf(t), startItem(e, loadFactor(get().templates, get().exercises))]);
  toast(`${e.name} : ajouté.`);
}

/* ---------- Bibliothèque ---------- */

/** Un nom déjà pris dans la bibliothèque (hors l'exercice qu'on modifie). */
export const nameTaken = (name: string, exceptId?: string) => get().exercises.some((e) => e.id !== exceptId && e.name.trim().toLowerCase() === name.trim().toLowerCase());

export function createExercise(name: string, muscle: Exercise["muscle"], equipment: Exercise["equipment"], kind: Exercise["kind"] = muscle === "Cardio" ? "cardio" : "force") {
  const e: Exercise = {
    id: newId("e"),
    name,
    muscle,
    secondary: [],
    equipment,
    kind,
    level: 1,
    tip: "Ton exercice. La consigne, c'est toi qui la connais.",
    own: true,
  };
  set((s) => ({ exercises: [...s.exercises, e], sheet: null }));
  toast("Exercice créé.");
}

/** Exercice perso modifié : nom, muscle, matériel. Son type ne change pas (ses séries déjà saisies en dépendent). */
export function updateExercise(id: string, name: string, muscle: Exercise["muscle"], equipment: Exercise["equipment"]) {
  set((s) => ({ exercises: s.exercises.map((e) => (e.id === id && e.own ? { ...e, name, muscle, equipment } : e)), sheet: { kind: "exo", exerciseId: id } }));
  toast("Exercice modifié.");
}

/** Supprimé de la bibliothèque, des séances types et des séances pas encore jouées (les séances faites gardent leur trace). */
export function deleteExercise(id: string) {
  set((s) => ({
    exercises: s.exercises.filter((e) => e.id !== id),
    templates: s.templates.map((t) => ({ ...t, items: t.items.filter((i) => i.exerciseId !== id) })),
    sessions: s.sessions.map((x) =>
      x.plan && canPlan(x.status, !!x.log) && x.plan.items.some((i) => i.exerciseId === id)
        ? { ...x, plan: { ...x.plan, items: x.plan.items.filter((i) => i.exerciseId !== id) } }
        : x,
    ),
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
  toast(s.program.length ? `${p.name} : en place sur ${s.program.length > 1 ? `tes ${s.program.length} jours` : "ton jour de séance"}.` : `${p.name} : séances types ajoutées.`);
}
