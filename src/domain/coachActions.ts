import { dose, EQUIPMENTS, exerciseOf, kg, MUSCLES } from "./content";
import { instant, minutesBetween } from "./dates";
import { formatDate, formatTime } from "./format";
import { calibrateTemplates, loadFactor, startItem } from "./progression";
import { addSet, removeSet, setNote, setRemaining, swapInWorkout } from "./workout";
import { roundLoad } from "./progression";
import type { Demand, Exercise, Frequency, HourMinute, Instant, IsoDate, Personality, PlanItem, ProgramDay, Session, SessionPlan, Template, Tone, Weekday } from "./types";

/**
 * Ce que le coach a le droit de changer, et dans quelles limites.
 * L'IA propose des actions ; rien n'est appliqué sans passer par cette validation.
 * Les statuts de séance (j'y vais, report, abandon, terminée…) ne se changent pas ici : l'action « intent »
 * lance le même parcours que les boutons, avec ses règles (raison d'un report, confrontation, séries).
 */

type Dose = { sets?: number; reps?: number; weightKg?: number; seconds?: number; minutes?: number };

export type CoachAction =
  | ({ type: "set_item"; session: string; exercise: string } & Dose)
  | ({ type: "add_exercise"; session: string; exercise: string } & Dose)
  | { type: "remove_exercise"; session: string; exercise: string }
  | { type: "swap_exercise"; session: string; exercise: string; with: string }
  | { type: "use_template"; session: string; template: string }
  | { type: "lighten"; session: string }
  | { type: "move_session"; session: string; date: IsoDate; time?: HourMinute }
  | ({ type: "update_template"; template: string; exercise: string } & Dose)
  | { type: "move_program_day"; from: Weekday; to: Weekday }
  | { type: "remember"; text: string }
  | { type: "intent"; name: string }
  | { type: "calibrate"; exercise: string; weightKg: number }
  | { type: "create_exercise"; id: string; name: string; muscle: string; equipment: string }
  | { type: "build_session"; session: string; name?: string; items: ({ exercise: string } & Dose)[] }
  | { type: "create_template"; name: string; items: ({ exercise: string } & Dose)[] }
  | { type: "set_setting"; key: string; value: string | number }
  | { type: "use_program"; program: string }
  // Pendant la séance : sans « exercise », l'action vise l'exercice en cours.
  | ({ type: "w_set"; exercise?: string } & Dose)
  | { type: "w_add_set"; exercise?: string }
  | { type: "w_remove_set"; exercise?: string }
  | { type: "w_swap"; exercise?: string; with: string }
  | { type: "w_note"; exercise?: string; text: string }
  | { type: "w_skip" }
  | { type: "w_rest"; seconds: number };

export const MAX_ACTIONS = 20;
const MAX_ITEMS = 12;
const TYPES = [
  "set_item",
  "add_exercise",
  "remove_exercise",
  "swap_exercise",
  "use_template",
  "lighten",
  "move_session",
  "update_template",
  "move_program_day",
  "remember",
  "intent",
  "calibrate",
  "create_exercise",
  "build_session",
  "create_template",
  "set_setting",
  "use_program",
  "w_set",
  "w_add_set",
  "w_remove_set",
  "w_swap",
  "w_note",
  "w_skip",
  "w_rest",
];

/** Parcours que le coach peut lancer : les mêmes que les boutons et les réponses rapides. */
export const COACH_INTENTS = ["go", "report", "nope", "arrive", "done", "missed", "status", "plan_today", "add", "plan", "pause", "resume"] as const;
export type CoachIntent = (typeof COACH_INTENTS)[number];

/** Réglages que le coach peut changer. L'objectif hebdomadaire n'y est pas : il se signe. */
export interface SettingsPatch {
  personality?: Personality;
  tone?: Tone;
  demand?: Demand;
  frequency?: Frequency;
  quietFrom?: HourMinute;
  quietTo?: HourMinute;
  durationMin?: number;
}

const SETTING: Record<string, { label: string; values?: Record<string, string> }> = {
  personality: { label: "Personnalité", values: { lucide: "Le Lucide", sergent: "Le Sergent", mentor: "Le Mentor" } },
  tone: { label: "Ton", values: { pose: "posé", direct: "direct", sansfiltre: "sans filtre" } },
  demand: { label: "Exigence", values: { souple: "souple", normale: "normale", stricte: "stricte" } },
  frequency: { label: "Fréquence", values: { min: "minimale", normale: "normale", soutenue: "soutenue" } },
  quietFrom: { label: "Silence à partir de" },
  quietTo: { label: "Silence jusqu'à" },
  durationMin: { label: "Durée d'une séance" },
};

/** Garde ce qui ressemble à une action ; le reste est ignoré. Cinq actions au plus par message. */
export function parseActions(raw: unknown): CoachAction[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter((a): a is CoachAction => !!a && typeof a === "object" && TYPES.includes((a as { type?: string }).type ?? "")).slice(0, MAX_ACTIONS);
}

export interface ActionState {
  now: Instant;
  sessions: Session[];
  templates: Template[];
  program: ProgramDay[];
  exercises: Exercise[];
  /** Programmes prêts à l'emploi que le coach peut proposer. */
  programs?: { id: string; name: string }[];
  /** Mode séance ouvert : la séance jouée et l'exercice à l'écran. */
  workout?: { sessionId: string; index: number };
}

export interface SessionChange {
  session: Session;
  /** « Squat : 4 × 8 · 70 kg → 3 × 8 · 62,5 kg » */
  lines: string[];
}

export type DurableChange =
  | { kind: "template"; templateId: string; name: string; items: PlanItem[]; lines: string[] }
  | { kind: "templates"; title: string; templates: { id: string; items: PlanItem[] }[]; lines: string[] }
  | { kind: "newTemplate"; name: string; items: PlanItem[]; lines: string[] }
  | { kind: "program"; from: Weekday; to: Weekday }
  | { kind: "readyProgram"; id: string; name: string };

export interface ActionPlan {
  /** Séances modifiées, à appliquer tout de suite (annulables). */
  changes: SessionChange[];
  /** Changements durables : ils demandent un accord. */
  durable: DurableChange[];
  memories: string[];
  /** Exercices créés à la demande : ajoutés à la bibliothèque. */
  exercises: Exercise[];
  /** Réglages changés, avec leur libellé : « Ton : posé ». */
  settings: SettingsPatch;
  settingLines: string[];
  /** Parcours à lancer (un seul) : il parle à la place du texte de l'IA. */
  intent: CoachIntent | null;
  /** Séance en cours : nouvel état, passage à l'exercice suivant, repos réglé (en secondes, par exercice). */
  workout: { session: Session | null; lines: string[]; skip: boolean; rest: { exerciseId: string; seconds: number } | null };
  /** Ce qui a été refusé, en clair. */
  rejected: string[];
}

const inRange = (v: unknown, min: number, max: number): v is number => typeof v === "number" && Number.isFinite(v) && v >= min && v <= max;

/** Vérifie les bornes d'une dose et renvoie ce qui change ; une chaîne décrit le refus. */
function doseOf(a: Dose): Dose | string {
  const out: Dose = {};
  if (a.sets != null) {
    if (!inRange(a.sets, 1, 10)) return "entre 1 et 10 séries";
    out.sets = Math.round(a.sets);
  }
  if (a.reps != null) {
    if (!inRange(a.reps, 1, 50)) return "entre 1 et 50 répétitions";
    out.reps = Math.round(a.reps);
  }
  if (a.weightKg != null) {
    if (!inRange(a.weightKg, 0, 400)) return "une charge entre 0 et 400 kg";
    out.weightKg = Math.round(a.weightKg * 2) / 2;
  }
  if (a.seconds != null) {
    if (!inRange(a.seconds, 5, 600)) return "entre 5 et 600 secondes";
    out.seconds = Math.round(a.seconds);
  }
  if (a.minutes != null) {
    if (!inRange(a.minutes, 1, 180)) return "entre 1 et 180 minutes";
    out.minutes = Math.round(a.minutes);
  }
  return out;
}

/** Ne garde que les réglages qui ont un sens pour ce type d'exercice. */
function fit(e: Exercise, d: Dose): Dose {
  if (e.kind === "cardio") return d.minutes != null ? { minutes: d.minutes } : {};
  if (e.kind === "temps") return { ...(d.sets != null && { sets: d.sets }), ...(d.seconds != null && { seconds: d.seconds }) };
  return { ...(d.sets != null && { sets: d.sets }), ...(d.reps != null && { reps: d.reps }), ...(d.weightKg != null && { weightKg: d.weightKg }) };
}

/** Séance allégée : une série de moins quand il y en a plus de trois, sinon 10 % de charge en moins ; cardio raccourci. */
export function lighten(items: PlanItem[], library: Exercise[]): PlanItem[] {
  return items.map((it) => {
    const e = exerciseOf(it.exerciseId, library);
    if (e.kind === "cardio") return { ...it, minutes: Math.max(5, Math.round(((it.minutes ?? 15) * 0.8) / 5) * 5) };
    const sets = it.sets ?? 3;
    if (sets > 3 || e.kind === "temps") return { ...it, sets: Math.max(2, sets - 1) };
    return it.weightKg ? { ...it, weightKg: roundLoad(it.weightKg * 0.9) } : { ...it, sets: Math.max(2, sets - 1) };
  });
}

interface Work {
  session: Session;
  plan: SessionPlan;
  items: PlanItem[];
  lines: string[];
  date?: IsoDate;
  time?: HourMinute;
}

/** Un contenu ne se change que sur une séance pas encore jouée. */
const editable = (s: Session) => !s.log && ["prevue", "confirmee", "en_cours"].includes(s.status);

/**
 * Valide les actions et prépare leur effet, sans rien écrire.
 * `planFor` donne le contenu actuel d'une séance (séance type et charges proposées comprises).
 */
export function planActions(actions: CoachAction[], st: ActionState, planFor: (s: Session) => SessionPlan | null): ActionPlan {
  const out: ActionPlan = { changes: [], durable: [], memories: [], exercises: [], settings: {}, settingLines: [], intent: null, workout: { session: null, lines: [], skip: false, rest: null }, rejected: [] };
  const today = st.now.slice(0, 10);
  // Niveau du compte : un exercice ajouté ou mis à la place d'un autre part d'une charge qui lui ressemble.
  const factor = loadFactor(st.templates, st.exercises);
  // Les exercices créés dans le même message sont utilisables tout de suite, sous l'identifiant donné par l'IA.
  const alias = new Map<string, string>();
  let library = st.exercises;
  st = { ...st, exercises: library };
  const real = <T,>(id: T): T | string => (typeof id === "string" ? (alias.get(id) ?? id) : id);
  const name = (id: string) => exerciseOf(id, library).name;
  const known = (id: unknown): id is string => typeof id === "string" && library.some((e) => e.id === id);
  /** Liste d'exercices avec doses → contenu de séance ; une chaîne décrit le refus. */
  const build = (raw: unknown): PlanItem[] | string => {
    if (!Array.isArray(raw) || !raw.length) return "Il me faut au moins un exercice.";
    if (raw.length > MAX_ITEMS) return `Pas plus de ${MAX_ITEMS} exercices dans une séance.`;
    const items: PlanItem[] = [];
    for (const r of raw as ({ exercise?: unknown } & Dose)[]) {
      const id = real(r?.exercise);
      if (!known(id)) return "Je ne connais pas un des exercices. Demande-moi de le créer d'abord.";
      if (items.some((i) => i.exerciseId === id)) continue;
      const d = doseOf(r);
      if (typeof d === "string") return `Hors limites : il faut ${d}.`;
      const e = exerciseOf(id, library);
      items.push({ ...startItem(e, factor), ...fit(e, d) });
    }
    return items;
  };
  const listOf = (items: PlanItem[]) => items.map((i) => `${name(i.exerciseId)} : ${dose(i, exerciseOf(i.exerciseId, library))}`);
  // Contenu de travail par séance : plusieurs actions sur la même séance s'enchaînent.
  const work = new Map<string, Work>();

  const sessionOf = (ref: unknown): Session | string => {
    const upcoming = st.sessions.filter((s) => s.date >= today && s.status !== "reportee");
    const s = upcoming.find((x) => x.id === ref) ?? upcoming.find((x) => x.date === ref);
    if (!s) return "Je ne trouve pas cette séance dans tes séances à venir.";
    if (!editable(s)) return `La séance du ${formatDate(s.date)} est déjà jouée ou close : je n'y touche pas.`;
    return s;
  };
  const open = (ref: unknown) => {
    const s = sessionOf(ref);
    if (typeof s === "string") return s;
    const had = work.get(s.id);
    if (had) return had;
    const plan = planFor(s) ?? { name: "Séance libre", items: [] };
    const w: Work = { session: s, plan, items: plan.items.map((i) => ({ ...i })), lines: [] };
    work.set(s.id, w);
    return w;
  };

  /** Actions sur la séance en cours : le contenu et la saisie changent ensemble. */
  const inWorkout = (a: CoachAction) => {
    const live = st.workout && (out.workout.session ?? st.sessions.find((x) => x.id === st.workout!.sessionId));
    if (!live?.plan || !live.log || live.status !== "en_cours") return void out.rejected.push("Ça se règle pendant une séance. Lance-la d'abord.");
    const ref = "exercise" in a ? a.exercise : undefined;
    const i = ref ? live.plan.items.findIndex((x) => x.exerciseId === ref) : st.workout!.index;
    const it = live.plan.items[i];
    if (!it) return void out.rejected.push("Cet exercice n'est pas dans ta séance.");
    const e = exerciseOf(it.exerciseId, library);
    const before = dose(it, e);
    const done = (next: Session | null, refusal: string, line?: (n: Session) => string) => {
      if (!next) return void out.rejected.push(refusal);
      out.workout.session = next;
      const n = next.plan!.items[i]!;
      const text = line ? line(next) : `${e.name} : ${before} → ${dose(n, exerciseOf(n.exerciseId, library))}`;
      if (!line && before === dose(n, e)) return;
      out.workout.lines.push(text);
    };
    switch (a.type) {
      case "w_set": {
        const d = doseOf(a);
        if (typeof d === "string") return void out.rejected.push(`Hors limites : il faut ${d}.`);
        const { sets: _sets, ...patch } = fit(e, d);
        return done(setRemaining(live, i, patch), "");
      }
      case "w_add_set":
        return done(addSet(live, i, library), `${e.name} : pas de série en plus ici.`);
      case "w_remove_set":
        return done(removeSet(live, i), `${e.name} : il ne reste pas de série à retirer.`);
      case "w_swap": {
        if (!known(a.with)) return void out.rejected.push("Je ne connais pas l'exercice de remplacement.");
        const to = exerciseOf(a.with, library);
        return done(swapInWorkout(live, i, to.id, library, factor), `${e.name} est déjà commencé, ou ${to.name} est déjà dans la séance.`, (n) => `${e.name} → ${to.name}, ${dose(n.plan!.items[i]!, to)}`);
      }
      case "w_note": {
        const text = typeof a.text === "string" ? a.text.trim() : "";
        if (!text) return;
        return done(setNote(live, i, text), "", () => `Note sur ${e.name} : ${text.slice(0, 140)}`);
      }
      case "w_skip":
        out.workout.skip = true;
        return;
      case "w_rest":
        if (!inRange(a.seconds, 15, 600)) return void out.rejected.push("Un repos dure entre 15 secondes et 10 minutes.");
        out.workout.rest = { exerciseId: it.exerciseId, seconds: Math.round(a.seconds / 15) * 15 };
        return;
      default:
        return;
    }
  };

  for (const raw of actions) {
    // Un exercice créé dans ce message se désigne par l'identifiant provisoire donné par l'IA.
    const a = { ...raw, ...("exercise" in raw ? { exercise: real(raw.exercise) } : {}), ...("with" in raw ? { with: real(raw.with) } : {}) } as CoachAction;
    if (a.type.startsWith("w_")) {
      inWorkout(a);
      continue;
    }
    switch (a.type) {
      case "intent": {
        if (!(COACH_INTENTS as readonly string[]).includes(a.name)) out.rejected.push("Ça, je ne peux pas le lancer d'ici. Passe par les boutons.");
        else out.intent ??= a.name as CoachIntent;
        break;
      }
      case "use_program": {
        const ready = st.programs?.find((x) => x.id === a.program);
        if (!ready) out.rejected.push("Je ne connais pas ce programme. Regarde dans Séances, Séances types, Programmes prêts.");
        else if (!out.durable.some((d) => d.kind === "readyProgram")) out.durable.push({ kind: "readyProgram", id: ready.id, name: ready.name });
        break;
      }
      case "set_setting": {
        const def = SETTING[a.key];
        const v = a.value;
        if (a.key === "weeklyGoal" || a.key === "goal") out.rejected.push("Ton objectif hebdomadaire se signe : Paramètres, Profil.");
        else if (!def) out.rejected.push("Ce réglage ne se change pas d'ici.");
        else if (def.values) {
          if (typeof v !== "string" || !def.values[v]) out.rejected.push(`${def.label} : je ne connais pas ce choix.`);
          else {
            (out.settings as Record<string, unknown>)[a.key] = v;
            out.settingLines.push(`${def.label} : ${def.values[v]}`);
          }
        } else if (a.key === "durationMin") {
          if (!inRange(v, 30, 180)) out.rejected.push("Une séance dure entre 30 minutes et 3 heures.");
          else {
            out.settings.durationMin = Math.round(v / 15) * 15;
            out.settingLines.push(`${def.label} : ${out.settings.durationMin} min`);
          }
        } else if (typeof v !== "string" || !/^([01]\d|2[0-3]):[0-5]\d$/.test(v)) out.rejected.push(`${def.label} : il me faut une heure, comme 22:00.`);
        else {
          (out.settings as Record<string, unknown>)[a.key] = v;
          out.settingLines.push(`${def.label} : ${formatTime(v)}`);
        }
        break;
      }
      case "create_exercise": {
        const label = typeof a.name === "string" ? a.name.trim().replace(/\s+/g, " ").slice(0, 40) : "";
        const same = library.find((e) => e.name.toLowerCase() === label.toLowerCase());
        if (label.length < 2) out.rejected.push("Il me faut le nom de l'exercice.");
        else if (same) alias.set(a.id, same.id);
        else if (!(MUSCLES as string[]).includes(a.muscle) || !(EQUIPMENTS as string[]).includes(a.equipment)) out.rejected.push(`${label} : il me faut son muscle principal et son matériel.`);
        else if (out.exercises.length >= 5) out.rejected.push("Pas plus de cinq exercices créés d'un coup.");
        else {
          const id = `x-${label.toLowerCase().normalize("NFD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")}-${library.length}`;
          const e: Exercise = { id, name: label, muscle: a.muscle as Exercise["muscle"], secondary: [], equipment: a.equipment as Exercise["equipment"], kind: a.equipment === "Cardio" ? "cardio" : "force", level: 1, tip: "", own: true };
          out.exercises.push(e);
          library = [...library, e];
          if (typeof a.id === "string") alias.set(a.id, id);
        }
        break;
      }
      case "calibrate": {
        const e = known(a.exercise) ? exerciseOf(a.exercise, library) : null;
        const next = e && inRange(a.weightKg, 1, 400) ? calibrateTemplates(st.templates, library, e.id, a.weightKg) : null;
        if (!e) out.rejected.push("Je ne connais pas cet exercice.");
        else if (!inRange(a.weightKg, 1, 400)) out.rejected.push("Hors limites : il faut une charge entre 1 et 400 kg.");
        else if (!next) out.rejected.push(`Je n'ai pas de repère pour recaler à partir de ${e.name}. Donne-moi une charge sur un exercice de tes séances types.`);
        else {
          const lines: string[] = [];
          const changed: { id: string; items: PlanItem[] }[] = [];
          next.forEach((t, k) => {
            const before = st.templates[k]!;
            let touched = false;
            t.items.forEach((it, j) => {
              const old = before.items[j]!;
              if (it.weightKg === old.weightKg) return;
              touched = true;
              lines.push(`${name(it.exerciseId)} : ${kg(old.weightKg ?? 0)} → ${kg(it.weightKg ?? 0)}`);
            });
            if (touched) changed.push({ id: t.id, items: t.items });
          });
          if (!changed.length) out.rejected.push("Tes charges sont déjà calées sur ce repère.");
          else out.durable.push({ kind: "templates", title: `Recaler sur ${e.name} à ${kg(a.weightKg)}`, templates: changed, lines });
        }
        break;
      }
      case "create_template": {
        const label = typeof a.name === "string" ? a.name.trim().slice(0, 30) : "";
        const items = build(a.items);
        if (label.length < 2) out.rejected.push("Il me faut un nom pour cette séance type.");
        else if (typeof items === "string") out.rejected.push(items);
        else if (st.templates.length >= 12) out.rejected.push("Tu as déjà beaucoup de séances types. Supprime-en une d'abord.");
        else out.durable.push({ kind: "newTemplate", name: label, items, lines: listOf(items) });
        break;
      }
      case "build_session": {
        const items = build(a.items);
        const w = typeof items === "string" ? items : open(a.session);
        if (typeof w === "string") out.rejected.push(w);
        else {
          const label = typeof a.name === "string" && a.name.trim() ? a.name.trim().slice(0, 30) : w.plan.name;
          w.plan = { ...w.plan, templateId: undefined, name: label };
          w.items = items as PlanItem[];
          w.lines.push(`Nouveau contenu : ${label}`, ...listOf(w.items));
        }
        break;
      }
      case "remember": {
        const text = typeof a.text === "string" ? a.text.trim().slice(0, 140) : "";
        if (text) out.memories.push(text);
        break;
      }
      case "move_program_day": {
        if (!inRange(a.from, 0, 6) || !inRange(a.to, 0, 6) || a.from === a.to) out.rejected.push("Ce changement de jour n'est pas clair.");
        else if (!st.program.some((p) => p.weekday === a.from)) out.rejected.push("Ce jour n'est pas dans ton programme.");
        else if (st.program.some((p) => p.weekday === a.to)) out.rejected.push("Tu as déjà une séance ce jour-là dans ton programme.");
        else out.durable.push({ kind: "program", from: a.from, to: a.to });
        break;
      }
      case "update_template": {
        const t = st.templates.find((x) => x.id === a.template);
        const d = doseOf(a);
        if (!t) out.rejected.push("Je ne trouve pas cette séance type.");
        else if (typeof d === "string") out.rejected.push(`Hors limites : il faut ${d}.`);
        else {
          const prev = out.durable.find((x) => x.kind === "template" && x.templateId === t.id) as Extract<DurableChange, { kind: "template" }> | undefined;
          const items = prev?.items ?? t.items;
          const k = items.findIndex((i) => i.exerciseId === a.exercise);
          if (k < 0) {
            out.rejected.push(`${known(a.exercise) ? name(a.exercise) : "Cet exercice"} n'est pas dans ${t.name}.`);
            break;
          }
          const e = exerciseOf(items[k]!.exerciseId, library);
          const next = { ...items[k]!, ...fit(e, d) };
          const line = `${e.name} : ${dose(items[k]!, e)} → ${dose(next, e)}`;
          const changed = items.map((i, j) => (j === k ? next : i));
          if (prev) {
            prev.items = changed;
            prev.lines.push(line);
          } else out.durable.push({ kind: "template", templateId: t.id, name: t.name, items: changed, lines: [line] });
        }
        break;
      }
      case "move_session": {
        const s = sessionOf(a.session);
        const time = a.time ?? (typeof s === "string" ? "19:30" : s.time);
        if (typeof s === "string") out.rejected.push(s);
        else if (!/^\d{4}-\d{2}-\d{2}$/.test(a.date ?? "") || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time) || Number.isNaN(Date.parse(a.date))) out.rejected.push("Cette date ou cette heure n'est pas claire.");
        else if (s.status !== "prevue" || minutesBetween(st.now, instant(s.date, s.time)) <= 1440)
          // À moins de 24 h, déplacer est un report : il se donne avec sa raison, et il compte.
          out.rejected.push("À moins de 24 h de la séance, c'est un report. Passe par « Je reporte » : je veux la raison.");
        else if (minutesBetween(st.now, instant(a.date, time)) <= 0) out.rejected.push("Je ne déplace pas une séance dans le passé.");
        else if (minutesBetween(st.now, instant(a.date, time)) > 60 * 24 * 28) out.rejected.push("Pas plus de quatre semaines à l'avance.");
        else if (st.sessions.some((x) => x.id !== s.id && x.date === a.date && x.status !== "reportee")) out.rejected.push("Tu as déjà une séance ce jour-là.");
        else {
          const w = open(s.id);
          if (typeof w === "string") out.rejected.push(w);
          else {
            w.date = a.date;
            w.time = time;
            w.lines.push(`${formatDate(s.date)}, ${formatTime(s.time)} → ${formatDate(a.date)}, ${formatTime(time)}`);
          }
        }
        break;
      }
      default: {
        const c = a as Extract<CoachAction, { type: "set_item" | "add_exercise" | "remove_exercise" | "swap_exercise" | "use_template" | "lighten" }>;
        const w = open(c.session);
        if (typeof w === "string") {
          out.rejected.push(w);
          break;
        }
        if (c.type === "lighten") {
          if (!w.items.length) out.rejected.push("Cette séance n'a pas de contenu à alléger.");
          else {
            const next = lighten(w.items, library);
            next.forEach((it, k) => {
              const e = exerciseOf(it.exerciseId, library);
              const before = dose(w.items[k]!, e);
              if (before !== dose(it, e)) w.lines.push(`${e.name} : ${before} → ${dose(it, e)}`);
            });
            w.items = next;
          }
        } else if (c.type === "use_template") {
          const t = st.templates.find((x) => x.id === c.template);
          if (!t) out.rejected.push("Je ne trouve pas cette séance type.");
          else {
            w.lines.push(`${w.plan.name} → ${t.name}`);
            w.plan = { ...w.plan, templateId: t.id, name: t.name };
            w.items = t.items.map((i) => ({ ...i }));
          }
        } else if (!known(c.exercise)) out.rejected.push("Je ne connais pas cet exercice. Ajoute-le dans Séances, puis redemande.");
        else {
          const k = w.items.findIndex((i) => i.exerciseId === c.exercise);
          const e = exerciseOf(c.exercise, library);
          if (c.type === "add_exercise") {
            const d = doseOf(c as Dose);
            if (k >= 0) out.rejected.push(`${e.name} est déjà dans la séance.`);
            else if (w.items.length >= MAX_ITEMS) out.rejected.push(`Pas plus de ${MAX_ITEMS} exercices dans une séance.`);
            else if (typeof d === "string") out.rejected.push(`Hors limites : il faut ${d}.`);
            else {
              const it = { ...startItem(e, factor), ...fit(e, d) };
              w.items = [...w.items, it];
              w.lines.push(`Ajouté : ${e.name}, ${dose(it, e)}`);
            }
          } else if (k < 0) out.rejected.push(`${e.name} n'est pas dans cette séance.`);
          else if (c.type === "remove_exercise") {
            if (w.items.length <= 1) out.rejected.push("Je ne vide pas une séance. Pour ne pas y aller, il y a « Je n'irai pas ».");
            else {
              w.items = w.items.filter((_, j) => j !== k);
              w.lines.push(`Retiré : ${e.name}`);
            }
          } else if (c.type === "swap_exercise") {
            if (!known(c.with)) out.rejected.push("Je ne connais pas l'exercice de remplacement.");
            else if (w.items.some((i) => i.exerciseId === c.with)) out.rejected.push(`${name(c.with)} est déjà dans la séance.`);
            else {
              const n = exerciseOf(c.with, library);
              // Même type d'exercice : on garde séries et répétitions, la charge repart du réglage par défaut.
              const it = n.kind === e.kind && n.kind === "force" ? { ...startItem(n, factor), sets: w.items[k]!.sets, reps: w.items[k]!.reps } : startItem(n, factor);
              w.items = w.items.map((i, j) => (j === k ? it : i));
              w.lines.push(`${e.name} → ${n.name}, ${dose(it, n)}`);
            }
          } else {
            const d = doseOf(c as Dose);
            if (typeof d === "string") out.rejected.push(`Hors limites : il faut ${d}.`);
            else {
              const next = { ...w.items[k]!, ...fit(e, d) };
              const before = dose(w.items[k]!, e);
              if (before !== dose(next, e)) w.lines.push(`${e.name} : ${before} → ${dose(next, e)}`);
              w.items = w.items.map((i, j) => (j === k ? next : i));
            }
          }
        }
      }
    }
  }

  for (const w of work.values()) {
    if (!w.lines.length) continue;
    const contentChanged = w.lines.length > (w.date ? 1 : 0);
    const session: Session = {
      ...w.session,
      ...(w.date ? { date: w.date, time: w.time!, moved: true } : {}),
      ...(contentChanged ? { templateId: w.plan.templateId ?? w.session.templateId, plan: { ...w.plan, items: w.items, accepted: true, source: "coach+" as const } } : {}),
    };
    out.changes.push({ session, lines: w.lines });
  }
  return out;
}
