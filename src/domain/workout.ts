import { exerciseOf } from "./content";
import { startItem } from "./progression";
import type { Exercise, PlanItem, Session, SetLog } from "./types";

/**
 * Séance en cours : ce qui peut changer pendant qu'on la joue (à la main ou en le demandant au coach).
 * Le contenu (plan) et la saisie (log) restent toujours alignés : même nombre d'exercices, même nombre de séries.
 */

export const MAX_SETS = 10;
export const REST_CHOICES = [60, 90, 120, 180];

type Playing = Session & { plan: NonNullable<Session["plan"]>; log: SetLog[][] };

const playing = (s: Session, i: number): s is Playing => !!s.plan && !!s.log && !!s.plan.items[i] && !!s.log[i];

const withExercise = (s: Playing, i: number, item: PlanItem, log: SetLog[]): Session => ({
  ...s,
  plan: { ...s.plan, items: s.plan.items.map((x, k) => (k === i ? item : x)) },
  log: s.log.map((x, k) => (k === i ? log : x)),
});

/** Change les séries qui restent à faire d'un exercice (charge, répétitions, durée). Les séries faites ne bougent pas. */
export function setRemaining(s: Session, i: number, patch: Partial<Pick<SetLog, "reps" | "weightKg" | "seconds" | "minutes">>): Session {
  if (!playing(s, i)) return s;
  return withExercise(
    s,
    i,
    { ...s.plan.items[i]!, ...patch },
    s.log[i]!.map((q) => (q.done ? q : { ...q, ...patch })),
  );
}

/** Une série de plus, copiée sur la dernière. */
export function addSet(s: Session, i: number, library: Exercise[]): Session | null {
  if (!playing(s, i)) return null;
  const log = s.log[i]!;
  if (exerciseOf(s.plan.items[i]!.exerciseId, library).kind === "cardio" || log.length >= MAX_SETS) return null;
  const last = log.at(-1)!;
  return withExercise(s, i, { ...s.plan.items[i]!, sets: log.length + 1 }, [...log, { ...last, done: false }]);
}

/** Retire la dernière série pas encore faite. Il en reste toujours au moins une. */
export function removeSet(s: Session, i: number): Session | null {
  if (!playing(s, i)) return null;
  const log = s.log[i]!;
  let k = log.length - 1;
  while (k >= 0 && log[k]!.done) k--;
  if (k < 0 || log.length <= 1) return null;
  return withExercise(
    s,
    i,
    { ...s.plan.items[i]!, sets: log.length - 1 },
    log.filter((_, j) => j !== k),
  );
}

/** Remplace un exercice pas encore commencé : séries et répétitions gardées entre deux exercices de force, charge au niveau du compte. */
export function swapInWorkout(s: Session, i: number, exerciseId: string, library: Exercise[], factor = 0.5): Session | null {
  if (!playing(s, i)) return null;
  if (s.log[i]!.some((q) => q.done) || s.plan.items.some((x) => x.exerciseId === exerciseId)) return null;
  const from = exerciseOf(s.plan.items[i]!.exerciseId, library);
  const to = exerciseOf(exerciseId, library);
  const base = startItem(to, factor);
  const item = to.kind === "force" && from.kind === "force" ? { ...base, sets: s.plan.items[i]!.sets, reps: s.plan.items[i]!.reps } : base;
  const log: SetLog[] =
    to.kind === "cardio"
      ? [{ minutes: item.minutes ?? 15, done: false }]
      : Array.from({ length: item.sets ?? 3 }, () => (to.kind === "temps" ? { seconds: item.seconds ?? 45, done: false } : { reps: item.reps ?? 10, weightKg: item.weightKg ?? 0, done: false }));
  return withExercise(s, i, item, log);
}

/** Exercices proposés en remplacement : même muscle d'abord, puis ceux qui le travaillent en secondaire. */
export function swapChoices(s: Session, i: number, library: Exercise[]): Exercise[] {
  if (!playing(s, i)) return [];
  const cur = exerciseOf(s.plan.items[i]!.exerciseId, library);
  const used = new Set(s.plan.items.map((x) => x.exerciseId));
  const free = library.filter((e) => !used.has(e.id));
  return [...free.filter((e) => e.muscle === cur.muscle), ...free.filter((e) => e.muscle !== cur.muscle && e.secondary.includes(cur.muscle))];
}

/** Note sur un exercice (« épaule qui tire »), relue par le coach. */
export function setNote(s: Session, i: number, note: string): Session {
  if (!playing(s, i)) return s;
  const text = note.trim().slice(0, 140);
  const { note: _old, ...item } = s.plan.items[i]!;
  return withExercise(s, i, text ? { ...item, note: text } : item, s.log[i]!);
}

/** « Squat, série 2 sur 4, 8 × 70 kg » : où il en est, pour le coach. */
export function focusText(s: Session, i: number, library: Exercise[]): string {
  if (!playing(s, i)) return "";
  const it = s.plan.items[i]!;
  const e = exerciseOf(it.exerciseId, library);
  const log = s.log[i]!;
  const j = log.findIndex((q) => !q.done);
  const q = log[j < 0 ? log.length - 1 : j]!;
  const dose = e.kind === "cardio" ? `${q.minutes} min` : e.kind === "temps" ? `${q.seconds} s` : `${q.reps} × ${q.weightKg ? `${q.weightKg} kg` : "poids du corps"}`;
  return `${e.name} (${e.id}), exercice ${i + 1} sur ${s.plan.items.length}, ${j < 0 ? "toutes les séries faites" : `série ${j + 1} sur ${log.length}`}, ${dose}${it.note ? `, note : ${it.note}` : ""}`;
}
