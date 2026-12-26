/** Modèle de données (docs/HANDOFF.md §5). Dates 'AAAA-MM-JJ', heures 'HH:mm', instants 'AAAA-MM-JJTHH:mm' en heure locale. */

export type IsoDate = string;
export type HourMinute = string;
export type Instant = string;

export type SessionStatus =
  | "prevue"
  | "confirmee"
  | "en_cours"
  | "a_valider"
  | "terminee"
  | "reportee"
  | "abandonnee"
  | "manquee"
  | "excusee";

export type ExcuseReason = "Fatigue" | "Manque de temps" | "Manque de motivation" | "Report au lendemain" | "Autre";
export type ConstraintMotive = "Maladie" | "Blessure" | "Déplacement" | "Imprévu sérieux";
export type Proof = "direct" | "apres";
export type Feel = 1 | 2 | 3 | 4 | 5;

export interface Session {
  id: string;
  date: IsoDate;
  time: HourMinute;
  status: SessionStatus;
  /** Validée en direct ou déclarée après coup. */
  proof?: Proof;
  confirmedAt?: Instant;
  /** Première réponse à la relance (J'y vais, report, abandon, excuse) : les relances s'arrêtent là. */
  answeredAt?: Instant;
  arrivedAt?: Instant;
  endedAt?: Instant;
  durationMin?: number;
  feel?: Feel;
  note?: string;
  /** Entrée en « À valider » : point de départ du délai de 24 h. */
  awaitingSince?: Instant;
  /** Passage en « Manquée » : point de départ de la correction possible pendant 24 h. */
  missedAt?: Instant;
  /** Manquée sans réponse aux relances (par opposition à « Je n'y suis pas allé »). */
  autoMissed?: boolean;
  /** Trace de report : où la séance est partie. */
  reportedTo?: { date: IsoDate; time: HourMinute };
  reportedAt?: Instant;
  /** Séance recréée par un report : identifiant de la séance d'origine. */
  reportedFrom?: string;
  /** Nombre de reports déjà subis par cette séance (2 au plus). */
  reportCount?: number;
  /** Raison d'un report ou d'un abandon. */
  reason?: ExcuseReason;
  reasonText?: string;
  /** Motif d'une séance excusée. */
  motive?: ConstraintMotive;
  motiveDetail?: string;
  /** Raison donnée après coup à une séance manquée. */
  lateExcuse?: ExcuseReason;
  lateExcuseText?: string;
  /** Séance exceptionnelle, ajoutée à la main. */
  extra?: boolean;
  /** Déplacée plus de 24 h avant (simple modification, sans raison). */
  moved?: boolean;
  /** Troisième séance excusée en 30 jours, maintenue : le signalement apparaît dans l'historique. */
  flagged?: boolean;
  /** Vérification GPS optionnelle au clic « J'arrive à la salle » (sans jamais stocker les coordonnées). */
  gpsStatus?: "a_la_salle" | "hors_zone" | "indisponible";
  /** Preuve photo optionnelle : seule la trace horodatée part en base, la vignette reste sur l'appareil. */
  photoProof?: { takenAt: Instant; imported: boolean };
  /** Pense-bête demandé au coach (« prendre ta ceinture ») : rappelé sur l'accueil et dans la relance du jour. */
  memo?: string;
  /** Rappel la veille à 20 h, demandé pour cette séance. */
  eve?: boolean;
  templateId?: string;
  plan?: SessionPlan;
  log?: SetLog[][];
  pendingSync?: boolean;
}

export type Weekday = 0 | 1 | 2 | 3 | 4 | 5 | 6;

export interface ProgramDay {
  /** 0 = lundi … 6 = dimanche. */
  weekday: Weekday;
  time: HourMinute;
  templateId?: string;
}

export type Muscle =
  | "Pectoraux"
  | "Dos"
  | "Trapèzes"
  | "Lombaires"
  | "Épaules"
  | "Biceps"
  | "Triceps"
  | "Avant-bras"
  | "Quadriceps"
  | "Ischios"
  | "Fessiers"
  | "Adducteurs"
  | "Mollets"
  | "Abdos"
  | "Cardio";
export type Equipment = "Barre" | "Haltères" | "Machine" | "Poulie" | "Kettlebell" | "Élastique" | "Sangles" | "Poids du corps" | "Cardio";
/** Famille de mouvement : sert à trouver un remplaçant qui fait le même travail avec un autre matériel. */
export type Movement =
  | "Pousser"
  | "Pousser en haut"
  | "Tirer"
  | "Tirer d'en haut"
  | "Squat"
  | "Fente"
  | "Charnière"
  | "Isolation"
  | "Gainage"
  | "Rotation"
  | "Porter"
  | "Explosif"
  | "Mobilité"
  | "Cardio";
export type Intensity = "Léger" | "Modéré" | "Soutenu";

/** Objectif du jour d'un exercice, fixé d'après les dernières séances (`domain/goals.ts`). */
export interface Goal {
  /** Première fois, une répétition ou des secondes de plus, un cran de charge, même dose à confirmer ou à retenter, un cran de moins. */
  kind: "depart" | "reps" | "duree" | "charge" | "tenir" | "reprise" | "moins";
  /** Répétitions (ou secondes) de la séance type : le bas de la fourchette. */
  base: number;
  sets: number;
  reps?: number;
  /** Haut de la fourchette : atteint partout, la charge monte. */
  repsMax?: number;
  weightKg?: number;
  seconds?: number;
}

export interface PlanItem {
  exerciseId: string;
  sets?: number;
  reps?: number;
  weightKg?: number;
  seconds?: number;
  minutes?: number;
  intensity?: Intensity;
  previousWeightKg?: number;
  why?: string;
  goal?: Goal;
  /** Note laissée pendant la séance, relue par le coach. */
  note?: string;
  /** Enchaîné en superset avec l'exercice suivant (sans repos entre A1 et A2). */
  superset?: boolean;
}

export interface SessionPlan {
  templateId?: string;
  name: string;
  items: PlanItem[];
  accepted?: boolean;
  /** Proposée par le coach, séance type telle quelle, choisie par moi, ou proposition ajustée. */
  source?: "coach" | "type" | "moi" | "coach+";
  /** Séance allégée : elle ne compte ni comme un recul, ni comme la base de la suite. */
  light?: boolean;
}

export interface Template {
  id: string;
  name: string;
  items: PlanItem[];
}

export interface Exercise {
  id: string;
  name: string;
  muscle: Muscle;
  secondary: Muscle[];
  equipment: Equipment;
  /** Absent : exercice perso. « Mobilité » reste hors du volume par muscle. */
  move?: Movement;
  kind: "force" | "temps" | "cardio";
  level: 1 | 2 | 3;
  /** Charge de référence (niveau intermédiaire), en kg : sert à recaler les charges et à en proposer une. */
  refKg?: number;
  /** La charge est une aide (tractions assistées) : moins il y en a, plus c'est dur. */
  assisted?: boolean;
  /** Pas de charge réglé par la personne (réglages du coach, `steps`). Sinon : celui du matériel. */
  step?: number;
  /** Un côté à la fois : la dose vaut pour chaque côté. */
  sides?: boolean;
  /** Un classique de la salle : en premier dans les listes. */
  classic?: boolean;
  /** Mouvement 3D (`public/3d/clips`). Absent : exercice perso, sans démonstration. */
  motion?: string;
  tip: string;
  own?: boolean;
}

export interface SetLog {
  reps?: number;
  weightKg?: number;
  seconds?: number;
  minutes?: number;
  /** Série d'échauffement : exclue du calcul de double progression et du volume de travail. */
  warmup?: boolean;
  done: boolean;
}

export type MemoryCategory = "Habitudes" | "Excuses" | "Ce qui marche" | "Contraintes";

export interface Memory {
  id: string;
  category: MemoryCategory;
  text: string;
  origin: string;
  date: IsoDate;
}

/** Mesures du corps, facultatives : poids en kg, tours en cm. Jamais envoyées à l'IA. */
export type MeasureKey = "poids" | "taille" | "epaules" | "poitrine" | "bras" | "cuisses" | "hanches" | "mollets";

/** Les mesures d'un jour : une seule ligne par jour, avec ce qui a été relevé. */
export interface Measure {
  id: string;
  date: IsoDate;
  values: Partial<Record<MeasureKey, number>>;
}

export interface Commitment {
  text: string;
  signedAt: IsoDate;
}

export interface PausePeriod {
  from: IsoDate;
  /** Dernier jour inclus. */
  to: IsoDate;
  motive: "Vacances" | "Blessure" | "Maladie" | "Autre";
  /** Pause prévue, pas encore commencée : elle se lance toute seule le jour venu. */
  planned?: boolean;
  /** Séances déjà posées qu'une pause prévue a mises de côté : elles reviennent si elle est annulée. */
  suspended?: Session[];
}

export interface GoalChange {
  /** Lundi à partir duquel l'objectif s'applique. */
  from: IsoDate;
  goal: number;
}

export type Body = "homme" | "femme";
export type Demand = "souple" | "normale" | "stricte";
export type Personality = "lucide" | "sergent" | "mentor";
export type Tone = "pose" | "direct" | "sansfiltre";
export type Frequency = "min" | "normale" | "soutenue";

export interface CoachSettings {
  personality: Personality;
  tone: Tone;
  demand: Demand;
  frequency: Frequency;
  /** Pas de charge par exercice, en kg, quand le matériel de la salle n'est pas celui par défaut. */
  steps?: Record<string, number>;
  /** Corps des démonstrations 3D. Absent : homme. */
  body?: Body;
}

export type ReminderKey = "rappel" | "confirmation" | "relance" | "insist" | "derniere" | "bilan";

export interface ReminderStep {
  key: ReminderKey;
  label: string;
  /** Décalage par rapport à T, en minutes. */
  offsetMin: number;
  enabled: boolean;
}

export interface NotificationSettings {
  enabled: boolean;
  permission: "granted" | "denied" | "default";
  intensity: "legere" | "normale" | "insistante";
  scenario: ReminderStep[];
  maxPerDay: number;
  quietFrom: HourMinute;
  quietTo: HourMinute;
  mutedWeekdays: Weekday[];
  /** null : le ton du coach. */
  tone: Tone | null;
  sessionRecap: boolean;
  sundayRecap: boolean;
}

/** Écrans que le coach peut ouvrir. */
export type CoachScreen =
  | "exercice"
  | "bibliotheque"
  | "seance"
  | "entrainement"
  | "recap"
  | "seances"
  | "seance_type"
  | "programme"
  | "programmes_prets"
  | "historique"
  | "bilan"
  | "mesures"
  | "photos"
  | "objectif"
  | "relances"
  | "coach"
  | "memoire"
  | "profil"
  | "pause"
  | "confidentialite"
  | "compte";

export interface CoachLink {
  screen: CoachScreen;
  /** Exercice, séance, séance type ou muscle visé. */
  target?: string;
  /** Objectif à signer. */
  goal?: number;
  label: string;
}

/** Élément du fil du coach. `conv` : la conversation à part à laquelle il appartient (absent : le fil principal). */
export type ThreadItem = ThreadEntry & { conv?: string };

type ThreadEntry =
  | { kind: "coach"; id: string; at: Instant; text: string; tag?: "Relance"; /** Caractères affichés pendant la réponse progressive. */ shown?: number }
  | { kind: "me"; id: string; at: Instant; text: string; failed?: boolean }
  | { kind: "action"; id: string; at: Instant; status: SessionStatus; title: string; detail: string; /** Détail d'un changement de contenu : « avant → après ». */ lines?: string[]; undone?: boolean }
  | { kind: "graph"; id: string; at: Instant }
  | { kind: "memory"; id: string; at: Instant; text: string; removed?: boolean }
  | { kind: "contract"; id: string; at: Instant }
  | { kind: "tally"; id: string; at: Instant }
  | {
      kind: "proposal";
      id: string;
      at: Instant;
      title: string;
      body: string;
      /** Un jour du programme qui change, ou le nouveau contenu d'une séance type. */
      change:
        | { from: Weekday; to: Weekday }
        | { templateId: string; name?: string; items: PlanItem[] }
        /** Plusieurs séances types d'un coup (recalage des charges). */
        | { templates: { id: string; items: PlanItem[] }[] }
        | { newTemplate: { name: string; items: PlanItem[]; weekdays?: Weekday[] } }
        /** Affecter une séance type à un jour du programme. */
        | { assignTemplate: { weekday: Weekday; templateId: string } }
        /** Supprimer une séance type. */
        | { deleteTemplateId: string }
        /** Changer l'horaire d'un jour (ou de tous les jours) du programme. */
        | { programTime: { weekday?: Weekday; time: HourMinute } }
        /** Un programme prêt à l'emploi à mettre en place. */
        | { programId: string }
        /** Toute la semaine d'un coup : jours, heures, séances types (`created` : rang dans `templates`, à créer). */
        | { week: { days: { weekday: Weekday; time: HourMinute; templateId?: string; created?: number }[]; templates: { name: string; items: PlanItem[] }[] } }
        /** Une pause, tout de suite ou plus tard. `to` : dernier jour inclus. */
        | { pause: { from: IsoDate; to: IsoDate; motive: PausePeriod["motive"] } };
      lines?: string[];
      /** « old » : une proposition plus récente la remplace. */
      state?: "ok" | "no" | "old";
    }
  | { kind: "plan"; id: string; at: Instant; sessionId: string }
  /** Un écran ouvert d'un toucher, ou la fiche d'un exercice avec sa démonstration. */
  | ({ kind: "link"; id: string; at: Instant } & CoachLink)
  | { kind: "sys"; id: string; at: Instant; text: string };

/** Ce dont le domaine a besoin pour juger une semaine. */
export interface CalendarContext {
  signupDate: IsoDate;
  program: ProgramDay[];
  /** Objectif hebdomadaire, éventuellement modifié au fil du temps. */
  goals: GoalChange[];
  pauses: PausePeriod[];
}
