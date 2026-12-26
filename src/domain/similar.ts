import { isMobility } from "./content";
import type { Exercise } from "./types";

/**
 * Exercices qui font le même travail, pour quand la machine est prise : même muscle et même famille de mouvement d'abord,
 * puis ceux qui partagent les mêmes muscles secondaires. Un autre matériel passe devant : c'est lui qui est libre.
 */
function closeness(from: Exercise, e: Exercise): number {
  const shared = e.secondary.filter((m) => from.secondary.includes(m)).length;
  return (
    (e.muscle === from.muscle ? 8 : 0) +
    (e.move === from.move ? 6 : 0) +
    (from.secondary.length ? (2 * shared) / from.secondary.length : e.secondary.length ? 0 : 1) +
    (e.equipment !== from.equipment ? 1 : 0) +
    (e.classic ? 2 : 0) +
    (!!e.sides === !!from.sides ? 0.5 : 0) -
    Math.abs(e.level - from.level) * 0.75
  );
}

/** Du plus proche au moins proche. À égalité, l'ordre de la bibliothèque. */
export function byCloseness(from: Exercise, list: Exercise[]): Exercise[] {
  return list
    .map((e, i) => ({ e, i, n: closeness(from, e) }))
    .sort((a, b) => b.n - a.n || a.i - b.i)
    .map((x) => x.e);
}

/** Les quelques remplaçants à montrer sur la fiche d'un exercice, sur au moins deux matériels quand c'est possible. */
export function alternatives(from: Exercise, library: Exercise[], n = 6): Exercise[] {
  const same = library.filter((e) => e.id !== from.id && e.muscle === from.muscle && isMobility(e) === isMobility(from));
  // Geste rare : on élargit au même muscle travaillé autrement, puis au même muscle sans chrono (ou avec).
  const pools = [same.filter((e) => e.kind === from.kind && (from.own || e.move === from.move)), same.filter((e) => e.kind === from.kind)];
  const near = byCloseness(from, pools.find((p) => p.length >= 3) ?? same);
  // Deux au plus par matériel tant qu'il reste du choix ailleurs.
  const count: Record<string, number> = {};
  const varied = near.filter((e) => (count[e.equipment] = (count[e.equipment] ?? 0) + 1) <= 2);
  return [...varied, ...near.filter((e) => !varied.includes(e))].slice(0, n);
}
