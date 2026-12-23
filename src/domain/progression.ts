import { addDays, weekStart } from "./dates";
import { defaultItem, exerciseOf, hardestOf, isHarder, kg, loadStep, MAX_LOAD, withLoad } from "./content";
import type { Exercise, IsoDate, PlanItem, Session, SetLog, Template } from "./types";

/** Charges réelles : ce que les séances saisies disent des charges, des records et de la suite. */

/** Ce qui a été fait sur un exercice, un jour donné. */
export interface Perf {
  date: IsoDate;
  /** Séries de travail prévues (hors échauffement). */
  sets: number;
  /** Répétitions ou secondes de la séance type ce jour-là : la dose à laquelle comparer. */
  base: number;
  /** Charge la plus dure tenue ce jour-là (la plus lourde, ou la plus petite aide). */
  weight: number;
  /** Par série faite, hors échauffement : répétitions (ou secondes), et charge. */
  values: number[];
  weights: number[];
  timed?: boolean;
  /** Séance allégée : elle n'est ni un recul, ni la base de la suite. */
  light?: boolean;
  /** Séance notée facile (4 ou 5 sur 5). */
  easy?: boolean;
}

export type History = Record<string, Perf[]>;

/** Séances terminées avec saisie, de la plus ancienne à la plus récente. */
export const playedSessions = (sessions: Session[]) =>
  sessions.filter((s) => s.status === "terminee" && s.plan && s.log).sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));

/** L'histoire de chaque exercice joué, de la plus ancienne séance à la plus récente (hors cardio). */
export function historyOf(sessions: Session[], library: Exercise[]): History {
  const out: History = {};
  for (const s of playedSessions(sessions)) {
    s.plan!.items.forEach((it, k) => {
      const e = exerciseOf(it.exerciseId, library);
      if (e.kind === "cardio") return;
      const timed = e.kind === "temps";
      const work = (s.log![k] ?? []).filter((q) => !q.warmup);
      const done = work.filter((q) => q.done);
      if (!done.length) return;
      const weights = done.map((q) => (timed ? 0 : (q.weightKg ?? 0)));
      (out[it.exerciseId] ??= []).push({
        date: s.date,
        sets: work.length,
        base: it.goal?.base ?? (timed ? (it.seconds ?? 45) : (it.reps ?? 10)),
        weight: hardestOf(e, weights),
        values: done.map((q) => (timed ? q.seconds : q.reps) ?? 0),
        weights,
        ...(timed ? { timed } : {}),
        ...(s.plan!.light ? { light: true } : {}),
        ...((s.feel ?? 0) >= 4 ? { easy: true } : {}),
      });
    });
  }
  return out;
}

/** L'histoire des charges : les exercices en secondes n'en ont pas. */
const loadHistory = (sessions: Session[], library: Exercise[]) => Object.entries(historyOf(sessions, library)).filter(([, perfs]) => !perfs[0]!.timed);

/** La dernière séance jouée sur cet exercice : ses séries telles que saisies, et la note laissée. */
export function lastSets(sessions: Session[], exerciseId: string, exceptId?: string): { date: IsoDate; sets: SetLog[]; note?: string } | null {
  const list = playedSessions(sessions).filter((s) => s.id !== exceptId);
  for (let a = list.length - 1; a >= 0; a--) {
    const s = list[a]!;
    const k = s.plan!.items.findIndex((it) => it.exerciseId === exerciseId);
    const sets = k >= 0 ? (s.log![k] ?? []).filter((q) => q.done) : [];
    if (sets.length) return { date: s.date, sets, ...(s.plan!.items[k]!.note ? { note: s.plan!.items[k]!.note } : {}) };
  }
  return null;
}

/** Charges de 2,5 en 2,5 kg ; au kilo près sous 10 kg (petits haltères). */
export function roundLoad(w: number): number {
  return w < 10 ? Math.max(1, Math.round(w)) : Math.round(w / 2.5) * 2.5;
}

/** Un cran plus dur : plus lourd, ou avec moins d'aide. */
export function harderLoad(e: Exercise, w: number): number {
  const step = loadStep(e, w);
  return e.assisted ? Math.max(0, w - step) : Math.min(MAX_LOAD, w + step);
}

/** Environ `pct` % plus facile, toujours d'au moins un cran, jamais à zéro. */
export function easierLoad(e: Exercise, w: number, pct = 5): number {
  const step = loadStep(e, w);
  if (e.assisted) return w + Math.max(step, Math.round((w * pct) / 100 / step) * step);
  const next = Math.round((w * (1 - pct / 100)) / step) * step;
  return Math.max(Math.min(step, w), next < w ? next : w - step);
}

/**
 * Meilleure charge par exercice, semaine après semaine, jusqu'à la semaine précédant `monday`.
 * La série démarre à la première semaine saisie ; une semaine sans saisie reprend la précédente.
 */
export function loadsFromSessions(sessions: Session[], library: Exercise[], monday: IsoDate, weeks = 8): Record<string, number[]> {
  const out: Record<string, number[]> = {};
  for (const [id, perfs] of loadHistory(sessions, library)) {
    const byWeek = new Map<IsoDate, number>();
    for (const p of perfs) {
      const w = weekStart(p.date);
      const had = byWeek.get(w);
      if (w < monday) byWeek.set(w, had === undefined ? p.weight : hardestOf(exerciseOf(id, library), [had, p.weight]));
    }
    if (!byWeek.size) continue;
    const first = [...byWeek.keys()].sort()[0]!;
    const series: number[] = [];
    for (let w = first; w < monday; w = addDays(w, 7)) series.push(byWeek.get(w) ?? series.at(-1)!);
    out[id] = series.slice(-weeks);
  }
  return out;
}

/** Meilleure charge jamais tenue par exercice, hors la séance en cours : la base d'un record. */
export function bestLoads(sessions: Session[], library: Exercise[], exceptId?: string): Record<string, number[]> {
  const out: Record<string, number[]> = {};
  for (const [id, perfs] of loadHistory(sessions.filter((s) => s.id !== exceptId), library)) out[id] = [hardestOf(exerciseOf(id, library), perfs.map((p) => p.weight))];
  return out;
}

/** « 8 », ou « 7-8 » quand les séries diffèrent. */
export const repsRange = (values: number[]): string => {
  const lo = Math.min(...values);
  const hi = Math.max(...values);
  return lo === hi ? `${lo}` : `${lo}-${hi}`;
};

/** La dernière fois sur cet exercice, d'après ce qui a été fait : « 4 × 8 à 60 kg », « 3 × 7-8 à 60 kg », « 3 × 45 s ». */
export function lastPerf(sessions: Session[], library: Exercise[], exerciseId: string, exceptId?: string): { date: IsoDate; text: string } | null {
  const p = historyOf(sessions.filter((s) => s.id !== exceptId), library)[exerciseId]?.at(-1);
  if (!p) return null;
  const load = p.timed ? " s" : p.weight ? ` ${withLoad(exerciseOf(exerciseId, library), p.weight)}` : "";
  return { date: p.date, text: `${p.values.length} × ${repsRange(p.values)}${load}` };
}

/** Évolution d'une charge entre la première et la dernière valeur : « + 10 kg », « − 2,5 kg », « stable ». */
export function loadTrend(e: Exercise, series: number[]): { text: string; better: boolean } {
  const a = series[0] ?? 0;
  const b = series.at(-1) ?? 0;
  return { text: a === b ? "stable" : `${b > a ? "+" : "−"} ${kg(Math.abs(b - a))}`, better: isHarder(e, b, a) };
}

/** Un 1RM a-t-il un sens ? Pas pour une aide, ni pour un lest : le poids du corps soulevé avec n'est pas connu. */
export const has1RM = (e: Exercise): boolean => e.kind === "force" && !e.assisted && e.equipment !== "Poids du corps";

/** 1RM théorique (formule d'Epley), arrondi au pas standard. */
export function estimated1RM(weightKg: number, reps: number): number {
  if (weightKg <= 0 || reps <= 0) return 0;
  if (reps === 1) return weightKg;
  return roundLoad(weightKg * (1 + reps / 30));
}

/** Meilleur 1RM estimé sur les séries de travail saisies d'un exercice. */
export function bestEstimated1RM(sessions: Session[], library: Exercise[], exerciseId: string): number | null {
  let best = 0;
  for (const s of playedSessions(sessions)) {
    s.plan!.items.forEach((it, k) => {
      const e = exerciseOf(it.exerciseId, library);
      if (it.exerciseId !== exerciseId || !has1RM(e)) return;
      for (const q of s.log![k] ?? []) {
        if (!q.done || q.warmup || !q.weightKg || !q.reps) continue;
        const est = estimated1RM(q.weightKg, q.reps);
        if (est > best) best = est;
      }
    });
  }
  return best > 0 ? best : null;
}

const PLATES_Q = [100, 80, 60, 40, 20, 10, 5]; // 25, 20, 15, 10, 5, 2.5, 1.25 kg en quarts de kilo.

/** Disques à charger par côté pour une charge totale sur barre de 20 kg. */
export function platesPerSide(weightKg: number, barKg = 20): number[] {
  if (weightKg <= barKg) return [];
  let remQ = Math.round(((weightKg - barKg) / 2) * 4);
  const out: number[] = [];
  for (const p of PLATES_Q) {
    while (remQ >= p) {
      out.push(p / 4);
      remQ -= p;
    }
  }
  return remQ === 0 ? out : [];
}

/** Texte lisible des disques à charger par côté sur une barre olympique de 20 kg. */
export function platesLabel(weightKg: number, barKg = 20): string | null {
  if (weightKg < barKg) return null;
  if (weightKg === barKg) return `Barre à vide (${barKg} kg)`;
  const plates = platesPerSide(weightKg, barKg);
  if (!plates.length) return null;
  return `Par côté (barre ${barKg} kg) : ${plates.map((p) => String(p).replace(".", ",")).join(" + ")} kg`;
}

/* ---------- Charges de départ ---------- */

export type Level = "debutant" | "intermediaire" | "confirme";

export const LEVELS: [Level, string, string][] = [
  ["debutant", "Débutant", "Moins de six mois de salle, ou une longue coupure."],
  ["intermediaire", "Intermédiaire", "Tu connais les mouvements et tes charges."],
  ["confirme", "Confirmé", "Plusieurs années régulières."],
];

const FACTOR: Record<Level, number> = { debutant: 0.5, intermediaire: 1, confirme: 1.4 };

const refOf = (library: Exercise[]) => new Map(library.filter((e) => e.refKg).map((e) => [e.id, e]));

/** Charge de référence au niveau voulu : un débutant soulève moins, ou reçoit plus d'aide. */
function atLevel(e: Exercise, factor: number): number {
  const w = e.assisted ? e.refKg! / factor : e.refKg! * factor;
  if (e.equipment !== "Kettlebell") return roundLoad(w);
  // Une kettlebell ne se règle pas : le poids le plus proche qui existe.
  const step = loadStep(e, w);
  return Math.max(step, Math.round(w / step) * step);
}
/** Le niveau que dit une charge, par rapport à la référence. */
const levelOf = (e: Exercise, w: number) => (e.assisted ? e.refKg! / w : w / e.refKg!);

/** Charges des séances types selon le niveau, à partir des charges de référence de la bibliothèque (niveau intermédiaire). */
export function scaleTemplates(templates: Template[], library: Exercise[], level: Level): Template[] {
  const ref = refOf(library);
  return templates.map((t) => ({
    ...t,
    items: t.items.map((it) => {
      const base = ref.get(it.exerciseId);
      return base && it.weightKg != null ? { ...it, weightKg: level === "intermediaire" ? base.refKg! : atLevel(base, FACTOR[level]) } : it;
    }),
  }));
}

/**
 * Recale toutes les séances types à partir d'une charge connue (« j'ai fait 30 kg au développé couché ») :
 * les charges de référence donnent les rapports entre exercices. Renvoie null sans repère pour cet exercice.
 */
export function calibrateTemplates(templates: Template[], library: Exercise[], exerciseId: string, weightKg: number): Template[] | null {
  const ref = refOf(library);
  const base = ref.get(exerciseId);
  if (!base) return null;
  const factor = Math.min(3, Math.max(0.15, levelOf(base, weightKg)));
  return templates.map((t) => ({
    ...t,
    items: t.items.map((it) => {
      const r = ref.get(it.exerciseId);
      if (!r || it.weightKg == null) return it;
      return { ...it, weightKg: it.exerciseId === exerciseId ? Math.round(weightKg * 2) / 2 : atLevel(r, factor) };
    }),
  }));
}

/**
 * Où en sont les charges d'un compte par rapport à la référence : la médiane des rapports charge / référence
 * de ses séances types (0,5 pour un débutant, 1 pour un intermédiaire). Sert à régler un programme ajouté.
 */
export function loadFactor(templates: Template[], library: Exercise[]): number {
  const ref = refOf(library);
  const ratios = templates
    .flatMap((t) => t.items)
    .filter((it) => it.weightKg && ref.get(it.exerciseId))
    .map((it) => levelOf(ref.get(it.exerciseId)!, it.weightKg!))
    .sort((x, y) => x - y);
  if (!ratios.length) return FACTOR.debutant;
  return Math.min(2, Math.max(0.25, ratios[Math.floor(ratios.length / 2)]!));
}

/** Applique un rapport aux charges de référence (programme ajouté à un compte existant). */
export function scaleByFactor(templates: Template[], library: Exercise[], factor: number): Template[] {
  const ref = refOf(library);
  return templates.map((t) => ({
    ...t,
    items: t.items.map((it) => {
      const base = ref.get(it.exerciseId);
      return base && it.weightKg != null ? { ...it, weightKg: atLevel(base, factor) } : it;
    }),
  }));
}

/**
 * Exercice qui entre dans une séance (ajout, remplacement) : la charge part de la référence de l'exercice,
 * au niveau du compte, plutôt que d'une valeur arbitraire. Sans référence : le réglage par défaut.
 */
export function startItem(e: Exercise, factor: number): PlanItem {
  const base = defaultItem(e);
  return e.kind === "force" && e.refKg ? { ...base, weightKg: atLevel(e, factor) } : base;
}
