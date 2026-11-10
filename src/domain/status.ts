import type { SessionStatus } from "./types";

/** Couleur de rôle : correspond à un token de styles/tokens.css. */
export type StatusTone = "neutre" | "accent" | "tension" | "echec";

/** Nom d'icône Lucide (trait de 2 px). */
export type StatusIcon = "Circle" | "CircleCheck" | "Timer" | "CircleHelp" | "Check" | "ArrowRight" | "Ban" | "X" | "Minus";

/** Apparence de la case dans « la semaine en cases ». */
export type WeekCaseStyle = "contour" | "contour-anime" | "pleine" | "pointilles" | "hachuree";

/**
 * Effet sur l'assiduité.
 * tenue : compte comme tenue · ratee : compte comme ratée · exclue : retirée du calcul (excusée)
 * trace : report, c'est la séance recréée qui compte · en_attente : issue pas encore connue
 */
export type StatusOutcome = "tenue" | "ratee" | "exclue" | "trace" | "en_attente";

export interface StatusMeta {
  key: SessionStatus;
  label: string;
  meaning: string;
  tone: StatusTone;
  icon: StatusIcon;
  weekCase: WeekCaseStyle;
  outcome: StatusOutcome;
  /** Action principale proposée par le statut. */
  primaryAction: string;
}

export const STATUS_ORDER: readonly SessionStatus[] = [
  "prevue",
  "confirmee",
  "en_cours",
  "a_valider",
  "terminee",
  "reportee",
  "abandonnee",
  "manquee",
  "excusee",
];

const META: Record<SessionStatus, StatusMeta> = {
  prevue: {
    key: "prevue",
    label: "Prévue",
    meaning: "Créneau à venir, sans réponse",
    tone: "neutre",
    icon: "Circle",
    weekCase: "contour",
    outcome: "en_attente",
    primaryAction: "J'y vais",
  },
  confirmee: {
    key: "confirmee",
    label: "Confirmée",
    meaning: "J'ai dit « J'y vais »",
    tone: "accent",
    icon: "CircleCheck",
    weekCase: "contour",
    outcome: "en_attente",
    primaryAction: "J'arrive à la salle",
  },
  en_cours: {
    key: "en_cours",
    label: "En cours",
    meaning: "J'ai signalé mon arrivée",
    tone: "accent",
    icon: "Timer",
    weekCase: "contour-anime",
    outcome: "en_attente",
    primaryAction: "Séance terminée",
  },
  a_valider: {
    key: "a_valider",
    label: "À valider",
    meaning: "Créneau passé après confirmation, sans bilan",
    tone: "tension",
    icon: "CircleHelp",
    weekCase: "contour",
    outcome: "en_attente",
    primaryAction: "Je l'ai faite",
  },
  terminee: {
    key: "terminee",
    label: "Terminée",
    meaning: "Séance validée",
    tone: "accent",
    icon: "Check",
    weekCase: "pleine",
    outcome: "tenue",
    primaryAction: "Voir le bilan",
  },
  reportee: {
    key: "reportee",
    label: "Reportée",
    meaning: "Déplacée à une date et une heure précises",
    tone: "tension",
    icon: "ArrowRight",
    weekCase: "pointilles",
    outcome: "trace",
    primaryAction: "Voir la nouvelle séance",
  },
  abandonnee: {
    key: "abandonnee",
    label: "Abandonnée",
    meaning: "Annulée par moi, sans nouvelle date",
    tone: "echec",
    icon: "Ban",
    weekCase: "pleine",
    outcome: "ratee",
    primaryAction: "Ajouter une séance de rattrapage",
  },
  manquee: {
    key: "manquee",
    label: "Manquée",
    meaning: "Créneau passé sans réponse après la dernière relance, ou ratée déclarée",
    tone: "echec",
    icon: "X",
    weekCase: "pleine",
    outcome: "ratee",
    primaryAction: "En parler au coach",
  },
  excusee: {
    key: "excusee",
    label: "Excusée",
    meaning: "Vraie contrainte : maladie, blessure, déplacement, imprévu sérieux",
    tone: "neutre",
    icon: "Minus",
    weekCase: "hachuree",
    outcome: "exclue",
    primaryAction: "Voir la raison",
  },
};

export function statusMeta(status: SessionStatus): StatusMeta {
  return META[status];
}

export function isHeld(status: SessionStatus): boolean {
  return META[status].outcome === "tenue";
}

export function isFailed(status: SessionStatus): boolean {
  return META[status].outcome === "ratee";
}

export function isOpen(status: SessionStatus): boolean {
  return META[status].outcome === "en_attente";
}
