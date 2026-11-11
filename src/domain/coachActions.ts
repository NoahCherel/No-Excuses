import { defaultItem, dose, exerciseOf } from "./content";
import { instant, minutesBetween } from "./dates";
import { formatDate, formatTime } from "./format";
import { roundLoad } from "./progression";
import type { Exercise, HourMinute, Instant, IsoDate, PlanItem, ProgramDay, Session, SessionPlan, Template, Weekday } from "./types";

/**
 * Ce que le coach a le droit de changer, et dans quelles limites.
 * L'IA propose des actions ; rien n'est appliqué sans passer par cette validation.
 * Le coach ne termine, n'excuse et ne supprime jamais une séance : ces statuts restent aux boutons.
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
  | { type: "remember"; text: string };

export const MAX_ACTIONS = 5;
const MAX_ITEMS = 12;
const TYPES = ["set_item", "add_exercise", "remove_exercise", "swap_exercise", "use_template", "lighten", "move_session", "update_template", "move_program_day", "remember"];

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
}

export interface SessionChange {
  session: Session;
  /** « Squat : 4 × 8 · 70 kg → 3 × 8 · 62,5 kg » */
  lines: string[];
}

export type DurableChange =
  | { kind: "template"; templateId: string; name: string; items: PlanItem[]; lines: string[] }
  | { kind: "program"; from: Weekday; to: Weekday };

export interface ActionPlan {
  /** Séances modifiées, à appliquer tout de suite (annulables). */
  changes: SessionChange[];
  /** Changements durables : ils demandent un accord. */
  durable: DurableChange[];
  memories: string[];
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
  const out: ActionPlan = { changes: [], durable: [], memories: [], rejected: [] };
  const today = st.now.slice(0, 10);
  const name = (id: string) => exerciseOf(id, st.exercises).name;
  const known = (id: unknown): id is string => typeof id === "string" && st.exercises.some((e) => e.id === id);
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

  for (const a of actions) {
    switch (a.type) {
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
          const e = exerciseOf(items[k]!.exerciseId, st.exercises);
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
        const w = open(a.session);
        if (typeof w === "string") {
          out.rejected.push(w);
          break;
        }
        if (a.type === "lighten") {
          if (!w.items.length) out.rejected.push("Cette séance n'a pas de contenu à alléger.");
          else {
            const next = lighten(w.items, st.exercises);
            next.forEach((it, k) => {
              const e = exerciseOf(it.exerciseId, st.exercises);
              const before = dose(w.items[k]!, e);
              if (before !== dose(it, e)) w.lines.push(`${e.name} : ${before} → ${dose(it, e)}`);
            });
            w.items = next;
          }
        } else if (a.type === "use_template") {
          const t = st.templates.find((x) => x.id === a.template);
          if (!t) out.rejected.push("Je ne trouve pas cette séance type.");
          else {
            w.lines.push(`${w.plan.name} → ${t.name}`);
            w.plan = { ...w.plan, templateId: t.id, name: t.name };
            w.items = t.items.map((i) => ({ ...i }));
          }
        } else if (!known(a.exercise)) out.rejected.push("Je ne connais pas cet exercice. Ajoute-le dans Séances, puis redemande.");
        else {
          const k = w.items.findIndex((i) => i.exerciseId === a.exercise);
          const e = exerciseOf(a.exercise, st.exercises);
          if (a.type === "add_exercise") {
            const d = doseOf(a);
            if (k >= 0) out.rejected.push(`${e.name} est déjà dans la séance.`);
            else if (w.items.length >= MAX_ITEMS) out.rejected.push(`Pas plus de ${MAX_ITEMS} exercices dans une séance.`);
            else if (typeof d === "string") out.rejected.push(`Hors limites : il faut ${d}.`);
            else {
              const it = { ...defaultItem(e), ...fit(e, d) };
              w.items = [...w.items, it];
              w.lines.push(`Ajouté : ${e.name}, ${dose(it, e)}`);
            }
          } else if (k < 0) out.rejected.push(`${e.name} n'est pas dans cette séance.`);
          else if (a.type === "remove_exercise") {
            if (w.items.length <= 1) out.rejected.push("Je ne vide pas une séance. Pour ne pas y aller, il y a « Je n'irai pas ».");
            else {
              w.items = w.items.filter((_, j) => j !== k);
              w.lines.push(`Retiré : ${e.name}`);
            }
          } else if (a.type === "swap_exercise") {
            if (!known(a.with)) out.rejected.push("Je ne connais pas l'exercice de remplacement.");
            else if (w.items.some((i) => i.exerciseId === a.with)) out.rejected.push(`${name(a.with)} est déjà dans la séance.`);
            else {
              const n = exerciseOf(a.with, st.exercises);
              // Même type d'exercice : on garde séries et répétitions, la charge repart du réglage par défaut.
              const it = n.kind === e.kind && n.kind === "force" ? { ...defaultItem(n), sets: w.items[k]!.sets, reps: w.items[k]!.reps } : defaultItem(n);
              w.items = w.items.map((i, j) => (j === k ? it : i));
              w.lines.push(`${e.name} → ${n.name}, ${dose(it, n)}`);
            }
          } else {
            const d = doseOf(a);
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
