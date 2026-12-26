/** Noms français des muscles et des articulations des mouvements 3D (`motions.json`), avec ce qu'ils font. */
export const MUSCLE_NAMES: Record<string, string> = {
  Quads: "Quadriceps",
  Glutes: "Fessiers",
  Adductors: "Adducteurs",
  Hamstrings: "Ischios",
  "Lower Back": "Bas du dos",
  Core: "Abdos",
  Obliques: "Obliques",
  "Upper Back": "Milieu du dos",
  Lats: "Grands dorsaux",
  Forearms: "Avant-bras",
  Traps: "Trapèzes",
  "Front Delts": "Avant d'épaule",
  "Side Delts": "Côté d'épaule",
  "Rear Delts": "Arrière d'épaule",
  Triceps: "Triceps",
  Biceps: "Biceps",
  "Hip Flexors": "Fléchisseurs de hanche",
  Calves: "Mollets",
  Tibialis: "Tibial, devant du tibia",
  Abductors: "Côté des hanches",
  Chest: "Pectoraux",
  Neck: "Cou",
};

export type Joint = "epaule" | "coude" | "poignet" | "dos" | "cou" | "hanche" | "genou" | "cheville";

export const JOINT_NAMES: Record<Joint, string> = {
  epaule: "Épaule",
  coude: "Coude",
  poignet: "Poignet",
  dos: "Colonne",
  cou: "Cou",
  hanche: "Hanche",
  genou: "Genou",
  cheville: "Cheville",
};

/** Carte du corps : les muscles de la démonstration réunis par groupe de l'app. La clé est le nom du fichier (`public/3d/body`). */
export const BODY_LAYERS: Record<string, string[]> = {
  pectoraux: ["Chest"],
  dos: ["Lats", "Upper Back"],
  trapezes: ["Traps", "Neck"],
  lombaires: ["Lower Back"],
  epaules: ["Front Delts", "Side Delts", "Rear Delts"],
  biceps: ["Biceps"],
  triceps: ["Triceps"],
  "avant-bras": ["Forearms"],
  quadriceps: ["Quads", "Hip Flexors"],
  ischios: ["Hamstrings"],
  fessiers: ["Glutes", "Abductors"],
  adducteurs: ["Adductors"],
  mollets: ["Calves", "Tibialis"],
  abdos: ["Core", "Obliques"],
};
