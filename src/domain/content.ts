import { weekday } from "./dates";
import { capitalize, formatDuration } from "./format";
import type { Exercise, Movement, Muscle, PlanItem, ProgramDay, Session, SessionPlan, SetLog, Template } from "./types";

/** Contenu des séances : séances types, séance proposée par le coach, saisie et récapitulatif. */

export const MUSCLES: Muscle[] = ["Pectoraux", "Dos", "Trapèzes", "Lombaires", "Épaules", "Biceps", "Triceps", "Avant-bras", "Quadriceps", "Ischios", "Fessiers", "Adducteurs", "Mollets", "Abdos", "Cardio"];
/** Petits groupes, déjà travaillés par les grands mouvements : un oubli n'y mérite pas de reproche. */
export const SMALL_MUSCLES: Muscle[] = ["Trapèzes", "Lombaires", "Avant-bras", "Adducteurs"];
export const EQUIPMENTS: Exercise["equipment"][] = ["Barre", "Haltères", "Machine", "Poulie", "Kettlebell", "Élastique", "Sangles", "Poids du corps", "Cardio"];
/** Familles de mouvement, dans l'ordre des filtres. */
export const MOVEMENTS: Movement[] = ["Pousser", "Pousser en haut", "Tirer", "Tirer d'en haut", "Squat", "Fente", "Charnière", "Isolation", "Gainage", "Rotation", "Porter", "Explosif", "Mobilité", "Cardio"];

/** « 62,5 kg », « 61,25 kg » : au quart de kilo, comme les plus petits disques. */
export function kg(w: number): string {
  return `${(Math.round(w * 100) / 100).toString().replace(".", ",")} kg`;
}

type Load = Pick<Exercise, "assisted"> & Partial<Pick<Exercise, "equipment">>;
const band = (e: Load) => e.equipment === "Élastique";

/** « 62,5 kg », « 30 kg d'aide » quand la charge soulage, « poids du corps », « à l'élastique » ou « sans aide » à zéro. */
export const loadText = (e: Load, w: number): string => (w ? (e.assisted ? `${kg(w)} d'aide` : kg(w)) : e.assisted ? "sans aide" : band(e) ? "à l'élastique" : "poids du corps");

/** « à 60 kg », « avec 30 kg d'aide », « au poids du corps », « sans aide » */
export const withLoad = (e: Load, w: number): string => (w ? (e.assisted ? `avec ${loadText(e, w)}` : `à ${kg(w)}`) : e.assisted ? "sans aide" : band(e) ? "à l'élastique" : "au poids du corps");

/** Vrai si `a` est plus dur que `b` : plus lourd, ou avec moins d'aide. */
export const isHarder = (e: Load, a: number, b: number): boolean => (e.assisted ? a < b : a > b);

/** La charge la plus dure d'une liste. */
export const hardestOf = (e: Load, list: number[]): number => list.reduce((m, w) => (isHarder(e, w, m) ? w : m));

export function exercisesLabel(n: number): string {
  return `${n} exercice${n > 1 ? "s" : ""}`;
}

const unknown = (id: string): Exercise => ({ id, name: "Exercice supprimé", muscle: "Cardio", secondary: [], equipment: "Poids du corps", kind: "force", level: 1, tip: "" });

/** Un index par bibliothèque : l'historique cherche des milliers de fois dans plus de sept cents exercices. */
const indexes = new WeakMap<Exercise[], Map<string, Exercise>>();

export function exerciseOf(id: string, library: Exercise[]): Exercise {
  let index = indexes.get(library);
  if (!index || index.size !== library.length) indexes.set(library, (index = new Map(library.map((e) => [e.id, e]))));
  return index.get(id) ?? unknown(id);
}

/** Étirements et mobilité : ils préparent, ils ne comptent pas dans le volume d'un muscle. */
export const isMobility = (e: Pick<Exercise, "move">): boolean => e.move === "Mobilité";

/** Dose : « 4 × 8 · 60 kg », « 3 × 10 par côté · 14 kg », « 3 × 45 s », « 15 min · modéré ». */
export function dose(item: PlanItem, e: Exercise): string {
  if (e.kind === "cardio") return `${item.minutes ?? 15} min · ${(item.intensity ?? "Modéré").toLowerCase()}`;
  const each = e.sides ? " par côté" : "";
  if (e.kind === "temps") return `${item.sets ?? 3} × ${item.seconds ?? 45} s${each}`;
  return `${item.sets ?? 3} × ${item.reps ?? 10}${each}${item.weightKg ? ` · ${loadText(e, item.weightKg)}` : ""}`;
}

/** Durée estimée : 3 min par série de force, 1 min 30 par série chronométrée, le cardio à sa durée. Arrondie à 5 min. */
export function estimatedDuration(items: PlanItem[], library: Exercise[]): string {
  let m = 0;
  for (const it of items) {
    const k = exerciseOf(it.exerciseId, library).kind;
    m += k === "cardio" ? (it.minutes ?? 15) : k === "temps" ? (it.sets ?? 3) * 1.5 : (it.sets ?? 3) * 3;
  }
  return formatDuration(Math.max(5, Math.round(m / 5) * 5));
}

/** Muscles principaux d'une liste d'exercices, dans l'ordre d'apparition. */
export function musclesOf(items: PlanItem[], library: Exercise[]): string {
  const out: string[] = [];
  for (const it of items) {
    const e = exerciseOf(it.exerciseId, library);
    const m = isMobility(e) ? "Mobilité" : e.muscle;
    if (!out.includes(m)) out.push(m);
  }
  return out.length ? capitalize(out.join(", ").toLowerCase()) : "Aucun muscle";
}

/** Une charge se règle-t-elle ? À l'élastique et aux sangles, non : on compte les répétitions. */
export const takesLoad = (e: Exercise): boolean => e.kind === "force" && !band(e) && e.equipment !== "Sangles";

/** Matériel où l'on part sans charge, ou avec celle de l'exercice (lest, kettlebell), pas avec 20 kg. */
const OWN_LOAD: Exercise["equipment"][] = ["Poids du corps", "Élastique", "Sangles", "Kettlebell"];

/** Exercice ajouté à une séance : 3 × 10 à 20 kg (au poids du corps : sans charge), 3 × 45 s (2 × 30 s en mobilité), ou 15 min modéré. */
export function defaultItem(e: Exercise): PlanItem {
  if (e.kind === "cardio") return { exerciseId: e.id, minutes: 15, intensity: "Modéré" };
  if (e.kind === "temps") return isMobility(e) ? { exerciseId: e.id, sets: 2, seconds: 30 } : { exerciseId: e.id, sets: 3, seconds: 45 };
  return { exerciseId: e.id, sets: 3, reps: 10, weightKg: OWN_LOAD.includes(e.equipment) ? (e.refKg ?? 0) : 20 };
}

export type PlanSource = NonNullable<SessionPlan["source"]>;

export interface ProposedPlan extends SessionPlan {
  source: PlanSource;
}

/**
 * Séance proposée pour un jour : la séance type rattachée, avec l'objectif du jour de chaque exercice (`adjust`).
 * L'objectif se calcule sur l'appareil : sans IA, la séance s'appelle « séance type », les objectifs restent.
 */
export function planOf(
  s: Session,
  program: ProgramDay[],
  templates: Template[],
  adjust: (it: PlanItem) => PlanItem,
  coachAvailable: boolean,
): ProposedPlan | null {
  if (s.plan) return { ...s.plan, source: s.plan.source ?? "type" };
  if (s.extra && !s.templateId) return null;
  const tplId = s.templateId ?? program.find((p) => p.weekday === weekday(s.date))?.templateId;
  const tpl = templates.find((t) => t.id === tplId);
  if (!tpl) return null;
  return {
    templateId: tpl.id,
    name: tpl.name,
    accepted: false,
    source: coachAvailable ? "coach" : "type",
    items: tpl.items.map(adjust),
  };
}

/** État de préparation : « Proposée par le coach », « Séance type », « Acceptée », « Proposition ajustée », « Choisie par toi ». */
export function planState(p: ProposedPlan): string {
  if (!p.accepted) return p.source === "coach" ? "Proposée par le coach" : "Séance type";
  if (p.source === "coach+") return "Proposition ajustée";
  if (p.source === "moi") return "Choisie par toi";
  return "Acceptée";
}

/** Phrases des ajustements : « Développé couché : 62,5 kg au lieu de 60 kg. 4 × 8 tenues… ». */
export function adjustmentNotes(p: SessionPlan, library: Exercise[]): string[] {
  return p.items
    .filter((i) => i.why && i.previousWeightKg != null && i.weightKg != null)
    .map((i) => {
      const e = exerciseOf(i.exerciseId, library);
      return `${e.name} : ${loadText(e, i.weightKg!)} au lieu de ${i.previousWeightKg ? kg(i.previousWeightKg) : loadText(e, 0)}. ${i.why}.`;
    });
}

/** Saisie préremplie : une ligne par série (le cardio en une seule). */
export function initialLog(p: SessionPlan, library: Exercise[], done = false): SetLog[][] {
  return p.items.map((it) => {
    const k = exerciseOf(it.exerciseId, library).kind;
    if (k === "cardio") return [{ minutes: it.minutes ?? 15, done }];
    return Array.from({ length: it.sets ?? 3 }, () => (k === "temps" ? { seconds: it.seconds ?? 45, done } : { reps: it.reps ?? 10, weightKg: it.weightKg ?? 0, done }));
  });
}

/** Séries par muscle : le muscle principal compte une série, chaque secondaire une demi. La mobilité ne compte pas. */
export function muscleCounts(items: PlanItem[], library: Exercise[], log?: SetLog[][]): Record<string, number> {
  const cnt: Record<string, number> = {};
  items.forEach((it, i) => {
    const e = exerciseOf(it.exerciseId, library);
    if (isMobility(e)) return;
    const n = log ? (log[i] ?? []).filter((q) => q.done && !q.warmup).length : e.kind === "cardio" ? 1 : (it.sets ?? 3);
    if (!n) return;
    cnt[e.muscle] = (cnt[e.muscle] ?? 0) + n;
    for (const m of e.secondary) cnt[m] = (cnt[m] ?? 0) + n / 2;
  });
  return cnt;
}

/** Une charge plus dure que tout ce qui a été tenu avant. Sans historique, pas de record. */
export function isRecord(e: Load, weight: number, before: number[] = []): boolean {
  const known = e.assisted ? before : before.filter((w) => w > 0);
  return known.length > 0 && isHarder(e, weight, hardestOf(e, known));
}

/** L'objectif est atteint quand toutes les séries prévues y sont, à la charge visée ou plus dur. L'échauffement ne compte pas. */
export function goalReached(e: Exercise, it: PlanItem, log: SetLog[]): boolean {
  const g = it.goal;
  if (!g) return false;
  const ok = log.filter(
    (q) => q.done && !q.warmup && (g.seconds != null ? (q.seconds ?? 0) >= g.seconds : (q.reps ?? 0) >= (g.reps ?? 0) && !isHarder(e, g.weightKg ?? 0, q.weightKg ?? 0)),
  );
  return ok.length >= g.sets;
}

export interface Recap {
  name: string;
  done: number;
  total: number;
  volume: number;
  records: { exerciseId: string; name: string; weight: number; previous: number }[];
  /** `reached` : objectif du jour atteint ou non ; absent quand l'exercice n'en avait pas. */
  items: { exercise: Exercise; summary: string; skipped: boolean; reached?: boolean }[];
  goals: { reached: number; total: number };
  counts: Record<string, number>;
  /** Muscles du plus au moins travaillé, hors cardio. */
  order: string[];
}

/** Récapitulatif : séries faites, volume, charges jamais atteintes, muscles travaillés. */
export function recap(p: SessionPlan, log: SetLog[][], library: Exercise[], best: Record<string, number[]>): Recap {
  let done = 0;
  let total = 0;
  let volume = 0;
  const records: Recap["records"] = [];
  const items = p.items.map((it, i) => {
    const e = exerciseOf(it.exerciseId, library);
    const l = log[i] ?? [];
    const d = l.filter((q) => q.done);
    // L'échauffement prépare les séries, il n'en est pas une.
    done += d.filter((q) => !q.warmup).length;
    total += l.filter((q) => !q.warmup).length;
    let summary = "Passé";
    if (d.length) {
      if (e.kind === "cardio") summary = `${d[0]!.minutes} min · ${(it.intensity ?? "Modéré").toLowerCase()}`;
      else if (e.kind === "temps") summary = `${d.length} × ${d[0]!.seconds} s`;
      else {
        const work = d.filter((q) => !q.warmup);
        if (!work.length) {
          summary = `${d.length} série${d.length > 1 ? "s" : ""} d'échauffement`;
        } else {
          const w = (q: SetLog) => q.weightKg ?? 0;
          const top = work.reduce((m, q) => (isHarder(e, w(q), w(m)) || (w(q) === w(m) && (q.reps ?? 0) > (m.reps ?? 0)) ? q : m), work[0]!);
          // Une aide n'est pas un poids soulevé : elle reste hors du volume.
          if (!e.assisted) for (const q of work) volume += (q.reps ?? 0) * w(q);
          summary = `${work.length} série${work.length > 1 ? "s" : ""} · ${top.reps} × ${loadText(e, w(top))}`;
          if (isRecord(e, w(top), best[e.id])) records.push({ exerciseId: e.id, name: e.name, weight: w(top), previous: hardestOf(e, best[e.id]!) });
        }
      }
    }
    return { exercise: e, summary, skipped: !d.length, ...(it.goal ? { reached: goalReached(e, it, l) } : {}) };
  });
  const counts = muscleCounts(p.items, library, log);
  const order = Object.keys(counts)
    .filter((m) => m !== "Cardio")
    .sort((a, b) => counts[b]! - counts[a]!);
  const judged = items.filter((x) => x.reached !== undefined);
  return { name: p.name, done, total, volume, records, items, goals: { reached: judged.filter((x) => x.reached).length, total: judged.length }, counts, order };
}

/** « 1 450 kg » */
export function formatVolume(v: number): string {
  return `${Math.round(v).toString().replace(/\B(?=(\d{3})+$)/g, " ")} kg`;
}

/** Minuscules sans accents : pour comparer ce qui est tapé et ce qui est écrit. */
export const plain = (t: string) =>
  t
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");

/** Surnoms, abréviations et noms anglais courants en salle, par exercice de la bibliothèque. */
export const NICKNAMES: Record<string, string[]> = {
  dc: ["bench press", "bench", "dc"],
  dib: ["incline bench", "di", "developpe incline"],
  sdtc: ["deadlift", "souleve de terre", "sdt"],
  sdt: ["rdl", "roumain"],
  dm: ["ohp", "overhead press", "militaire"],
  tr: ["pull up", "pull ups", "pullup", "pullups", "traction"],
  trs: ["chin up", "chin ups", "chinup", "chinups"],
  tv: ["lat pulldown", "tirage vertical"],
  th: ["seated row", "tirage horizontal"],
  rb: ["barbell row", "rowing barre"],
  pr: ["leg press", "presse"],
  bss: ["bulgarian", "bulgare"],
  ht: ["hip thrust"],
  fp: ["face pull", "facepull"],
  pd: ["pec deck", "pecdeck", "papillon", "butterfly"],
  baf: ["skull crusher", "skullcrusher", "barre au front"],
  cm: ["hammer curl", "marteau"],
  cez: ["ez curl", "barre ez"],
  cbay: ["bayesian"],
  nor: ["nordic"],
  pal: ["pallof"],
  sled: ["sled", "traineau"],
  box: ["box jump"],
  trl: ["weighted pull up", "traction lestee"],
  mup: ["muscle up"],
  rse: ["seal row"],
  ren: ["renegade row", "renegade"],
  hir: ["high row"],
  shr: ["haussement d epaules", "shrug"],
  sus: ["dead hang"],
  rhy: ["reverse hyper", "reverse hyperextension"],
  lomb: ["hyperextension", "back extension"],
  zpr: ["z press"],
  hsp: ["handstand push up", "hspu", "poirier"],
  pike: ["pike push up"],
  ouel: ["band pull apart", "pull apart"],
  dso: ["floor press"],
  hex: ["hex press", "squeeze press"],
  pomar: ["archer push up"],
  cpb: ["preacher curl", "larry scott"],
  cph: ["high cable curl"],
  dipl: ["weighted dips"],
  exc: ["bodyweight skull crusher"],
  fpo: ["wrist curl"],
  epo: ["reverse wrist curl"],
  prs: ["pronation supination"],
  rou: ["wrist roller"],
  pin: ["plate pinch", "pinch"],
  fw: ["farmer walk", "farmer s walk"],
  val: ["suitcase carry"],
  sqbx: ["box squat"],
  sqov: ["overhead squat"],
  sqsp: ["spanish squat"],
  sqpis: ["pistol"],
  sqsa: ["jump squat"],
  fela: ["lateral lunge", "side lunge"],
  stp: ["step up", "step ups"],
  stpd: ["step down"],
  ghr: ["ghr", "ghd", "glute ham"],
  lcg: ["sliding leg curl"],
  kbq: ["donkey kick"],
  clam: ["clamshell", "coquillage"],
  mlat: ["monster walk", "lateral band walk"],
  frog: ["frog pumps"],
  cos: ["cossack", "cossack squat"],
  cop: ["copenhagen", "copenhagen plank"],
  add: ["adductor"],
  abd: ["abductor"],
  moan: ["donkey calf raise"],
  mo: ["calf raise"],
  tib: ["tibialis raise", "tibialis"],
  crv: ["bicycle crunch"],
  crin: ["reverse crunch"],
  vup: ["v up", "v ups"],
  ttb: ["toes to bar", "t2b"],
  ess: ["windshield wipers"],
  tou: ["shoulder taps"],
  cmd: ["plank up down", "planche commando"],
  flat: ["side bend"],
  our: ["bear crawl"],
  epj: ["clean and jerk", "clean jerk"],
  epp: ["power clean"],
  arr: ["snatch"],
  jete: ["split jerk", "jerk"],
  tir: ["clean pull"],
  arh: ["dumbbell snatch"],
  kbs: ["swing"],
  kbcl: ["kettlebell clean"],
  kbsn: ["kettlebell snatch"],
  rgo: ["gorilla row"],
  tgu: ["turkish get up", "tgu"],
  moul: ["windmill"],
  mbm: ["wall ball", "wall balls"],
  mbs: ["slam ball", "slam balls"],
  gen: ["high knees"],
  pat: ["skater jumps", "skaters"],
  cou: ["footing", "jogging", "running"],
  boxe: ["punching bag", "boxe"],
};
const ALIASES: [RegExp, string][] = Object.entries(NICKNAMES).map(([id, names]) => [new RegExp(`\\b(${names.join("|").replace(/ /g, "[\\s-]?")})\\b`), id]);

/** Autres mots pour un groupe musculaire. */
const MUSCLE_WORDS: Partial<Record<Muscle, string>> = {
  Pectoraux: "poitrine torse",
  Dos: "dorsaux",
  Lombaires: "bas dos",
  "Avant-bras": "poignets prise grip",
  Adducteurs: "cuisses jambes interieur",
  Épaules: "deltoides",
  Quadriceps: "cuisses jambes",
  Ischios: "cuisses jambes",
  Fessiers: "fesses",
  Mollets: "jambes",
  Abdos: "abdominaux ventre",
};
/** Autres mots pour un matériel ou une famille. */
const OTHER_WORDS: Record<string, string> = {
  Sangles: "trx suspension",
  Machine: "guidee smith",
  Poulie: "cable",
  Élastique: "bande",
  "Poids du corps": "sans materiel maison",
  Mobilité: "etirement etirements stretching souplesse echauffement",
  Explosif: "halterophilie crossfit saut",
};

const tokens = (t: string) => plain(t).split(/[^a-z0-9]+/).filter(Boolean);
/** « épaules » trouve « épaule », et l'inverse. */
const singular = (w: string) => (w.length > 3 ? w.replace(/[sx]$/, "") : w);

/**
 * Recherche d'exercices : par nom, surnom, muscle ou matériel, sans accents, dans n'importe quel ordre, même à moitié tapé.
 * Le nom passe avant le surnom, puis le muscle et le matériel. Rien de tapé : toute la liste.
 */
export function searchExercises(library: Exercise[], query: string): Exercise[] {
  // « haussement d'épaules », « rowing à l'haltère » : la lettre élidée ne cherche rien.
  const words = tokens(query).filter((w) => w !== "d" && w !== "l").map(singular);
  if (!words.length) return library;
  const starts = (list: string[], w: string) => list.some((x) => x.startsWith(w));
  const ranked: { e: Exercise; rank: number }[] = [];
  for (const e of library) {
    const name = tokens(e.name);
    // Le mouvement 3D porte le nom anglais de l'exercice : « leg press », « lat pulldown » le trouvent aussi.
    const nick = tokens(`${(NICKNAMES[e.id] ?? []).join(" ")} ${e.motion ?? ""}`);
    const rest = tokens(`${e.muscle} ${MUSCLE_WORDS[e.muscle] ?? ""} ${e.equipment} ${OTHER_WORDS[e.equipment] ?? ""} ${e.move ?? ""} ${OTHER_WORDS[e.move ?? ""] ?? ""}`);
    if (!words.every((w) => starts(name, w) || starts(nick, w) || starts(rest, w))) continue;
    const inName = words.every((w) => starts(name, w));
    ranked.push({ e, rank: inName ? (name[0]!.startsWith(words[0]!) ? 0 : 1) : words.every((w) => starts(name, w) || starts(nick, w)) ? 2 : words.every((w) => starts(name, w) || starts(rest, w)) ? 3 : 4 });
  }
  return ranked.sort((a, b) => a.rank - b.rank).map((x) => x.e);
}

/** Mots d'un texte qui désignent un matériel ou une famille : « aux sangles », « un étirement », « à la maison ». */
function themesOf(text: string): (e: Exercise) => boolean {
  // « mon poids », « tout le corps » ne parlent pas de matériel.
  const said = new Set(tokens(text).filter((w) => w.length > 3 && !["poids", "corps", "sans"].includes(w)).map(singular));
  const names = [...new Set([...EQUIPMENTS, ...MOVEMENTS])].filter((n) => tokens(`${n} ${OTHER_WORDS[n] ?? ""}`).some((w) => w.length > 3 && said.has(singular(w))));
  return (e) => names.includes(e.equipment) || (!!e.move && names.includes(e.move));
}

/**
 * La bibliothèque telle que le coach la reçoit : elle est trop longue pour une demande. D'abord ses exercices et ceux dont il
 * parle (`first`), puis les siens, ceux qui répondent à la question (matériel, famille), et les classiques.
 */
export function shortList(library: Exercise[], first: Set<string>, text = "", max = 400): Exercise[] {
  const themed = themesOf(text);
  const rank = (e: Exercise) => (first.has(e.id) ? 0 : e.own ? 1 : themed(e) ? 2 : e.classic ? 3 : 4);
  return library
    .map((e, i) => ({ e, i, r: rank(e) }))
    .filter((x) => x.r < 4)
    .sort((a, b) => a.r - b.r || a.i - b.i)
    .slice(0, max)
    .map((x) => x.e);
}

/** Tous les exercices mentionnés dans un texte (par nom exact ou alias de salle), triés du plus précis au plus court. */
export function exercisesMentioned(text: string, library: Exercise[]): Exercise[] {
  const t = plain(text);
  const byId = new Map<string, { e: Exercise; score: number }>();
  for (const e of library) {
    const name = plain(e.name);
    // « tractions » se dit aussi « traction », « pompes » « pompe ».
    const hit = t.includes(name) || (name.endsWith("s") && !name.includes(" ") && t.includes(name.slice(0, -1)));
    if (hit) byId.set(e.id, { e, score: e.name.length + 100 });
  }
  for (const [re, id] of ALIASES) {
    if (re.test(t) && !byId.has(id)) {
      const e = exerciseOf(id, library);
      if (e.motion) byId.set(id, { e, score: e.name.length });
    }
  }
  return [...byId.values()].sort((a, b) => b.score - a.score).map((x) => x.e);
}

/** L'exercice dont le nom apparaît dans une phrase (« comment faire un squat ? »). Le nom le plus long l'emporte. */
export function exerciseNamed(text: string, library: Exercise[]): Exercise | null {
  return exercisesMentioned(text, library)[0] ?? null;
}

/** Monte (-1) ou descend (+1) un exercice dans la liste ; au bord, rien ne bouge. */
export function moveItem<T>(items: T[], index: number, dir: -1 | 1): T[] {
  const to = index + dir;
  if (index < 0 || index >= items.length || to < 0 || to >= items.length) return items;
  const out = items.slice();
  [out[index], out[to]] = [out[to]!, out[index]!];
  return out;
}

/**
 * Pas d'une charge, partout le même : boutons − / +, progression, allègement, échauffement.
 * Celui réglé pour l'exercice ; sinon 1 kg aux haltères et sous 10 kg aux machines et poulies, 4 kg aux kettlebells, 2,5 kg ailleurs.
 */
export const loadStep = (e: Exercise, w: number): number => e.step ?? (e.equipment === "Kettlebell" ? 4 : e.equipment === "Haltères" || (w < 10 && (e.equipment === "Machine" || e.equipment === "Poulie")) ? 1 : 2.5);
/** Clé d'un pas de charge qui vaut pour tout un matériel (« les haltères vont de 2 en 2 »), dans `CoachSettings.steps`. */
export const stepKey = (equipment: string): string => `materiel:${equipment}`;

/** Pas proposés au réglage : les kettlebells vont par 2, 4 ou 8 kg, le reste suit les disques et les haltères. */
export const stepChoices = (e: Exercise): number[] => (e.equipment === "Kettlebell" ? [1, 2, 4, 8] : [1, 1.25, 2, 2.5, 5, 10]);

/** Au-delà, c'est une faute de frappe : la même limite à la main et par le coach. */
export const MAX_LOAD = 400;
const boundLoad = (w: number) => Math.min(MAX_LOAD, Math.max(0, w));
/** Bouton « + » ou « − » d'une charge. */
export const bumpLoad = (e: Exercise, w: number, dir: 1 | -1): number => boundLoad(w + dir * loadStep(e, dir < 0 ? w - 0.01 : w));
/** Charge tapée au clavier, au quart de kilo. */
export const typedLoad = (n: number): number => boundLoad(Math.round(n * 4) / 4);
