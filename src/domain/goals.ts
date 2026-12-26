import { exerciseOf, hardestOf, isHarder, kg, loadStep, loadText, withLoad } from "./content";
import { listOf, plural } from "./format";
import { easierLoad, estimated1RM, harderLoad, has1RM, playedSessions, repsRange, type History, type Perf } from "./progression";
import type { Exercise, Goal, IsoDate, PlanItem, Session, SetLog } from "./types";

/**
 * Objectif du jour, exercice par exercice : d'abord des répétitions dans une fourchette, puis un cran de charge.
 * Tout se calcule sur les séances saisies, sur l'appareil : l'objectif existe sans réseau et sans IA.
 */

/** Haut de la fourchette : 5 reste de la force pure, 8 devient 8 à 10, 12 devient 12 à 15. */
export const repsMax = (reps: number): number => (reps <= 5 ? reps : reps <= 10 ? reps + 2 : reps + 3);

/** Au-delà, une série au poids du corps ne construit plus de force. */
const MAX_REPS = 30;
const MAX_SECONDS = 120;
const SECONDS_STEP = 5;

const LAST = "la dernière fois";
const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

/** Toutes les séries prévues sont faites, et aucune n'est sous `lo`. */
const complete = (p: Perf, lo: number) => p.values.length === p.sets && Math.min(...p.values) >= lo;
const total = (p: Perf) => p.values.reduce((a, b) => a + b, 0);
const uniform = (p: Perf) => p.weights.every((w) => w === p.weight);

type Change = Partial<PlanItem> & { goal: Goal };

/** L'exercice d'une séance type, avec son objectif du jour. Le cardio garde sa durée. */
export function withGoal(item: PlanItem, history: History, library: Exercise[]): PlanItem {
  const e = exerciseOf(item.exerciseId, library);
  if (e.kind === "cardio") return { ...item };
  const all = (history[e.id] ?? []).filter((p) => !p.light);
  return { ...item, ...(e.kind === "temps" ? timed(item, all) : loaded(e, item, all)) };
}

function timed(item: PlanItem, all: Perf[]): Change {
  const base = item.seconds ?? 45;
  const sets = item.sets ?? 3;
  const last = all.at(-1);
  if (!last) return { goal: { kind: "depart", base, sets, seconds: base } };
  const low = Math.min(...last.values);
  const cap = Math.max(MAX_SECONDS, base);
  const why = `${last.values.length} × ${low} s tenues ${LAST}`;
  if (complete(last, base)) {
    const seconds = Math.min(cap, low + SECONDS_STEP);
    return { seconds, why, goal: { kind: seconds > low ? "duree" : "tenir", base, sets, seconds } };
  }
  const seconds = clamp(last.values.length === last.sets ? low + SECONDS_STEP : low, 10, base);
  return { seconds, why, goal: { kind: "reprise", base, sets, seconds } };
}

function loaded(e: Exercise, item: PlanItem, all: Perf[]): Change {
  const lo = item.reps ?? 10;
  const hi = repsMax(lo);
  const sets = item.sets ?? 3;
  if (!all.length) return { goal: { kind: "depart", base: lo, sets, reps: lo, repsMax: hi, weightKg: item.weightKg ?? 0 } };
  // Le même exercice peut être lourd un jour et long un autre : chaque dose suit sa propre histoire.
  const same = all.filter((p) => p.base === lo);
  const list = same.length ? same : all;
  const last = list.at(-1)!;
  const prev = list.at(-2);
  const w = last.weight;
  const low = Math.min(...last.values);
  const held = `${last.values.length} × ${low} tenues${w ? ` ${withLoad(e, w)}` : ""}`;
  const text = `${last.values.length} × ${repsRange(last.values)}${w ? ` ${withLoad(e, w)}` : ""}`;
  const go = (kind: Goal["kind"], reps: number, weightKg: number, why: string): Change => ({
    reps,
    weightKg,
    why,
    ...(weightKg !== w ? { previousWeightKg: w } : {}),
    goal: { kind, base: lo, sets, reps, ...(w || weightKg ? { repsMax: hi } : {}), weightKg },
  });

  // Au poids du corps, il n'y a que les répétitions à faire monter.
  if (!w) {
    // Un lest ajouté dans la séance type : une fois la dose tenue sans, la suite part de lui.
    if (item.weightKg && !e.assisted && complete(last, lo)) return go("charge", lo, item.weightKg, `${held} ${LAST}`);
    if (complete(last, lo)) {
      const reps = Math.max(low, Math.min(MAX_REPS, low + 1));
      return go(reps > low ? "reps" : "tenir", reps, 0, `${held} ${LAST}`);
    }
    // Des séries inégales s'égalisent d'abord ; égales, elles prennent une répétition.
    const mean = total(last) / last.values.length;
    return go("reprise", clamp(mean === low ? low + 1 : Math.ceil(mean), 1, lo), 0, `${text} ${LAST}`);
  }

  // Joué seulement en plus lourd et plus court : la charge est ramenée à ce que vaut cette dose.
  if (!same.length && low < lo && !e.assisted) {
    const step = loadStep(e, w);
    const eq = Math.max(step, Math.floor((w * (1 + low / 30)) / (1 + lo / 30) / step) * step);
    return go("reprise", lo, Math.min(w, eq), `${text} ${LAST} : la charge est ramenée à ${lo} répétitions`);
  }
  if (!complete(last, lo)) {
    if (prev && prev.weight === w && !complete(prev, lo) && total(last) <= total(prev)) return go("moins", lo, easierLoad(e, w), `Séries incomplètes ${withLoad(e, w)} deux séances de suite`);
    return go("reprise", lo, w, `${text} ${LAST} : on la retente`);
  }
  if (!uniform(last)) return go("reprise", lo, w, "Ta charge la plus dure de la dernière séance");
  // Notée facile : inutile d'attendre le haut de la fourchette, la charge de départ était trop basse.
  if (last.easy) return go("charge", lo, harderLoad(e, w), `${held} ${LAST}, et c'était facile`);
  if (low < hi) return go("reps", low + 1, w, `${held} ${LAST}`);
  // En force pure, pas de fourchette : la charge ne monte qu'après deux séances tenues.
  if (hi === lo && !(prev && prev.weight === w && complete(prev, lo) && uniform(prev))) return go("tenir", lo, w, `${held} ${LAST}. Encore une fois, et la charge monte`);
  return go("charge", lo, harderLoad(e, w), hi === lo ? `${held} deux séances de suite` : `${held} ${LAST}`);
}

/** Charges proposées à la main (démo) : même forme que l'objectif calculé. */
export const adjustWith =
  (adjustments: Record<string, { weightKg: number; why: string }>) =>
  (it: PlanItem): PlanItem => {
    const a = adjustments[it.exerciseId];
    if (!a || it.weightKg == null || a.weightKg === it.weightKg) return { ...it };
    const reps = it.reps ?? 10;
    return { ...it, weightKg: a.weightKg, previousWeightKg: it.weightKg, why: a.why, goal: { kind: "charge", base: reps, sets: it.sets ?? 3, reps, repsMax: repsMax(reps), weightKg: a.weightKg } };
  };

/* ---------- Dire l'objectif ---------- */

/** « 4 × 9 à 60 kg », « 3 × 13 », « 3 × 50 s ». L'objectif fixé au départ, même si la dose a changé en route. */
export function goalText(e: Exercise, it: PlanItem): string {
  const g = it.goal;
  if (e.kind === "temps") return `${g?.sets ?? it.sets ?? 3} × ${g?.seconds ?? it.seconds ?? 45} s`;
  const w = g ? (g.weightKg ?? 0) : (it.weightKg ?? 0);
  return `${g?.sets ?? it.sets ?? 3} × ${g?.reps ?? it.reps ?? 10}${w || e.assisted ? ` ${withLoad(e, w)}` : ""}`;
}

/** Ce qui change depuis la dernière fois : « + 1 rép. », « + 2,5 kg », « + 5 s ». Rien quand la dose est la même. */
export function goalTag(e: Exercise, it: PlanItem): string | null {
  const g = it.goal;
  if (g?.kind === "reps") return "+ 1 rép.";
  if (g?.kind === "duree") return `+ ${SECONDS_STEP} s`;
  if ((g?.kind === "charge" || g?.kind === "moins") && it.previousWeightKg != null && g.weightKg != null) {
    const d = g.weightKg - it.previousWeightKg;
    return d ? `${d > 0 ? "+" : "−"} ${kg(Math.abs(d))}${e.assisted ? " d'aide" : ""}` : null;
  }
  return null;
}

/** Ce qui vient après l'objectif : « À 10 partout, la charge monte. » */
export const goalNext = (it: PlanItem): string | null => {
  const g = it.goal;
  return g?.repsMax && g.reps && g.reps < g.repsMax ? `À ${g.repsMax} partout, la charge monte.` : null;
};

/** Une dose changée à la main ou par le coach n'est plus l'objectif calculé : la raison et l'objectif tombent avec elle. */
export function redose(item: PlanItem, patch: Partial<PlanItem>): PlanItem {
  const touched = (["sets", "reps", "weightKg", "seconds"] as const).some((k) => patch[k] !== undefined && patch[k] !== item[k]);
  if (!touched) return { ...item, ...patch };
  const { goal: _g, why: _w, previousWeightKg: _p, ...rest } = item;
  return { ...rest, ...patch };
}

/* ---------- Stagnation ---------- */

/** Séances sans progrès avant de parler de stagnation. */
export const STALL_AFTER = 3;

/** Mieux : une charge plus dure, ou plus de répétitions (de secondes) en tout à la même charge. */
const better = (e: Exercise, a: Perf, b: Perf) => isHarder(e, a.weight, b.weight) || (a.weight === b.weight && total(a) > total(b));

/** Séances de suite sans faire mieux qu'avant, depuis le dernier allègement (séance allégée, ou charge baissée). */
export function stalledFor(e: Exercise, history: History): number {
  const all = history[e.id] ?? [];
  let from = 0;
  all.forEach((p, k) => {
    if (p.light) from = k + 1;
    else if (k > 0 && !all[k - 1]!.light && isHarder(e, all[k - 1]!.weight, p.weight)) from = k;
  });
  const list = all.slice(from);
  let best = list[0];
  let since = 0;
  for (const p of list.slice(1)) {
    if (better(e, p, best!)) {
      best = p;
      since = 0;
    } else since++;
  }
  return since;
}

/** Depuis combien de séances l'exercice stagne. Zéro sous trois, ou quand sa charge s'apprête à monter. */
export function stallOf(e: Exercise, it: PlanItem | undefined | null, history: History): number {
  const n = it?.goal?.kind === "charge" ? 0 : stalledFor(e, history);
  return n >= STALL_AFTER ? n : 0;
}

/** Exercices de la séance qui n'avancent plus depuis trois séances. */
export function stalledExercises(items: PlanItem[], history: History, library: Exercise[]): string[] {
  return items.filter((i) => stallOf(exerciseOf(i.exerciseId, library), i, history)).map((i) => i.exerciseId);
}

/** Une séance allégée se propose quand au moins deux exercices stagnent (un seul si la séance n'en a qu'un). */
export const shouldLighten = (items: PlanItem[], stalled: string[]): boolean => stalled.length >= Math.min(2, items.length) && stalled.length > 0;

/* ---------- Historique et records d'un exercice ---------- */

export interface ExerciseStats {
  records: { label: string; value: string; detail: string; date: IsoDate }[];
  /** Les séances jouées, de la plus récente à la plus ancienne. */
  list: { date: IsoDate; text: string }[];
  /** Le meilleur de chaque séance, de la plus ancienne à la plus récente : charge, ou répétitions, ou durée sans charge. */
  trend: { date: IsoDate; value: number; text: string }[];
}

const repsLabel = (n: number) => plural(n, "répétition", "répétitions");

/** Tout ce qui a été saisi sur un exercice : ses records, puis ses séances. L'échauffement n'y est pas. */
export function exerciseStats(sessions: Session[], library: Exercise[], exerciseId: string): ExerciseStats {
  const e = exerciseOf(exerciseId, library);
  const days = playedSessions(sessions)
    .map((s) => {
      const k = s.plan!.items.findIndex((it) => it.exerciseId === exerciseId);
      return { date: s.date, sets: k < 0 ? [] : (s.log![k] ?? []).filter((q) => q.done && !q.warmup) };
    })
    .filter((d) => d.sets.length);
  const list = [...days].reverse().map((d) => ({ date: d.date, text: setsText(e, d.sets) }));
  const loaded = e.kind === "force" && days.some((d) => d.sets.some((q) => q.weightKg));
  const trend = days.map((d) => {
    const value = loaded ? hardestOf(e, d.sets.map((q) => q.weightKg ?? 0)) : Math.max(...d.sets.map((q) => (e.kind === "cardio" ? q.minutes : e.kind === "temps" ? q.seconds : q.reps) ?? 0));
    return { date: d.date, value, text: loaded ? loadText(e, value) : e.kind === "cardio" ? `${value} min` : e.kind === "temps" ? `${value} s` : repsLabel(value) };
  });
  if (!days.length) return { records: [], list, trend };
  const flat = days.flatMap((d) => d.sets.map((q) => ({ date: d.date, reps: q.reps ?? 0, w: q.weightKg ?? 0, time: e.kind === "cardio" ? (q.minutes ?? 0) : (q.seconds ?? 0) })));
  const first = (wins: (a: (typeof flat)[number], b: (typeof flat)[number]) => boolean) => flat.reduce((m, q) => (wins(q, m) ? q : m));

  if (e.kind !== "force") {
    const top = first((a, b) => a.time > b.time);
    return { records: [{ label: "Durée", value: `${top.time} ${e.kind === "cardio" ? "min" : "s"}`, detail: "", date: top.date }], list, trend };
  }
  const records: ExerciseStats["records"] = [];
  const heavy = first((a, b) => isHarder(e, a.w, b.w) || (a.w === b.w && a.reps > b.reps));
  if (heavy.w || e.assisted) records.push({ label: e.assisted ? "Aide la plus basse" : "Charge", value: heavy.w ? kg(heavy.w) : "aucune", detail: repsLabel(heavy.reps), date: heavy.date });
  const long = first((a, b) => a.reps > b.reps || (a.reps === b.reps && isHarder(e, a.w, b.w)));
  records.push({ label: "Répétitions", value: String(long.reps), detail: withLoad(e, long.w), date: long.date });
  if (has1RM(e) && heavy.w) {
    const max = first((a, b) => estimated1RM(a.w, a.reps) > estimated1RM(b.w, b.reps));
    records.push({ label: "1RM estimé", value: kg(estimated1RM(max.w, max.reps)), detail: `${max.reps} × ${kg(max.w)}`, date: max.date });
  }
  return { records, list, trend };
}

/** Les séries d'une séance : « 60 kg × 10, 10, 9 », « 10 × 50 kg, 8 × 55 kg », « 45 s, 40 s ». */
/** Ce qui a été fait dans une séance, exercice par exercice : « Développé couché 4 × 10 à 60 kg ; … ». */
export const doneText = (items: PlanItem[], log: SetLog[][], library: Exercise[]): string =>
  items
    .map((it, i) => ({ e: exerciseOf(it.exerciseId, library), sets: (log[i] ?? []).filter((q) => q.done && !q.warmup) }))
    .filter((x) => x.sets.length)
    .map((x) => `${x.e.name} ${setsText(x.e, x.sets)}`)
    .join(" ; ");

export function setsText(e: Exercise, sets: SetLog[]): string {
  if (e.kind === "cardio") return sets.map((q) => `${q.minutes} min`).join(", ");
  if (e.kind === "temps") return sets.map((q) => `${q.seconds} s`).join(", ");
  const w = hardestOf(e, sets.map((q) => q.weightKg ?? 0));
  const reps = sets.map((q) => q.reps ?? 0);
  if (sets.some((q) => (q.weightKg ?? 0) !== w)) return sets.map((q) => `${q.reps} × ${loadText(e, q.weightKg ?? 0)}`).join(", ");
  return w ? `${loadText(e, w)} × ${reps.join(", ")}` : `${reps.join(", ")} ${reps.length === 1 && reps[0] === 1 ? "répétition" : "répétitions"}`;
}

/** « Squat et Rowing barre n'avancent plus depuis trois séances. » Au-delà de deux exercices, le nombre suffit. */
export const stalledText = (names: string[]): string =>
  `${names.length > 2 ? `${names.length} exercices` : listOf(names)} n'${names.length > 1 ? "avancent" : "avance"} plus depuis trois séances.`;
