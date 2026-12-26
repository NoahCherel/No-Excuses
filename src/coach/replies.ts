import { weekday } from "@/domain/dates";
import { capitalize, DAY_LONG, formatTime, momentOf, plural } from "@/domain/format";
import type { ExcuseReason, Session } from "@/domain/types";
import { weeksWord } from "./lines";

/**
 * Répliques de secours du fil : utilisées quand l'IA est indisponible, et comme base sans IA.
 * Elles citent les vrais chiffres (passés en contexte), ne dépassent pas quatre phrases et finissent
 * le plus souvent par une question ou une échéance.
 */

export interface ReplyContext {
  held: number;
  goal: number;
  streak: number;
  /** Assiduité sur 8 semaines, arrondie. */
  pct: number | null;
  /** « mercredi, 19 h 30 » */
  next: string;
  mondays: { reported: number; total: number };
  /** Parmi les 8 dernières excuses. */
  excuses: { total: number; byReason: Partial<Record<ExcuseReason, number>> };
  /** La séance du même jour, la semaine dernière, a déjà été reportée au lendemain. */
  tomorrowLastWeek?: boolean;
}

const dayOf = (s: Pick<Session, "date">) => DAY_LONG[weekday(s.date)]!;

export const R = {
  confirmed: (untilTime: string) => `Noté. Je te laisse tranquille jusqu'à ${formatTime(untilTime)}. Ensuite, tu me rends des comptes.`,
  confirmedAnyway: (s: Session) => `Bien. C'est ce que tu as signé. Rendez-vous à ${formatTime(s.time)}.`,
  maintained: (s: Session) => `Bien. Tu maintiens. ${formatTime(s.time)}.`,
  locked: "Cette séance ne se déplace plus. Tu la tiens ou tu l'abandonnes.",
  askReason: (s: Session, ctx: ReplyContext) =>
    weekday(s.date) === 0 && ctx.mondays.reported >= 2
      ? `Encore un lundi : ${ctx.mondays.reported} reports sur tes ${ctx.mondays.total} derniers. Pourquoi, cette fois ?`
      : "Un report demande une raison. Laquelle ?",
  /** `remind` : quand part la prochaine relance (« à 18 h », « la veille à 20 h »), ou null si aucune ne part. */
  reportPitch: (reason: ExcuseReason, s: Session, ctx: ReplyContext, target: string, remind: string | null) => {
    const n = ctx.excuses.byReason[reason] ?? 0;
    // Un seul motif au casier ne dit rien : les chiffres ne sortent qu'à partir de deux excuses.
    const counts = n > 0 && ctx.excuses.total > 1 ? `${n} de tes ${ctx.excuses.total} dernières excuses` : null;
    let head: string;
    if (reason === "Fatigue" && weekday(s.date) === 0) head = `${counts ? `Crevé, c'est ${counts}.` : "Crevé, un lundi."} Tu as vraiment besoin de repos, ou c'est le lundi qui coince encore ?`;
    else if (reason === "Fatigue") head = `${counts ? `Fatigue : ${counts}.` : "Fatigue, donc."} Besoin de repos, ou besoin d'une excuse ?`;
    else if (reason === "Manque de temps") head = `${counts ? `Manque de temps : ${counts}.` : "Manque de temps, donc."} Une heure, ça se trouve.`;
    else if (ctx.tomorrowLastWeek) head = `Demain, c'était déjà ta réponse ${dayOf(s)} dernier. Qu'est-ce qui change cette fois ?`;
    else head = "Demain, c'est facile à dire. Qu'est-ce qui sera différent ?";
    return `${head} Si tu reportes, c'est ${target}${remind ? `, et je te relance ${remind}` : ""}.`;
  },
  reported: (target: Session, remind: string | null) =>
    `C'est noté. ${capitalize(dayOf(target))}, ${formatTime(target.time)}. ${remind ? `Je te relance ${remind}. ` : ""}Celle-là, tu la tiens.`,
  askNope: "Dis-moi pourquoi. Une vraie contrainte, ou tu lâches cette séance ?",
  sick: (s: Pick<Session, "time">) =>
    `Malade, ça ne se discute pas. Tu ne t'entraînes pas ${momentOf(s.time)}. Je marque la séance comme excusée, ta série ne bouge pas. D'accord ?`,
  hurt: "Blessé, on arrête là. Pas d'entraînement, et montre ça à un professionnel de santé si ça dure. Je marque la séance comme excusée. D'accord ?",
  unsure: "Douleur, ou juste difficile ? Si ça fait mal, on arrête là.",
  distress: "Là, la séance passe après. Parle à quelqu'un aujourd'hui : un proche, ton médecin, ou le 3114, gratuit, jour et nuit. Je peux tout mettre en pause. Tu veux ?",
  urgent: "Arrête tout, assieds-toi. Poitrine qui serre, souffle court, malaise, douleur dans le bras ou la mâchoire : appelle le 15 ou le 112, maintenant. Si tu n'es pas seul, préviens quelqu'un. La séance ne compte pas, toi oui.",
  healthNothingToCancel: "Santé d'abord. Rien à annuler aujourd'hui. Repose-toi, et si ça dure, on met l'app en pause.",
  thirdExcused: (rank: number) =>
    `Santé d'abord, toujours. C'est ta ${rank === 3 ? "troisième" : `${rank}e`} séance excusée en 30 jours. Tu me dis ce qui se passe ? Si ça dure, la pause est faite pour ça.`,
  excused: (streak: number, next: string | null) =>
    `C'est fait. Repos. ${streak ? `Ta série reste à ${plural(streak, "semaine", "semaines")}.` : "Ta série ne bouge pas."}${next ? ` On reprend ${next}, si ça va.` : " On reprend quand ça ira."}`,
  kept: "Entendu. Je ne touche à rien. Prends soin de toi d'abord.",
  dropped: (next: string) => `Abandonnée. Au casier : manque de motivation. Prochaine : ${next}. Celle-là, on ne la négocie pas.`,
  arrived: "Tu y es. Je me tais jusqu'à la fin.",
  done: (held: number, goal: number, streak: number) =>
    held >= goal
      ? `${held} sur ${goal}. ${streak >= 2 ? `${weeksWord(streak)} semaines tenues. Ce n'est plus un coup de chance.` : "Semaine tenue."} Comment c'était, en un mot ?`
      : `C'est fait. ${held} sur ${goal} cette semaine. Comment c'était, en un mot ?`,
  feel: (word: string, next: string) => `Noté : ${word}. Prochaine : ${next}.`,
  missedDeclared: (s: Session) => `${capitalize(dayOf(s))} n'a pas eu lieu. On ne le rattrape pas en parlant. Qu'est-ce qui s'est passé ?`,
  corrected: "Corrigé. Déclarée après coup. La prochaine, valide-la sur place.",
  mondayProblem: (reason: ExcuseReason, failed: number, total: number) =>
    `${reason}, un lundi. Le problème n'est pas là. C'est le lundi : ${failed} de tes ${total} derniers ont sauté. Je te propose de le déplacer au mardi, même heure.`,
  reasonNoted: (reason: ExcuseReason, next: string) => `Noté au casier : ${reason.toLowerCase()}. Prochaine : ${next}. Prépare ton sac la veille.`,
  status: (ctx: ReplyContext) =>
    `${ctx.held} sur ${ctx.goal} cette semaine. ${ctx.pct ?? "—"} % sur 8 semaines, série de ${ctx.streak} semaine${ctx.streak > 1 ? "s" : ""}. Prochaine : ${ctx.next}.`,
  planPitch: (ctx: ReplyContext) =>
    ctx.mondays.reported >= 2
      ? `Ton point faible, c'est le lundi : ${ctx.mondays.reported} reports sur ${ctx.mondays.total}. Je te propose de le déplacer.`
      : "Ton programme tient. Tu veux changer un jour ? Ça se fait dans Séances, avec ou sans moi.",
  programChanged: (days: string, time: string) => `C'est fait. Dès la semaine prochaine : ${days}, ${formatTime(time)}. Le lundi n'est plus une excuse.`,
  programKept: "Très bien. Le lundi reste. Alors tu l'assumes.",
  programChangedAny: (days: string, time: string) => `C'est fait. Dès la semaine prochaine : ${days}, ${formatTime(time)}. Tu l'as choisi, tu le tiens.`,
  programKeptAny: "Très bien. Rien ne bouge. Alors tu l'assumes.",
  lightened: (when: string) => `Allégée : une série ou 10 % de moins partout. ${capitalize(when)}, tu y vas quand même ?`,
  explainHere: (name: string, tip: string, muscles: string[], mistake?: { title: string; fix: string }) =>
    [
      `**${name}**`,
      ...(tip.match(/[^.?!]+[.?!]+/g) ?? [tip]).map((x) => `- ${x.trim()}`),
      `- **Muscles** : ${muscles.join(", ")}.`,
      ...(mistake ? [`- **Erreur courante** : ${mistake.title.toLowerCase()}. ${mistake.fix}`] : []),
    ].join("\n"),
  explainNowhere: "Dis-moi quel exercice, ou ouvre sa fiche dans Séances : la démonstration et le conseil y sont.",
  harderNowhere: "Ça se règle pendant la séance, série par série. Ou dis-moi quel exercice et quelle charge.",
  swapHere: "Touche « Remplacer » sous l'exercice : je te propose le même muscle.",
  nothingToEdit: "Aucune séance à venir à modifier. Ajoute-en une, ou attends lundi.",
  editOpen: "Voilà le contenu. Change ce que tu veux : ça reste une séance, et elle compte.",
  templateChanged: (name: string) => `C'est changé dans ${name}. Ça vaut pour les prochaines séances.`,
  programInstalled: (name: string) => `${name} est en place sur tes jours. Regarde tes séances de la semaine : ça commence à la prochaine.`,
  templateKept: "Rien ne change dans ta séance type. On en reste là.",
  loadsChanged: "C'est recalé. Tes prochaines séances partent de ces charges, et chaque séance saisie les ajuste.",
  templateCreated: (name: string) => `${name} est dans tes séances types. Tu la places quel jour ?`,
  firstAnswer: (next: string) => `Noté. Je m'en souviendrai le jour où ça recommence. Première séance : ${next}.`,
  resumed: (next: string) => `On reprend. Prochaine : ${next}.`,
  other: (s: Session | null, next: string) =>
    s && s.status === "prevue" ? `Je note. Mais la question reste : ${formatTime(s.time)}, tu y vas ?` : `Reçu. Prochaine séance : ${next}.`,
  help: [
    "Tout ce que font les boutons, en une phrase.",
    "- **Ta séance** : « allège ce soir », « j'ai que 35 minutes », « remplace le squat ».",
    "- **Ton planning** : « passe à 4 jours », « ajoute samedi 10 h », « pause du 20 au 30 ».",
    "- **À la salle** : « série faite, 8 à 60 », « trop lourd », « repos 2 minutes ».",
    "- **Tes chiffres** : « j'ai progressé au développé couché ? », « je pèse 78 kg ».",
    "- **Un exercice** : « comment faire un rowing barre ? », « un exercice pour les ischios ».",
    "- **Moi** : « sois plus dur », « rien après 21 h », « rappelle-moi ma ceinture vendredi ».",
    "Par quoi on commence ?",
  ].join("\n"),
  measured: (what: string, trend: string | null) => `Noté : ${what}${trend && /^[+−]/.test(trend) ? `, soit ${trend}` : trend ? `. ${trend}` : ""}. Un chiffre, pas un verdict. On remesure dans deux semaines ?`,
  nothingToUndo: "Rien à annuler ici. Dis-moi ce que tu veux changer.",
  nothingPending: "Aucune proposition n'attend ta réponse. Tu veux changer quoi ?",
  weekSet: (days: string, next: string) => `C'est en place : ${days}. Prochaine : ${next}.`,
  weekSetGoal: (days: string, n: number, goal: number) => `C'est en place : ${days}. Ton objectif, lui, est resté à ${goal}. Tu signes pour ${n} ?`,
  pauseSet: (until: string) => `En pause. Reprise le ${until} Je t'écris la veille, pas avant.`,
  pausePlanned: (from: string, to: string, until: string) => `C'est prévu. Rien du ${from} au ${to} Reprise le ${until} Je t'écris la veille.`,
  pauseKept: "Pas de pause, alors. Tes séances restent.",
  arrivedReady: "Tu y es. Ta séance est prête : ouvre-la, je me tais.",
  setDone: (left: number) => (left > 0 ? `Noté. Encore ${left}.` : "Noté. Exercice bouclé."),
  wrapUp: "On s'arrête là. Ce qui est fait compte.",
  freeReady: (duration: string) => `Séance lancée, environ ${duration}. Ouvre-la, je me tais.`,
  freeStarted: "Séance libre lancée. Choisis tes exercices, ou dis-moi quoi travailler.",
  aiSilent: "Le coach n'a pas répondu. Réessaie dans un instant ; les boutons, eux, marchent toujours.",
  noCoach: "Toujours pas de coach. Les réponses rapides marchent.",
};

export const FEEL_WORD: Record<"f2" | "f3" | "f4", [string, 2 | 3 | 4]> = { f2: ["dur", 2], f3: ["correct", 3], f4: ["facile", 4] };

export const NOTICE = {
  offline: "Hors ligne. Le coach est indisponible. Tes actions de séance partent au retour du réseau.",
  ia: "Coach indisponible. Répliques de secours actives : réponses rapides et boutons de séance marchent toujours.",
  limit: "Limite d'usage atteinte. Je reviens demain. D'ici là : réponses rapides et boutons de séance.",
};
