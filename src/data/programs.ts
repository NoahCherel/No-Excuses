import type { PlanItem, Template } from "@/domain/types";
import { exercises } from "./library";

/**
 * Programmes prêts à l'emploi : des séances types qui vont ensemble, selon l'objectif et le nombre de jours.
 * Les charges sont celles de la bibliothèque (niveau intermédiaire) ; elles sont réglées sur le compte à l'ajout.
 * Ce ne sont pas des données fictives : le catalogue vaut pour tous les comptes.
 */

export interface Program {
  id: string;
  name: string;
  /** Une phrase : pour qui, et pourquoi. */
  pitch: string;
  /** Nombres de séances par semaine pour lesquels il est pensé. */
  days: number[];
  templates: Template[];
}

const ref = new Map(exercises.map((e) => [e.id, e]));

/** Exercice de force : séries × répétitions, à la charge de référence. */
const f = (exerciseId: string, sets: number, reps: number): PlanItem => {
  const e = ref.get(exerciseId);
  if (!e) throw new Error(`Exercice inconnu dans un programme : ${exerciseId}`);
  return { exerciseId, sets, reps, weightKg: e.refKg ?? 0 };
};
/** Exercice chronométré : séries × secondes. */
const t = (exerciseId: string, sets: number, seconds: number): PlanItem => ({ exerciseId, sets, seconds });
/** Cardio : minutes, intensité. */
const c = (exerciseId: string, minutes: number, intensity: PlanItem["intensity"] = "Modéré"): PlanItem => ({ exerciseId, minutes, intensity });
const tpl = (id: string, name: string, items: PlanItem[]): Template => ({ id, name, items });

export const PROGRAMS: Program[] = [
  {
    id: "corps-entier",
    name: "Corps entier",
    pitch: "Tout le corps à chaque séance. Le meilleur départ pour reprendre, et ce qui marche le mieux à deux ou trois séances par semaine.",
    days: [2, 3],
    templates: [
      tpl("ce-a", "Corps entier A", [f("sq", 4, 8), f("dc", 4, 8), f("rb", 4, 8), f("dm", 3, 10), f("lc", 3, 12), t("ga", 3, 45)]),
      tpl("ce-b", "Corps entier B", [f("sdtc", 3, 6), f("dih", 3, 10), f("tv", 3, 10), f("fe", 3, 10), f("el", 3, 12), f("cr", 3, 15)]),
      tpl("ce-c", "Corps entier C", [f("pr", 3, 10), f("pom", 3, 12), f("th", 3, 10), f("ht", 3, 10), f("cb", 3, 12), f("et", 3, 12)]),
    ],
  },
  {
    id: "recomposition",
    name: "Recomposition",
    pitch: "Perdre du gras en gardant, voire en gagnant, du muscle : des charges lourdes sur tout le corps, et un court cardio en fin de séance.",
    days: [3, 4],
    templates: [
      tpl("rc-a", "Recomposition A · force", [f("sq", 4, 6), f("dc", 4, 6), f("rb", 4, 8), f("ht", 3, 10), t("ga", 3, 45), c("ve", 12, "Soutenu")]),
      tpl("rc-b", "Recomposition B · force", [f("sdtc", 3, 5), f("dm", 4, 8), f("tv", 4, 10), f("fe", 3, 10), f("rj", 3, 12), c("ra", 12, "Soutenu")]),
      tpl("rc-c", "Recomposition C · circuit", [f("gsq", 3, 12), f("pom", 3, 12), f("rh", 3, 12), f("kbs", 3, 15), t("mc", 3, 30), c("cs", 8, "Soutenu")]),
      tpl("rc-d", "Recomposition D · cardio et abdos", [c("mi", 30, "Modéré"), f("crs", 3, 15), f("rt", 3, 20), t("gal", 3, 30)]),
    ],
  },
  {
    id: "haut-bas",
    name: "Haut et bas du corps",
    pitch: "Quatre séances : deux pour le haut, deux pour le bas. Chaque muscle travaille deux fois par semaine, avec le temps de récupérer.",
    days: [4],
    templates: [
      tpl("hb-a", "Haut du corps · force", [f("dc", 4, 6), f("rb", 4, 6), f("dm", 3, 8), f("tv", 3, 10), f("cbb", 3, 10), f("et", 3, 10)]),
      tpl("hb-b", "Bas du corps · force", [f("sq", 4, 6), f("sdt", 3, 8), f("pr", 3, 10), f("lc", 3, 12), f("mo", 4, 12), t("ga", 3, 45)]),
      tpl("hb-c", "Haut du corps · volume", [f("dih", 4, 10), f("th", 4, 10), f("el", 4, 12), f("pd", 3, 12), f("fp", 3, 15), f("cm", 3, 12), f("baf", 3, 12)]),
      tpl("hb-d", "Bas du corps · volume", [f("sdtc", 3, 5), f("fe", 3, 10), f("le", 3, 12), f("ht", 3, 10), f("moa", 3, 15), f("rj", 3, 12)]),
    ],
  },
  {
    id: "pousser-tirer-jambes",
    name: "Pousser, tirer, jambes",
    pitch: "Une séance pour pousser, une pour tirer, une pour les jambes. Le classique pour prendre du muscle, sur trois, cinq ou six séances.",
    days: [3, 5, 6],
    templates: [
      tpl("ptj-a", "Pousser", [f("dc", 4, 8), f("dih", 3, 10), f("dm", 3, 8), f("el", 4, 12), f("et", 3, 12), f("dips", 3, 8)]),
      tpl("ptj-b", "Tirer", [f("tr", 4, 6), f("rb", 4, 8), f("th", 3, 10), f("fp", 3, 15), f("cbb", 3, 10), f("cm", 3, 12)]),
      tpl("ptj-c", "Jambes", [f("sq", 4, 8), f("sdt", 3, 8), f("pr", 3, 10), f("lc", 3, 12), f("mo", 4, 12), f("cr", 3, 15)]),
    ],
  },
  {
    id: "dos-epaules",
    name: "Dos et épaules larges",
    pitch: "Le haut du dos et les épaules d'abord : c'est ce qui élargit la carrure. Les jambes gardent leur séance.",
    days: [3, 4],
    templates: [
      tpl("de-a", "Dos large", [f("tr", 4, 6), f("rb", 4, 8), f("pbt", 3, 12), f("ois", 3, 15), f("cb", 3, 10)]),
      tpl("de-b", "Épaules et pectoraux", [f("dm", 4, 8), f("dih", 4, 10), f("elp", 4, 12), f("rpd", 3, 15), f("et", 3, 12)]),
      tpl("de-c", "Jambes", [f("sq", 4, 8), f("sdt", 3, 8), f("lc", 3, 12), f("mo", 4, 12), t("ga", 3, 45)]),
      tpl("de-d", "Dos et épaules · volume", [f("tv", 4, 10), f("th", 4, 10), f("dmh", 3, 10), f("el", 4, 15), f("fp", 3, 15), f("cm", 3, 12)]),
    ],
  },
  {
    id: "haut-du-corps",
    name: "Priorité haut du corps",
    pitch: "Pectoraux, dos, épaules et bras passent en premier, avec une vraie séance de jambes pour l'équilibre.",
    days: [3, 4],
    templates: [
      tpl("hc-a", "Pectoraux et dos", [f("dc", 4, 8), f("rb", 4, 8), f("dih", 3, 10), f("tv", 4, 10), f("ecp", 3, 12)]),
      tpl("hc-b", "Épaules et bras", [f("dm", 4, 8), f("el", 4, 12), f("ois", 4, 15), f("cez", 3, 10), f("baf", 3, 10), f("cm", 3, 12)]),
      tpl("hc-c", "Jambes, l'essentiel", [f("sq", 4, 8), f("sdt", 3, 10), f("le", 3, 12), f("lca", 3, 12), f("mo", 4, 12)]),
      tpl("hc-d", "Haut du corps · volume", [f("dim", 3, 10), f("th", 4, 10), f("pd", 3, 12), f("elp", 3, 15), f("cbp", 3, 12), f("etc", 3, 12)]),
    ],
  },
  {
    id: "fessiers-jambes",
    name: "Fessiers et jambes",
    pitch: "Hip thrust, soulevé de terre roumain et squat au centre de la semaine. Le haut du corps garde sa séance.",
    days: [3, 4],
    templates: [
      tpl("fj-a", "Fessiers · force", [f("ht", 4, 8), f("sdt", 4, 8), f("fear", 3, 10), f("abd", 3, 15), f("crm", 3, 15)]),
      tpl("fj-b", "Cuisses et mollets", [f("sq", 4, 8), f("pr", 3, 12), f("le", 3, 12), f("add", 3, 15), f("mo", 4, 12)]),
      tpl("fj-c", "Haut du corps", [f("dch", 3, 10), f("th", 3, 10), f("deh", 3, 10), f("tv", 3, 10), f("el", 3, 12)]),
      tpl("fj-d", "Fessiers · volume", [f("htm", 4, 12), f("bss", 3, 10), f("kbf", 3, 15), f("lca", 3, 12), f("abdp", 3, 15)]),
    ],
  },
  {
    id: "force",
    name: "Force",
    pitch: "Peu de mouvements, lourds, à la barre. Prends trois minutes entre les séries. Pour qui maîtrise déjà le squat, le couché et le soulevé de terre.",
    days: [3],
    templates: [
      tpl("fo-a", "Force A · squat", [f("sq", 5, 5), f("dc", 5, 5), f("rb", 4, 6), t("ga", 3, 45)]),
      tpl("fo-b", "Force B · soulevé de terre", [f("sdtc", 4, 5), f("dm", 5, 5), f("tr", 4, 5), f("rj", 3, 10)]),
      tpl("fo-c", "Force C · couché", [f("dc", 4, 6), f("fsq", 4, 5), f("rpen", 4, 6), f("sdt", 3, 8)]),
    ],
  },
  {
    id: "halteres",
    name: "Haltères seuls",
    pitch: "Une paire d'haltères et un banc, rien d'autre. Chez toi, ou quand la salle est pleine.",
    days: [2, 3, 4],
    templates: [
      tpl("ha-a", "Haltères A", [f("gsq", 4, 10), f("dch", 4, 10), f("rh", 4, 10), f("el", 3, 12), f("cb", 3, 12)]),
      tpl("ha-b", "Haltères B", [f("sdth", 4, 10), f("deh", 4, 10), f("rhb", 3, 10), f("fear", 3, 10), f("en", 3, 12), f("crs", 3, 15)]),
      tpl("ha-c", "Haltères C", [f("bss", 3, 10), f("dih", 3, 10), f("rbi", 3, 10), f("hth", 3, 12), f("cm", 3, 12), f("moh", 3, 15)]),
    ],
  },
  {
    id: "poids-du-corps",
    name: "Au poids du corps",
    pitch: "Sans machine : une barre de traction et le sol suffisent. Quand une série devient facile, tu ajoutes des répétitions.",
    days: [2, 3, 4],
    templates: [
      tpl("pc-a", "Poids du corps A", [f("pom", 4, 12), f("trau", 4, 10), f("sqp", 4, 15), f("pf", 3, 15), t("ga", 3, 45)]),
      tpl("pc-b", "Poids du corps B", [f("tr", 4, 5), f("pike", 4, 8), f("fepc", 3, 12), f("dipb", 3, 12), f("crin", 3, 12)]),
      tpl("pc-c", "Poids du corps C", [f("pomd", 3, 8), f("trs", 3, 5), f("sqsa", 3, 12), f("lcg", 3, 10), f("mou", 3, 15), t("gal", 3, 30)]),
    ],
  },
  {
    id: "perte-de-poids",
    name: "Perte de poids",
    pitch: "Des circuits sur tout le corps, peu de repos, et un vrai bloc de cardio. Les charges restent : c'est elles qui gardent le muscle.",
    days: [2, 3, 4],
    templates: [
      tpl("pp-a", "Circuit A et course", [f("gsq", 3, 12), f("pom", 3, 12), f("th", 3, 12), f("fe", 3, 12), t("mc", 3, 30), c("tp", 15, "Modéré")]),
      tpl("pp-b", "Circuit B et vélo", [f("pr", 3, 12), f("cpm", 3, 12), f("tv", 3, 12), f("kbs", 3, 15), t("ga", 3, 40), c("ve", 15, "Soutenu")]),
      tpl("pp-c", "Cardio long et abdos", [c("ra", 15, "Modéré"), c("ell", 15, "Modéré"), f("crs", 3, 15), f("rjs", 3, 12), t("gal", 3, 30)]),
    ],
  },
  {
    id: "machines",
    name: "Tout aux machines",
    pitch: "Rien que des machines guidées : aucun mouvement technique à apprendre. Pour une première fois en salle, ou une reprise en douceur.",
    days: [2, 3],
    templates: [
      tpl("mc-a", "Machines A", [f("pr", 3, 12), f("cpm", 3, 12), f("tv", 3, 12), f("le", 3, 12), f("lc", 3, 12), t("ga", 3, 30)]),
      tpl("mc-b", "Machines B", [f("hsq", 3, 12), f("rm", 3, 12), f("dem", 3, 12), f("pd", 3, 12), f("abd", 3, 15), f("mo", 3, 15)]),
      tpl("mc-c", "Machines C", [f("ssq", 3, 10), f("th", 3, 12), f("cpu", 3, 12), f("et", 3, 12), f("lca", 3, 12), f("cr", 3, 15)]),
    ],
  },
  {
    id: "express",
    name: "Express 30 minutes",
    pitch: "Trois mouvements lourds par séance, rien d'autre. Pour les semaines chargées : trente minutes tenues valent mieux qu'une heure reportée.",
    days: [2, 3, 4],
    templates: [
      tpl("ex-a", "Express A", [f("sq", 3, 8), f("dc", 3, 8), f("rb", 3, 8)]),
      tpl("ex-b", "Express B", [f("sdtc", 3, 5), f("dm", 3, 8), f("tv", 3, 10)]),
      tpl("ex-c", "Express C", [f("pr", 3, 10), f("dih", 3, 10), f("th", 3, 10)]),
    ],
  },
];
