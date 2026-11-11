import type { Level } from "./progression";
import type { ProgramDay, Template } from "./types";

/** Choix et mise en place d'un programme prêt à l'emploi (le catalogue est dans data/programs.ts). */

export interface ProgramLike {
  id: string;
  days: number[];
  templates: Template[];
}

/**
 * Programme conseillé selon l'objectif, le nombre de séances par semaine et le niveau.
 * Un débutant commence par tout le corps (ou les machines) : les programmes découpés viennent après.
 */
export function recommendProgram(goal: string, days: number, level: Level): string {
  if (level === "debutant") return goal === "Perdre du poids" ? "perte-de-poids" : days <= 3 && goal === "Reprendre une routine" ? "machines" : "corps-entier";
  if (goal === "Perdre du poids") return days >= 3 ? "recomposition" : "perte-de-poids";
  if (goal === "Prendre du muscle") return days >= 5 ? "pousser-tirer-jambes" : days === 4 ? "haut-bas" : "corps-entier";
  if (days === 4) return "haut-bas";
  if (days >= 5) return "pousser-tirer-jambes";
  return "corps-entier";
}

/** Séances du programme dans l'ordre de la semaine : elles tournent s'il y a plus de jours que de séances. */
export function scheduleOf(p: ProgramLike, days: number): Template[] {
  return Array.from({ length: days }, (_, i) => p.templates[i % p.templates.length]!);
}

/**
 * Met un programme en place : ses séances types s'ajoutent (celles du même nom d'identifiant sont remplacées),
 * et les jours du programme de la semaine les reçoivent dans l'ordre. Les autres séances types restent.
 */
export function installProgram(p: ProgramLike, templates: Template[], program: ProgramDay[], scaled: Template[] = p.templates): { templates: Template[]; program: ProgramDay[] } {
  const ids = new Set(scaled.map((t) => t.id));
  const days = program.slice().sort((a, b) => a.weekday - b.weekday);
  const order = scheduleOf({ ...p, templates: scaled }, days.length);
  const assigned = new Map(days.map((d, i) => [d.weekday, order[i]!.id]));
  return {
    templates: [...templates.filter((t) => !ids.has(t.id)), ...scaled],
    program: program.map((d) => ({ ...d, templateId: assigned.get(d.weekday) })),
  };
}
