import { addDays, weekStart } from "./dates";
import { defaultItem, exerciseOf, hardestOf, isHarder, kg, withLoad } from "./content";
import type { Exercise, IsoDate, PlanItem, Session, SetLog, Template } from "./types";

/** Charges réelles : ce que les séances saisies disent des charges, des records et de la suite. */

interface Perf {
  date: IsoDate;
  sets: number;
  reps: number;
  /** Charge la plus dure tenue ce jour-là (la plus lourde, ou la plus petite aide). */
  weight: number;
  /** Toutes les séries prévues faites, aux répétitions prévues, à cette charge. */
  held: boolean;
  /** Répétitions réellement faites, série par série (hors échauffement). */
  doneReps: number[];
}

/** Séances terminées avec saisie, de la plus ancienne à la plus récente. */
const played = (sessions: Session[]) =>
  sessions.filter((s) => s.status === "terminee" && s.plan && s.log).sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));

function perfsOf(sessions: Session[], library: Exercise[]): Record<string, Perf[]> {
  const out: Record<string, Perf[]> = {};
  for (const s of played(sessions)) {
    s.plan!.items.forEach((it, k) => {
      const e = exerciseOf(it.exerciseId, library);
      if (e.kind !== "force") return;
      const log = s.log![k] ?? [];
      const work = log.filter((q) => !q.warmup);
      const done = work.filter((q) => q.done);
      if (!done.length) return;
      const weight = hardestOf(e, done.map((q) => q.weightKg ?? 0));
      const reps = it.reps ?? 10;
      const held = done.length === work.length && work.every((q) => (q.reps ?? 0) >= reps && !isHarder(e, weight, q.weightKg ?? 0));
      (out[it.exerciseId] ??= []).push({ date: s.date, sets: work.length, reps, weight, held, doneReps: done.map((q) => q.reps ?? 0) });
    });
  }
  return out;
}

/** La dernière séance jouée sur cet exercice : ses séries telles que saisies, et la note laissée. */
export function lastSets(sessions: Session[], exerciseId: string, exceptId?: string): { date: IsoDate; sets: SetLog[]; note?: string } | null {
  const list = played(sessions).filter((s) => s.id !== exceptId);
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

const stepOf = (e: Exercise, w: number) => (e.equipment === "Haltères" || w < 10 ? 1 : 2.5);

/** Un cran plus dur : plus lourd, ou avec moins d'aide. */
export function harderLoad(e: Exercise, w: number): number {
  const step = stepOf(e, w);
  return e.assisted ? Math.max(0, w - step) : w + step;
}

/** Environ `pct` % plus facile, toujours d'au moins un cran, jamais à zéro. */
export function easierLoad(e: Exercise, w: number, pct = 5): number {
  const step = stepOf(e, w);
  if (e.assisted) return w + Math.max(step, Math.round((w * pct) / 100 / step) * step);
  const next = Math.round((w * (1 - pct / 100)) / step) * step;
  return Math.max(Math.min(step, w), next < w ? next : w - step);
}

/**
 * Charge proposée pour la prochaine séance, par exercice (double progression) :
 * tout tenu deux séances de suite à la même charge → un cran plus dur ; deux séances incomplètes → environ 5 % de moins ;
 * sinon, la charge de la dernière séance.
 */
export function adjustmentsFrom(sessions: Session[], library: Exercise[]): Record<string, { weightKg: number; why: string }> {
  const out: Record<string, { weightKg: number; why: string }> = {};
  for (const [id, perfs] of Object.entries(perfsOf(sessions, library))) {
    const last = perfs.at(-1)!;
    const prev = perfs.at(-2);
    if (!last.weight) continue;
    const e = exerciseOf(id, library);
    const twice = prev && prev.weight === last.weight;
    if (twice && last.held && prev.held) {
      out[id] = { weightKg: harderLoad(e, last.weight), why: `${last.sets} × ${last.reps} tenues ${withLoad(e, last.weight)} deux séances de suite` };
    } else if (twice && !last.held && !prev.held) {
      out[id] = { weightKg: easierLoad(e, last.weight), why: `Séries incomplètes ${withLoad(e, last.weight)} deux séances de suite` };
    } else {
      out[id] = { weightKg: last.weight, why: "Ta charge de la dernière séance" };
    }
  }
  return out;
}

/**
 * Meilleure charge par exercice, semaine après semaine, jusqu'à la semaine précédant `monday`.
 * La série démarre à la première semaine saisie ; une semaine sans saisie reprend la précédente.
 */
export function loadsFromSessions(sessions: Session[], library: Exercise[], monday: IsoDate, weeks = 8): Record<string, number[]> {
  const out: Record<string, number[]> = {};
  for (const [id, perfs] of Object.entries(perfsOf(sessions, library))) {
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
  for (const [id, perfs] of Object.entries(perfsOf(sessions.filter((s) => s.id !== exceptId), library))) out[id] = [hardestOf(exerciseOf(id, library), perfs.map((p) => p.weight))];
  return out;
}

/** La dernière fois sur cet exercice, d'après ce qui a été fait : « 4 × 8 à 60 kg », « 3 × 7-8 à 60 kg ». */
export function lastPerf(sessions: Session[], library: Exercise[], exerciseId: string, exceptId?: string): { date: IsoDate; text: string } | null {
  const p = perfsOf(sessions.filter((s) => s.id !== exceptId), library)[exerciseId]?.at(-1);
  if (!p) return null;
  const lo = Math.min(...p.doneReps);
  const hi = Math.max(...p.doneReps);
  return { date: p.date, text: `${p.doneReps.length} × ${lo === hi ? lo : `${lo}-${hi}`}${p.weight ? ` ${withLoad(exerciseOf(exerciseId, library), p.weight)}` : ""}` };
}

/** Évolution d'une charge entre la première et la dernière valeur : « + 10 kg », « − 2,5 kg », « stable ». */
export function loadTrend(e: Exercise, series: number[]): { text: string; better: boolean } {
  const a = series[0] ?? 0;
  const b = series.at(-1) ?? 0;
  return { text: a === b ? "stable" : `${b > a ? "+" : "−"} ${kg(Math.abs(b - a))}`, better: isHarder(e, b, a) };
}

/** 1RM théorique (formule d'Epley), arrondi au pas standard. */
export function estimated1RM(weightKg: number, reps: number): number {
  if (weightKg <= 0 || reps <= 0) return 0;
  if (reps === 1) return weightKg;
  return roundLoad(weightKg * (1 + reps / 30));
}

/** Meilleur 1RM estimé sur les séries de travail saisies d'un exercice. */
export function bestEstimated1RM(sessions: Session[], library: Exercise[], exerciseId: string): number | null {
  let best = 0;
  for (const s of played(sessions)) {
    s.plan!.items.forEach((it, k) => {
      const e = exerciseOf(it.exerciseId, library);
      if (it.exerciseId !== exerciseId || e.kind !== "force" || e.assisted) return;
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
const atLevel = (e: Exercise, factor: number) => roundLoad(e.assisted ? e.refKg! / factor : e.refKg! * factor);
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
