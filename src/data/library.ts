import type { Exercise } from "@/domain/types";
import * as classics from "./library/classics";
import * as more from "./library/more";
import type { Row } from "./library/row";

/**
 * Bibliothèque d'exercices : ce qu'on trouve dans une salle de sport, et de quoi s'entraîner chez soi.
 * Ce ne sont pas des données fictives : la liste vaut pour tous les comptes ; un compte n'y ajoute que ses
 * exercices perso. Chaque exercice a son mouvement 3D (`public/3d`, voir `scripts/3d/README.md`).
 * Les identifiants sont enregistrés dans les séances : on n'en renomme aucun.
 */

/** Machines où la charge soulage au lieu de peser. */
const ASSISTED = new Set(["tra", "dipas"]);

const make = (kind: Exercise["kind"], classic: boolean) => ([id, name, muscle, secondary, equipment, move, level, refKg, tip, { motion = id, sides } = {}]: Row): Exercise => ({
  id,
  name,
  muscle,
  secondary,
  equipment,
  move,
  kind,
  level,
  ...(refKg ? { refKg } : {}),
  ...(ASSISTED.has(id) ? { assisted: true } : {}),
  ...(sides ? { sides } : {}),
  ...(classic ? { classic } : {}),
  motion,
  tip,
});

export const exercises: Exercise[] = [
  ...classics.FORCE.map(make("force", true)),
  ...classics.TIMED.map(make("temps", true)),
  ...classics.CARDIO.map(make("cardio", true)),
  ...more.FORCE.map(make("force", false)),
  ...more.TIMED.map(make("temps", false)),
  ...more.MOBILITY.map(make("temps", false)),
  ...more.CARDIO.map(make("cardio", false)),
];
