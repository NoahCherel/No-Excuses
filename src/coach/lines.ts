import { loadText } from "@/domain/content";
import { addDays, addMinutes, instant, instantDate, instantTime, minutesBetween, weekday } from "@/domain/dates";
import { capitalize, DAY_LONG, endDot, formatDate, formatDuration, formatTime, momentOf } from "@/domain/format";
import type { ReminderPhase } from "@/domain/today";
import { noShowDeadline } from "@/domain/transitions";
import type { ConstraintMotive, Exercise, Instant, IsoDate, ReminderKey, Session, Tone } from "@/domain/types";

/**
 * Répliques du coach, préécrites : utilisées sur l'accueil, l'interpellation et les notifications,
 * avec ou sans IA. Voix : phrases courtes, chiffres réels, quatre phrases au plus, une question ou une échéance.
 */

export const ORDINAL = ["", "Premier", "Deuxième", "Troisième", "Quatrième", "Cinquième", "Sixième"] as const;
export const ordinal = (n: number) => ORDINAL[Math.max(1, Math.min(n, 6))]!;

const dayName = (s: Pick<Session, "date">) => DAY_LONG[weekday(s.date)];

export interface Notification {
  title: string;
  body: string;
}

/** Heure où une séance sans réponse est notée manquée : début + durée + 30 min. */
const missedAt = (s: Session, durationMin: number) => formatTime(instantTime(noShowDeadline(s, { durationMin })));

/** « Hier, tu as dit mardi. On est mardi. 19 h 30. » : « hier » seulement si le report date d'hier. */
function saidLine(s: Session): string {
  const day = dayName(s);
  const yesterday = !!s.reportedAt && instantDate(s.reportedAt) === addDays(s.date, -1);
  return `${yesterday ? "Hier, tu as dit" : "Tu avais dit"} ${day}. On est ${day}. ${formatTime(s.time)}.`;
}

/** Contenu d'une relance. Titre court, corps de 120 caractères au plus. Le premier rappel porte le pense-bête de la séance. */
export function notificationFor(key: ReminderKey, s: Session, at: Instant, tone: Tone = "direct", durationMin = 60): Notification {
  const n = reminderText(key, s, at, tone, durationMin);
  return key === "rappel" && s.memo ? { ...n, body: `Pense-bête : ${s.memo}. Tu y vas ?` } : n;
}

function reminderText(key: ReminderKey, s: Session, at: Instant, tone: Tone, durationMin: number): Notification {
  const h = formatTime(s.time);
  const moment = momentOf(s.time);
  const start = instant(s.date, s.time);
  if (key === "bilan") {
    if (tone === "pose") return { title: "Séance terminée ?", body: "Valide-la quand tu as cinq secondes." };
    if (tone === "sansfiltre") return { title: "Alors, c'est fait ?", body: "Ne laisse pas traîner. Valide maintenant." };
    return { title: "Alors, c'est fait ?", body: "Valide ta séance, ça prend 5 secondes." };
  }
  if (key === "insist") {
    if (tone === "pose") return { title: "Des nouvelles ?", body: "Ta séance a commencé il y a 30 minutes. Tu as pu y aller ?" };
    if (tone === "sansfiltre") return { title: "30 minutes de silence.", body: "Soit tu es à la salle, soit tu assumes. Réponds." };
    return { title: "Toujours rien.", body: "Ta séance a commencé il y a 30 minutes. Tu y vas ou tu m'expliques ?" };
  }
  if (s.reportedFrom && key === "rappel") {
    if (tone === "pose") return { title: `Séance reportée : ${moment}.`, body: `On avait déplacé à ${dayName(s)}, ${h}. C'est toujours bon ?` };
    if (tone === "sansfiltre") return { title: "Pas deux reports.", body: `Tu avais dit ${dayName(s)} ${h}. On y est.` };
    return { title: `Séance reportée : c'est ${moment}.`, body: saidLine(s) };
  }
  if (key === "rappel") {
    if (tone === "pose") return { title: `Séance prévue à ${h}.`, body: `Tu confirmes que tu maintiens ${moment} ?` };
    if (tone === "sansfiltre") return { title: `${h}. Pas de négociation.`, body: "Sac prêt ou excuse prête ? Réponds." };
    return { title: `${h}, toujours d'actualité ?`, body: "Sac prêt ou excuse prête ? Réponds maintenant." };
  }
  if (key === "confirmation") {
    const mins = Math.max(1, minutesBetween(at, start));
    if (tone === "pose") return { title: "C'est bientôt l'heure.", body: `Ta séance est dans ${mins} minutes. Tu confirmes ?` };
    if (tone === "sansfiltre") return { title: `${h}. Tu y vas, oui ou non ?`, body: `Dans ${mins} minutes, c'est l'heure. Ne fais pas semblant de ne pas voir.` };
    return { title: "Tu pars quand ?", body: `Dans ${mins} minutes, c'est l'heure. Dis-moi si tu y vas.` };
  }
  if (key === "relance") {
    if (tone === "pose") return { title: "Ta séance commence.", body: "Dis-moi si tu y vas ou si tu dois reporter." };
    if (tone === "sansfiltre") return { title: "Silence radio.", body: "C'est l'heure et tu n'as rien dit. Réponds maintenant." };
    return { title: "Silence radio.", body: "Ta séance commence. Tu y vas ou tu m'expliques." };
  }
  const deadline = missedAt(s, durationMin);
  if (tone === "pose") return { title: "Dernière vérification.", body: `Sans nouvelle à ${deadline}, la séance passera en manquée.` };
  if (tone === "sansfiltre") return { title: "Dernier avertissement.", body: `À ${deadline}, je la note manquée. Maintenant ou jamais.` };
  return { title: `Dernière chance pour ${moment}.`, body: `Sans réponse à ${deadline}, je note cette séance comme manquée.` };
}

const PHASE_KEY: Record<1 | 2 | 3 | 4, ReminderKey> = { 1: "rappel", 2: "confirmation", 3: "relance", 4: "derniere" };

export function notificationForPhase(phase: ReminderPhase, s: Session, now: Instant, tone: Tone = "direct", durationMin = 60): Notification {
  const p = Math.max(1, Math.min(4, phase)) as 1 | 2 | 3 | 4;
  return notificationFor(PHASE_KEY[p], s, now, tone, durationMin);
}

export const MISSED_NEXT_DAY: Notification = { title: "Hier n'a pas eu lieu.", body: "On en parle deux minutes ?" };

/** Notification du dimanche soir (19 h) : récapitulatif et lien vers /bilan-hebdo. */
export function sundayNotification(held: number, goal: number, streak = 0): Notification {
  const achieved = goal > 0 && held >= goal;
  return {
    title: `Ta semaine : ${held} sur ${goal}.`,
    body: achieved && streak >= 2 ? `${streak} semaines de suite. Ton bilan est prêt.` : achieved ? "Semaine tenue. Ton bilan est prêt." : "Ton bilan est prêt.",
  };
}

/** Rappel la veille à 20 h. `silenced` : séance du matin, le rappel du jour même tombe dans la plage silencieuse. */
export function eveSessionNotification(s: Session, tone: Tone = "direct", silenced = false): Notification {
  const h = formatTime(s.time);
  if (s.memo) return { title: `Demain, ${h}.`, body: `Prépare ton sac ce soir. Pense-bête : ${s.memo}.` };
  if (silenced) {
    if (tone === "pose") return { title: `Demain, ${h}.`, body: "Je ne t'écris pas la nuit. Tu prépares ton sac et ton réveil ce soir ?" };
    if (tone === "sansfiltre") return { title: `Demain, ${h}.`, body: "Pas de rappel la nuit, donc pas d'excuse au réveil. Sac prêt, réveil réglé ?" };
    return { title: `Demain, ${h}.`, body: "Je ne t'écris pas la nuit. Ton sac est prêt, ton réveil est réglé ?" };
  }
  if (tone === "pose") return { title: `Demain, ${h}.`, body: "Pense à préparer ton sac ce soir." };
  if (tone === "sansfiltre") return { title: `Demain, ${h}.`, body: "Sac prêt ce soir. Zéro excuse demain." };
  return { title: `Demain, ${h}.`, body: "Prépare ton sac ce soir, pas de négociation demain." };
}

/** Veille de fin de pause (19 h) : unique message envoyé pendant une pause. */
export function pauseResumeEveNotification(until: IsoDate): Notification {
  return { title: "Reprise demain.", body: `Ta pause s'arrête le ${endDot(formatDate(until))} Séances et relances reprennent.` };
}

/** Charge jamais atteinte : récapitulatif et message de fin de séance. */
export function recordLine(e: Pick<Exercise, "name" | "assisted">, weightKg: number): string {
  return `${e.name} : ${loadText(e, weightKg)}. ${e.assisted ? "Tu n'en avais jamais eu aussi peu." : "Tu n'avais jamais mis autant."}`;
}

/* ---------- Accueil : réplique du haut, selon la situation ---------- */

export interface WeekdayStat {
  reported: number;
  total: number;
}

/** Séance Prévue : la réplique monte en tension avec les relances. */
export function plannedLine(s: Session, phase: ReminderPhase, now: Instant, monday: WeekdayStat, durationMin = 60): string {
  const h = formatTime(s.time);
  const J = capitalize(dayName(s));
  const isMonday = weekday(s.date) === 0;
  if (s.extra && phase <= 1) return `Séance ajoutée. ${J}, ${h}. Tu l'as choisie, tu la tiens.`;
  if (s.reportedFrom && phase <= 1) return saidLine(s);
  if (phase === 0) return isMonday ? `Lundi. Ton jour préféré pour trouver une excuse. ${h}, c'est noté.` : `${J}. ${h}, c'est noté.`;
  if (phase === 1) {
    return isMonday && monday.reported >= 2
      ? `${monday.reported} reports sur tes ${monday.total} derniers lundis. ${capitalize(momentOf(s.time))}, tu y vas ?`
      : `${h}, toujours d'actualité ? Sac prêt ou excuse prête ?`;
  }
  if (phase === 2) return `Dans ${minutesBetween(now, instant(s.date, s.time))} minutes, c'est l'heure. Tu pars quand ?`;
  if (phase === 3) return "Silence radio. Ta séance commence. Tu y vas ou tu m'expliques.";
  return `Dernière chance pour ${momentOf(s.time)}. Sans réponse à ${missedAt(s, durationMin)}, je la note manquée.`;
}

export function confirmedLine(s: Session, durationMin: number): string {
  return `Noté. Je te laisse tranquille jusqu'à ${formatTime(instantTime(addMinutes(instant(s.date, s.time), durationMin + 30)))}. Ensuite, tu me rends des comptes.`;
}

export const IN_PROGRESS_LINE = "Tu y es. Je me tais jusqu'à la fin.";
export const TO_VALIDATE_LINE = "Tu avais dit « J'y vais ». Alors, c'est fait ?";

export function doneLine(s: Session, held: number, goal: number): string {
  return s.proof === "apres"
    ? `Noté, après coup. ${held} sur ${goal}. La prochaine, valide-la sur place.`
    : `C'est fait. ${held} sur ${goal} cette semaine. Comment c'était, en un mot ?`;
}

/** « Quatre semaines tenues. Ce n'est plus un coup de chance. » */
export const WEEKS_WORD = ["Zéro", "Une", "Deux", "Trois", "Quatre", "Cinq", "Six", "Sept", "Huit", "Neuf", "Dix"] as const;
export const weeksWord = (n: number) => (n <= 10 ? WEEKS_WORD[n]! : String(n));

export function goalReachedLine(held: number, goal: number, streak: number): string {
  if (streak >= 2) return `${held} sur ${goal}. ${weeksWord(streak)} semaines tenues. Ce n'est plus un coup de chance. Ne change rien.`;
  return `${held} sur ${goal}. Semaine tenue. Ne change rien.`;
}

export function missedLine(s: Session, nextLong: string): string {
  return `${capitalize(dayName(s))} n'a pas eu lieu. On ne le rattrape pas en parlant. ${nextLong}.`;
}

export function reportedLine(target: { date: string; time: string }, rank: number): string {
  return `Reportée à ${DAY_LONG[weekday(target.date)]}, ${formatTime(target.time)}. ${ordinal(rank)} report en 14 jours. Celle-là, tu la tiens.`;
}

export function abandonedLine(s: Session, nextLong: string): string {
  return `Abandonnée. Raison notée : ${(s.reason ?? "aucune").toLowerCase()}. Prochaine : ${nextLong.toLowerCase()}.`;
}

/** Vraie contrainte : registre du repos, jamais de pression. */
export function excusedLine(motive: ConstraintMotive | undefined, nextDay: string): string {
  switch (motive) {
    case "Blessure":
      return "Blessé, ça ne se discute pas. Repos, et vois un professionnel si ça dure. Ta série ne bouge pas.";
    case "Déplacement":
      return `Déplacement noté. Ta série ne bouge pas. On reprend ${nextDay}.`;
    case "Imprévu sérieux":
      return `Imprévu noté. Ça arrive. Ta série ne bouge pas. On reprend ${nextDay}.`;
    default:
      return `Malade, ça ne se discute pas. Repos. Ta série ne bouge pas. On reprend ${nextDay} si ça va.`;
  }
}

export function compromisedLine(goal: number, nextDay: string | null): string {
  return `${goal} sur ${goal}, c'est fini avec ce qui reste. ${nextDay ? `Il reste ${nextDay}.` : "Il ne reste rien de prévu."} Une séance tenue vaut mieux que zéro.`;
}

export const PAUSE_LINE = "Pause. Je ne t'écris pas. Je reviens la veille de la reprise.";

export function firstDayLine(firstName: string, first: Session | null, today: string): string {
  if (!first) return `${firstName}. Tu as signé. Première séance à programmer.`;
  const when = first.date === today ? momentOf(first.time) : dayName(first);
  return `${firstName}. Tu as signé. Première séance ${when}, ${formatTime(first.time)}.`;
}

export function restLine(nextLong: string | null): string {
  return nextLong ? `Rien aujourd'hui. ${nextLong}. Prépare ton sac la veille.` : "Aucune séance. Difficile d'en rater une, remarque.";
}

/** Taille de la réplique : 56 pt, réduite à 46, 40 puis 36 selon la longueur. */
export function lineSize(text: string): 56 | 46 | 40 | 36 {
  const n = text.length;
  return n <= 40 ? 56 : n <= 62 ? 46 : n <= 92 ? 40 : 36;
}

/** Compte à rebours : « dans 1 h 18 », « commencée depuis 5 min ». */
export function countdown(diffMin: number): string {
  if (diffMin >= 1440) return `dans ${Math.floor(diffMin / 1440)} j`;
  if (diffMin > 0) return `dans ${formatDuration(diffMin)}`;
  if (diffMin === 0) return "commence maintenant";
  return `commencée depuis ${formatDuration(-diffMin)}`;
}
