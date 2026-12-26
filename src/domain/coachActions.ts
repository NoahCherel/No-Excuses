import { stepKey, dose, EQUIPMENTS, estimatedDuration, exerciseOf, initialLog, kg, loadText, MAX_LOAD, MUSCLES } from "./content";
import { dateFor, weekdayNamed } from "./coachCalendar";
import { daysBetween, instant, minutesBetween, timeToMinutes } from "./dates";
import { capitalize, DAY_LONG, formatDate, formatDuration, formatTime, plural } from "./format";
import { redose, setsText } from "./goals";
import { calibrateTemplates, easierLoad, loadFactor, startItem } from "./progression";
import { addExerciseInWorkout, addSet, removeExerciseInWorkout, removeSet, setNote, setOne, setRemaining, setName, swapInWorkout, toggleSuperset, toggleWarmup, workingIndex } from "./workout";
import { isLocked } from "./transitions";
import { doneDays } from "./today";
import type { Body, CoachLink, CoachScreen, Demand, ExcuseReason, Exercise, Feel, Frequency, HourMinute, Instant, IsoDate, NotificationSettings, PausePeriod, Personality, PlanItem, ProgramDay, ReminderKey, Session, SessionPlan, SetLog, Template, Tone, Weekday } from "./types";

/**
 * Ce que le coach a le droit de changer, et dans quelles limites.
 * L'IA propose des actions ; rien n'est appliqué sans passer par cette validation.
 * Les statuts de séance (j'y vais, report, abandon, terminée…) ne se changent pas ici : l'action « intent »
 * lance le même parcours que les boutons, avec ses règles (raison d'un report, confrontation, séries).
 */

type Dose = { sets?: number; reps?: number; weightKg?: number; seconds?: number; minutes?: number };
/** Ce qui a été fait sur un exercice : une dose répétée (`sets`), ou les séries une à une (`done`). */
type Said = Dose & { done?: Dose[] };

export type CoachAction =
  | ({ type: "set_item"; session: string; exercise: string } & Dose)
  | ({ type: "add_exercise"; session: string; exercise: string } & Dose)
  | { type: "remove_exercise"; session: string; exercise: string }
  | { type: "swap_exercise"; session: string; exercise: string; with: string }
  | { type: "use_template"; session: string; template: string }
  | { type: "lighten"; session: string }
  | { type: "superset"; session: string; exercise: string; with?: string }
  | { type: "reorder"; session: string; exercises: string[] }
  | { type: "rename_session"; session: string; name: string }
  | { type: "remind"; session: string; text?: string; eve?: boolean }
  | { type: "remove_session"; session: string }
  | { type: "rate_session"; session?: string; feel?: number; note?: string }
  | { type: "log_session"; session?: string; items: ({ exercise: string } & Said)[] }
  | { type: "add_done_session"; date: IsoDate; day?: string; time?: HourMinute; minutes?: number; name?: string; items?: ({ exercise: string } & Said)[] }
  | { type: "move_session"; session: string; date: IsoDate; day?: string; time?: HourMinute }
  | { type: "add_session"; date: IsoDate; day?: string; time: HourMinute; template?: string; name?: string; items?: ({ exercise: string } & Dose)[] }
  | ({ type: "update_template"; template: string; exercise: string; add?: boolean; remove?: boolean; with?: string } & Dose)
  | { type: "edit_template"; template: string; name?: string; items?: ({ exercise: string } & Dose)[] }
  | { type: "delete_template"; template: string }
  | { type: "assign_template"; weekday: Weekday; template: string }
  | { type: "move_program_day"; from: Weekday; to: Weekday }
  | { type: "set_program_time"; weekday?: Weekday; time: HourMinute }
  | { type: "set_program"; days: { weekday: Weekday | string; time?: HourMinute; template?: string }[] }
  | { type: "set_pause"; from: IsoDate; to: IsoDate; motive?: string }
  | { type: "set_goal"; perWeek: number }
  | { type: "set_reminder"; key: string; minutesBefore?: number; enabled?: boolean }
  | { type: "set_step"; exercise?: string; equipment?: string; step: number }
  | { type: "set_rest"; exercise: string; seconds: number }
  | { type: "open"; screen: string; exercise?: string; session?: string; template?: string; muscle?: string }
  | { type: "remember"; text: string }
  | { type: "forget_memory"; id: string }
  | { type: "intent"; name: string; reason?: string; date?: IsoDate; day?: string; time?: HourMinute; title?: string; items?: ({ exercise: string } & Dose)[] }
  | { type: "calibrate"; exercise: string; weightKg: number }
  | { type: "create_exercise"; id: string; name: string; muscle: string; equipment: string }
  | { type: "build_session"; session: string; name?: string; items: ({ exercise: string } & Dose)[] }
  | { type: "create_template"; id?: string; name: string; items: ({ exercise: string } & Dose)[]; weekdays?: Weekday[] }
  | { type: "set_setting"; key: string; value: string | number | boolean | number[] }
  | { type: "use_program"; program: string }
  // Pendant la séance : sans « exercise », l'action vise l'exercice en cours.
  | ({ type: "w_set"; exercise?: string } & Dose)
  | ({ type: "w_set_one"; exercise?: string; set: number } & Dose)
  | { type: "w_warmup"; exercise?: string; set?: number }
  | { type: "w_superset"; exercise?: string }
  | { type: "w_add_exercise"; exercise: string }
  | { type: "w_remove_exercise"; exercise?: string }
  | { type: "w_add_set"; exercise?: string }
  | { type: "w_remove_set"; exercise?: string }
  | { type: "w_swap"; exercise?: string; with: string }
  | { type: "w_note"; exercise?: string; text: string }
  | ({ type: "w_done"; exercise?: string } & Said)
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
  "superset",
  "reorder",
  "rename_session",
  "remind",
  "remove_session",
  "rate_session",
  "log_session",
  "add_done_session",
  "move_session",
  "add_session",
  "update_template",
  "edit_template",
  "delete_template",
  "assign_template",
  "move_program_day",
  "set_program_time",
  "set_program",
  "set_pause",
  "set_goal",
  "set_reminder",
  "set_step",
  "set_rest",
  "open",
  "remember",
  "forget_memory",
  "intent",
  "calibrate",
  "create_exercise",
  "build_session",
  "create_template",
  "set_setting",
  "use_program",
  "w_set",
  "w_set_one",
  "w_warmup",
  "w_superset",
  "w_add_exercise",
  "w_remove_exercise",
  "w_add_set",
  "w_remove_set",
  "w_swap",
  "w_note",
  "w_done",
  "w_skip",
  "w_rest",
];

/** Parcours que le coach peut lancer : les mêmes que les boutons et les réponses rapides. */
export const COACH_INTENTS = ["go", "report", "confirm_report", "nope", "arrive", "free", "done", "did", "missed", "status", "plan_today", "add", "plan", "pause", "resume", "undo", "accept", "refuse"] as const;
export type CoachIntent = (typeof COACH_INTENTS)[number];

/** Écrans que le coach peut ouvrir, avec le libellé du bouton quand il ne vise rien de précis. */
export const COACH_SCREENS: Record<CoachScreen, string> = {
  exercice: "Voir l'exercice en 3D",
  bibliotheque: "Ouvrir les exercices",
  seance: "Voir la séance",
  entrainement: "Ouvrir la séance en cours",
  recap: "Voir le récapitulatif",
  seances: "Ouvrir le planning",
  seance_type: "Voir la séance type",
  programme: "Régler mon programme",
  programmes_prets: "Voir les programmes prêts",
  historique: "Ouvrir l'historique",
  bilan: "Voir le bilan de la semaine",
  mesures: "Noter mes mesures",
  photos: "Ajouter une photo",
  objectif: "Signer mon objectif",
  relances: "Régler les relances",
  coach: "Régler le coach",
  memoire: "Voir ce que tu sais de moi",
  profil: "Ouvrir mon profil",
  pause: "Ouvrir le mode pause",
  confidentialite: "Mes données",
  compte: "Mon compte",
};

/** Raisons d'un report que le coach peut avoir déjà entendues : il ne les redemande pas. */
const REASONS: Record<string, ExcuseReason> = { fatigue: "Fatigue", temps: "Manque de temps", demain: "Report au lendemain" };

/** Réglages que le coach peut changer. L'objectif hebdomadaire n'y est pas : il se signe. */
export interface SettingsPatch {
  personality?: Personality;
  tone?: Tone;
  demand?: Demand;
  frequency?: Frequency;
  quietFrom?: HourMinute;
  quietTo?: HourMinute;
  durationMin?: number;
  gym?: string;
  sportGoal?: string;
  notifTone?: Tone | null;
  notifIntensity?: NotificationSettings["intensity"];
  sundayRecap?: boolean;
  mutedWeekdays?: Weekday[];
  firstName?: string;
  body?: Body;
  /** Toutes les relances, d'un coup. */
  notifications?: boolean;
  sessionRecap?: boolean;
  maxPerDay?: number;
  /** Relances déplacées, coupées ou rallumées. */
  reminders?: { key: ReminderKey; offsetMin?: number; enabled?: boolean }[];
  /** Pas de charge et repos, par exercice. */
  steps?: Record<string, number>;
  rests?: Record<string, number>;
}

const SETTING: Record<string, { label: string; values?: Record<string, string> }> = {
  personality: { label: "Personnalité", values: { lucide: "Le Lucide", sergent: "Le Sergent", mentor: "Le Mentor" } },
  tone: { label: "Ton", values: { pose: "posé", direct: "direct", sansfiltre: "sans filtre" } },
  demand: { label: "Exigence", values: { souple: "souple", normale: "normale", stricte: "stricte" } },
  frequency: { label: "Fréquence", values: { min: "minimale", normale: "normale", soutenue: "soutenue" } },
  notifTone: { label: "Ton des relances", values: { coach: "celui du coach", pose: "posé", direct: "direct", sansfiltre: "sans filtre" } },
  notifIntensity: { label: "Intensité des relances", values: { legere: "légère", normale: "normale", insistante: "insistante" } },
  quietFrom: { label: "Silence à partir de" },
  quietTo: { label: "Silence jusqu'à" },
  durationMin: { label: "Durée d'une séance" },
  gym: { label: "Salle" },
  sportGoal: { label: "Objectif sportif" },
  sundayRecap: { label: "Bilan du dimanche" },
  mutedWeekdays: { label: "Jours sans relance" },
  firstName: { label: "Prénom" },
  body: { label: "Démonstrations", values: { homme: "homme", femme: "femme" } },
  notifications: { label: "Relances" },
  sessionRecap: { label: "Demande de bilan" },
  maxPerDay: { label: "Relances par jour" },
};

const REMINDER: Record<ReminderKey, string> = {
  rappel: "Rappel",
  confirmation: "Demande de confirmation",
  relance: "Relance",
  insist: "Relance insistante",
  derniere: "Dernière chance",
  bilan: "Demande de bilan",
};

const FEEL = ["", "très dur", "dur", "correct", "facile", "très facile"];
/** Une pause plus longue se redemande ; elle se prévoit six mois à l'avance au plus. */
const MAX_PAUSE_DAYS = 60;
const MAX_MEMO = 80;

/** Garde ce qui ressemble à une action ; le reste est ignoré. Vingt actions au plus par message. */
export function parseActions(raw: unknown): CoachAction[] {
  if (!Array.isArray(raw)) return [];
  const intents = COACH_INTENTS as readonly unknown[];
  // Un parcours nommé sans son enveloppe ({"intent":"nope"}) se comprend quand même.
  const fixed = raw.map((a: unknown) => {
    const o = a && typeof a === "object" ? (a as Record<string, unknown>) : null;
    if (!o || TYPES.includes(o.type as string)) return a;
    const name = [o.type, o.intent, o.name].find((x) => intents.includes(x));
    return name ? { ...o, type: "intent", name } : a;
  });
  return fixed.filter((a): a is CoachAction => !!a && typeof a === "object" && TYPES.includes((a as { type?: string }).type ?? "")).slice(0, MAX_ACTIONS);
}

export interface ActionState {
  now: Instant;
  sessions: Session[];
  templates: Template[];
  program: ProgramDay[];
  exercises: Exercise[];
  /** Identifiants des observations en mémoire (pour forget_memory). */
  memoryIds?: string[];
  /** Programmes prêts à l'emploi que le coach peut proposer. */
  programs?: { id: string; name: string }[];
  /** Mode séance ouvert : la séance jouée et l'exercice à l'écran. */
  workout?: { sessionId: string; index: number };
  /** Jours déjà pris par le programme, dans les semaines pas encore créées. */
  busy?: IsoDate[];
  /** Objectif hebdomadaire en cours. */
  goal?: number;
  /** Séances que le coach vient d'ajouter et qui s'annulent encore : les déplacer n'est pas un report. */
  fresh?: string[];
  /** Plage silencieuse actuelle. */
  quiet?: { from: HourMinute; to: HourMinute };
  durationMin?: number;
  signupDate?: IsoDate;
}

export interface SessionChange {
  session: Session;
  /** « Squat : 4 × 8 · 70 kg → 3 × 8 · 62,5 kg » */
  lines: string[];
}

export type DurableChange =
  | { kind: "template"; templateId: string; name: string; newName?: string; items: PlanItem[]; lines: string[] }
  | { kind: "templates"; title: string; templates: { id: string; items: PlanItem[] }[]; lines: string[] }
  | { kind: "newTemplate"; aliasId?: string; name: string; items: PlanItem[]; weekdays?: Weekday[]; lines: string[] }
  | { kind: "assignTemplate"; weekday: Weekday; templateId: string; templateName: string }
  | { kind: "deleteTemplate"; templateId: string; name: string }
  | { kind: "program"; from: Weekday; to: Weekday }
  | { kind: "programTime"; weekday?: Weekday; time: HourMinute }
  | { kind: "readyProgram"; id: string; name: string }
  | { kind: "week"; days: { weekday: Weekday; time: HourMinute; templateId?: string; created?: number }[]; templates: { name: string; items: PlanItem[] }[]; lines: string[] }
  | { kind: "pause"; from: IsoDate; to: IsoDate; motive: PausePeriod["motive"] };

/** Séance faite hors planning, déclarée après coup. */
export interface DoneSession {
  date: IsoDate;
  time: HourMinute;
  minutes: number;
  plan?: SessionPlan;
  log?: SetLog[][];
  lines: string[];
}

export interface ActionPlan {
  /** Séances modifiées, à appliquer tout de suite (annulables). */
  changes: SessionChange[];
  /** Séances exceptionnelles ajoutées, à appliquer tout de suite (annulables). */
  addedSessions: SessionChange[];
  /** Changements durables : ils demandent un accord. */
  durable: DurableChange[];
  memories: string[];
  removedMemories: string[];
  /** Exercices créés à la demande : ajoutés à la bibliothèque. */
  exercises: Exercise[];
  /** Réglages changés, avec leur libellé : « Ton : posé ». */
  settings: SettingsPatch;
  settingLines: string[];
  /** Séances en plus retirées, séances faites hors planning ajoutées : tout de suite, annulables. */
  removedSessions: Session[];
  doneSessions: DoneSession[];
  /** Écrans à ouvrir d'un toucher, sous la réponse. */
  links: CoachLink[];
  /** Parcours à lancer (un seul) : il parle à la place du texte de l'IA. */
  intent: CoachIntent | null;
  /** Ce qu'il a déjà dit d'un report : sa raison, et le jour voulu. */
  report: { reason?: ExcuseReason; date?: IsoDate; time?: HourMinute };
  /** Contenu d'une séance libre lancée tout de suite (intent « free »). */
  free: SessionPlan | null;
  /** Séance en cours : nouvel état, passage à l'exercice suivant, repos réglé (en secondes, par exercice). */
  workout: { session: Session | null; lines: string[]; skip: boolean; rest: { exerciseId: string; seconds: number } | null; /** Cocher la série en cours, comme avec le bouton. */ check: boolean };
  /** Ce qui a été refusé, en clair. */
  rejected: string[];
}

const inRange = (v: unknown, min: number, max: number): v is number => typeof v === "number" && Number.isFinite(v) && v >= min && v <= max;

const validIsoDate = (d: unknown): d is IsoDate => {
  if (typeof d !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(d)) return false;
  const dt = new Date(`${d}T12:00:00Z`);
  return !Number.isNaN(dt.getTime()) && dt.toISOString().slice(0, 10) === d;
};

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
    if (!inRange(a.weightKg, 0, MAX_LOAD)) return `une charge entre 0 et ${MAX_LOAD} kg`;
    out.weightKg = Math.round(a.weightKg * 4) / 4;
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

/** Les séries dites après coup ou pendant la séance, toutes faites ; une chaîne décrit le refus. */
function setsSaid(e: Exercise, a: Said, planned?: PlanItem): SetLog[] | string {
  const rows: Dose[] = Array.isArray(a.done) && a.done.length ? a.done : Array.from({ length: e.kind === "cardio" ? 1 : inRange(a.sets, 1, 10) ? Math.round(a.sets) : (planned?.sets ?? 1) }, () => a);
  if (rows.length > 10) return "10 séries au plus";
  const out: SetLog[] = [];
  for (const r of rows) {
    const d = doseOf({ ...r, sets: undefined });
    if (typeof d === "string") return d;
    const last = out.at(-1);
    if (e.kind === "cardio") out.push({ minutes: d.minutes ?? planned?.minutes ?? 15, done: true });
    else if (e.kind === "temps") out.push({ seconds: d.seconds ?? last?.seconds ?? planned?.seconds ?? 45, done: true });
    else out.push({ reps: d.reps ?? last?.reps ?? planned?.reps ?? 10, weightKg: d.weightKg ?? last?.weightKg ?? planned?.weightKg ?? 0, done: true });
  }
  return out;
}

/**
 * Séance allégée : une série de moins quand il y en a plus de trois, sinon 10 % de charge en moins ; cardio raccourci.
 * Une charge qui devait monter ce jour-là reste à la dernière tenue.
 */
export function lighten(items: PlanItem[], library: Exercise[]): PlanItem[] {
  return items.map((x) => {
    const { goal, why: _w, previousWeightKg: before, ...it } = x;
    if (goal?.kind === "charge" && before != null) it.weightKg = before;
    const e = exerciseOf(it.exerciseId, library);
    if (e.kind === "cardio") return { ...it, minutes: Math.max(5, Math.round(((it.minutes ?? 15) * 0.8) / 5) * 5) };
    const sets = it.sets ?? 3;
    if (sets > 3 || e.kind === "temps") return { ...it, sets: Math.max(2, sets - 1) };
    return it.weightKg ? { ...it, weightKg: easierLoad(e, it.weightKg, 10) } : { ...it, sets: Math.max(2, sets - 1) };
  });
}

interface Work {
  session: Session;
  plan: SessionPlan;
  items: PlanItem[];
  lines: string[];
  date?: IsoDate;
  time?: HourMinute;
  /** Pense-bête : vide, il s'efface. */
  memo?: string;
  eve?: boolean;
}

/** « 10h », « 9:05 », « 18 h 30 » : l'heure au format de l'app ; le reste ne change pas et sera refusé. */
const timeOf = (t: unknown): unknown => {
  const m = typeof t === "string" ? /^\s*(\d{1,2})\s*(?:h|:)\s*(\d{2})?(?::\d{2})?\s*$/i.exec(t) : null;
  return m ? `${m[1]!.padStart(2, "0")}:${m[2] ?? "00"}` : t;
};

const validTime = (t: unknown): t is HourMinute => typeof t === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(t);

/** Ce qui change entre deux contenus : retirés, ajoutés, doses. */
function diffLines(before: PlanItem[], after: PlanItem[], library: Exercise[]): string[] {
  const of = (i: PlanItem) => exerciseOf(i.exerciseId, library);
  return [
    ...before.filter((b) => !after.some((i) => i.exerciseId === b.exerciseId)).map((b) => `Retiré : ${of(b).name}`),
    ...after.flatMap((i) => {
      const old = before.find((b) => b.exerciseId === i.exerciseId);
      if (!old) return [`Ajouté : ${of(i).name}, ${dose(i, of(i))}`];
      return dose(old, of(i)) === dose(i, of(i)) ? [] : [`${of(i).name} : ${dose(old, of(i))} → ${dose(i, of(i))}`];
    }),
  ];
}

/** Nouvel ordre : un superset ne survit que si son exercice est toujours suivi du même. */
const keepPairs = (before: PlanItem[], after: PlanItem[]): PlanItem[] =>
  after.map((it, k) => (it.superset && before[before.indexOf(it) + 1] !== after[k + 1] ? { ...it, superset: undefined } : it));

/** Un contenu ne se change que sur une séance pas encore jouée. */
const editable = (s: Session) => !s.log && ["prevue", "confirmee", "en_cours"].includes(s.status);

/**
 * Valide les actions et prépare leur effet, sans rien écrire.
 * `planFor` donne le contenu actuel d'une séance (séance type et charges proposées comprises).
 */
export function planActions(actions: CoachAction[], st: ActionState, planFor: (s: Session) => SessionPlan | null): ActionPlan {
  const out: ActionPlan = {
    changes: [],
    addedSessions: [],
    durable: [],
    memories: [],
    removedMemories: [],
    exercises: [],
    settings: {},
    settingLines: [],
    removedSessions: [],
    doneSessions: [],
    links: [],
    intent: null,
    report: {},
    free: null,
    workout: { session: null, lines: [], skip: false, rest: null, check: false },
    rejected: [],
  };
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
  // Séances commencées ou jouées : saisie dictée, ressenti.
  const played = new Map<string, SessionChange>();
  const taken = (date: IsoDate, exceptId?: string) => st.sessions.some((x) => x.id !== exceptId && x.date === date && x.status !== "reportee") || !!st.busy?.includes(date) || out.addedSessions.some((x) => x.session.date === date);
  /** La séance de ce jour part ailleurs dans le même message : « inverse mercredi et vendredi ». */
  const leaving = (date: IsoDate) =>
    st.sessions.filter((x) => x.date === date && x.status !== "reportee").every((x) => actions.some((m) => m.type === "move_session" && (m.session === x.id || m.session === x.date) && validIsoDate(m.date) && dateFor(m.date, m.day, today) !== date)) && !st.busy?.includes(date);
  /** Une séance commencée ou jouée (sans référence : la plus récente), tant qu'elle n'est pas verrouillée. */
  const playedOf = (ref: unknown, statuses: Session["status"][]): SessionChange | string => {
    const list = st.sessions.filter((x) => x.date <= today && statuses.includes(x.status)).sort((a, b) => (b.date + b.time).localeCompare(a.date + a.time));
    const s = ref == null || ref === "" ? list[0] : (list.find((x) => x.id === ref) ?? list.find((x) => x.date === ref));
    if (!s) return "Je ne trouve pas de séance commencée ou terminée à compléter.";
    if (s.status === "terminee" && isLocked(s, st.now, { durationMin: st.durationMin ?? 60 })) return `La séance du ${formatDate(s.date)} date de plus de 24 h : elle ne se modifie plus.`;
    const had = played.get(s.id) ?? { session: s, lines: [] };
    played.set(s.id, had);
    return had;
  };
  /** Exercices dits après coup → contenu et saisie ; une chaîne décrit le refus. */
  const saidItems = (raw: unknown, plan: SessionPlan, log: SetLog[][]): { items: PlanItem[]; log: SetLog[][]; lines: string[] } | string => {
    if (!Array.isArray(raw) || !raw.length) return "Il me faut au moins un exercice.";
    const items = plan.items.slice();
    const sets = log.map((l) => l.slice());
    const lines: string[] = [];
    for (const r of raw as ({ exercise?: unknown } & Said)[]) {
      const id = real(r?.exercise);
      if (!known(id)) return "Je ne connais pas un des exercices. Demande-moi de le créer d'abord.";
      const e = exerciseOf(id, library);
      const k = items.findIndex((i) => i.exerciseId === id);
      const done = setsSaid(e, r, items[k] ?? startItem(e, factor));
      if (typeof done === "string") return `Hors limites : il faut ${done}.`;
      if (k >= 0) sets[k] = [...sets[k]!.filter((q) => q.warmup && q.done), ...done];
      else if (items.length >= MAX_ITEMS) return `Pas plus de ${MAX_ITEMS} exercices dans une séance.`;
      else {
        items.push({ ...startItem(e, factor), ...(e.kind === "cardio" ? { minutes: done[0]!.minutes } : e.kind === "temps" ? { sets: done.length, seconds: done[0]!.seconds } : { sets: done.length, reps: done[0]!.reps, weightKg: done[0]!.weightKg }) });
        sets.push(done);
      }
      lines.push(`${e.name} : ${setsText(e, done)}`);
    }
    return { items, log: sets, lines };
  };
  /** Semaine complète demandée dans ce message : traitée à la fin, quand ses séances types sont connues. */
  const week = actions.find((a): a is Extract<CoachAction, { type: "set_program" }> => a.type === "set_program");
  const weekTemplates = new Map<Weekday, string>();
  const link = (l: CoachLink) => {
    if (out.links.length < 5 && !out.links.some((x) => x.screen === l.screen && x.target === l.target)) out.links.push(l);
  };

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
    if (a.type === "w_add_exercise") {
      if (!known(a.exercise)) return void out.rejected.push("Je ne connais pas cet exercice.");
      const to = exerciseOf(a.exercise, library);
      const next = addExerciseInWorkout(live, to.id, library, factor);
      if (!next) return void out.rejected.push(`${to.name} est déjà dans la séance, ou elle est complète.`);
      out.workout.session = next;
      const added = next.plan!.items.at(-1)!;
      out.workout.lines.push(`Ajouté : ${to.name}, ${dose(added, to)}`);
      return;
    }
    const ref = "exercise" in a ? a.exercise : undefined;
    const i = ref ? live.plan.items.findIndex((x) => x.exerciseId === ref) : st.workout!.index;
    const it = live.plan.items[i];
    if (!it) return void out.rejected.push("Cet exercice n'est pas dans ta séance.");
    const e = exerciseOf(it.exerciseId, library);
    const before = dose(it, e);
    const done = (next: Session | null, refusal: string, line?: (n: Session) => string) => {
      if (!next) return void out.rejected.push(refusal);
      out.workout.session = next;
      const n = next.plan!.items[i];
      const text = line ? line(next) : n ? `${e.name} : ${before} → ${dose(n, exerciseOf(n.exerciseId, library))}` : "";
      if (!line && n && before === dose(n, e)) return;
      if (text) out.workout.lines.push(text);
    };
    switch (a.type) {
      case "w_set": {
        const d = doseOf(a);
        if (typeof d === "string") return void out.rejected.push(`Hors limites : il faut ${d}.`);
        const { sets: _sets, ...patch } = fit(e, d);
        return done(setRemaining(live, i, patch), "");
      }
      case "w_set_one": {
        const d = doseOf(a);
        if (typeof d === "string") return void out.rejected.push(`Hors limites : il faut ${d}.`);
        const setIdx = inRange(a.set, 1, live.log[i]!.length) ? workingIndex(live.log[i]!, Math.round(a.set)) : -1;
        if (setIdx < 0) return void out.rejected.push(`Numéro de série invalide pour ${e.name}.`);
        const { sets: _sets, ...patch } = fit(e, d);
        if (!Object.keys(patch).length) return;
        return done(setOne(live, i, setIdx, patch), "", () => `${e.name} · ${setName(live.log![i]!, setIdx).toLowerCase()} modifiée`);
      }
      case "w_warmup": {
        const setIdx =
          a.set != null
            ? inRange(a.set, 1, live.log[i]!.length)
              ? workingIndex(live.log[i]!, Math.round(a.set))
              : -1
            : live.log[i]!.findIndex((q) => !q.done);
        if (setIdx < 0) return void out.rejected.push(`Numéro de série invalide pour ${e.name}.`);
        return done(toggleWarmup(live, i, setIdx, library), `${e.name} : échauffement réservé aux exercices de force.`, (n) =>
          `${e.name} · ${n.log![i]![setIdx]!.warmup ? `${setName(live.log![i]!, setIdx).toLowerCase()} en échauffement` : `${setName(n.log![i]!, setIdx).toLowerCase()} en série de travail`}`,
        );
      }
      case "w_superset":
        return done(toggleSuperset(live, i, library), `${e.name} ne peut pas être lié en superset ici.`, (n) =>
          n.plan!.items[i]!.superset ? `Superset activé : ${e.name} + ${name(n.plan!.items[i + 1]!.exerciseId)}` : `Superset retiré sur ${e.name}`,
        );
      case "w_remove_exercise":
        return done(removeExerciseInWorkout(live, i), `${e.name} est déjà commencé ou est le seul exercice.`, () => `Retiré : ${e.name}`);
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
      case "w_done": {
        // Sans valeurs : la série à l'écran, telle que prévue. Avec : ce qu'il vient de dire.
        const rows: Dose[] = Array.isArray(a.done) && a.done.length ? a.done : Array.from({ length: inRange(a.sets, 1, 10) ? Math.round(a.sets) : 1 }, () => a);
        const onScreen = i === st.workout!.index;
        let next: Session = live;
        const lines: string[] = [];
        // « 4 séries : 8, 8, 8, 7 » alors que la première est déjà cochée : c'est tout l'exercice, pas quatre séries de plus.
        const working = live.log[i]!.flatMap((q, k) => (q.warmup ? [] : [k]));
        const whole = Array.isArray(a.done) && a.done.length >= working.length && a.done.length > 1;
        for (const [n, r] of rows.entries()) {
          const d = doseOf({ ...r, sets: undefined });
          if (typeof d === "string") return void out.rejected.push(`Hors limites : il faut ${d}.`);
          let j = whole && n < working.length ? working[n]! : next.log![i]!.findIndex((q) => !q.done);
          if (j < 0) {
            // Une série de plus que prévu : elle s'ajoute.
            const more = addSet(next, i, library);
            if (!more) break;
            next = more;
            j = next.log![i]!.findIndex((q) => !q.done);
          }
          const { sets: _sets, ...patch } = fit(e, d);
          // La dernière se coche par l'écran : même repos, même enchaînement que le bouton.
          const byScreen = onScreen && n === rows.length - 1 && !next.log![i]![j]!.done;
          next = setOne(next, i, j, { ...patch, ...(byScreen ? {} : { done: true }) }) ?? next;
          if (byScreen) out.workout.check = true;
          lines.push(`${setName(next.log![i]!, j)} : ${setsText(e, [next.log![i]![j]!])}`);
        }
        if (!lines.length) return void out.rejected.push(`${e.name} : toutes les séries sont déjà faites.`);
        out.workout.session = next;
        out.workout.lines.push(...lines.map((l) => `${e.name} · ${l.charAt(0).toLowerCase()}${l.slice(1)}`));
        return;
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
    // Les jours se disent aussi en toutes lettres.
    if ("time" in a && a.time != null) a.time = timeOf(a.time) as HourMinute;
    if ("weekday" in a && a.weekday != null) a.weekday = weekdayNamed(a.weekday) ?? a.weekday;
    if (a.type === "move_program_day") Object.assign(a, { from: weekdayNamed(a.from) ?? a.from, to: weekdayNamed(a.to) ?? a.to });
    if (a.type.startsWith("w_")) {
      inWorkout(a);
      continue;
    }
    switch (a.type) {
      case "intent": {
        if (!(COACH_INTENTS as readonly string[]).includes(a.name)) out.rejected.push("Ça, je ne peux pas le lancer d'ici. Passe par les boutons.");
        else if (!out.intent) {
          out.intent = a.name as CoachIntent;
          if (a.name === "free" && a.items?.length) {
            const items = build(a.items);
            if (typeof items === "string") out.rejected.push(items);
            else out.free = { name: typeof a.title === "string" && a.title.trim() ? a.title.trim().slice(0, 30) : "Séance libre", items, accepted: true, source: "coach+" };
          }
          if (a.name === "report") {
            out.report = {
              ...(typeof a.reason === "string" && Object.hasOwn(REASONS, a.reason) ? { reason: REASONS[a.reason] } : {}),
              ...(validIsoDate(a.date) ? { date: dateFor(a.date, a.day, today) } : {}),
              ...(validTime(a.time) ? { time: a.time } : {}),
            };
          }
        }
        break;
      }
      // Traité après les autres : ses séances types peuvent être créées plus loin dans le message.
      case "set_program":
        break;
      case "set_pause": {
        const { from: wanted, to } = a;
        if (!validIsoDate(wanted) || !validIsoDate(to) || to < wanted || to < today) {
          out.rejected.push("Il me faut le premier et le dernier jour de la pause.");
          break;
        }
        const from = wanted < today ? today : wanted;
        if (daysBetween(from, to) >= MAX_PAUSE_DAYS) out.rejected.push(`Pas plus de ${MAX_PAUSE_DAYS} jours de pause d'un coup.`);
        else if (daysBetween(today, from) > 180) out.rejected.push("C'est trop loin : une pause se prévoit six mois à l'avance au plus.");
        else if (!out.durable.some((d) => d.kind === "pause")) out.durable.push({ kind: "pause", from, to, motive: typeof a.motive === "string" && /vacance|voyage|d[ée]placement|cong[ée]/i.test(a.motive) ? "Vacances" : "Autre" });
        break;
      }
      case "set_goal": {
        if (!inRange(a.perWeek, 1, 7)) out.rejected.push("Un objectif va de 1 à 7 séances par semaine.");
        else if (Math.round(a.perWeek) === st.goal) out.rejected.push(`Ton objectif est déjà de ${plural(st.goal, "séance", "séances")} par semaine.`);
        else link({ screen: "objectif", goal: Math.round(a.perWeek), label: `Signer ${plural(Math.round(a.perWeek), "séance", "séances")} par semaine` });
        break;
      }
      case "set_reminder": {
        const key = a.key as ReminderKey;
        const dur = st.durationMin ?? 60;
        if (!Object.hasOwn(REMINDER, key)) {
          out.rejected.push("Je ne connais pas cette relance.");
          break;
        }
        const min = key === "bilan" ? dur + 30 : -120;
        const max = key === "derniere" ? dur : Math.max(120, dur + 60);
        if (a.minutesBefore != null && !inRange(-a.minutesBefore, min, max)) {
          out.rejected.push(key === "bilan" ? `La demande de bilan part ${dur + 30} minutes après le début, au plus tôt.` : "Une relance part au plus tôt 2 h avant la séance.");
          break;
        }
        const offsetMin = a.minutesBefore != null ? -Math.round(a.minutesBefore) : undefined;
        const enabled = typeof a.enabled === "boolean" ? a.enabled : offsetMin !== undefined ? true : undefined;
        if (enabled === undefined) break;
        (out.settings.reminders ??= []).push({ key, enabled, ...(offsetMin !== undefined ? { offsetMin } : {}) });
        out.settingLines.push(`${REMINDER[key]} : ${!enabled ? "coupé" : offsetMin === undefined ? "activé" : offsetMin === 0 ? "à l'heure de la séance" : offsetMin < 0 ? `${formatDuration(-offsetMin)} avant` : `${formatDuration(offsetMin)} après le début`}`);
        break;
      }
      case "set_step": {
        const step = inRange(a.step, 0.5, 20) ? Math.round(a.step * 4) / 4 : 0;
        if (step && (EQUIPMENTS as string[]).includes(a.equipment ?? "")) {
          out.settings.steps = { ...out.settings.steps, [stepKey(a.equipment!)]: step };
          out.settingLines.push(`${a.equipment} : de ${kg(step)} en ${kg(step)}`);
        } else if (!known(a.exercise)) out.rejected.push("Je ne connais pas cet exercice.");
        else if (!step) out.rejected.push("Un pas de charge va de 0,5 à 20 kg.");
        else {
          out.settings.steps = { ...out.settings.steps, [a.exercise]: step };
          out.settingLines.push(`${name(a.exercise)} : de ${kg(step)} en ${kg(step)}`);
        }
        break;
      }
      case "set_rest": {
        if (!known(a.exercise)) out.rejected.push("Je ne connais pas cet exercice.");
        else if (!inRange(a.seconds, 15, 600)) out.rejected.push("Un repos dure entre 15 secondes et 10 minutes.");
        else {
          const sec = Math.round(a.seconds / 15) * 15;
          out.settings.rests = { ...out.settings.rests, [a.exercise]: sec };
          out.settingLines.push(`Repos, ${name(a.exercise)} : ${sec % 60 ? `${sec} s` : `${sec / 60} min`}`);
        }
        break;
      }
      case "open": {
        const screen = a.screen as CoachScreen;
        if (!Object.hasOwn(COACH_SCREENS, screen)) break;
        if (screen === "exercice") {
          if (known(a.exercise)) link({ screen, target: a.exercise, label: name(a.exercise) });
        } else if (screen === "seance_type") {
          const t = st.templates.find((x) => x.id === a.template);
          if (t) link({ screen, target: t.id, label: t.name });
        } else if (screen === "seance" || screen === "entrainement" || screen === "recap") {
          const s = st.sessions.find((x) => x.id === a.session) ?? st.sessions.find((x) => x.date === a.session && x.status !== "reportee");
          if (s && (screen !== "recap" || (s.status === "terminee" && s.log)) && (screen !== "entrainement" || s.status === "en_cours")) link({ screen, target: s.id, label: screen === "seance" ? `Séance du ${formatDate(s.date)}` : COACH_SCREENS[screen] });
        } else if (screen === "bibliotheque" && (MUSCLES as string[]).includes(a.muscle ?? "")) link({ screen, target: a.muscle, label: `Exercices : ${a.muscle!.toLowerCase()}` });
        else link({ screen, label: COACH_SCREENS[screen] });
        break;
      }
      case "remind": {
        const w = open(a.session);
        const text = typeof a.text === "string" ? a.text.trim().replace(/\s+/g, " ").replace(/[.!]+$/, "").slice(0, MAX_MEMO) : "";
        if (typeof w === "string") out.rejected.push(w);
        else if (text || (a.text !== undefined && w.session.memo)) {
          if (w.memo !== undefined) w.lines = w.lines.filter((l) => !l.startsWith("Pense-bête"));
          w.memo = text;
          w.lines.push(text ? `Pense-bête : ${text}` : "Pense-bête retiré");
        }
        if (typeof w !== "string" && typeof a.eve === "boolean" && a.eve !== !!(w.eve ?? w.session.eve)) {
          w.eve = a.eve;
          w.lines.push(a.eve ? "Rappel la veille, à 20 h" : "Plus de rappel la veille");
        }
        break;
      }
      case "remove_session": {
        const s = sessionOf(a.session);
        if (typeof s === "string") out.rejected.push(s);
        else if (!s.extra) out.rejected.push("Une séance du programme ne se retire pas : dis « Je n'irai pas », ou change ton programme.");
        else if (s.status === "en_cours") out.rejected.push("Cette séance est en cours. Termine-la.");
        else if (!out.removedSessions.includes(s)) out.removedSessions.push(s);
        break;
      }
      case "rate_session": {
        const p = playedOf(a.session, ["terminee"]);
        if (typeof p === "string") {
          out.rejected.push(p);
          break;
        }
        const note = typeof a.note === "string" ? a.note.trim().slice(0, 140) : "";
        if (inRange(a.feel, 1, 5)) {
          const feel = Math.round(a.feel) as Feel;
          p.session = { ...p.session, feel };
          p.lines.push(`Ressenti : ${FEEL[feel]}`);
        }
        if (note) {
          p.session = { ...p.session, note };
          p.lines.push(`Note : ${note}`);
        }
        break;
      }
      case "log_session": {
        const p = playedOf(a.session, ["en_cours", "a_valider", "terminee"]);
        if (typeof p === "string") {
          out.rejected.push(p);
          break;
        }
        const s = p.session;
        const plan = s.plan ?? planFor(s) ?? { name: "Séance libre", items: [] };
        const live = s.status === "en_cours";
        // Déjà finie, sans saisie : seul ce qu'il dit a été fait. En cours : le reste de la séance attend encore.
        const base = s.log && s.log.length === plan.items.length ? s.log : live ? initialLog(plan, library) : null;
        const said = saidItems(a.items, base ? plan : { ...plan, items: [] }, base ?? []);
        if (typeof said === "string") out.rejected.push(said);
        else {
          p.session = { ...s, plan: { ...plan, items: said.items, accepted: true }, log: said.log };
          p.lines.push(...said.lines);
        }
        break;
      }
      case "add_done_session": {
        const date = validIsoDate(a.date) ? dateFor(a.date, a.day, today, "passe") : null;
        const minutes = inRange(a.minutes, 5, 300) ? Math.round(a.minutes / 5) * 5 : (st.durationMin ?? 60);
        if (!date) {
          out.rejected.push("Il me faut le jour de cette séance.");
          break;
        }
        // « J'y étais hier soir » : la séance manquée se corrige, elle ne se double pas.
        if (date < today && st.sessions.some((x) => x.date === date && x.status === "manquee")) {
          out.intent ??= "did";
          break;
        }
        const time = validTime(a.time) ? a.time : date === today ? null : weekdayNamed(a.day) !== null && [5, 6].includes(weekdayNamed(a.day)!) ? "10:00" : "18:00";
        if (!time) out.rejected.push("À quelle heure, cette séance ?");
        else if (date > today || minutesBetween(instant(date, time), st.now) < minutes) out.rejected.push("Cette séance n'est pas encore finie. Dis-le-moi après.");
        else if (date === today ? taken(date) : !doneDays(st.sessions, today, st.signupDate).includes(date) || out.doneSessions.some((x) => x.date === date))
          out.rejected.push("Je n'ajoute une séance faite que sur un jour libre des sept derniers jours.");
        else {
          const label = typeof a.name === "string" && a.name.trim() ? a.name.trim().slice(0, 30) : "Séance libre";
          const said = a.items?.length ? saidItems(a.items, { name: label, items: [] }, []) : null;
          if (typeof said === "string") {
            out.rejected.push(said);
            break;
          }
          const lines = [`${capitalize(formatDate(date))}, ${formatTime(time)} · ${formatDuration(minutes)}`, ...(said?.lines ?? [])];
          out.doneSessions.push({ date, time, minutes, ...(said ? { plan: { name: label, items: said.items, accepted: true, source: "coach+" as const }, log: said.log } : {}), lines });
        }
        break;
      }
      case "use_program": {
        const ready = st.programs?.find((x) => x.id === a.program);
        if (!ready) out.rejected.push("Je ne connais pas ce programme. Regarde dans Séances, Séances types, Programmes prêts.");
        else if (!out.durable.some((d) => d.kind === "readyProgram")) out.durable.push({ kind: "readyProgram", id: ready.id, name: ready.name });
        break;
      }
      case "set_setting": {
        const def = typeof a.key === "string" && Object.hasOwn(SETTING, a.key) ? SETTING[a.key] : undefined;
        const v = a.key === "quietFrom" || a.key === "quietTo" ? timeOf(a.value) : a.value;
        if (a.key === "weeklyGoal" || a.key === "goal") {
          out.rejected.push("Ton objectif hebdomadaire se signe : c'est ta main, pas la mienne.");
          link({ screen: "profil", label: "Changer mon objectif" });
        }
        else if (!def) out.rejected.push("Ce réglage ne se change pas d'ici.");
        else if (a.key === "notifTone") {
          if (typeof v !== "string" || !def.values || !Object.hasOwn(def.values, v)) out.rejected.push(`${def.label} : je ne connais pas ce choix.`);
          else {
            out.settings.notifTone = v === "coach" ? null : (v as Tone);
            out.settingLines.push(`${def.label} : ${def.values[v]}`);
          }
        } else if (def.values) {
          if (typeof v !== "string" || !Object.hasOwn(def.values, v)) out.rejected.push(`${def.label} : je ne connais pas ce choix.`);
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
        } else if (a.key === "maxPerDay") {
          if (!inRange(v, 2, 8)) out.rejected.push("Entre 2 et 8 relances par jour.");
          else {
            out.settings.maxPerDay = Math.round(v);
            out.settingLines.push(`${def.label} : ${out.settings.maxPerDay} au plus`);
          }
        } else if (a.key === "gym" || a.key === "sportGoal" || a.key === "firstName") {
          const text = typeof v === "string" ? v.trim().slice(0, 50) : "";
          if (text.length < 2) out.rejected.push(`${def.label} : valeur trop courte.`);
          else {
            out.settings[a.key] = text;
            out.settingLines.push(`${def.label} : ${text}`);
          }
        } else if (a.key === "sundayRecap" || a.key === "sessionRecap" || a.key === "notifications") {
          const bool = typeof v === "boolean" ? v : v === "oui" || v === "true" ? true : v === "non" || v === "false" ? false : null;
          if (bool === null) out.rejected.push(`${def.label} : oui ou non.`);
          else {
            out.settings[a.key] = bool;
            out.settingLines.push(`${def.label} : ${a.key === "notifications" ? (bool ? "rallumées" : "coupées") : bool ? "activé" : "désactivé"}`);
          }
        } else if (a.key === "mutedWeekdays") {
          const arr: unknown[] | null = Array.isArray(v)
            ? v.map((x) => weekdayNamed(x) ?? x)
            : typeof v === "string"
              ? v.trim() === ""
                ? []
                : v
                    .split(",")
                    .map((x) => x.trim())
                    .filter(Boolean)
                    .map((x) => weekdayNamed(x) ?? Number.NaN)
              : null;
          if (!arr || arr.some((n) => !inRange(n, 0, 6))) out.rejected.push(`${def.label} : jours entre 0 (lundi) et 6 (dimanche).`);
          else {
            const uniq = [...new Set((arr as number[]).map((n) => Math.round(n) as Weekday))].sort((x, y) => x - y);
            out.settings.mutedWeekdays = uniq;
            out.settingLines.push(`${def.label} : ${uniq.length ? uniq.map((d) => DAY_LONG[d]).join(", ") : "aucun"}`);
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
        const next = e && inRange(a.weightKg, 1, MAX_LOAD) ? calibrateTemplates(st.templates, library, e.id, a.weightKg) : null;
        if (!e) out.rejected.push("Je ne connais pas cet exercice.");
        else if (!inRange(a.weightKg, 1, MAX_LOAD)) out.rejected.push("Hors limites : il faut une charge entre 1 et 400 kg.");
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
              lines.push(`${name(it.exerciseId)} : ${old.weightKg ? kg(old.weightKg) : loadText(exerciseOf(it.exerciseId, library), 0)} → ${loadText(exerciseOf(it.exerciseId, library), it.weightKg ?? 0)}`);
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
        const wantedDays = Array.isArray(a.weekdays)
          ? [...new Set((a.weekdays as unknown[]).map(weekdayNamed).filter((d): d is Weekday => d !== null))]
          : [];
        // Avec une semaine complète dans le même message, ses jours sont ceux du nouveau programme.
        const weekdays = week ? wantedDays : wantedDays.filter((d) => st.program.some((p) => p.weekday === d));
        if (label.length < 2) out.rejected.push("Il me faut un nom pour cette séance type.");
        else if (typeof items === "string") out.rejected.push(items);
        else if (st.templates.length >= 12) out.rejected.push("Tu as déjà beaucoup de séances types. Supprime-en une d'abord.");
        else {
          if (wantedDays.length > weekdays.length) out.rejected.push("Un ou plusieurs jours demandés ne sont pas dans ton programme.");
          out.durable.push({
            kind: "newTemplate",
            ...(typeof a.id === "string" && a.id.trim() ? { aliasId: a.id.trim() } : {}),
            name: label,
            items,
            ...(weekdays.length ? { weekdays } : {}),
            lines: listOf(items),
          });
        }
        break;
      }
      case "edit_template": {
        const t = st.templates.find((x) => x.id === a.template);
        if (!t) out.rejected.push("Je ne trouve pas cette séance type.");
        else {
          const prev = out.durable.find((x) => x.kind === "template" && x.templateId === t.id) as Extract<DurableChange, { kind: "template" }> | undefined;
          const newName = typeof a.name === "string" && a.name.trim().length >= 2 ? a.name.trim().slice(0, 30) : undefined;
          const items = a.items ? build(a.items) : (prev?.items ?? t.items);
          if (typeof items === "string") out.rejected.push(items);
          else {
            const nameLine = newName && newName !== t.name ? [`Nom : ${t.name} → ${newName}`] : [];
            // Une retouche montre ce qui bouge ; une refonte, tout le contenu.
            const kept = items.filter((i) => t.items.some((x) => x.exerciseId === i.exerciseId)).length;
            const content = a.items ? (kept * 2 >= items.length ? diffLines(t.items, items, library) : listOf(items)) : prev ? prev.lines : [];
            const lines = [...nameLine, ...content];
            if (!lines.length) break;
            if (prev) {
              prev.items = items;
              if (newName) prev.newName = newName;
              prev.lines = lines;
            } else out.durable.push({ kind: "template", templateId: t.id, name: t.name, ...(newName ? { newName } : {}), items, lines });
          }
        }
        break;
      }
      case "delete_template": {
        const t = st.templates.find((x) => x.id === a.template);
        const pendingDeletes = out.durable.filter((d) => d.kind === "deleteTemplate").length;
        if (!t) out.rejected.push("Je ne trouve pas cette séance type.");
        else if (out.durable.some((d) => d.kind === "deleteTemplate" && d.templateId === t.id)) break;
        else if (st.templates.length - pendingDeletes <= 1) out.rejected.push("Garde au moins une séance type.");
        else {
          out.durable.push({ kind: "deleteTemplate", templateId: t.id, name: t.name });
        }
        break;
      }
      case "assign_template": {
        if (week) {
          if (weekdayNamed(a.weekday) !== null && typeof a.template === "string") weekTemplates.set(weekdayNamed(a.weekday)!, a.template);
          break;
        }
        if (!inRange(a.weekday, 0, 6) || !st.program.some((p) => p.weekday === a.weekday)) {
          out.rejected.push("Ce jour n'est pas dans ton programme.");
          break;
        }
        const day = Math.round(a.weekday) as Weekday;
        // Fusionne dans la proposition de création si la séance type vient d'être créée dans le même message.
        const created = out.durable.find(
          (d): d is Extract<DurableChange, { kind: "newTemplate" }> =>
            d.kind === "newTemplate" && (d.aliasId === a.template || d.name.toLowerCase() === String(a.template ?? "").toLowerCase()),
        );
        if (created) {
          const list = created.weekdays ?? [];
          if (!list.includes(day)) created.weekdays = [...list, day];
          break;
        }
        const t = st.templates.find((x) => x.id === a.template);
        if (!t) out.rejected.push("Je ne trouve pas cette séance type.");
        else out.durable.push({ kind: "assignTemplate", weekday: day, templateId: t.id, templateName: t.name });
        break;
      }
      case "set_program_time": {
        if (typeof a.time !== "string" || !/^([01]\d|2[0-3]):[0-5]\d$/.test(a.time)) {
          out.rejected.push("Il me faut une heure valide, comme 18:30.");
          break;
        }
        if (a.weekday != null) {
          if (!inRange(a.weekday, 0, 6) || !st.program.some((p) => p.weekday === a.weekday)) {
            out.rejected.push("Ce jour n'est pas dans ton programme.");
            break;
          }
          out.durable.push({ kind: "programTime", weekday: Math.round(a.weekday) as Weekday, time: a.time });
        } else {
          if (!st.program.length) out.rejected.push("Ton programme est vide.");
          else out.durable.push({ kind: "programTime", time: a.time });
        }
        break;
      }
      case "add_session": {
        const time = a.time;
        if (!validIsoDate(a.date) || !validTime(time)) {
          out.rejected.push("Date ou heure invalide pour cette séance.");
          break;
        }
        a.date = dateFor(a.date, a.day, today);
        if (minutesBetween(st.now, instant(a.date, time)) <= 0) {
          out.rejected.push("Je n'ajoute pas une séance dans le passé.");
          break;
        }
        if (minutesBetween(st.now, instant(a.date, time)) > 60 * 24 * 28) {
          out.rejected.push("Pas plus de quatre semaines à l'avance.");
          break;
        }
        if (taken(a.date)) {
          out.rejected.push("Tu as déjà une séance prévue ce jour-là.");
          break;
        }
        let plan: SessionPlan | undefined;
        let templateId: string | undefined;
        let lines: string[] = [`${formatDate(a.date)}, ${formatTime(time)}`];
        if (a.items?.length) {
          const items = build(a.items);
          if (typeof items === "string") {
            out.rejected.push(items);
            break;
          }
          const label = typeof a.name === "string" && a.name.trim() ? a.name.trim().slice(0, 30) : "Séance libre";
          plan = { name: label, items, accepted: true, source: "coach+" };
          lines = [`${formatDate(a.date)}, ${formatTime(time)} · ${label} · environ ${estimatedDuration(items, library)}`, ...listOf(items)];
        } else if (a.template) {
          const created = out.durable.find(
            (d): d is Extract<DurableChange, { kind: "newTemplate" }> =>
              d.kind === "newTemplate" && (d.aliasId === a.template || d.name.toLowerCase() === String(a.template).toLowerCase()),
          );
          const t = st.templates.find((x) => x.id === a.template);
          if (!t && !created) {
            out.rejected.push("Je ne trouve pas cette séance type.");
            break;
          }
          const tplName = created ? created.name : t!.name;
          const tplItems = (created ? created.items : t!.items).map((i) => ({ ...i }));
          if (t) templateId = t.id;
          plan = { ...(t ? { templateId: t.id } : {}), name: tplName, items: tplItems, accepted: true, source: "coach+" };
          lines = [`${formatDate(a.date)}, ${formatTime(time)} · ${tplName} · environ ${estimatedDuration(tplItems, library)}`, ...listOf(tplItems)];
        }
        let seq = 1;
        while (
          st.sessions.some((x) => x.id === `e-${a.date}-${seq}`) ||
          out.addedSessions.some((x) => x.session.id === `e-${a.date}-${seq}`)
        ) {
          seq++;
        }
        const session: Session = {
          id: `e-${a.date}-${seq}`,
          date: a.date,
          time,
          status: "prevue",
          extra: true,
          ...(templateId ? { templateId } : {}),
          ...(plan ? { plan } : {}),
        };
        out.addedSessions.push({ session, lines });
        break;
      }
      case "forget_memory": {
        const id = typeof a.id === "string" ? a.id.trim() : "";
        if (!id || (st.memoryIds && !st.memoryIds.includes(id))) out.rejected.push("Je ne retrouve pas cette observation en mémoire.");
        else if (!out.removedMemories.includes(id)) out.removedMemories.push(id);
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
          w.lines.push(`Nouveau contenu : ${label}, environ ${estimatedDuration(w.items, library)}`, ...listOf(w.items));
        }
        break;
      }
      case "remember": {
        const text = typeof a.text === "string" ? a.text.trim().slice(0, 140) : "";
        if (text) out.memories.push(text);
        break;
      }
      case "move_program_day": {
        if (!inRange(a.from, 0, 6) || !inRange(a.to, 0, 6) || !Number.isInteger(a.from) || !Number.isInteger(a.to) || a.from === a.to) out.rejected.push("Ce changement de jour n'est pas clair.");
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
          if (k < 0 && !(a.add && known(a.exercise))) {
            out.rejected.push(`${known(a.exercise) ? name(a.exercise) : "Cet exercice"} n'est pas dans ${t.name}.`);
            break;
          }
          let changed: PlanItem[];
          let line: string;
          if (k < 0) {
            const e = exerciseOf(a.exercise, library);
            if (items.length >= MAX_ITEMS) {
              out.rejected.push(`Pas plus de ${MAX_ITEMS} exercices dans une séance.`);
              break;
            }
            const added = { ...startItem(e, factor), ...fit(e, d) };
            changed = [...items, added];
            line = `Ajouté : ${e.name}, ${dose(added, e)}`;
          } else {
            const e = exerciseOf(items[k]!.exerciseId, library);
            if (a.remove) {
              if (items.length === 1) {
                out.rejected.push(`${e.name} est le seul exercice de ${t.name}.`);
                break;
              }
              changed = keepPairs(items, items.filter((_, j) => j !== k));
              line = `Retiré : ${e.name}`;
            } else {
              if (a.with !== undefined && (!known(a.with) || items.some((i) => i.exerciseId === a.with))) {
                out.rejected.push(known(a.with) ? `${name(a.with)} est déjà dans ${t.name}.` : "Je ne connais pas l'exercice de remplacement.");
                break;
              }
              const n = a.with !== undefined ? exerciseOf(a.with, library) : e;
              const base = n === e ? items[k]! : n.kind === e.kind && n.kind === "force" ? { ...startItem(n, factor), sets: items[k]!.sets, reps: items[k]!.reps } : startItem(n, factor);
              const next = { ...base, ...fit(n, d) };
              changed = items.map((i, j) => (j === k ? next : i));
              line = n === e ? `${e.name} : ${dose(items[k]!, e)} → ${dose(next, e)}` : `${e.name} → ${n.name}, ${dose(next, n)}`;
            }
          }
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
        if (validIsoDate(a.date)) a.date = dateFor(a.date, a.day, today);
        if (typeof s === "string") out.rejected.push(s);
        else if (!validIsoDate(a.date) || !validTime(time)) out.rejected.push("Cette date ou cette heure n'est pas claire.");
        else if (!st.fresh?.includes(s.id) && (s.status !== "prevue" || minutesBetween(st.now, instant(s.date, s.time)) <= 1440)) {
          // À moins de 24 h, déplacer est un report : il se donne avec sa raison, et il compte.
          if (s.date === today) {
            out.intent ??= "report";
            out.report = { date: a.date, time, ...out.report };
          } else {
            out.rejected.push("À moins de 24 h de la séance, c'est un report : je veux la raison.");
            link({ screen: "seance", target: s.id, label: `Reporter la séance du ${formatDate(s.date)}` });
          }
        } else if (minutesBetween(st.now, instant(a.date, time)) <= 0) out.rejected.push("Je ne déplace pas une séance dans le passé.");
        else if (minutesBetween(st.now, instant(a.date, time)) > 60 * 24 * 28) out.rejected.push("Pas plus de quatre semaines à l'avance.");
        else if (taken(a.date, s.id) && !leaving(a.date)) out.rejected.push("Tu as déjà une séance ce jour-là.");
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
        const c = a as Extract<CoachAction, { type: "set_item" | "add_exercise" | "remove_exercise" | "swap_exercise" | "use_template" | "lighten" | "superset" | "reorder" | "rename_session" }>;
        const w = open(c.session);
        if (typeof w === "string") {
          out.rejected.push(w);
          break;
        }
        if (c.type === "rename_session") {
          const label = typeof c.name === "string" ? c.name.trim().slice(0, 30) : "";
          if (label.length < 2) out.rejected.push("Il me faut un nom pour cette séance.");
          else if (label !== w.plan.name) {
            w.lines.push(`Nom : ${w.plan.name} → ${label}`);
            w.plan = { ...w.plan, name: label };
          }
        } else if (c.type === "reorder") {
          const wanted = (Array.isArray(c.exercises) ? c.exercises : []).map(real);
          const first = wanted.flatMap((id) => w.items.filter((i) => i.exerciseId === id));
          if (!first.length) out.rejected.push("Je ne retrouve pas ces exercices dans la séance.");
          else {
            w.items = keepPairs(w.items, [...new Set([...first, ...w.items])]);
            w.lines.push(`Ordre : ${w.items.map((i) => name(i.exerciseId)).join(", ")}`);
          }
        } else if (c.type === "lighten") {
          if (!w.items.length) out.rejected.push("Cette séance n'a pas de contenu à alléger.");
          else {
            const next = lighten(w.items, library);
            next.forEach((it, k) => {
              const e = exerciseOf(it.exerciseId, library);
              const before = dose(w.items[k]!, e);
              if (before !== dose(it, e)) w.lines.push(`${e.name} : ${before} → ${dose(it, e)}`);
            });
            w.items = next;
            w.plan = { ...w.plan, light: true };
          }
        } else if (c.type === "use_template") {
          const created = out.durable.find(
            (d): d is Extract<DurableChange, { kind: "newTemplate" }> =>
              d.kind === "newTemplate" && (d.aliasId === c.template || d.name.toLowerCase() === String(c.template ?? "").toLowerCase()),
          );
          const t = st.templates.find((x) => x.id === c.template);
          if (!t && !created) out.rejected.push("Je ne trouve pas cette séance type.");
          else {
            const tplName = created ? created.name : t!.name;
            const tplItems = (created ? created.items : t!.items).map((i) => ({ ...i }));
            w.lines.push(`${w.plan.name} → ${tplName}`);
            w.plan = { ...w.plan, templateId: t?.id, name: tplName, light: undefined };
            w.items = tplItems;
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
          else if (c.type === "superset") {
            const pair = c.with ? w.items.find((i) => i.exerciseId === c.with) : w.items[k + 1];
            const other = pair && exerciseOf(pair.exerciseId, library);
            if (w.items[k]!.superset && (!c.with || pair === w.items[k + 1])) {
              w.items = w.items.map((i, j) => (j === k ? { ...i, superset: undefined } : i));
              w.lines.push(`Superset retiré : ${e.name}`);
            } else if (!pair || !other || pair === w.items[k] || e.kind === "cardio" || other.kind === "cardio") out.rejected.push(`${e.name} : il me faut un autre exercice de la séance pour un superset.`);
            else {
              const rest = w.items.filter((i) => i !== pair);
              const at = rest.indexOf(w.items[k]!);
              w.items = keepPairs(w.items, [...rest.slice(0, at + 1), pair, ...rest.slice(at + 1)]).map((i) => (i.exerciseId === e.id ? { ...i, superset: true } : i.exerciseId === pair.exerciseId ? { ...i, superset: undefined } : i));
              w.lines.push(`Superset : ${e.name} + ${other.name}`);
            }
          }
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
              const next = redose(w.items[k]!, fit(e, d));
              const before = dose(w.items[k]!, e);
              if (before !== dose(next, e)) w.lines.push(`${e.name} : ${before} → ${dose(next, e)}`);
              w.items = w.items.map((i, j) => (j === k ? next : i));
            }
          }
        }
      }
    }
  }

  if (week) planWeek(week);
  // Semaine refusée : les jours qu'elle aurait ouverts n'existent pas, une séance type ne s'y place pas.
  if (!out.durable.some((d) => d.kind === "week"))
    for (const d of out.durable)
      if (d.kind === "newTemplate" && d.weekdays) {
        const days = d.weekdays.filter((w) => st.program.some((p) => p.weekday === w));
        if (days.length) d.weekdays = days;
        else delete d.weekdays;
      }
  checkQuiet();

  for (const w of work.values()) {
    if (!w.lines.length) continue;
    const contentChanged = w.lines.length > (w.date ? 1 : 0) + (w.memo !== undefined ? 1 : 0) + (w.eve !== undefined ? 1 : 0);
    const session: Session = {
      ...w.session,
      ...(w.date ? { date: w.date, time: w.time!, moved: true } : {}),
      ...(w.memo !== undefined ? { memo: w.memo || undefined } : {}),
      ...(w.eve !== undefined ? { eve: w.eve || undefined } : {}),
      ...(contentChanged ? { templateId: w.plan.templateId ?? w.session.templateId, plan: { ...w.plan, items: w.items, accepted: true, source: "coach+" as const } } : {}),
    };
    out.changes.push({ session, lines: w.lines });
  }
  for (const p of played.values()) if (p.lines.length) out.changes.push(p);
  // Deux séances échangées : si l'une des deux n'a pas pu bouger, l'autre reste aussi.
  const final = new Map(out.changes.map((c) => [c.session.id, c.session]));
  const clash = out.changes.filter((c) => c.session.moved && st.sessions.some((x) => x.id !== c.session.id && x.status !== "reportee" && (final.get(x.id) ?? x).date === c.session.date && work.get(c.session.id)?.date));
  if (clash.length) {
    out.changes = out.changes.filter((c) => !clash.includes(c));
    out.rejected.push("Tu as déjà une séance ce jour-là.");
  }
  out.rejected = [...new Set(out.rejected)];
  return out;

  /** « Plus rien après 21 h » : le début du silence. Mal rangé en fin de silence, il couperait toute la journée. */
  function checkQuiet() {
    const { quietFrom, quietTo } = out.settings;
    if (!st.quiet || (!quietFrom && !quietTo)) return;
    const hours = (from: HourMinute, to: HourMinute) => ((timeToMinutes(to) - timeToMinutes(from) + 1440) % 1440) / 60;
    if (hours(quietFrom ?? st.quiet.from, quietTo ?? st.quiet.to) <= 14) return;
    out.settingLines = out.settingLines.filter((l) => !l.startsWith("Silence"));
    delete out.settings.quietFrom;
    delete out.settings.quietTo;
    if (quietTo && !quietFrom && hours(quietTo, st.quiet.to) <= 14) {
      out.settings.quietFrom = quietTo;
      out.settingLines.push(`${SETTING.quietFrom!.label} : ${formatTime(quietTo)}`);
    } else out.rejected.push("Un silence de plus de 14 heures couperait toutes tes relances. Donne-moi une heure de début et une heure de fin.");
  }

  /** La semaine entière en une seule proposition : jours, heures, séances types (créées dans le même message comprises). */
  function planWeek(a: Extract<CoachAction, { type: "set_program" }>) {
    const created = out.durable.filter((d): d is Extract<DurableChange, { kind: "newTemplate" }> => d.kind === "newTemplate");
    const times = st.program.map((p) => p.time);
    const usual = times.slice().sort((x, y) => times.filter((t) => t === y).length - times.filter((t) => t === x).length)[0] ?? "19:30";
    const days: Extract<DurableChange, { kind: "week" }>["days"] = [];
    const used: typeof created = [];
    for (const r of Array.isArray(a.days) ? a.days : []) {
      const wd = weekdayNamed(r?.weekday);
      if (wd === null) return void out.rejected.push("Un des jours de cette semaine n'est pas clair.");
      if (days.some((d) => d.weekday === wd)) continue;
      const old = st.program.find((p) => p.weekday === wd);
      const time = timeOf(r.time) ?? old?.time ?? usual;
      if (!validTime(time)) return void out.rejected.push("Il me faut une heure valide, comme 18:30.");
      const ref = (r.template ?? weekTemplates.get(wd))?.toString().trim().toLowerCase();
      const made = ref ? created.find((d) => d.aliasId?.toLowerCase() === ref || d.name.toLowerCase() === ref) : created.find((d) => d.weekdays?.includes(wd));
      const t = ref && !made ? st.templates.find((x) => x.id.toLowerCase() === ref || x.name.toLowerCase() === ref) : undefined;
      if (ref && !made && !t) return void out.rejected.push("Je ne trouve pas une des séances types de cette semaine.");
      if (made && !used.includes(made)) used.push(made);
      days.push({ weekday: wd, time, ...(made ? { created: used.indexOf(made) } : t ? { templateId: t.id } : old?.templateId ? { templateId: old.templateId } : {}) });
    }
    if (!days.length) return void out.rejected.push("Il me faut au moins un jour dans la semaine.");
    days.sort((x, y) => x.weekday - y.weekday);
    const same = days.length === st.program.length && days.every((d) => d.created === undefined && st.program.some((p) => p.weekday === d.weekday && p.time === d.time && p.templateId === d.templateId));
    if (same) return void out.rejected.push("C'est déjà ton programme.");
    const label = (d: (typeof days)[number]) => (d.created !== undefined ? used[d.created]!.name : (st.templates.find((t) => t.id === d.templateId)?.name ?? "séance libre"));
    const gone = st.program.filter((p) => !days.some((d) => d.weekday === p.weekday));
    // Le reste du message qui touchait au programme est compris dans la semaine.
    out.durable = out.durable.filter((d) => !["program", "programTime", "assignTemplate"].includes(d.kind) && !used.includes(d as (typeof created)[number]));
    out.durable.push({
      kind: "week",
      days,
      templates: used.map((d) => ({ name: d.name, items: d.items })),
      lines: [
        ...days.map((d) => `${capitalize(DAY_LONG[d.weekday])}, ${formatTime(d.time)} : ${label(d)}`),
        ...(gone.length ? [`Plus de séance le ${gone.map((p) => DAY_LONG[p.weekday]).join(", le ")}`] : []),
        ...used.flatMap((d) => [`Nouvelle séance : ${d.name}, environ ${estimatedDuration(d.items, library)}`, ...listOf(d.items).map((l) => `- ${l}`)]),
      ],
    });
  }
}
