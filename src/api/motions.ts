import { JOINT_NAMES, MUSCLE_NAMES, type Joint } from "@/data/anatomy";
import { MISTAKES } from "@/data/mistakes";

/**
 * Ce qu'on sait de chaque mouvement 3D : muscles, articulations, erreurs fréquentes. Chargé à la demande (la liste est longue),
 * une seule fois. Les fichiers viennent de `scripts/3d` ; les textes français, de `data/anatomy.ts` et `data/mistakes.ts`.
 */

/** Ligne de `motions.json` : muscles et part de travail, erreurs, articulations et amplitude en degrés, durée, côté de la caméra. */
interface Raw {
  m: [string, number][];
  e: [id: string, region: string, label: string][];
  j: [Joint, number][];
  s: number;
  v?: number;
}

export type Role = "principal" | "aide" | "stabilise";

export interface Motion {
  /** Du plus au moins sollicité, dans l'ordre du modèle 3D. */
  muscles: { name: string; share: number; role: Role }[];
  joints: { id: Joint; name: string; degrees: number }[];
  mistakes: { id: string; region: string; title: string; fix: string }[];
  /** Durée d'une répétition, en secondes. */
  seconds: number;
  side?: number;
}

/** Au-dessus de 0,8 : fait le gros du travail. Entre 0,5 et 0,8 : aide. En dessous : tient la position. */
const roleOf = (share: number): Role => (share >= 0.8 ? "principal" : share >= 0.5 ? "aide" : "stabilise");

let table: Record<string, Raw> | null = null;
let loading: Promise<void> | null = null;

/** Charge la liste. Échec (hors ligne au premier essai) : le prochain appel redemande. */
export function warmMotions(): Promise<void> {
  if (table) return Promise.resolve();
  loading ??= import("@/data/motions.json")
    .then((m) => {
      table = m.default as unknown as Record<string, Raw>;
    })
    .finally(() => (loading = null));
  return loading;
}
export const motionsReady = () => !!table;

/** Le mouvement, si la liste est déjà là. */
export function motionNow(id: string | undefined): Motion | null {
  const raw = id ? table?.[id] : undefined;
  if (!raw) return null;
  return {
    muscles: raw.m.map(([name, share]) => ({ name: MUSCLE_NAMES[name] ?? name, share, role: roleOf(share) })),
    joints: raw.j.map(([joint, degrees]) => ({ id: joint, name: JOINT_NAMES[joint], degrees })),
    mistakes: raw.e.flatMap(([key, region, label]) => {
      const text = MISTAKES[`${region}|${label}`];
      return text ? [{ id: key, region, title: text[0], fix: text[1] }] : [];
    }),
    seconds: raw.s,
    side: raw.v,
  };
}

export async function loadMotion(id: string): Promise<Motion | null> {
  await warmMotions();
  return motionNow(id);
}
