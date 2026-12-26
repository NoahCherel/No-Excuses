import type { Equipment, Movement, Muscle } from "@/domain/types";

/**
 * Une ligne de la bibliothèque : identifiant, nom, muscle principal, muscles secondaires, matériel, famille de mouvement,
 * niveau (1 guidé, 2 charge libre, 3 technique), charge de référence en kg (niveau intermédiaire, par haltère pour les haltères ;
 * le lest seul pour les mouvements lestés ; 0 : sans charge), conseil.
 * À la fin, si besoin : `motion`, le mouvement 3D quand il ne porte pas le même identifiant ; `sides`, un côté à la fois.
 */
export type Row = [
  id: string,
  name: string,
  muscle: Muscle,
  secondary: Muscle[],
  equipment: Equipment,
  move: Movement,
  level: 1 | 2 | 3,
  refKg: number,
  tip: string,
  more?: { motion?: string; sides?: boolean },
];
