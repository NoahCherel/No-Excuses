import { exerciseOf, isMobility, loadStep, loadText } from "./content";
import { startItem } from "./progression";
import { byCloseness } from "./similar";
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

/** Change les séries qui restent à faire d'un exercice (charge, répétitions, durée). Les séries faites et l'échauffement ne bougent pas. */
export function setRemaining(s: Session, i: number, patch: Partial<Pick<SetLog, "reps" | "weightKg" | "seconds" | "minutes">>): Session {
  if (!playing(s, i)) return s;
  return withExercise(
    s,
    i,
    { ...s.plan.items[i]!, ...patch },
    s.log[i]!.map((q) => (q.done || q.warmup ? q : { ...q, ...patch })),
  );
}

/** Modifie une seule série (même déjà validée) sans toucher aux autres séries de l'exercice. */
export function setOne(s: Session, i: number, setIdx: number, patch: Partial<Pick<SetLog, "reps" | "weightKg" | "seconds" | "minutes" | "warmup" | "done">>): Session | null {
  if (!playing(s, i) || setIdx < 0 || setIdx >= s.log[i]!.length) return null;
  const nextLog = s.log[i]!.map((q, k) => (k === setIdx ? { ...q, ...patch } : q));
  return withExercise(s, i, s.plan.items[i]!, nextLog);
}

/** Marque ou démarque une série d'échauffement (exercices de force uniquement). */
export function toggleWarmup(s: Session, i: number, setIdx: number, library: Exercise[]): Session | null {
  if (!playing(s, i) || setIdx < 0 || setIdx >= s.log[i]!.length) return null;
  if (exerciseOf(s.plan.items[i]!.exerciseId, library).kind !== "force") return null;
  const cur = s.log[i]![setIdx]!;
  return setOne(s, i, setIdx, { warmup: cur.warmup ? undefined : true });
}

const working = (log: SetLog[]) => log.filter((q) => !q.warmup);

/** « Série 2 », « Échauffement 1 » : l'échauffement a sa propre numérotation. */
export function setName(log: SetLog[], k: number): string {
  const warm = !!log[k]?.warmup;
  return `${warm ? "Échauffement" : "Série"} ${log.slice(0, k + 1).filter((q) => !!q.warmup === warm).length}`;
}

/** Place, dans la saisie, de la énième série de travail : le numéro affiché à l'écran. -1 si elle n'existe pas. */
export function workingIndex(log: SetLog[], n: number): number {
  return log.findIndex((q, k) => !q.warmup && working(log.slice(0, k + 1)).length === n);
}

const BAR_KG = 20;

/**
 * Échauffement vers une charge de travail : jusqu'à trois paliers (50, 70 puis 85 %), de moins en moins de répétitions.
 * Les charges existent vraiment (pas de l'exercice, jamais sous la barre à vide). Vide quand il n'y a rien à monter, ou pour un lest (on s'échauffe sans).
 */
export function warmupSets(e: Exercise, w: number): SetLog[] {
  if (e.kind !== "force" || e.assisted || !w || e.equipment === "Poids du corps") return [];
  // Une charge aux haltères se compte par main.
  const heavy = e.equipment === "Haltères" ? w * 2 : w;
  const steps: [number, number][] = heavy >= 60 ? [[0.5, 8], [0.7, 5], [0.85, 3]] : heavy >= 30 ? [[0.5, 8], [0.75, 4]] : [[0.6, 10]];
  const out: SetLog[] = [];
  for (const [pct, reps] of steps) {
    const step = loadStep(e, w * pct);
    const load = Math.max(e.equipment === "Barre" ? BAR_KG : step, Math.floor((w * pct) / step + 1e-6) * step);
    if (load < w && load > (out.at(-1)?.weightKg ?? 0)) out.push({ reps, weightKg: load, warmup: true, done: false });
  }
  return out;
}

/** Ajoute l'échauffement calculé devant les séries, ou retire celui qui reste à faire. Rien une fois les séries commencées. */
export function toggleWarmups(s: Session, i: number, library: Exercise[]): Session | null {
  if (!playing(s, i)) return null;
  const it = s.plan.items[i]!;
  const log = s.log[i]!;
  if (log.some((q) => q.warmup && !q.done)) return withExercise(s, i, it, log.filter((q) => !q.warmup || q.done));
  if (log.some((q) => q.done)) return null;
  const sets = warmupSets(exerciseOf(it.exerciseId, library), working(log)[0]?.weightKg ?? 0);
  return sets.length ? withExercise(s, i, it, [...sets, ...log]) : null;
}

/** Lie ou délie l'exercice i en superset avec i + 1 (hors cardio, sans chaîne de 3). */
export function toggleSuperset(s: Session, i: number, library: Exercise[]): Session | null {
  if (!playing(s, i) || i >= s.plan.items.length - 1) return null;
  const a = s.plan.items[i]!;
  const b = s.plan.items[i + 1]!;
  if (exerciseOf(a.exerciseId, library).kind === "cardio" || exerciseOf(b.exerciseId, library).kind === "cardio") return null;
  if (!a.superset && i > 0 && s.plan.items[i - 1]?.superset) return null;
  const nextItem: PlanItem = a.superset ? { ...a, superset: undefined } : { ...a, superset: true };
  return withExercise(s, i, nextItem, s.log[i]!);
}

/**
 * Calcule l'exercice suivant et s'il faut lancer le repos après validation d'une série.
 * En superset (A1 -> A2) : on enchaîne A2 sans repos, puis retour sur A1 avec repos.
 */
export function nextAfterSet(s: Session, i: number, completedSetIdx: number): { nextIndex: number; startRest: boolean; finished: boolean } {
  if (!playing(s, i)) return { nextIndex: i, startRest: false, finished: false };
  const items = s.plan.items;
  const log = s.log;
  const hasMore = (idx: number) => (log[idx] ?? []).some((q, k) => !(idx === i && k === completedSetIdx) && !q.done);

  // A1 -> A2 sans repos tant que A2 a encore une série à faire.
  if (items[i]!.superset && i + 1 < items.length && hasMore(i + 1)) {
    return { nextIndex: i + 1, startRest: false, finished: false };
  }
  // A2 -> retour sur A1 avec repos tant que A1 a encore une série à faire.
  if (i > 0 && items[i - 1]?.superset && hasMore(i - 1)) {
    return { nextIndex: i - 1, startRest: true, finished: false };
  }
  // Exercice courant pas fini -> reste dessus avec repos.
  if (hasMore(i)) return { nextIndex: i, startRest: true, finished: false };
  // Tout l'exercice courant est terminé : passer au suivant non fini (ou terminer).
  const next = items.findIndex((_, idx) => idx > i && hasMore(idx));
  if (next >= 0) return { nextIndex: next, startRest: true, finished: false };
  const anyLeft = items.findIndex((_, idx) => hasMore(idx));
  if (anyLeft >= 0) return { nextIndex: anyLeft, startRest: true, finished: false };
  return { nextIndex: i, startRest: false, finished: true };
}

/** Ajoute un exercice à la fin d'une séance en cours. */
export function addExerciseInWorkout(s: Session, exerciseId: string, library: Exercise[], factor = 0.5): Session | null {
  if (!s.plan || !s.log || s.plan.items.length >= 12) return null;
  if (s.plan.items.some((x) => x.exerciseId === exerciseId)) return null;
  const to = exerciseOf(exerciseId, library);
  const item = startItem(to, factor);
  const sets: SetLog[] =
    to.kind === "cardio"
      ? [{ minutes: item.minutes ?? 15, done: false }]
      : Array.from({ length: item.sets ?? 3 }, () => (to.kind === "temps" ? { seconds: item.seconds ?? 45, done: false } : { reps: item.reps ?? 10, weightKg: item.weightKg ?? 0, done: false }));
  return {
    ...s,
    plan: { ...s.plan, items: [...s.plan.items, item] },
    log: [...s.log, sets],
  };
}

/** Retire un exercice pas encore commencé d'une séance en cours. */
export function removeExerciseInWorkout(s: Session, i: number): Session | null {
  if (!playing(s, i) || s.plan.items.length <= 1 || s.log[i]!.some((q) => q.done)) return null;
  return {
    ...s,
    plan: {
      ...s.plan,
      items: s.plan.items.filter((_, k) => k !== i).map((it, k, arr) => (k === i - 1 || k === arr.length - 1 ? { ...it, superset: undefined } : it)),
    },
    log: s.log.filter((_, k) => k !== i),
  };
}

/**
 * Monte (-1) ou descend (+1) un exercice de la séance en cours, avec ses séries.
 * Un superset touché par le déplacement est délié : les deux exercices ne se suivent plus.
 */
export function moveExerciseInWorkout(s: Session, i: number, dir: -1 | 1): Session | null {
  const to = i + dir;
  if (!playing(s, i) || !playing(s, to)) return null;
  const lo = Math.min(i, to);
  const items = s.plan.items.map((it, k) => (k >= lo - 1 && k <= lo + 1 ? { ...it, superset: undefined } : it));
  const log = s.log.slice();
  [items[i], items[to]] = [items[to]!, items[i]!];
  [log[i], log[to]] = [log[to]!, log[i]!];
  return { ...s, plan: { ...s.plan, items }, log };
}

/** Une série de plus, copiée sur la dernière. */
export function addSet(s: Session, i: number, library: Exercise[]): Session | null {
  if (!playing(s, i)) return null;
  const log = s.log[i]!;
  if (exerciseOf(s.plan.items[i]!.exerciseId, library).kind === "cardio" || working(log).length >= MAX_SETS) return null;
  const last = log.at(-1)!;
  return withExercise(s, i, { ...s.plan.items[i]!, sets: working(log).length + 1 }, [...log, { ...last, done: false, warmup: undefined }]);
}

/** Retire la dernière série pas encore faite. Il en reste toujours au moins une. */
export function removeSet(s: Session, i: number): Session | null {
  if (!playing(s, i)) return null;
  const log = s.log[i]!;
  let k = log.length - 1;
  while (k >= 0 && (log[k]!.done || log[k]!.warmup)) k--;
  if (k < 0 || working(log).length <= 1) return null;
  return withExercise(
    s,
    i,
    { ...s.plan.items[i]!, sets: working(log).length - 1 },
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
  const old = s.plan.items[i]!;
  // Le superset avec l'exercice suivant tient, sauf avec du cardio.
  const linked = old.superset && to.kind !== "cardio" ? { superset: true } : {};
  const item = { ...base, ...(to.kind === "force" && from.kind === "force" ? { sets: old.sets, reps: old.reps } : {}), ...linked };
  const log: SetLog[] =
    to.kind === "cardio"
      ? [{ minutes: item.minutes ?? 15, done: false }]
      : Array.from({ length: item.sets ?? 3 }, () => (to.kind === "temps" ? { seconds: item.seconds ?? 45, done: false } : { reps: item.reps ?? 10, weightKg: item.weightKg ?? 0, done: false }));
  const next = withExercise(s, i, item, log);
  if (to.kind === "cardio" && i > 0 && next.plan!.items[i - 1]?.superset) {
    return {
      ...next,
      plan: { ...next.plan!, items: next.plan!.items.map((x, k) => (k === i - 1 ? { ...x, superset: undefined } : x)) },
    };
  }
  return next;
}

/** Exercices proposés en remplacement : même muscle d'abord, les mouvements les plus proches en tête, puis ceux qui le travaillent en secondaire. */
export function swapChoices(s: Session, i: number, library: Exercise[]): Exercise[] {
  if (!playing(s, i)) return [];
  const cur = exerciseOf(s.plan.items[i]!.exerciseId, library);
  const used = new Set(s.plan.items.map((x) => x.exerciseId));
  const free = library.filter((e) => !used.has(e.id) && isMobility(e) === isMobility(cur));
  return [...byCloseness(cur, free.filter((e) => e.muscle === cur.muscle)), ...byCloseness(cur, free.filter((e) => e.muscle !== cur.muscle && e.secondary.includes(cur.muscle)))];
}

/** Note sur un exercice (« épaule qui tire »), relue par le coach. */
export function setNote(s: Session, i: number, note: string): Session {
  if (!playing(s, i)) return s;
  const text = note.trim().slice(0, 140);
  const { note: _old, ...item } = s.plan.items[i]!;
  return withExercise(s, i, text ? { ...item, note: text } : item, s.log[i]!);
}

/** « Squat, série 2 sur 4, 8 × 70 kg » : où il en est, pour le coach. Sans la note : elle peut parler de santé, l'appelant la filtre. */
export function focusText(s: Session, i: number, library: Exercise[]): string {
  if (!playing(s, i)) return "";
  const it = s.plan.items[i]!;
  const e = exerciseOf(it.exerciseId, library);
  const log = s.log[i]!;
  const j = log.findIndex((q) => !q.done);
  const alike = log.filter((x) => !!x.warmup === !!log[j]?.warmup).length;
  const q = log[j < 0 ? log.length - 1 : j]!;
  const dose = e.kind === "cardio" ? `${q.minutes} min` : e.kind === "temps" ? `${q.seconds} s` : `${q.reps} × ${q.weightKg ? `${q.weightKg} kg${e.assisted ? " d'aide" : ""}` : loadText(e, 0)}`;
  return `${e.name} (${e.id}), exercice ${i + 1} sur ${s.plan.items.length}, ${j < 0 ? "toutes les séries faites" : `${setName(log, j).toLowerCase()} sur ${alike}`}, ${dose}`;
}
