import { muscleCounts, MUSCLES, SMALL_MUSCLES } from "./content";
import { addDays, daysBetween, weekStart } from "./dates";
import { formatDayMonth } from "./format";
import type { Exercise, IsoDate, Measure, MeasureKey, Muscle, Session, Template } from "./types";

/**
 * Le physique : volume par muscle, mesures du corps, photos avant et après.
 * Tout est facultatif, sans jugement (« plus lourd » n'est ni bien ni mal), et ne part jamais à l'IA.
 */

/* ---------- Volume par muscle ---------- */

/** Repère pour prendre du muscle : environ 10 séries par semaine et par muscle (ACSM 2026). Un repère, pas une obligation. */
export const WEEK_SETS = 10;

/** Séries par muscle des séances tenues, sur la semaine qui commence à `monday`. */
export function weekSets(sessions: Session[], templates: Template[], library: Exercise[], monday: IsoDate): Record<string, number> {
  const next = addDays(monday, 7);
  const counts: Record<string, number> = {};
  for (const s of sessions) {
    if (s.status !== "terminee" || s.date < monday || s.date >= next) continue;
    const items = s.plan?.items ?? templates.find((t) => t.id === s.templateId)?.items ?? [];
    for (const [m, n] of Object.entries(muscleCounts(items, library, s.plan ? s.log : undefined))) counts[m] = (counts[m] ?? 0) + n;
  }
  return counts;
}

/**
 * L'habitude : la moyenne des semaines entraînées parmi les 4 dernières complètes. Une semaine sans séance
 * (vacances, maladie) ne compte pas : ici on regarde l'équilibre entre les muscles, pas l'assiduité.
 */
export function typicalSets(sessions: Session[], templates: Template[], library: Exercise[], today: IsoDate): { weeks: number; counts: Record<string, number> } | null {
  const monday = weekStart(today);
  const weeks = [1, 2, 3, 4].map((n) => weekSets(sessions, templates, library, addDays(monday, -7 * n))).filter((c) => Object.values(c).some((n) => n > 0));
  if (!weeks.length) return null;
  const counts: Record<string, number> = {};
  for (const w of weeks) for (const [m, n] of Object.entries(w)) counts[m] = (counts[m] ?? 0) + n / weeks.length;
  return { weeks: weeks.length, counts };
}

/** Les trois muscles les plus loin du repère. Les petits groupes et le cardio n'y figurent jamais. */
export function behindMuscles(counts: Record<string, number>): { muscle: Muscle; sets: number }[] {
  return MUSCLES.filter((m) => m !== "Cardio" && !SMALL_MUSCLES.includes(m))
    .map((muscle) => ({ muscle, sets: Math.round(counts[muscle] ?? 0) }))
    .filter((x) => x.sets < WEEK_SETS)
    .sort((a, b) => a.sets - b.sets)
    .slice(0, 3);
}

/* ---------- Mesures ---------- */

export interface MeasureKind {
  key: MeasureKey;
  label: string;
  unit: "kg" | "cm";
  min: number;
  max: number;
  /** Où passer le mètre, pour mesurer pareil à chaque fois. */
  how: string;
}

export const MEASURES: MeasureKind[] = [
  { key: "poids", label: "Poids", unit: "kg", min: 30, max: 300, how: "Le matin, à jeun, toujours sur la même balance." },
  { key: "taille", label: "Tour de taille", unit: "cm", min: 40, max: 200, how: "Au niveau du nombril, ventre relâché." },
  { key: "epaules", label: "Épaules", unit: "cm", min: 60, max: 200, how: "Au plus large, bras le long du corps." },
  { key: "poitrine", label: "Poitrine", unit: "cm", min: 50, max: 200, how: "Au plus large, après avoir soufflé." },
  { key: "bras", label: "Bras", unit: "cm", min: 15, max: 80, how: "Contracté, au plus large. Toujours le même." },
  { key: "cuisses", label: "Cuisse", unit: "cm", min: 25, max: 120, how: "À mi-hauteur, jambe relâchée. Toujours la même." },
  { key: "hanches", label: "Hanches", unit: "cm", min: 50, max: 200, how: "Au plus large, pieds joints." },
  { key: "mollets", label: "Mollet", unit: "cm", min: 15, max: 80, how: "Au plus large, debout. Toujours le même." },
];

export const measureKind = (key: MeasureKey): MeasureKind => MEASURES.find((m) => m.key === key)!;

const num = (n: number) => (Math.round(n * 10) / 10).toString().replace(".", ",");
export const measureText = (key: MeasureKey, value: number): string => `${num(value)} ${measureKind(key).unit}`;

/** « 78,4 », « 78.4 kg » : au dixième. Vide : null. Illisible : NaN. */
export function parseMeasure(key: MeasureKey, raw: string): number | null {
  const text = raw.trim().toLowerCase().replace(measureKind(key).unit, "").replace(",", ".").trim();
  return text ? Math.round(Number(text) * 10) / 10 : null;
}

export function measureError(key: MeasureKey, raw: string): string | null {
  const v = parseMeasure(key, raw);
  if (v === null) return null;
  const { min, max, unit } = measureKind(key);
  if (Number.isNaN(v)) return `Un nombre, par exemple ${key === "poids" ? 75 : key === "bras" || key === "mollets" ? 35 : 80}.`;
  return v < min || v > max ? `Entre ${min} et ${max} ${unit}.` : null;
}

/**
 * Enregistre les mesures d'un jour. Le même jour ressaisi se complète. En correction (`editing`), la ligne prend
 * exactement ce qui est saisi : un champ vidé disparaît, et une date changée la déplace.
 */
export function withMeasure(list: Measure[], entry: Pick<Measure, "date" | "values">, editing?: string): Measure[] {
  const rest = list.filter((m) => m.id !== editing);
  const same = rest.find((m) => m.date === entry.date);
  const values = { ...same?.values, ...entry.values };
  const out = rest.filter((m) => m !== same);
  if (Object.keys(values).length) out.push({ id: `m-${entry.date}`, date: entry.date, values });
  return out.sort((a, b) => a.date.localeCompare(b.date));
}

export interface MeasurePoint {
  date: IsoDate;
  value: number;
}

/** Une mesure dans le temps, de la plus ancienne à la plus récente. */
export function measureSeries(list: Measure[], key: MeasureKey, from: IsoDate = ""): MeasurePoint[] {
  return list
    .filter((m) => m.values[key] != null && m.date >= from)
    .map((m) => ({ date: m.date, value: m.values[key]! }))
    .sort((a, b) => a.date.localeCompare(b.date));
}

const dayOf = (date: IsoDate, ref: IsoDate) => `${formatDayMonth(date)}${date.slice(0, 4) === ref.slice(0, 4) ? "" : ` ${date.slice(0, 4)}`}`;

/** « + 0,8 kg depuis le 12 oct. » : un constat, jamais un avis. Il faut deux mesures. */
export function measureTrend(key: MeasureKey, points: MeasurePoint[]): string | null {
  const first = points[0];
  const last = points.at(-1);
  if (!first || !last || first === last) return null;
  const d = Math.round((last.value - first.value) * 10) / 10;
  const since = `depuis le ${dayOf(first.date, last.date)}`;
  return d ? `${d > 0 ? "+" : "−"} ${measureText(key, Math.abs(d))} ${since}` : `Stable ${since}`;
}

/* ---------- Photos ---------- */

export type Pose = "face" | "profil" | "dos";
export const POSES: { key: Pose; label: string }[] = [
  { key: "face", label: "Face" },
  { key: "profil", label: "Profil" },
  { key: "dos", label: "Dos" },
];
export const poseLabel = (p: Pose): string => POSES.find((x) => x.key === p)!.label;

type Shot = { id: string; date: IsoDate; pose: Pose };

/** Photos d'une pose, de la plus ancienne à la plus récente. */
export const photosOf = <T extends Shot>(list: T[], pose: Pose): T[] => list.filter((p) => p.pose === pose).sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));

/** La première et la dernière de la même pose. Il en faut deux, prises des jours différents. */
export function beforeAfter<T extends Shot>(list: T[], pose: Pose): { before: T; after: T } | null {
  const same = photosOf(list, pose);
  return same.length > 1 && same[0]!.date < same.at(-1)!.date ? { before: same[0]!, after: same.at(-1)! } : null;
}

/** « 5 semaines », « 8 mois » : le temps entre deux photos. */
export function gapText(from: IsoDate, to: IsoDate): string {
  const days = Math.abs(daysBetween(from, to));
  const months = Math.round(days / 30.44);
  if (days < 14) return `${days} ${days > 1 ? "jours" : "jour"}`;
  if (days < 60) return `${Math.round(days / 7)} semaines`;
  return months < 24 ? `${months} mois` : `${Math.floor(months / 12)} ans`;
}
