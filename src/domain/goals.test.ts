import { describe, expect, it } from "vitest";
import { exercises } from "@/data/mock";
import { mk } from "./__fixtures__/session";
import { exerciseOf, goalReached } from "./content";
import { exerciseStats, goalTag, goalText, repsMax, stalledExercises, stalledText, stallOf, withGoal } from "./goals";
import { historyOf } from "./progression";
import type { Exercise, PlanItem, Session, SetLog } from "./types";

/** Séance terminée avec un seul exercice de force saisi : une valeur par série, 0 pour une série sautée. */
function played(date: string, exerciseId: string, weight: number | number[], reps: number[], planned = 8, extra: Partial<Session["plan"]> = {}): Session {
  const log: SetLog[] = reps.map((r, k) => ({ reps: r, weightKg: Array.isArray(weight) ? weight[k]! : weight, done: r > 0 }));
  return mk({ id: `s-${date}`, date, status: "terminee", plan: { name: "Haut", items: [{ exerciseId, sets: reps.length, reps: planned }], ...extra }, log: [log] });
}
/** Séance terminée avec un exercice tenu en secondes. */
const held = (date: string, seconds: number[], planned = 45): Session =>
  mk({ id: `s-${date}`, date, status: "terminee", plan: { name: "Gainage", items: [{ exerciseId: "ga", sets: seconds.length, seconds: planned }] }, log: [seconds.map((s) => ({ seconds: s, done: s > 0 }))] });

const next = (sessions: Session[], item: PlanItem, library: Exercise[] = exercises) => withGoal(item, historyOf(sessions, library), library);
const dc = (p: Partial<PlanItem> = {}): PlanItem => ({ exerciseId: "dc", sets: 4, reps: 8, weightKg: 60, ...p });

describe("fourchette de répétitions", () => {
  it("5 reste de la force, 8 devient 8 à 10, 12 devient 12 à 15", () => {
    expect([3, 5, 6, 8, 10, 12, 15].map(repsMax)).toEqual([3, 5, 8, 10, 12, 15, 18]);
  });
});

describe("objectif du jour : des répétitions, puis de la charge", () => {
  it("tenu dans la fourchette : même charge, une répétition de plus", () => {
    const it1 = next([played("2026-11-02", "dc", 60, [8, 8, 8, 8])], dc());
    expect(it1).toMatchObject({ sets: 4, reps: 9, weightKg: 60, why: "4 × 8 tenues à 60 kg la dernière fois", goal: { kind: "reps", base: 8, reps: 9, repsMax: 10, weightKg: 60 } });
    expect(it1.previousWeightKg).toBeUndefined();
  });

  it("haut de la fourchette partout : un cran de charge, et on repart du bas", () => {
    const it1 = next([played("2026-11-02", "dc", 60, [10, 10, 11, 10])], dc());
    expect(it1).toMatchObject({ reps: 8, weightKg: 62.5, previousWeightKg: 60, why: "4 × 10 tenues à 60 kg la dernière fois", goal: { kind: "charge" } });
  });

  it("la charge de la séance type ne fait pas reculer : c'est la dernière séance qui compte", () => {
    expect(next([played("2026-11-02", "dc", 80, [8, 9, 8, 8])], dc())).toMatchObject({ reps: 9, weightKg: 80 });
  });

  it("série faible, série sautée : on retente la même dose avant de baisser", () => {
    expect(next([played("2026-11-02", "dc", 60, [8, 8, 7, 0])], dc())).toMatchObject({ reps: 8, weightKg: 60, goal: { kind: "reprise" }, why: "3 × 7-8 à 60 kg la dernière fois : on la retente" });
    const twice = next([played("2026-11-02", "dc", 60, [8, 7, 6, 5]), played("2026-11-09", "dc", 60, [8, 7, 6, 5])], dc());
    expect(twice).toMatchObject({ reps: 8, weightKg: 57.5, previousWeightKg: 60, goal: { kind: "moins" }, why: "Séries incomplètes à 60 kg deux séances de suite" });
  });

  it("encore sous la dose, mais mieux que la fois d'avant : la charge ne baisse pas", () => {
    expect(next([played("2026-11-02", "dc", 60, [8, 6, 5, 4]), played("2026-11-09", "dc", 60, [8, 7, 6, 6])], dc())).toMatchObject({ reps: 8, weightKg: 60, goal: { kind: "reprise" } });
  });

  it("séance notée facile et tenue : la charge monte sans attendre le haut de la fourchette", () => {
    const easy = { ...played("2026-11-02", "dc", 30, [8, 8, 8, 8]), feel: 4 as const };
    expect(next([easy], dc())).toMatchObject({ reps: 8, weightKg: 32.5, goal: { kind: "charge" }, why: "4 × 8 tenues à 30 kg la dernière fois, et c'était facile" });
    expect(next([{ ...easy, feel: 3 }], dc())).toMatchObject({ reps: 9, weightKg: 30 });
    expect(next([{ ...played("2026-11-02", "dc", 30, [8, 8, 7, 7]), feel: 5 }], dc())).toMatchObject({ weightKg: 30 });
    const five = { ...played("2026-11-02", "dc", 100, [5, 5, 5], 5), feel: 5 as const };
    expect(next([five], dc({ sets: 3, reps: 5 }))).toMatchObject({ weightKg: 102.5 });
  });

  it("en force pure (5 répétitions), deux séances tenues avant de monter", () => {
    const five = dc({ sets: 3, reps: 5, weightKg: 100 });
    expect(next([played("2026-11-02", "dc", 100, [5, 5, 5], 5)], five)).toMatchObject({ reps: 5, weightKg: 100, goal: { kind: "tenir" } });
    expect(next([played("2026-11-02", "dc", 100, [5, 5, 5], 5), played("2026-11-09", "dc", 100, [5, 5, 5], 5)], five)).toMatchObject({ reps: 5, weightKg: 102.5, goal: { kind: "charge" } });
  });

  it("charges montantes dans la séance : la plus lourde reste, sans parler d'échec", () => {
    const pyramid = [played("2026-11-02", "dc", [50, 55, 60], [10, 9, 8]), played("2026-11-09", "dc", [50, 55, 60], [10, 9, 8])];
    expect(next(pyramid, dc({ sets: 3 }))).toMatchObject({ reps: 8, weightKg: 60, goal: { kind: "reprise" } });
  });

  it("le même exercice en lourd un jour, en long un autre : chacun suit sa propre dose", () => {
    const list = [played("2026-11-02", "dc", 60, [8, 8, 8]), played("2026-11-04", "dc", 80, [5, 5, 5], 5)];
    expect(next(list, dc({ sets: 3 }))).toMatchObject({ reps: 9, weightKg: 60 });
    // Seule la version lourde a été jouée : la charge est ramenée à ce que valent huit répétitions.
    expect(next([list[1]!], dc({ sets: 3 }))).toMatchObject({ reps: 8, weightKg: 72.5, goal: { kind: "reprise" } });
  });

  it("l'objectif atteint d'une séance proposée garde sa fourchette de départ", () => {
    const s = played("2026-11-09", "dc", 60, [9, 9, 9, 9], 9);
    s.plan!.items[0]!.goal = { kind: "reps", base: 8, sets: 4, reps: 9, repsMax: 10, weightKg: 60 };
    expect(next([s], dc())).toMatchObject({ reps: 10, weightKg: 60, goal: { base: 8, repsMax: 10 } });
  });

  it("première fois : la dose prévue, sans objectif inventé", () => {
    expect(next([], dc())).toEqual({ ...dc(), goal: { kind: "depart", base: 8, sets: 4, reps: 8, repsMax: 10, weightKg: 60 } });
  });

  it("aux tractions assistées, progresser, c'est moins d'aide", () => {
    const tra = { exerciseId: "tra", sets: 3, reps: 8, weightKg: 30 };
    expect(next([played("2026-11-02", "tra", 30, [10, 10, 10])], tra)).toMatchObject({ weightKg: 27.5, reps: 8, why: "3 × 10 tenues avec 30 kg d'aide la dernière fois" });
    expect(next([played("2026-11-02", "tra", 30, [6, 5, 5]), played("2026-11-09", "tra", 30, [6, 5, 5])], tra)).toMatchObject({ weightKg: 32.5 });
    expect(next([played("2026-11-02", "tra", 1, [10, 10, 10])], tra)).toMatchObject({ weightKg: 0, reps: 8 });
  });

  it("les séries d'échauffement ne comptent pas", () => {
    const s = played("2026-11-02", "dc", [30, 60, 60], [8, 10, 10]);
    s.log![0]![0]!.warmup = true;
    expect(next([s], dc({ sets: 2 }))).toMatchObject({ weightKg: 62.5 });
  });

  it("une séance sans saisie ou non terminée ne change rien", () => {
    const open = { ...played("2026-11-09", "dc", 60, [10, 10, 10, 10]), status: "en_cours" as const };
    expect(next([mk({ id: "a", status: "terminee" }), open], dc()).goal!.kind).toBe("depart");
  });
});

describe("au poids du corps et en secondes", () => {
  const pom = { exerciseId: "pom", sets: 3, reps: 12, weightKg: 0 };
  it("pompes : une répétition de plus, sans plafond de fourchette", () => {
    expect(next([played("2026-11-02", "pom", 0, [12, 12, 12], 12)], pom)).toMatchObject({ reps: 13, weightKg: 0, why: "3 × 12 tenues la dernière fois", goal: { kind: "reps" } });
    expect(next([played("2026-11-02", "pom", 0, [20, 21, 20], 12)], pom)).toMatchObject({ reps: 21 });
    expect(next([played("2026-11-02", "pom", 0, [30, 30, 30], 12)], pom)).toMatchObject({ reps: 30, goal: { kind: "tenir" } });
  });

  it("tractions sous la dose prévue : un objectif à sa portée, jamais plus que prévu", () => {
    const tr = { exerciseId: "tr", sets: 3, reps: 8, weightKg: 0 };
    expect(next([played("2026-11-02", "tr", 0, [5, 4, 3])], tr)).toMatchObject({ reps: 4, goal: { kind: "reprise" } });
    expect(next([played("2026-11-02", "tr", 0, [6, 6, 5])], tr)).toMatchObject({ reps: 6 });
    expect(next([played("2026-11-02", "tr", 0, [5, 5, 5])], tr)).toMatchObject({ reps: 6 });
    expect(next([played("2026-11-02", "tr", 0, [8, 8, 7])], tr)).toMatchObject({ reps: 8 });
  });

  it("tractions lestées : la charge monte comme ailleurs", () => {
    expect(next([played("2026-11-02", "tr", 10, [10, 10, 10])], { exerciseId: "tr", sets: 3, reps: 8, weightKg: 10 })).toMatchObject({ weightKg: 12.5, reps: 8 });
  });

  it("gainage : cinq secondes de plus, deux minutes au plus", () => {
    const ga = { exerciseId: "ga", sets: 3, seconds: 45 };
    expect(next([held("2026-11-02", [45, 50, 45])], ga)).toMatchObject({ seconds: 50, why: "3 × 45 s tenues la dernière fois", goal: { kind: "duree", base: 45, seconds: 50 } });
    expect(next([held("2026-11-02", [120, 120, 120])], ga)).toMatchObject({ seconds: 120, goal: { kind: "tenir" } });
    expect(next([held("2026-11-02", [45, 30, 25])], ga)).toMatchObject({ seconds: 30, goal: { kind: "reprise" } });
    expect(next([held("2026-11-02", [45, 45, 0])], ga)).toMatchObject({ seconds: 45, goal: { kind: "reprise" } });
  });

  it("le cardio garde sa durée", () => {
    expect(next([], { exerciseId: "ra", minutes: 15 })).toEqual({ exerciseId: "ra", minutes: 15 });
  });
});

describe("pas de charge réglé par exercice", () => {
  const step = (id: string, n: number) => exercises.map((e) => (e.id === id ? { ...e, step: n } : e));
  it("la charge monte et baisse du pas choisi", () => {
    expect(next([played("2026-11-02", "dc", 60, [10, 10, 10, 10])], dc(), step("dc", 5)).weightKg).toBe(65);
    const dch = { exerciseId: "dch", sets: 3, reps: 8, weightKg: 22 };
    expect(next([played("2026-11-02", "dch", 22, [10, 10, 10])], dch, step("dch", 2)).weightKg).toBe(24);
    expect(next([played("2026-11-02", "dch", 22, [5, 5, 5]), played("2026-11-04", "dch", 22, [5, 5, 5])], dch, step("dch", 2)).weightKg).toBe(20);
  });
});

describe("dire l'objectif", () => {
  const e = exerciseOf("dc", exercises);
  it("en clair, et ce qui change", () => {
    const reps = next([played("2026-11-02", "dc", 60, [8, 8, 8, 8])], dc());
    expect(goalText(e, reps)).toBe("4 × 9 à 60 kg");
    expect(goalTag(e, reps)).toBe("+ 1 rép.");
    const load = next([played("2026-11-02", "dc", 60, [10, 10, 10, 10])], dc());
    expect(goalText(e, load)).toBe("4 × 8 à 62,5 kg");
    expect(goalTag(e, load)).toBe("+ 2,5 kg");
    const less = next([played("2026-11-02", "dc", 60, [5, 5, 5]), played("2026-11-04", "dc", 60, [5, 5, 5])], dc());
    expect(goalTag(e, less)).toBe("− 2,5 kg");
    expect(goalTag(e, next([], dc()))).toBeNull();
    const ga = next([held("2026-11-02", [45, 45, 45])], { exerciseId: "ga", sets: 3, seconds: 45 });
    expect([goalText(exerciseOf("ga", exercises), ga), goalTag(exerciseOf("ga", exercises), ga)]).toEqual(["3 × 50 s", "+ 5 s"]);
    const pom = next([played("2026-11-02", "pom", 0, [12, 12, 12], 12)], { exerciseId: "pom", sets: 3, reps: 12, weightKg: 0 });
    expect(goalText(exerciseOf("pom", exercises), pom)).toBe("3 × 13");
  });

  it("l'objectif reste celui du départ, même si la dose change en route", () => {
    const it1 = { ...next([played("2026-11-02", "dc", 60, [8, 8, 8, 8])], dc()), reps: 6, weightKg: 50 };
    expect(goalText(e, it1)).toBe("4 × 9 à 60 kg");
  });

  it("atteint quand toutes les séries prévues y sont, à la charge visée ou plus dur", () => {
    const it1 = next([played("2026-11-02", "dc", 60, [8, 8, 8])], dc({ sets: 3 }));
    const log = (reps: number[], w = 60): SetLog[] => reps.map((r) => ({ reps: r, weightKg: w, done: r > 0 }));
    expect(goalReached(e, it1, log([9, 9, 10]))).toBe(true);
    expect(goalReached(e, it1, log([9, 9, 9], 62.5))).toBe(true);
    expect(goalReached(e, it1, log([9, 9, 8]))).toBe(false);
    expect(goalReached(e, it1, log([9, 9, 0]))).toBe(false);
    expect(goalReached(e, it1, log([9, 9]))).toBe(false);
    expect(goalReached(e, it1, log([9, 9, 9], 55))).toBe(false);
    expect(goalReached(e, it1, [{ reps: 8, weightKg: 30, warmup: true, done: false }, ...log([9, 9, 9])])).toBe(true);
    expect(goalReached(e, dc(), log([8, 8, 8, 8]))).toBe(false);
  });
});

describe("stagnation", () => {
  const flat = (from: number, n: number, extra = {}) => Array.from({ length: n }, (_, k) => played(`2026-11-${String(from + k * 2).padStart(2, "0")}`, "dc", 60, [8, 8, 7, 7], 8, extra));
  const stalled = (sessions: Session[]) => stalledExercises([dc()], historyOf(sessions, exercises), exercises);

  it("trois séances sans mieux qu'avant : l'exercice stagne", () => {
    expect(stalled(flat(2, 4))).toEqual(["dc"]);
    expect(stalled(flat(2, 3))).toEqual([]);
  });

  it("une répétition ou un cran de plus, et ça progresse", () => {
    expect(stalled([...flat(2, 3), played("2026-11-08", "dc", 60, [8, 8, 8, 7])])).toEqual([]);
    expect(stalled([...flat(2, 3), played("2026-11-08", "dc", 62.5, [8, 6, 5, 5])])).toEqual([]);
  });

  it("une baisse de charge est déjà un allègement : le compteur repart de là", () => {
    const down = (d: string) => played(d, "dc", 57.5, [8, 8, 8, 8]);
    expect(stalled([...flat(2, 4), down("2026-11-10"), down("2026-11-12"), down("2026-11-14")])).toEqual([]);
    expect(stalled([...flat(2, 4), down("2026-11-10"), down("2026-11-12"), down("2026-11-14"), down("2026-11-16")])).toEqual(["dc"]);
  });

  it("sur le point de monter la charge, l'exercice ne stagne pas", () => {
    const five = dc({ sets: 5, reps: 5, weightKg: 97.5 });
    const held = (d: string, r = 5) => played(d, "dc", 97.5, [5, 5, 5, 5, r], 5);
    const h = historyOf([held("2026-11-02"), held("2026-11-04", 4), held("2026-11-06"), held("2026-11-09")], exercises);
    const it0 = withGoal(five, h, exercises);
    expect(it0).toMatchObject({ weightKg: 100, goal: { kind: "charge" } });
    expect(stalledExercises([it0], h, exercises)).toEqual([]);
    expect(stallOf(exerciseOf("dc", exercises), it0, h)).toBe(0);
    expect(stallOf(exerciseOf("dc", exercises), undefined, h)).toBe(3);
  });

  it("une séance allégée remet le compteur à zéro, et ne fait pas baisser la suite", () => {
    const light = played("2026-11-10", "dc", 55, [8, 8, 8], 8, { light: true });
    expect(stalled([...flat(2, 4), light])).toEqual([]);
    expect(stalled([...flat(2, 4), light, ...flat(12, 3)])).toEqual([]);
    expect(stalled([...flat(2, 4), light, ...flat(12, 4)])).toEqual(["dc"]);
    expect(next([played("2026-11-02", "dc", 60, [8, 8, 8, 8]), light], dc())).toMatchObject({ weightKg: 60, reps: 9 });
  });
});

describe("historique et records d'un exercice", () => {
  it("charge, répétitions et 1RM estimé, avec leur date ; dernières séances d'abord", () => {
    const s = exerciseStats([played("2026-11-02", "dc", 60, [10, 10, 9]), played("2026-11-06", "dc", 65, [6, 5, 5]), played("2026-11-04", "dc", 50, [12, 12, 12])], exercises, "dc");
    expect(s.records).toEqual([
      { label: "Charge", value: "65 kg", detail: "6 répétitions", date: "2026-11-06" },
      { label: "Répétitions", value: "12", detail: "à 50 kg", date: "2026-11-04" },
      { label: "1RM estimé", value: "80 kg", detail: "10 × 60 kg", date: "2026-11-02" },
    ]);
    expect(s.list.map((x) => [x.date, x.text])).toEqual([
      ["2026-11-06", "65 kg × 6, 5, 5"],
      ["2026-11-04", "50 kg × 12, 12, 12"],
      ["2026-11-02", "60 kg × 10, 10, 9"],
    ]);
  });

  it("poids du corps, aide et secondes ont les leurs, sans 1RM", () => {
    expect(exerciseStats([played("2026-11-02", "tr", 0, [6, 5])], exercises, "tr").records).toEqual([{ label: "Répétitions", value: "6", detail: "au poids du corps", date: "2026-11-02" }]);
    expect(exerciseStats([played("2026-11-02", "tra", 30, [8, 8]), played("2026-11-04", "tra", 25, [6, 6])], exercises, "tra").records.map((r) => [r.label, r.value, r.detail])).toEqual([
      ["Aide la plus basse", "25 kg", "6 répétitions"],
      ["Répétitions", "8", "avec 30 kg d'aide"],
    ]);
    const ga = exerciseStats([held("2026-11-02", [45, 40])], exercises, "ga");
    expect(ga.records).toEqual([{ label: "Durée", value: "45 s", detail: "", date: "2026-11-02" }]);
    expect(ga.list[0]!.text).toBe("45 s, 40 s");
  });

  it("la progression garde le meilleur de chaque séance, dans l'ordre du temps", () => {
    const days = [played("2026-11-02", "dc", [60, 62.5], [8, 6]), played("2026-10-26", "dc", [60], [8])];
    expect(exerciseStats([...days].reverse(), exercises, "dc").trend).toEqual([
      { date: "2026-10-26", value: 60, text: "60 kg" },
      { date: "2026-11-02", value: 62.5, text: "62,5 kg" },
    ]);
    // Sans charge : les répétitions, ou le temps tenu.
    expect(exerciseStats([held("2026-11-02", [45, 40])], exercises, "ga").trend).toEqual([{ date: "2026-11-02", value: 45, text: "45 s" }]);
  });

  it("charges différentes dans la séance : écrites série par série ; rien de saisi : rien", () => {
    expect(exerciseStats([played("2026-11-02", "dc", [50, 55], [10, 8])], exercises, "dc").list[0]!.text).toBe("10 × 50 kg, 8 × 55 kg");
    expect(exerciseStats([], exercises, "dc")).toEqual({ records: [], list: [], trend: [] });
  });
});

describe("dire ce qui stagne", () => {
  it("nomme un ou deux exercices, compte au-delà", () => {
    expect(stalledText(["Squat"])).toBe("Squat n'avance plus depuis trois séances.");
    expect(stalledText(["Squat", "Rowing barre"])).toBe("Squat et Rowing barre n'avancent plus depuis trois séances.");
    expect(stalledText(["Squat", "Rowing barre", "Curl"])).toBe("3 exercices n'avancent plus depuis trois séances.");
  });
});

describe("lest ajouté dans la séance type", () => {
  const tr = (p: Partial<PlanItem> = {}): PlanItem => ({ exerciseId: "tr", sets: 4, reps: 6, weightKg: 5, ...p });

  it("tenu au poids du corps, la séance suivante part du lest prévu", () => {
    const it1 = next([played("2026-11-02", "tr", 0, [6, 6, 6, 7], 6)], tr());
    expect(it1).toMatchObject({ reps: 6, weightKg: 5, previousWeightKg: 0, goal: { kind: "charge", base: 6, reps: 6, repsMax: 8, weightKg: 5 } });
    expect(goalTag(exerciseOf("tr", exercises), it1)).toBe("+ 5\u00a0kg".replace("\u00a0", " "));
  });

  it("pas encore tenu au poids du corps : le lest attend", () => {
    expect(next([played("2026-11-02", "tr", 0, [6, 5, 4, 4], 6)], tr())).toMatchObject({ weightKg: 0, goal: { kind: "reprise" } });
  });

  it("sans aide la dernière fois, l'aide de la séance type ne revient pas", () => {
    expect(next([played("2026-11-02", "tra", 0, [6, 6, 6, 6], 6)], tr({ exerciseId: "tra", weightKg: 30 }))).toMatchObject({ weightKg: 0 });
  });
});
