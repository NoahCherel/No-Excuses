import type { Exercise, Movement, Muscle } from "./types";

/** Les articulations que chaque muscle fait bouger. Le coude qui tient un haltère au squat n'en fait pas partie. */
const MOVES: Record<Muscle, string[]> = {
  Pectoraux: ["epaule", "coude"],
  Dos: ["epaule", "coude", "dos"],
  Trapèzes: ["epaule", "cou"],
  Lombaires: ["dos", "hanche"],
  Épaules: ["epaule", "coude"],
  Biceps: ["coude", "epaule"],
  Triceps: ["coude", "epaule"],
  "Avant-bras": ["poignet", "coude"],
  Quadriceps: ["genou", "hanche"],
  Ischios: ["hanche", "genou"],
  Fessiers: ["hanche", "genou"],
  Adducteurs: ["hanche"],
  Mollets: ["cheville"],
  Abdos: ["dos", "hanche", "epaule"],
  Cardio: ["epaule", "coude", "dos", "hanche", "genou"],
};
/** Les gros mouvements : ceux qui se placent en début de séance. */
const BIG: Movement[] = ["Pousser", "Pousser en haut", "Tirer", "Tirer d'en haut", "Squat", "Fente", "Charnière", "Explosif"];
/** Bougent peu, même quand tout l'exercice repose dessus. */
const SMALL = ["cheville", "poignet", "cou"];

interface Moving {
  id: string;
  name: string;
  /** Amplitude pendant une répétition. */
  degrees: number;
}
type Worked = Pick<Exercise, "move" | "muscle" | "secondary" | "kind">;

/** Les articulations qui font l'exercice : commandées par ses muscles, et au moins un tiers de celle qui bouge le plus. */
export function movers<T extends Moving>(joints: T[], e: Worked): T[] {
  const driven = new Set([MOVES[e.muscle], ...e.secondary.filter((m) => m !== "Avant-bras" && m !== "Mollets").map((m) => MOVES[m])].flat());
  // À la charnière, les bras ne font que pendre.
  if (e.move === "Charnière") ["epaule", "coude"].forEach((id) => driven.delete(id));
  const moving = joints.filter((j) => driven.has(j.id) && j.degrees >= (SMALL.includes(j.id) ? 12 : 20));
  const top = Math.max(0, ...moving.map((j) => j.degrees));
  return moving.filter((j) => j.degrees >= top / 3);
}

const list = (names: string[]) => {
  const text = names.map((n, i) => (i ? n.toLowerCase() : n));
  return text.length < 2 ? text.join() : `${text.slice(0, -1).join(", ")} et ${text.at(-1)}`;
};

/** Ce que disent les articulations de l'exercice, en une phrase ou deux. */
export function jointsText(joints: Moving[], e: Worked): string {
  const names = movers(joints, e).map((j) => j.name);
  if (e.move === "Mobilité") return names.length ? `${list(names)} : va chercher l'amplitude, lentement. Jamais dans la douleur.` : "Presque rien ne bouge : installe-toi dans la position et respire.";
  if (!names.length)
    return e.kind === "temps" || e.move === "Porter" || e.move === "Gainage"
      ? "Presque rien ne bouge : le travail, c'est de tenir la position."
      : "Un petit geste, presque sans rotation : c'est la contraction qui compte.";
  if (names.length === 1)
    return e.move === "Isolation"
      ? `${names[0]} : une seule articulation fait le mouvement. Exercice d'isolation, bien pour finir un muscle.`
      : `${names[0]} : presque tout le mouvement vient de là. Le reste du corps tient la position.`;
  return `${list(names)} travaillent ensemble.${BIG.includes(e.move ?? "Isolation") ? " Beaucoup de muscle d'un coup : à placer en début de séance." : ""}`;
}
