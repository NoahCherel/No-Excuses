import { aiCoach } from "@/coach/ai";
import { motionNow, motionsReady, warmMotions } from "@/api/motions";
import { PROGRAMS } from "@/data/programs";
import { healthSignal, MISSED_REPLIES, mentionsHealth, parseTopic, type Intent, type Suggestion } from "@/coach/intents";
import { FEEL_WORD, R, type ReplyContext } from "@/coach/replies";
import { parseActions, planActions, type CoachAction } from "@/domain/coachActions";
import { threadOf, withoutConversation } from "@/domain/conversations";
import { dose, estimatedDuration, exerciseNamed, exerciseOf, exercisesLabel, exercisesMentioned, kg, shortList, withLoad } from "@/domain/content";
import { currentSession } from "@/domain/today";
import { addDays, addMinutes, instant, instantDate, instantTime, minutesBetween, weekday } from "@/domain/dates";
import { excusedReview, excuseEntries } from "@/domain/excuses";
import { goalText, stallOf } from "@/domain/goals";
import { capitalize, DAY_LONG, formatDate, formatDuration, formatTime, plural } from "@/domain/format";
import { moveProgramDay } from "@/domain/program";
import { easierLoad, harderLoad, lastPerf, type History } from "@/domain/progression";
import { applyIntensity, reminderWhen } from "@/domain/reminders";
import { focusText } from "@/domain/workout";
import { statusMeta } from "@/domain/status";
import type { ConstraintMotive, ExcuseReason, Exercise, Feel, Memory, PlanItem, Session, ThreadItem, Weekday } from "@/domain/types";
import type { CoachReply, CoachRequest } from "@/server/coach";
import {
  applyQuiet,
  checkArrivalGps,
  doReport,
  newId,
  openSheet,
  restore,
  snapshotUndo,
  timing,
  toast,
  useApp,
  type Undo,
} from "./app";
import { deriveStats, exerciseHistory, libraryOf } from "./derived";
import { currentLevel, installReadyProgram, proposedPlan, reportChoices, stalledIn, updateTemplate } from "./planning";
import { resumeNow } from "./settings";
import { canPlan, setRestOf, useWorkoutUi } from "./workout";

/**
 * Le fil du coach : réponses rapides, suggestions, texte libre, cartes d'action et de contexte.
 * Toutes les actions de séance marchent sans IA. Quand elle est là, l'IA répond au texte libre et peut
 * proposer des changements de contenu : ils passent par domain/coachActions.ts avant d'être appliqués.
 */

export const coachTiming = { typing: 650, step: 30, chars: 3 };

const get = () => useApp.getState();
const set = useApp.setState;

/** Instantanés pour annuler la dernière carte d'action. */
const undoOf = new Map<string, Undo>();

const prefersReduced = () => typeof window !== "undefined" && !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

function push(item: ThreadItem | Omit<ThreadItem, "id" | "at">) {
  const conv = get().conv;
  const full = { id: newId("t"), at: get().now, ...(conv ? { conv } : {}), ...item } as ThreadItem;
  set((s) => ({ thread: [...s.thread, full] }));
  return full;
}

/** Carte d'action : toute action du coach laisse une trace, annulable. */
function card(status: Session["status"], title: string, detail: string, before: Undo, lines?: string[]) {
  const offline = get().conditions.offline;
  const item = push({ kind: "action", status, title, detail: offline ? `${detail} · à synchroniser` : detail, ...(lines?.length ? { lines } : {}) } as ThreadItem);
  undoOf.set(item.id, before);
  return item;
}

let typingTimer: ReturnType<typeof setTimeout> | undefined;
let revealTimer: ReturnType<typeof setInterval> | undefined;

/** Réponse du coach : indicateur de génération, puis texte affiché progressivement. Hors ligne il se tait, sauf si la santé est en jeu. */
export function coachSay(text: string, opt: { after?: (ThreadItem | Omit<ThreadItem, "id" | "at">)[]; suggestions?: Suggestion[]; health?: boolean } = {}) {
  clearTimeout(typingTimer);
  clearInterval(revealTimer);
  if (get().conditions.offline && !opt.health) {
    set({ typing: false, suggestions: null });
    return;
  }
  const finish = (id: string) => {
    set((s) => ({ thread: s.thread.map((x) => (x.id === id && x.kind === "coach" ? { ...x, shown: undefined } : x)) }));
    for (const a of opt.after ?? []) {
      push(a);
      if (a.kind === "memory") rememberMemory((a as { text: string }).text);
    }
    set({ suggestions: opt.suggestions ?? null });
  };
  const instantMode = coachTiming.typing === 0 || prefersReduced();
  set({ typing: true, suggestions: null });
  const start = () => {
    const msg = push({ kind: "coach", text, shown: instantMode ? undefined : 0 } as ThreadItem);
    set({ typing: false });
    if (instantMode) return finish(msg.id);
    revealTimer = setInterval(() => {
      const cur = get().thread.find((x) => x.id === msg.id);
      if (!cur || cur.kind !== "coach") return clearInterval(revealTimer);
      const shown = (cur.shown ?? 0) + coachTiming.chars;
      if (shown >= text.length) {
        clearInterval(revealTimer);
        finish(msg.id);
      } else set((s) => ({ thread: s.thread.map((x) => (x.id === msg.id && x.kind === "coach" ? { ...x, shown } : x)) }));
    }, coachTiming.step);
  };
  if (instantMode) start();
  else typingTimer = setTimeout(start, coachTiming.typing);
}

/* ---------- Contexte chiffré pour les répliques ---------- */

export function replyContext(): ReplyContext {
  const s = get();
  const st = deriveStats(s);
  const last8 = excuseEntries(s.sessions).slice(0, 8);
  const byReason: ReplyContext["excuses"]["byReason"] = {};
  for (const e of last8) byReason[e.reason] = (byReason[e.reason] ?? 0) + 1;
  return {
    held: st.held,
    goal: st.goal,
    streak: st.streak,
    pct: st.attendance8.rate === null ? null : Math.round(st.attendance8.rate),
    next: (st.nextLong ?? "rien de prévu").toLowerCase(),
    // Sans lundi au programme, le lundi n'est plus un sujet : rien à déplacer.
    mondays: s.program.some((p) => p.weekday === 0) ? st.mondays : { reported: 0, total: 0 },
    excuses: { total: last8.length, byReason },
  };
}

/** Le même jour, la semaine dernière, la réponse était déjà « demain ». */
const saidTomorrow = (s: Session) => get().sessions.some((x) => x.date === addDays(s.date, -7) && x.status === "reportee" && x.reason === "Report au lendemain");

const dayLabel = (s: Session) => formatDate(s.date);

/* ---------- Mémoire ---------- */

export function rememberMemory(text: string) {
  const s = get();
  if (s.memories.some((m) => m.text === text)) return;
  const m: Memory = {
    id: newId("m"),
    category: /manqu|excuse|fatigue|motivation|temps/i.test(text) ? "Excuses" : "Habitudes",
    text,
    origin: "Détectée",
    date: s.now.slice(0, 10),
  };
  set({ memories: [...s.memories, m] });
}

export function forgetMemoryItem(itemId: string) {
  const s = get();
  const it = s.thread.find((x) => x.id === itemId);
  if (!it || it.kind !== "memory") return;
  set({
    thread: s.thread.map((x) => (x.id === itemId ? { ...it, removed: true } : x)),
    memories: s.memories.filter((m) => m.text !== it.text),
  });
  toast("Observation retirée.");
}

/* ---------- Conversations ---------- */

/** Ouvre une conversation (null : le fil principal). Les suggestions en cours ne suivent pas. */
export function openConversation(conv: string | null) {
  clearTimeout(typingTimer);
  clearInterval(revealTimer);
  set((s) => ({ conv, typing: false, suggestions: null, coachDraft: "", thread: s.thread.map((x) => (x.kind === "coach" && x.shown !== undefined ? { ...x, shown: undefined } : x)) }));
}

/** Nouvelle conversation, vide : elle n'existe vraiment qu'au premier message. */
export function newConversation() {
  openConversation(newId("v"));
}

export function deleteConversation(conv: string) {
  set((s) => ({ thread: withoutConversation(s.thread, conv), conv: s.conv === conv ? null : s.conv }));
  toast("Conversation supprimée.");
}

/* ---------- Entrées ---------- */

let pendingReport: { reason: ExcuseReason; to: { date: string; time: string } } | null = null;
let pendingMotive: ConstraintMotive = "Maladie";
let firstAnswer = "";

/** Réponse rapide ou suggestion : elle s'affiche comme un message, puis déclenche l'action. */
export function chat(label: string, intent: Intent) {
  if (intent === "first") firstAnswer = label;
  push({ kind: "me", text: label } as ThreadItem);
  runIntent(intent);
}

/** Texte libre : bloqué sans coach (IA indisponible, hors ligne, limite), avec « Réessayer ». */
export function sendDraft() {
  const s = get();
  const text = s.coachDraft.trim();
  if (!text) return;
  // Douleur, maladie, détresse : traitées dans l'app, donc jamais bloquées, même hors ligne.
  const blocked = !healthSignal(text) && (!s.conditions.ia || s.conditions.offline || s.conditions.limit);
  push({ kind: "me", text, failed: blocked || undefined } as ThreadItem);
  set({ coachDraft: "" });
  if (!blocked) answerFreeText(text);
}

export function retry(itemId: string) {
  const s = get();
  const it = s.thread.find((x) => x.id === itemId);
  if (!it || it.kind !== "me") return;
  if (!s.conditions.ia || s.conditions.offline || s.conditions.limit) {
    toast(R.noCoach);
    return;
  }
  set({ thread: s.thread.map((x) => (x.id === itemId ? { ...it, failed: undefined, at: s.now } : x)) });
  answerFreeText(it.text);
}

/** Répliques du coach qui répondent à une question de santé sans en répéter les mots. */
const ABOUT_HEALTH = /santé d'abord|c'est fait\. repos|prends soin de toi|douleur, ou juste difficile/i;

/**
 * Les 10 derniers échanges envoyés à l'IA (le message en cours exclu). Un message de santé n'y figure jamais,
 * ni la réponse du coach qui le suit : elle en parlerait.
 */
function aiHistory(thread: ThreadItem[]) {
  const said = thread.filter((x): x is Extract<ThreadItem, { kind: "coach" | "me" }> => x.kind === "coach" || x.kind === "me");
  const health = (i: number) => !!said[i] && (mentionsHealth(said[i]!.text) || (said[i]!.kind === "coach" && ABOUT_HEALTH.test(said[i]!.text)));
  return said
    .filter((x, i) => !health(i) && !(x.kind === "coach" && said[i - 1]?.kind === "me" && health(i - 1)))
    .slice(-11, -1)
    .map((x) => ({ role: x.kind === "me" ? ("user" as const) : ("assistant" as const), content: x.text }));
}

/** Message retenu par prudence, en attendant de savoir si c'est une douleur. */
let doubt: string | null = null;

function answerFreeText(text: string) {
  // Santé d'abord (CLAUDE.md) : douleur, blessure et maladie ne vont jamais à l'IA, et le doute se lève ici.
  // Tout le reste du texte libre part vers l'IA quand elle est disponible.
  const signal = healthSignal(text);
  doubt = signal === "unsure" ? text : null;
  if (signal) runIntent(signal);
  else askCoach(text);
}

/** L'IA si elle est disponible, sinon les répliques de secours. Le texte ne parle pas de santé. */
function askCoach(text: string) {
  const intent = parseTopic(text);
  const cond = get().conditions;
  if (aiCoach && cond.ia && !cond.offline && !cond.limit) {
    const s = get();
    set({ typing: true });
    // Une question sur un exercice part avec ses articulations et ses erreurs fréquentes : on attend la liste, une seule fois.
    const ready = motionsReady() || !exercisesMentioned(text, s.exercises).length ? null : warmMotions().catch(() => {});
    const ask = () =>
      aiCoach!.reply({
        message: text,
        context: R.status(replyContext()),
        personality: s.coach.personality,
        tone: s.coach.tone,
        firstName: s.profile.firstName,
        commitment: safe(s.commitment.text),
        memories: s.memories
          .filter((m) => !mentionsHealth(m.text))
          .slice(0, 15)
          .map((m) => `${m.id} | ${m.text}`),
        aside: !!s.conv && !s.conv.startsWith("w-"),
        history: aiHistory(threadOf(s.thread, s.conv)),
        ...actionContext(text),
      });
    (ready ? ready.then(ask) : ask())
      .then(applyReply)
      .catch(() => runIntent(intent));
    return;
  }
  runIntent(intent);
}

/* ---------- Changements de contenu demandés au coach ---------- */

const itemsText = (items: PlanItem[]) => {
  const lib = get().exercises;
  return items.map((i) => `${i.exerciseId} ${dose(i, exerciseOf(i.exerciseId, lib))}${i.note && !mentionsHealth(i.note) ? ` [note: ${i.note}]` : ""}`).join(" ; ");
};

/** Tractions assistées : le coach doit savoir que la charge soulage. */
const aid = (e: { assisted?: boolean }) => (e.assisted ? " | sa charge est une aide : moins il y en a, plus c'est dur" : "");

/** Où en est la progression d'un exercice : objectif du jour et raison (des chiffres seulement), stagnation. */
function progressText(e: Exercise, it: PlanItem | undefined, history: History) {
  const stalled = stallOf(e, it, history);
  return `${it?.goal && it.why ? ` | objectif ${goalText(e, it)} (${it.why})` : ""}${stalled ? ` | stagne depuis ${stalled} séances` : ""}`;
}

/** Ce que montre la démonstration 3D : de quoi expliquer un exercice sans inventer. */
function motionText(e: Exercise) {
  const m = motionNow(e.motion);
  if (!m) return "";
  const joints = m.joints.slice(0, 4).map((j) => `${j.name.toLowerCase()} ${j.degrees}°`);
  return `${joints.length ? ` | articulations : ${joints.join(", ")}` : ""}${m.mistakes.length ? ` | erreurs fréquentes : ${m.mistakes.map((x) => `${x.title.toLowerCase()} (${x.fix})`).join(" ; ")}` : ""}`;
}

/** Texte écrit par la personne (nom de séance, objectif, engagement) : remplacé s'il parle de santé. */
const safe = (text: string, instead = "") => (mentionsHealth(text) ? instead : text);

/** Un exercice tel que l'IA le connaît : nom et conseil d'un exercice personnel sont aussi écrits à la main. */
const shared = (e: Exercise): Exercise => (e.own ? { ...e, name: safe(e.name, "Exercice personnel"), tip: safe(e.tip) } : e);

/** Ce que le coach doit connaître pour proposer un changement : séances, programme, historique récent et exercices. */
export function actionContext(messageText = ""): Pick<CoachRequest, "today" | "sessions" | "templates" | "exercises" | "program" | "programTemplates" | "programs" | "workout" | "profile" | "recent" | "settings"> {
  const st = get();
  const s = { ...st, exercises: libraryOf(st).map(shared) };
  const day = instantDate(s.now);
  const history = exerciseHistory(st);
  const f = workoutFocus();
  const playing = f && s.sessions.find((x) => x.id === f.sessionId);

  // En mode séance : contexte resserré (exercices de la séance + remplaçants de même muscle) pour garder des réponses rapides.
  if (playing) {
    const curIds = new Set(playing.plan!.items.map((i) => i.exerciseId));
    const curMuscles = new Set(playing.plan!.items.flatMap((i) => {
      const ex = exerciseOf(i.exerciseId, s.exercises);
      return [ex.muscle, ...ex.secondary];
    }));
    const mentioned = new Set(exercisesMentioned(messageText, s.exercises).map((e) => e.id));
    const relevant = s.exercises.filter((e) => curIds.has(e.id) || mentioned.has(e.id) || (curMuscles.has(e.muscle) && (e.classic || e.own)));
    return {
      today: `${DAY_LONG[weekday(day)]} ${day}, ${formatTime(instantTime(s.now))}`,
      sessions: [],
      workout: `${safe(playing.plan?.name ?? "", "Séance")}. ${focusText(playing, f.index, s.exercises)}. Contenu : ${itemsText(playing.plan!.items)}`,
      exercises: relevant.map((e) => {
        const last = lastPerf(s.sessions, s.exercises, e.id, playing.id);
        const detailed = curIds.has(e.id) || mentioned.has(e.id);
        return `${e.id} | ${e.name} | ${e.muscle} | ${e.equipment}${aid(e)}${detailed && e.secondary.length ? ` | sec: ${e.secondary.join(", ")}` : ""}${last ? ` | dernière fois ${last.text}` : ""}${progressText(e, playing.plan!.items.find((i) => i.exerciseId === e.id), history)}${detailed && e.tip ? ` | conseil : ${e.tip}` : ""}${mentioned.has(e.id) || e.id === playing.plan!.items[f.index]?.exerciseId ? motionText(e) : ""}`;
      }),
    };
  }

  const upcoming = s.sessions
    .filter((x) => x.date >= day && x.date <= addDays(day, 7) && x.status !== "reportee")
    .sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
  const recentFrom = addDays(day, -14);
  const recent = s.sessions
    .filter((x) => x.date >= recentFrom && x.date <= day && ["terminee", "manquee", "abandonnee", "reportee", "excusee"].includes(x.status))
    .sort((a, b) => (b.date + b.time).localeCompare(a.date + a.time))
    .slice(0, 8)
    .map((x) => {
      const notes = (x.plan?.items ?? []).filter((i) => i.note && !mentionsHealth(i.note)).map((i) => `${exerciseOf(i.exerciseId, s.exercises).name}: ${i.note}`);
      const extra = [
        // Jamais le motif (maladie, blessure…) : la santé ne part pas à l'IA.
        x.reason ? `raison: ${x.reason}` : "",
        x.feel ? `ressenti ${x.feel}/5` : "",
        notes.length ? `notes: ${notes.join(", ")}` : "",
      ]
        .filter(Boolean)
        .join(" · ");
      return `${DAY_LONG[weekday(x.date)]} ${x.date} | ${statusMeta(x.status).label}${x.plan?.name ? ` (${safe(x.plan.name, "Séance")})` : ""}${extra ? ` | ${extra}` : ""}`;
    });

  // Conseils complets + secondaires + refKg uniquement pour ses exercices + ceux mentionnés dans le message récent (budget tokens maîtrisé).
  const recentText = [
    messageText,
    ...threadOf(s.thread, s.conv)
      .filter((x) => x.kind === "me" || x.kind === "coach")
      .slice(-2)
      .map((x) => (x as { text: string }).text),
  ].join(" ");
  const mentioned = new Set(exercisesMentioned(recentText, s.exercises).map((e) => e.id));
  const mine = new Set([...s.templates.flatMap((t) => t.items), ...upcoming.flatMap((x) => proposedPlan(x)?.items ?? [])].map((i) => i.exerciseId));
  // L'objectif de la prochaine séance où l'exercice est prévu.
  const goals = new Map<string, PlanItem>();
  for (const x of upcoming) for (const i of canPlan(x.status, !!x.log) ? (proposedPlan(x)?.items ?? []) : []) if (i.goal && !goals.has(i.exerciseId)) goals.set(i.exerciseId, i);
  const tplName = (id?: string) => {
    const t = id ? s.templates.find((x) => x.id === id) : undefined;
    return t ? ` -> ${t.id} (${safe(t.name, "Séance")})` : "";
  };

  return {
    today: `${DAY_LONG[weekday(day)]} ${day}, ${formatTime(instantTime(s.now))}`,
    profile: `${safe(s.profile.sportGoal, "Autre")} | salle ${s.profile.gym} | niveau ${currentLevel()} | durée ${s.profile.durationMin} min`,
    settings: `exigence ${s.coach.demand}, fréquence ${s.coach.frequency}, silence ${s.notifications.quietFrom}-${s.notifications.quietTo}, intensité ${s.notifications.intensity}, bilan dimanche ${s.notifications.sundayRecap ? "oui" : "non"}`,
    sessions: upcoming.map((x) => {
      const p = proposedPlan(x);
      return `${x.id} | ${DAY_LONG[weekday(x.date)]} ${x.date} ${formatTime(x.time)} | ${statusMeta(x.status).label} | ${p?.items.length ? `${safe(p.name, "Séance")} : ${itemsText(p.items)}` : "sans contenu"}`;
    }),
    ...(recent.length ? { recent } : {}),
    program: s.program.map((p) => `${p.weekday} ${DAY_LONG[p.weekday]} ${formatTime(p.time)}`).join(" ; "),
    programTemplates: s.program
      .filter((p) => p.templateId)
      .map((p) => `${p.weekday} ${DAY_LONG[p.weekday]}${tplName(p.templateId)}`)
      .join(" ; ") || undefined,
    templates: s.templates.map((t) => `${t.id} | ${safe(t.name, "Séance")} : ${itemsText(t.items)}`),
    programs: PROGRAMS.map((x) => `${x.id} | ${x.name} | ${x.days.join(", ")} séances par semaine | ${x.pitch}`),
    exercises: shortList(s.exercises, new Set([...mentioned, ...mine]), recentText).map((e) => {
      const detailed = mine.has(e.id) || mentioned.has(e.id);
      const last = detailed ? lastPerf(s.sessions, s.exercises, e.id) : null;
      return `${e.id} | ${e.name} | ${e.muscle} | ${e.equipment}${aid(e)}${last ? ` | dernière fois ${last.text}` : ""}${progressText(e, goals.get(e.id), history)}${detailed && e.tip ? ` | conseil : ${e.tip}` : ""}${detailed && e.secondary.length ? ` | sec : ${e.secondary.join(", ")}` : ""}${detailed && e.refKg ? ` | ref ${kg(e.refKg)}` : ""}${mentioned.has(e.id) ? motionText(e) : ""}`;
    }),
  };
}

/** La séance jouée en ce moment, si le mode séance est ouvert dessus. */
function workoutFocus() {
  const f = useWorkoutUi.getState().focus;
  const s = f && get().sessions.find((x) => x.id === f.sessionId);
  return s && s.status === "en_cours" && s.plan && s.log ? f : null;
}

/** Dernier message écrit dans la conversation ouverte. */
function lastMine(): string {
  const s = get();
  const last = [...threadOf(s.thread, s.conv)].reverse().find((x) => x.kind === "me");
  return last?.kind === "me" ? last.text : "";
}

/** Séance visée par « allège » ou « change un exercice » : celle du jour si elle se prépare encore, sinon la prochaine. */
function editableSession(): Session | null {
  const s = get();
  const day = instantDate(s.now);
  return (
    s.sessions
      .filter((x) => x.date >= day && !x.log && ["prevue", "confirmee", "en_cours"].includes(x.status))
      .sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time))[0] ?? null
  );
}

/**
 * Applique la réponse du coach : les changements de séance tout de suite, avec une carte annulable ;
 * les changements durables (séance type, programme) en proposition à accepter ; les refus dits en clair.
 */
export function applyReply(reply: CoachReply): void {
  const s = get();
  const plan = planActions(
    parseActions(reply.actions),
    {
      now: s.now,
      sessions: s.sessions,
      templates: s.templates,
      program: s.program,
      exercises: libraryOf(s),
      memoryIds: s.memories.map((m) => m.id),
      programs: PROGRAMS,
      workout: workoutFocus() ?? undefined,
    },
    proposedPlan,
  );
  const after: Omit<ThreadItem, "id" | "at">[] = [];

  // Exercices créés à la demande, mémoires oubliées, puis réglages : sans carte, une ligne dans le fil suffit.
  if (plan.exercises.length) set((x) => ({ exercises: [...x.exercises, ...plan.exercises] }));
  // Oublier une observation efface ce que l'utilisateur a confié : une carte annulable, comme pour les séances.
  if (plan.removedMemories.length) {
    const before = { ...snapshotUndo(), memories: get().memories };
    const gone = new Set(plan.removedMemories);
    const removed = before.memories.filter((m) => gone.has(m.id));
    set((x) => ({ memories: x.memories.filter((m) => !gone.has(m.id)) }));
    const n = removed.length;
    card("confirmee", "Mémoire mise à jour", `${n} observation${n > 1 ? "s" : ""} retirée${n > 1 ? "s" : ""}`, before, removed.map((m) => m.text));
  }
  if (plan.settingLines.length) {
    const { quietFrom, quietTo, durationMin, gym, sportGoal, notifTone, notifIntensity, sundayRecap, mutedWeekdays, ...coach } = plan.settings;
    set((x) => ({
      coach: { ...x.coach, ...coach },
      notifications: {
        ...x.notifications,
        ...(quietFrom ? { quietFrom } : {}),
        ...(quietTo ? { quietTo } : {}),
        ...(notifTone !== undefined ? { tone: notifTone } : {}),
        ...(notifIntensity ? { intensity: notifIntensity, scenario: applyIntensity(x.notifications.scenario, notifIntensity) } : {}),
        ...(sundayRecap !== undefined ? { sundayRecap } : {}),
        ...(mutedWeekdays !== undefined ? { mutedWeekdays } : {}),
      },
      profile: {
        ...x.profile,
        ...(durationMin ? { durationMin } : {}),
        ...(gym ? { gym } : {}),
        ...(sportGoal ? { sportGoal } : {}),
      },
    }));
    after.push({ kind: "sys", text: `Réglé : ${plan.settingLines.join(" · ")}` } as Omit<ThreadItem, "id" | "at">);
  }
  for (const e of plan.exercises) after.push({ kind: "sys", text: `Exercice créé : ${e.name} (${e.muscle.toLowerCase()})` } as Omit<ThreadItem, "id" | "at">);

  if (plan.changes.length) {
    const before = snapshotUndo();
    const next = new Map(plan.changes.map((c) => [c.session.id, c.session]));
    set((x) => ({ sessions: x.sessions.map((y) => next.get(y.id) ?? y) }));
    const many = plan.changes.length > 1;
    const first = plan.changes[0]!;
    card(
      first.session.status,
      many ? "Séances modifiées" : "Séance modifiée",
      many ? `${plan.changes.length} séances` : `${capitalize(formatDate(first.session.date))} · ${formatTime(first.session.time)}`,
      before,
      plan.changes.flatMap((c) => (many ? [`${capitalize(formatDate(c.session.date))} :`, ...c.lines] : c.lines)),
    );
  }
  if (plan.addedSessions.length) {
    const before = snapshotUndo();
    set((x) => ({ sessions: [...x.sessions, ...plan.addedSessions.map((a) => a.session)] }));
    const first = plan.addedSessions[0]!;
    card(
      "prevue",
      plan.addedSessions.length > 1 ? "Séances ajoutées" : "Séance ajoutée",
      plan.addedSessions.length > 1 ? `${plan.addedSessions.length} séances` : `${capitalize(formatDate(first.session.date))} · ${formatTime(first.session.time)}`,
      before,
      plan.addedSessions.flatMap((a) => a.lines),
    );
  }
  // Séance en cours : le changement se voit tout de suite à l'écran, et s'annule comme les autres.
  const live = plan.workout;
  if (live.session) {
    const before = snapshotUndo();
    set((x) => ({ sessions: x.sessions.map((y) => (y.id === live.session!.id ? live.session! : y)) }));
    if (live.lines.length) card("en_cours", "Séance en cours modifiée", `${capitalize(formatDate(live.session.date))} · ${live.session.plan?.name ?? ""}`, before, live.lines);
  }
  if (live.rest) setRestOf(live.rest.exerciseId, live.rest.seconds);
  if (live.skip) useWorkoutUi.setState((u) => ({ skip: u.skip + 1 }));
  for (const d of plan.durable) {
    if (d.kind === "program") after.push(proposal(d.from, d.to));
    else if (d.kind === "assignTemplate") {
      after.push({
        kind: "proposal",
        title: `Placer « ${d.templateName} » le ${DAY_LONG[d.weekday]}`,
        body: `Toutes tes prochaines séances du ${DAY_LONG[d.weekday]} partiront de cette séance type.`,
        change: { assignTemplate: { weekday: d.weekday, templateId: d.templateId } },
      } as Omit<ThreadItem, "id" | "at">);
    } else if (d.kind === "deleteTemplate") {
      after.push({
        kind: "proposal",
        title: `Supprimer « ${d.name} »`,
        body: "Elle quitte tes séances types. Ton historique ne bouge pas.",
        change: { deleteTemplateId: d.templateId },
      } as Omit<ThreadItem, "id" | "at">);
    } else if (d.kind === "programTime") {
      after.push({
        kind: "proposal",
        title: d.weekday != null ? `Passer le ${DAY_LONG[d.weekday]} à ${formatTime(d.time)}` : `Passer tout le programme à ${formatTime(d.time)}`,
        body: "L'horaire change pour le programme et tes prochaines séances (à plus de 24 h).",
        change: { programTime: { ...(d.weekday != null ? { weekday: d.weekday } : {}), time: d.time } },
      } as Omit<ThreadItem, "id" | "at">);
    } else
      after.push({
        kind: "proposal",
        title:
          d.kind === "template"
            ? `Modifier ${d.name}`
            : d.kind === "templates"
              ? d.title
              : d.kind === "readyProgram"
                ? `Passer à « ${d.name} »`
                : d.weekdays?.length
                  ? `Créer « ${d.name} » (${d.weekdays.map((w) => DAY_LONG[w]).join(", ")})`
                  : `Créer « ${d.name} »`,
        body:
          d.kind === "template"
            ? "Ta séance type change pour toutes les prochaines séances."
            : d.kind === "templates"
              ? "Les charges de tes séances types changent. Séries et répétitions ne bougent pas."
              : d.kind === "readyProgram"
                ? "Ses séances types s'ajoutent, réglées sur tes charges, et prennent tes jours de programme. Tes heures ne changent pas."
                : d.weekdays?.length
                  ? `Elle s'ajoute à tes séances types et se place le ${d.weekdays.map((w) => DAY_LONG[w]).join(" et le ")}.`
                  : "Une nouvelle séance type, à placer ensuite sur un jour.",
        lines: d.kind === "readyProgram" ? (PROGRAMS.find((x) => x.id === d.id)?.templates.map((t) => t.name) ?? []) : d.lines,
        change:
          d.kind === "template"
            ? { templateId: d.templateId, ...(d.newName ? { name: d.newName } : {}), items: d.items }
            : d.kind === "templates"
              ? { templates: d.templates }
              : d.kind === "readyProgram"
                ? { programId: d.id }
                : { newTemplate: { name: d.name, items: d.items, ...(d.weekdays?.length ? { weekdays: d.weekdays } : {}) } },
      } as Omit<ThreadItem, "id" | "at">);
  }
  for (const text of plan.memories) after.push({ kind: "memory", text } as Omit<ThreadItem, "id" | "at">);
  const applied =
    plan.changes.length +
    plan.addedSessions.length +
    plan.durable.length +
    plan.exercises.length +
    plan.removedMemories.length +
    plan.settingLines.length +
    (live.session || live.rest || live.skip ? 1 : 0);
  if (plan.rejected.length && (applied || plan.intent)) after.push({ kind: "sys", text: `Non appliqué : ${plan.rejected.join(" ")}` } as Omit<ThreadItem, "id" | "at">);
  // Un parcours lancé (j'y vais, report, séance terminée…) parle à la place de l'IA, avec ses propres règles.
  if (plan.intent) {
    for (const a of after) push(a);
    return runIntent(plan.intent);
  }
  // Rien n'a pu être fait : le coach le dit, plutôt que d'annoncer un changement qui n'existe pas.
  coachSay(plan.rejected.length && !applied ? plan.rejected.slice(0, 3).join(" ") : reply.text, { after });
}

/* ---------- Intentions ---------- */

export function runIntent(intent: Intent): void {
  const s = get();
  const st = deriveStats(s);
  const c = st.current;
  const ctx = replyContext();
  const open = !!c && (c.status === "prevue" || c.status === "confirmee");
  const m = c?.status === "manquee" ? c : st.missedYesterday;
  const dur = timing(s).durationMin;

  switch (intent) {
    case "first":
      return coachSay(R.firstAnswer(ctx.next), {
        after: [
          {
            kind: "memory",
            text:
              firstAnswer === "Pas de routine"
                ? "A lâché ses abonnements précédents au bout d'un mois, faute de routine"
                : `A lâché les fois d'avant. Sa raison : « ${firstAnswer} »`,
          } as ThreadItem,
        ],
      });

    case "resume":
      if (!s.pause) break;
      card("confirmee", "Pause levée", "Séances et relances reprennent", snapshotUndo());
      resumeNow(true);
      return coachSay(R.resumed(ctx.next));

    case "go":
    case "go2":
      if (c?.status === "prevue") {
        const before = snapshotUndo();
        applyQuiet(c.id, { type: "confirmer" });
        card("confirmee", "Séance confirmée", `${dayLabel(c)}, ${formatTime(c.time)}`, before);
        const until = instantTime(addMinutes(instant(c.date, c.time), dur + 30));
        const p = proposedPlan(c);
        return coachSay(intent === "go2" ? R.confirmedAnyway(c) : R.confirmed(until), {
          after: p && !p.accepted ? [{ kind: "plan", sessionId: c.id } as ThreadItem] : [],
        });
      }
      if (c?.status === "confirmee") return coachSay(R.maintained(c));
      break;

    case "report":
      if (!open) break;
      if ((c!.reportCount ?? 0) >= 2 || !reportChoices(c!).length) {
        return coachSay(R.locked, { suggestions: [{ label: "J'y vais", intent: "go2" }, { label: "Je n'irai pas", intent: "nope" }] });
      }
      return coachSay(R.askReason(c!, ctx), {
        suggestions: [
          { label: "Je suis crevé", intent: "rr_fatigue" },
          { label: "Pas le temps", intent: "rr_temps" },
          { label: "J'irai demain, c'est tout", intent: "rr_demain" },
        ],
      });

    case "rr_fatigue":
    case "rr_temps":
    case "rr_demain": {
      if (!open) break;
      const reason: ExcuseReason = intent === "rr_fatigue" ? "Fatigue" : intent === "rr_temps" ? "Manque de temps" : "Report au lendemain";
      const o = reportChoices(c!)[0];
      if (!o || (c!.reportCount ?? 0) >= 2) {
        return coachSay(R.locked, { suggestions: [{ label: "J'y vais", intent: "go2" }, { label: "Je n'irai pas", intent: "nope" }] });
      }
      pendingReport = { reason, to: o };
      const target = `${DAY_LONG[weekday(o.date)]} ${formatTime(o.time)}`;
      push({ kind: "tally" } as ThreadItem);
      // Dans le fil, la confrontation est le message du coach lui-même, sans modale.
      return coachSay(R.reportPitch(reason, c!, { ...ctx, tomorrowLastWeek: saidTomorrow(c!) }, target, reminderWhen({ ...c!, date: o.date, time: o.time }, s.notifications)), {
        after: [{ kind: "contract" } as ThreadItem],
        suggestions: [
          { label: "J'y vais quand même", intent: "go2" },
          { label: `Reporter à ${target}`, intent: "report_ok" },
          { label: "Je suis vraiment malade", intent: "sick" },
        ],
      });
    }

    case "report_ok": {
      if (!open || !pendingReport) break;
      const before = snapshotUndo();
      const p = pendingReport;
      const created = doReport(c!.id, { to: p.to, reason: p.reason }, true);
      if (!created) break;
      pendingReport = null;
      card("reportee", "Séance reportée", `${dayLabel(c!)} vers ${formatDate(p.to.date)}, ${formatTime(p.to.time)} · Raison : ${p.reason}`, before);
      return coachSay(R.reported(created, reminderWhen(created, get().notifications)));
    }

    case "nope":
      if (!open) break;
      return coachSay(R.askNope, {
        suggestions: [
          { label: "Je suis malade", intent: "sick" },
          { label: "Je me suis blessé", intent: "hurt" },
          { label: "J'abandonne, pas envie", intent: "drop" },
        ],
      });

    case "sick":
    case "hurt": {
      if (!open) return coachSay(R.healthNothingToCancel, { health: true });
      pendingMotive = intent === "sick" ? "Maladie" : "Blessure";
      return coachSay(intent === "sick" ? R.sick(c!) : R.hurt, {
        health: true,
        suggestions: [
          { label: "Oui, marque-la excusée", intent: "excuse_ok" },
          { label: "Non, laisse-la comme ça", intent: "keep" },
        ],
      });
    }

    case "unsure":
      return coachSay(R.unsure, {
        health: true,
        suggestions: [
          { label: "Ça fait mal", intent: "hurt" },
          { label: "Je suis malade", intent: "sick" },
          { label: "Non, juste difficile", intent: "not_health" },
        ],
      });

    case "not_health": {
      const text = doubt;
      doubt = null;
      if (!text) break;
      return askCoach(text);
    }

    case "distress":
      return coachSay(R.distress, {
        health: true,
        suggestions: [
          { label: "Mettre en pause", intent: "pause" },
          { label: "Pas maintenant", intent: "keep" },
        ],
      });

    case "excuse_ok":
    case "excuse_force": {
      if (!open) break;
      const review = excusedReview(s.sessions, s.now);
      // À partir de la troisième excusée en 30 jours : précisions et proposition de pause, jamais de pression.
      if (review.needsDetails && intent === "excuse_ok") {
        return coachSay(R.thirdExcused(review.rank), {
          health: true,
          suggestions: [
            { label: "Marque-la excusée quand même", intent: "excuse_force" },
            { label: "Mettre en pause", intent: "pause" },
          ],
        });
      }
      const before = snapshotUndo();
      const done = applyQuiet(c!.id, { type: "excuser", motive: pendingMotive });
      if (done && review.needsDetails) set((x) => ({ sessions: x.sessions.map((y) => (y.id === done.id ? { ...y, flagged: true } : y)) }));
      card("excusee", "Séance excusée", `${dayLabel(c!)} · Motif : ${pendingMotive.toLowerCase()}`, before);
      const after = deriveStats(get());
      return coachSay(R.excused(after.streak, after.nextLong?.toLowerCase() ?? null));
    }

    case "pause":
      openSheet({ kind: "pause" });
      return coachSay("Pause, alors. Choisis un motif et une date de reprise. Je t'écris la veille.");

    case "keep":
      return coachSay(R.kept);

    case "drop": {
      if (!open) break;
      const before = snapshotUndo();
      applyQuiet(c!.id, { type: "abandonner", reason: "Manque de motivation" });
      card("abandonnee", "Séance abandonnée", `${dayLabel(c!)} · Raison : manque de motivation`, before);
      return coachSay(R.dropped(ctx.next));
    }

    case "arrive":
      if (c?.status !== "confirmee") break;
      {
        const before = snapshotUndo();
        const done = applyQuiet(c.id, { type: "arriver" });
        if (!done) break;
        set({ seconds: 0 });
        checkArrivalGps(c.id);
        card("en_cours", "Arrivée signalée", `${dayLabel(c)}, ${formatTime(instantTime(s.now))}`, before);
        return coachSay(R.arrived);
      }

    case "done": {
      if (!c || (c.status !== "en_cours" && c.status !== "a_valider")) break;
      const before = snapshotUndo();
      const direct = c.status === "en_cours";
      const res = applyQuiet(c.id, direct ? { type: "terminer" } : { type: "declarer_faite" });
      if (!res) break;
      const d = direct && c.arrivedAt ? Math.max(1, minutesBetween(c.arrivedAt, s.now)) : dur;
      card("terminee", "Séance terminée", `${formatDuration(d)} · ${direct ? "validée en direct" : "déclarée après coup"}`, before);
      const after = deriveStats(get());
      return coachSay(R.done(after.held, after.goal, after.streak), {
        suggestions: [
          { label: "Dur", intent: "f2" },
          { label: "Correct", intent: "f3" },
          { label: "Facile", intent: "f4" },
        ],
      });
    }

    case "f2":
    case "f3":
    case "f4": {
      const [word, n] = FEEL_WORD[intent];
      const t = s.sessions.find((x) => x.status === "terminee" && x.date === st.today);
      if (t) set((x) => ({ sessions: x.sessions.map((y) => (y.id === t.id ? { ...y, feel: n as Feel } : y)) }));
      return coachSay(R.feel(word, ctx.next));
    }

    case "missed":
      if (c?.status !== "a_valider") break;
      {
        const before = snapshotUndo();
        applyQuiet(c.id, { type: "declarer_non_faite" });
        card("manquee", "Séance manquée", `${dayLabel(c)} · ratée déclarée`, before);
        return coachSay(R.missedDeclared(c), { suggestions: MISSED_REPLIES });
      }

    case "did":
      if (!m) break;
      {
        const before = snapshotUndo();
        const res = applyQuiet(m.id, { type: "corriger_faite" });
        if (!res) return coachSay("Plus de 24 h. Celle-là ne se corrige plus. La prochaine, valide-la sur place.");
        card("terminee", "Séance terminée", `${dayLabel(m)} · déclarée après coup`, before);
        return coachSay(R.corrected);
      }

    case "r_fatigue":
    case "r_temps":
    case "r_envie": {
      if (!m) break;
      const reason: ExcuseReason = intent === "r_fatigue" ? "Fatigue" : intent === "r_temps" ? "Manque de temps" : "Manque de motivation";
      applyQuiet(m.id, { type: "donner_raison", reason });
      const mem = { kind: "memory", text: `${capitalize(formatDate(m.date))} manquée : ${reason.toLowerCase()}` } as ThreadItem;
      if (weekday(m.date) === 0 && s.program.some((p) => p.weekday === 0)) {
        const mondays = s.sessions
          .filter((x) => weekday(x.date) === 0 && !x.reportedFrom && !x.extra && ["terminee", "reportee", "manquee", "abandonnee"].includes(x.status))
          .sort((a, b) => a.date.localeCompare(b.date))
          .slice(-7);
        const failed = mondays.filter((x) => x.status !== "terminee").length;
        return coachSay(R.mondayProblem(reason, failed, mondays.length), { after: [mem, proposal(0, 1)] });
      }
      return coachSay(R.reasonNoted(reason, ctx.next), { after: [mem] });
    }

    case "status":
      push({ kind: "graph" } as ThreadItem);
      return coachSay(R.status(ctx));

    case "plan":
      return coachSay(R.planPitch(ctx), { after: ctx.mondays.reported >= 2 ? [proposal(0, 1)] : [] });

    case "plan_today":
      return planToday();

    // Pendant la séance, « trop lourd » et « trop facile » règlent les séries restantes de l'exercice à l'écran.
    case "harder":
    case "explain": {
      const f = workoutFocus();
      const live = f && s.sessions.find((x) => x.id === f.sessionId);
      const it = live?.plan?.items[f!.index];
      // Sans IA : l'exercice nommé dans la question, sinon celui à l'écran pendant la séance.
      const asked = intent === "explain" ? exerciseNamed(lastMine(), s.exercises) : null;
      if (!it && !asked) return coachSay(intent === "explain" ? R.explainNowhere : R.harderNowhere);
      const e = asked ?? exerciseOf(it!.exerciseId, libraryOf(s));
      if (intent === "explain") {
        const say = () => {
          const m = motionNow(e.motion);
          coachSay(R.explainHere(e.name, e.tip || "Mouvement contrôlé, amplitude complète.", m ? m.muscles.filter((x) => x.role !== "stabilise").map((x) => x.name.toLowerCase()) : [e.muscle, ...e.secondary].map((x) => x.toLowerCase()), m?.mistakes[0]));
        };
        // Les erreurs fréquentes viennent avec la démonstration 3D ; sans elle, le conseil suffit.
        if (!e.motion || motionsReady()) return say();
        void warmMotions().then(say, say);
        return;
      }
      if (!it) return coachSay(R.harderNowhere);
      const w = it.weightKg ?? 0;
      return applyReply({ text: "Un cran de plus sur les séries qui restent. Tu me dis.", actions: [w ? { type: "w_set", weightKg: harderLoad(e, w) } : { type: "w_set", reps: (it.reps ?? 10) + 2 }] });
    }

    case "lighten": {
      const f = workoutFocus();
      const it = f && s.sessions.find((x) => x.id === f.sessionId)?.plan?.items[f.index];
      if (it) {
        const w = it.weightKg ?? 0;
        const e = exerciseOf(it.exerciseId, libraryOf(s));
        return applyReply({ text: "Allégé sur les séries qui restent. Le mouvement d'abord.", actions: [w ? { type: "w_set", weightKg: easierLoad(e, w, 10) } : { type: "w_set", reps: Math.max(1, (it.reps ?? 10) - 2) }] });
      }
      const target = editableSession();
      if (!target || !proposedPlan(target)?.items.length) return coachSay(R.nothingToEdit);
      const when = target.date === instantDate(s.now) ? formatTime(target.time) : `${DAY_LONG[weekday(target.date)]}, ${formatTime(target.time)}`;
      return applyReply({ text: R.lightened(when), actions: [{ type: "lighten", session: target.id } satisfies CoachAction] });
    }

    case "edit_plan": {
      if (workoutFocus()) return coachSay(R.swapHere);
      const target = editableSession();
      if (!target) return coachSay(R.nothingToEdit);
      openSheet({ kind: "contenu", id: target.id });
      return coachSay(R.editOpen);
    }

    case "add":
      openSheet({ kind: "ajout" });
      return;

    default:
      break;
  }
  coachSay(R.other(c, ctx.next));
}

/** « Je fais quoi ce soir ? » : le coach présente la séance du jour, avec ses ajustements. */
function planToday() {
  const st = get();
  const c = currentSession(st.sessions, st.now.slice(0, 10));
  if (!c || !canPlan(c.status, !!c.log)) return coachSay("Rien à préparer aujourd'hui. Ta séance du jour est déjà réglée.");
  const p = proposedPlan(c);
  if (!p) return coachSay("Pas de séance type pour ce jour. Choisis-en une dans Séances, ou viens comme tu es : ça comptera.");
  // Un cran de charge s'annonce avant une répétition de plus.
  const adj = p.items.find((i) => i.goal?.kind === "charge") ?? p.items.find((i) => i.goal?.kind === "reps" || i.goal?.kind === "duree");
  const e = adj && exerciseOf(adj.exerciseId, st.exercises);
  const stalled = stalledIn(c);
  coachSay(
    `${p.name}. ${exercisesLabel(p.items.length)}, environ ${estimatedDuration(p.items, st.exercises)}. ${
      stalled.length
        ? `${stalled.length} exercices stagnent : je te propose de l'alléger. Tu en dis quoi ?`
        : adj && e
          ? adj.goal!.kind === "charge"
            ? `${e.name} ${withLoad(e, adj.weightKg!)} : ${adj.why}.`
            : `${e.name}, objectif ${goalText(e, adj)} : ${adj.why}.`
          : "Rien de neuf : la même, proprement."
    }`,
    { after: [{ kind: "plan", sessionId: c.id } as ThreadItem] },
  );
}

function proposal(from: Weekday, to: Weekday): ThreadItem {
  const s = get();
  const t = s.program.find((p) => p.weekday === from)?.time ?? "19:30";
  const goal = s.goals.at(-1)?.goal ?? s.program.length;
  return {
    kind: "proposal",
    id: newId("p"),
    at: s.now,
    title: `Déplacer le ${DAY_LONG[from]} au ${DAY_LONG[to]}`,
    body: `${capitalize(DAY_LONG[to]!)}, ${formatTime(t)}, pour toutes les séances à venir. Objectif inchangé : ${plural(goal, "séance", "séances")} par semaine.`,
    change: { from, to },
  };
}

/** Une proposition acceptée modifie réellement le programme. */
export function answerProposal(itemId: string, ok: boolean) {
  const s = get();
  const it = s.thread.find((x) => x.id === itemId);
  if (!it || it.kind !== "proposal" || it.state) return;
  set({ thread: s.thread.map((x) => (x.id === itemId ? { ...it, state: ok ? "ok" : "no" } : x)) });
  if ("programId" in it.change) {
    if (!ok) return coachSay(R.templateKept);
    const ready = PROGRAMS.find((x) => x.id === (it.change as { programId: string }).programId);
    if (!ready) return coachSay("Ce programme n'existe plus. Rien à changer.");
    installReadyProgram(ready.id);
    return coachSay(R.programInstalled(ready.name));
  }
  if ("templates" in it.change) {
    if (!ok) return coachSay(R.templateKept);
    const next = new Map(it.change.templates.map((t) => [t.id, t.items]));
    set((x) => ({ templates: x.templates.map((t) => (next.has(t.id) ? { ...t, items: next.get(t.id)! } : t)) }));
    return coachSay(R.loadsChanged);
  }
  if ("newTemplate" in it.change) {
    if (!ok) return coachSay(R.templateKept);
    const created = it.change.newTemplate;
    const tid = newId("t");
    const days = created.weekdays ?? [];
    const today = instantDate(s.now);
    set((x) => ({
      templates: [...x.templates, { id: tid, name: created.name, items: created.items }],
      ...(days.length
        ? {
            program: x.program.map((p) => (days.includes(p.weekday) ? { ...p, templateId: tid } : p)),
            sessions: x.sessions.map((y) =>
              y.status === "prevue" && !y.plan && !y.extra && !y.reportedFrom && y.date >= today && days.includes(weekday(y.date)) ? { ...y, templateId: tid } : y,
            ),
          }
        : {}),
    }));
    return coachSay(days.length ? `${created.name} est créée et placée le ${days.map((d) => DAY_LONG[d]).join(" et le ")}.` : R.templateCreated(created.name));
  }
  if ("assignTemplate" in it.change) {
    if (!ok) return coachSay(R.templateKept);
    const { weekday: wd, templateId: tid } = it.change.assignTemplate;
    const t = s.templates.find((x) => x.id === tid);
    if (!t) return coachSay("Cette séance type n'existe plus. Rien à changer.");
    const today = instantDate(s.now);
    set((x) => ({
      program: x.program.map((p) => (p.weekday === wd ? { ...p, templateId: tid } : p)),
      sessions: x.sessions.map((y) =>
        y.status === "prevue" && !y.plan && !y.extra && !y.reportedFrom && y.date >= today && weekday(y.date) === wd ? { ...y, templateId: tid } : y,
      ),
    }));
    return coachSay(`${t.name} est maintenant placée sur tes ${DAY_LONG[wd]}s.`);
  }
  if ("deleteTemplateId" in it.change) {
    if (!ok) return coachSay(R.templateKept);
    const tid = it.change.deleteTemplateId;
    const t = s.templates.find((x) => x.id === tid);
    if (!t) return coachSay("Cette séance type n'existe déjà plus.");
    if (s.templates.length <= 1) return coachSay("Garde au moins une séance type.");
    set((x) => ({
      templates: x.templates.filter((z) => z.id !== tid),
      program: x.program.map((p) => (p.templateId === tid ? { ...p, templateId: undefined } : p)),
    }));
    return coachSay(`${t.name} est supprimée de tes séances types.`);
  }
  if ("programTime" in it.change) {
    if (!ok) return coachSay(R.programKeptAny);
    const { weekday: wd, time } = it.change.programTime;
    const before = snapshotUndo();
    set((x) => ({
      program: x.program.map((p) => (wd == null || p.weekday === wd ? { ...p, time } : p)),
      sessions: x.sessions.map((y) =>
        y.status === "prevue" &&
        !y.extra &&
        !y.reportedFrom &&
        (wd == null || weekday(y.date) === wd) &&
        minutesBetween(x.now, instant(y.date, y.time)) > 1440
          ? { ...y, time }
          : y,
      ),
    }));
    card("confirmee", "Horaire modifié", wd != null ? `${capitalize(DAY_LONG[wd]!)} à ${formatTime(time)}` : `Programme à ${formatTime(time)}`, before);
    return coachSay(wd != null ? `C'est noté : le ${DAY_LONG[wd]} passe à ${formatTime(time)}.` : `C'est noté : tout ton programme passe à ${formatTime(time)}.`);
  }
  if ("templateId" in it.change) {
    if (!ok) return coachSay(R.templateKept);
    const ch = it.change as { templateId: string; name?: string; items: PlanItem[] };
    const t = s.templates.find((x) => x.id === ch.templateId);
    if (!t) return coachSay("Cette séance type n'existe plus. Rien à changer.");
    updateTemplate(t.id, { items: ch.items, ...(ch.name ? { name: ch.name } : {}) });
    return coachSay(R.templateChanged(ch.name ?? t.name));
  }
  const change = it.change;
  if (!ok) return coachSay(change.from === 0 ? R.programKept : R.programKeptAny);
  const day = s.program.find((p) => p.weekday === change.from);
  if (!day) return coachSay("Ce jour n'est plus dans ton programme. Rien à changer.");
  const before = snapshotUndo();
  const moved = moveProgramDay(s.program, s.sessions, change.from, change.to, day.time, s.now);
  set({ program: moved.program, sessions: moved.sessions });
  const days = moved.program.map((p) => DAY_LONG[p.weekday]).join(", ");
  card(
    "confirmee",
    "Programme modifié",
    `${capitalize(DAY_LONG[change.from]!)} devient ${DAY_LONG[change.to]}${moved.from ? ` · à partir du ${formatDate(moved.from)}` : ""}`,
    before,
  );
  coachSay(change.from === 0 ? R.programChanged(days, day.time) : R.programChangedAny(days, day.time));
}

/** Annule la dernière carte d'action du fil. */
export function undoCard(itemId: string) {
  const before = undoOf.get(itemId);
  if (!before) return;
  clearTimeout(typingTimer);
  clearInterval(revealTimer);
  restore(before);
  undoOf.delete(itemId);
  set((s) => ({
    typing: false,
    suggestions: null,
    thread: s.thread.map((x) => (x.id === itemId && x.kind === "action" ? { ...x, undone: true } : x)),
  }));
  push({ kind: "sys", text: "Action annulée. On en reste où on était." } as ThreadItem);
}

export function canUndo(itemId: string) {
  const s = get();
  const lastAction = [...s.thread].reverse().find((x) => x.kind === "action");
  return lastAction?.id === itemId && undoOf.has(itemId);
}

export type { Intent, Suggestion };
