import { aiCoach, CoachLimit } from "@/coach/ai";
import { motionNow, motionsReady, warmMotions } from "@/api/motions";
import { PROGRAMS } from "@/data/programs";
import { healthSignal, HELP, MISSED_REPLIES, mentionsHealth, NO, parseTopic, YES, type Intent, type Suggestion } from "@/coach/intents";
import { measureSaid, setSaid, type SaidMeasure } from "@/coach/measures";
import { FEEL_WORD, R, type ReplyContext } from "@/coach/replies";
import { parseActions, planActions, type ActionPlan, type CoachAction, type CoachIntent } from "@/domain/coachActions";
import { calendarText } from "@/domain/coachCalendar";
import { weekSummary } from "@/domain/attendance";
import { threadOf, withoutConversation } from "@/domain/conversations";
import { dose, estimatedDuration, exerciseNamed, exerciseOf, exercisesLabel, exercisesMentioned, kg, plain, shortList, withLoad } from "@/domain/content";
import { currentSession, yesterdayMissed } from "@/domain/today";
import { addDays, addMinutes, instant, instantDate, instantTime, minutesBetween, weekday, weekStart } from "@/domain/dates";
import { excusedReview, excuseEntries, excuseLocker } from "@/domain/excuses";
import { doneText, exerciseStats, goalText, stallOf } from "@/domain/goals";
import { capitalize, DAY_LONG, endDot, formatDate, formatDayMonth, formatDuration, formatTime, MONTH_LONG, plural } from "@/domain/format";
import { monthlyAttendance, periodWeeks } from "@/domain/history";
import { categoryOf, memoriesForCoach, missedFact, sameFact, withoutMissed } from "@/domain/memory";
import { plannedPauses, resumeDay } from "@/domain/pauses";
import { measureSeries, measureText, measureTrend, typicalSets, WEEK_SETS } from "@/domain/physique";
import { moveProgramDay, withPlanned } from "@/domain/program";
import { checkReport } from "@/domain/reports";
import { easierLoad, harderLoad, lastPerf, type History } from "@/domain/progression";
import { applyIntensity, reminderWhen } from "@/domain/reminders";
import { focusText } from "@/domain/workout";
import { statusMeta } from "@/domain/status";
import type { CoachLink, ConstraintMotive, ExcuseReason, Exercise, Feel, Measure, MeasureKey, Memory, PlanItem, Session, ThreadItem, Weekday } from "@/domain/types";
import type { CoachReply, CoachRequest } from "@/server/coach";
import {
  applyQuiet,
  calendarOf,
  checkArrivalGps,
  doneExtra,
  doReport,
  newId,
  openSheet,
  restore,
  snapshotUndo,
  startFreeSession,
  timing,
  toast,
  useApp,
  type Undo,
} from "./app";
import { deriveStats, exerciseHistory, libraryOf, weeklyLoads } from "./derived";
import { saveMeasure } from "./physique";
import { currentGoal, currentLevel, installReadyProgram, materialize, proposedPlan, recommendedProgram, reportChoices, stalledIn, updateTemplate, withProgram } from "./planning";
import { nextGoal, resumeNow, setPause } from "./settings";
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

/** Conversation où écrire, quand une réponse arrive après qu'il en a ouvert une autre. */
let into: { conv: string | null } | null = null;

function push(item: ThreadItem | Omit<ThreadItem, "id" | "at">) {
  const conv = into ? into.conv : get().conv;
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
/** Fin immédiate de la réponse en train de s'écrire : son texte entier, puis ses cartes. */
let settle: (() => void) | null = null;
/** Demandes à l'IA encore sans réponse. */
let waiting = 0;

/** Il écrit ou change d'écran pendant que le coach parle : la réponse se pose d'un coup, cartes et propositions comprises. */
export function settleSpeech() {
  settle?.();
}

/** Réponse du coach : indicateur de génération, puis texte affiché progressivement. Hors ligne il se tait, sauf si la santé est en jeu. */
export function coachSay(text: string, opt: { after?: (ThreadItem | Omit<ThreadItem, "id" | "at">)[]; suggestions?: Suggestion[]; health?: boolean; /** Réponse que l'app trouve seule : elle se dit aussi hors ligne. */ local?: boolean } = {}) {
  settleSpeech();
  if (get().conditions.offline && !opt.health && !opt.local) {
    set({ typing: false, suggestions: null });
    return;
  }
  const instantMode = coachTiming.typing === 0 || prefersReduced();
  let id: string | null = null;
  const begin = () => {
    id = push({ kind: "coach", text, shown: instantMode ? undefined : 0 } as ThreadItem).id;
    set({ typing: waiting > 0 });
  };
  const finish = () => {
    clearTimeout(typingTimer);
    clearInterval(revealTimer);
    settle = null;
    if (!id) begin();
    set((s) => ({ thread: s.thread.map((x) => (x.id === id && x.kind === "coach" ? { ...x, shown: undefined } : x)) }));
    for (const a of opt.after ?? []) {
      push(a);
      if (a.kind === "memory") rememberMemory((a as { text: string }).text);
    }
    set({ suggestions: opt.suggestions ?? null });
  };
  set({ typing: true, suggestions: null });
  if (instantMode) return finish();
  settle = finish;
  // Une longue explication s'écrit plus vite : jamais plus de deux secondes et demie d'attente.
  const chars = Math.max(coachTiming.chars, Math.ceil(text.length / 80));
  typingTimer = setTimeout(() => {
    begin();
    revealTimer = setInterval(() => {
      const cur = get().thread.find((x) => x.id === id);
      if (!cur || cur.kind !== "coach") {
        clearInterval(revealTimer);
        settle = null;
        return;
      }
      const shown = (cur.shown ?? 0) + chars;
      if (shown >= text.length) finish();
      else set((s) => ({ thread: s.thread.map((x) => (x.id === id && x.kind === "coach" ? { ...x, shown } : x)) }));
    }, coachTiming.step);
  }, coachTiming.typing);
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
  if (s.memories.some((m) => sameFact(m.text, text))) return;
  const m: Memory = {
    id: newId("m"),
    category: categoryOf(text),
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
  settleSpeech();
  set({ conv, typing: false, suggestions: null, coachDraft: "" });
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

let pendingReport: { id: string; reason: ExcuseReason; to: { date: string; time: string } } | null = null;
/** Le report préparé pour cette séance ; celui d'une autre, ou d'hier, ne compte plus. */
const reportFor = (c: Session | null | undefined) => (pendingReport && c && pendingReport.id === c.id ? pendingReport : null);
/** Jour et heure voulus pour un report, quand il les a dits au coach. */
let wish: ActionPlan["report"] = {};
let pendingMotive: ConstraintMotive = "Maladie";
let firstAnswer = "";

/** Réponse rapide ou suggestion : elle s'affiche comme un message, puis déclenche l'action. */
export function chat(label: string, intent: Intent) {
  settleSpeech();
  if (intent === "first") firstAnswer = label;
  if (intent === "report") wish = {};
  push({ kind: "me", text: label } as ThreadItem);
  runIntent(intent);
}

/** Texte libre : bloqué sans coach (IA indisponible, hors ligne, limite), avec « Réessayer ». */
export function sendDraft() {
  if (!get().coachDraft.trim()) return;
  settleSpeech();
  const s = get();
  const text = s.coachDraft.trim();
  // Douleur, maladie, détresse, et ce que l'app comprend seule : jamais bloqués, même hors ligne.
  const blocked = !healthSignal(text) && !understood(text) && (!s.conditions.ia || s.conditions.offline || s.conditions.limit);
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
const ABOUT_HEALTH = /santé d'abord|appelle le 15|c'est fait\. repos|prends soin de toi|douleur, ou juste difficile/i;

/**
 * Les 10 derniers échanges envoyés à l'IA (le message en cours exclu). Un message de santé n'y figure jamais,
 * ni la réponse du coach qui le suit : elle en parlerait.
 */
export function aiHistory(thread: ThreadItem[]) {
  const today = instantDate(get().now);
  const said = thread.filter((x): x is Extract<ThreadItem, { kind: "coach" | "me" }> => x.kind === "coach" || x.kind === "me");
  // Une mesure du corps non plus : ni la phrase, ni ce que le coach en a dit.
  const health = (i: number) => !!said[i] && (mentionsHealth(said[i]!.text) || (said[i]!.kind === "me" && !!measureSaid(said[i]!.text)) || (said[i]!.kind === "coach" && ABOUT_HEALTH.test(said[i]!.text)));
  return said
    .filter((x, i) => !health(i) && !(x.kind === "coach" && said[i - 1]?.kind === "me" && health(i - 1)))
    .slice(-11, -1)
    // Un message d'un autre jour porte sa date : sans elle, « j'irai demain » se lirait comme s'il venait d'être dit.
    .map((x) => ({ role: x.kind === "me" ? ("user" as const) : ("assistant" as const), content: instantDate(x.at) === today ? x.text : `[${formatDate(instantDate(x.at))}] ${x.text}` }));
}

/** Message retenu par prudence, en attendant de savoir si c'est une douleur. */
let doubt: string | null = null;

function answerFreeText(text: string) {
  // Santé d'abord (CLAUDE.md) : douleur, blessure et maladie ne vont jamais à l'IA, et le doute se lève ici.
  // Tout le reste du texte libre part vers l'IA quand elle est disponible.
  const signal = healthSignal(text);
  doubt = signal === "unsure" ? text : null;
  if (signal) return runIntent(signal);
  const own = understood(text);
  if (own) own();
  else askCoach(text);
}

/** La proposition qui attend une réponse. `said` : messages écrits depuis, celui en cours compris ; au-delà, elle n'est plus le sujet. */
function pendingProposal(said = 1) {
  const s = get();
  const list = threadOf(s.thread, s.conv).reverse();
  const i = list.findIndex((x) => x.kind === "proposal" && !x.state);
  const p = list[i];
  return p?.kind === "proposal" && list.slice(0, i).filter((x) => x.kind === "me").length <= said ? p : null;
}

/** Ce que l'app comprend seule, avec ou sans IA : une mesure du corps, un « oui » à une proposition, une réponse affichée, l'aide. */
function understood(text: string): (() => void) | null {
  const measure = measureSaid(text);
  if (measure) return () => noteMeasure(measure);
  // « Oui » répond à la dernière question posée : la proposition affichée, ou « Tu y vas ? ». Jamais à une vieille carte.
  if (YES.test(text) || NO.test(text)) {
    const ok = YES.test(text);
    const p = pendingProposal();
    const list = threadOf(get().thread, get().conv);
    if (p && !list.slice(list.indexOf(p) + 1).some((x) => x.kind === "coach")) return () => answerProposal(p.id, ok);
    const asked = [...list].reverse().find((x) => x.kind === "coach");
    if (asked?.kind === "coach" && /\btu y vas\b[^.?!]*\?$/i.test(asked.text.trim()) && deriveStats(get()).current?.status === "prevue") return () => runIntent(ok ? "go" : "nope");
  }
  // En séance, une série dictée n'attend pas l'IA et n'entame pas la limite du jour.
  const live = workoutFocus();
  const set1 = live && setSaid(text);
  if (set1 && !measureSaid(text)) {
    const log = get().sessions.find((x) => x.id === live.sessionId)?.log?.[live.index] ?? [];
    const left = log.filter((q) => !q.done && !q.warmup).length - 1;
    if (left >= 0) return () => applyReply({ text: R.setDone(left), actions: [{ type: "w_done", ...set1 }] });
  }
  const shown = get().suggestions?.find((x) => plain(x.label) === plain(text.replace(/[.!]+$/, "")));
  if (shown) return () => runIntent(shown.intent);
  if (HELP.test(text)) return () => coachSay(R.help, { local: true });
  return null;
}

/** Une mesure du corps dite au coach : notée ici, jamais envoyée à l'IA. Le reste de la phrase, lui, peut l'être. */
function noteMeasure({ values, rest }: SaidMeasure) {
  const keys = Object.keys(values) as MeasureKey[];
  const what = keys.map((k) => (k === "poids" ? measureText(k, values[k]!) : `${k} ${measureText(k, values[k]!)}`)).join(", ");
  saveMeasure({ date: instantDate(get().now), values } as Pick<Measure, "date" | "values">);
  const cond = get().conditions;
  if (rest && cond.ia && !cond.offline && !cond.limit) {
    push({ kind: "sys", text: `Mesure notée : ${what}. Elle reste dans l'app.` } as ThreadItem);
    return askCoach(rest);
  }
  const trend = keys.length === 1 ? measureTrend(keys[0]!, measureSeries(get().measures, keys[0]!)) : null;
  coachSay(R.measured(what, trend), { local: true, after: [linkItem({ screen: "mesures", label: "Voir mes mesures" })] });
}

const linkItem = (l: CoachLink) => ({ kind: "link", ...l }) as Omit<ThreadItem, "id" | "at">;

/** Le coach n'a pas répondu : le message reste, marqué « Non envoyé », avec « Réessayer ». */
function unanswered(id: string | undefined) {
  set((s) => ({ typing: waiting > 0, thread: s.thread.map((x) => (x.id === id && x.kind === "me" ? { ...x, failed: true } : x)) }));
  if (!get().conditions.limit) push({ kind: "sys", text: R.aiSilent } as ThreadItem);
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
        memories: memoriesForCoach(s.memories.filter((m) => !mentionsHealth(m.text)), instantDate(s.now)),
        aside: !!s.conv && !s.conv.startsWith("w-"),
        history: aiHistory(threadOf(s.thread, s.conv)),
        ...actionContext(text),
      });
    const from = s.conv;
    const sent = threadOf(s.thread, from).reverse().find((x) => x.kind === "me")?.id;
    /** La réponse va dans la conversation où il a posé sa question, même s'il en a changé depuis. */
    const answer = (act: () => void) => {
      waiting = Math.max(0, waiting - 1);
      if (get().conv === from) return act();
      into = { conv: from };
      try {
        act();
        settleSpeech();
      } finally {
        into = null;
      }
    };
    waiting++;
    (ready ? ready.then(ask) : ask()).then(
      (r) => answer(() => applyReply(r, text)),
      // Sans réponse de l'IA : un sujet que l'app connaît garde sa réplique. Le reste se dit franchement, et se renvoie d'un toucher.
      (e: unknown) => {
        if (e instanceof CoachLimit) set((x) => ({ conditions: { ...x.conditions, limit: true } }));
        answer(() => (intent === "other" ? unanswered(sent) : runIntent(intent)));
      },
    );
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
export function actionContext(messageText = ""): Pick<CoachRequest, "today" | "calendar" | "sessions" | "templates" | "exercises" | "program" | "programTemplates" | "programs" | "workout" | "profile" | "recent" | "settings" | "progress" | "details" | "pending"> {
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
      pending: pendingContext(),
      workout: `${safe(playing.plan?.name ?? "", "Séance")}. ${focusText(playing, f.index, s.exercises)}. Contenu : ${itemsText(playing.plan!.items)}`,
      exercises: relevant.map((e) => {
        const last = lastPerf(s.sessions, s.exercises, e.id, playing.id);
        const detailed = curIds.has(e.id) || mentioned.has(e.id);
        return `${e.id} | ${e.name} | ${e.muscle} | ${e.equipment}${aid(e)}${detailed && e.secondary.length ? ` | sec: ${e.secondary.join(", ")}` : ""}${last ? ` | dernière fois ${last.text}` : ""}${progressText(e, playing.plan!.items.find((i) => i.exerciseId === e.id), history)}${detailed && e.tip ? ` | conseil : ${e.tip}` : ""}${mentioned.has(e.id) || e.id === playing.plan!.items[f.index]?.exerciseId ? motionText(e) : ""}`;
      }),
    };
  }

  // Deux semaines, y compris celle que le programme n'a pas encore créée (elle naît si le coach y touche).
  const upcoming = withPlanned(s.program, s.sessions, s.now, addDays(day, 14), s.pauses)
    .filter((x) => x.date >= day && x.date <= addDays(day, 14) && x.status !== "reportee")
    .map((x) => (x.id.startsWith("prog-") ? { ...x, id: `s-${x.date}` } : x))
    .sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
  const recentFrom = addDays(day, -14);
  const recent = s.sessions
    .filter((x) => x.date >= recentFrom && x.date <= day && ["terminee", "manquee", "abandonnee", "reportee", "excusee"].includes(x.status))
    .sort((a, b) => (b.date + b.time).localeCompare(a.date + a.time))
    .slice(0, 8)
    .map((x, i) => {
      // Ce qui a été fait, série par série, pour les plus récentes : sans ça, il l'inventerait.
      const done = i < 4 && x.plan && x.log ? doneText(x.plan.items, x.log, s.exercises) : "";
      const notes = (x.plan?.items ?? []).filter((i) => i.note && !mentionsHealth(i.note)).map((i) => `${exerciseOf(i.exerciseId, s.exercises).name}: ${i.note}`);
      const extra = [
        // Jamais le motif (maladie, blessure…) : la santé ne part pas à l'IA.
        x.reason ? `raison: ${x.reason}` : "",
        x.feel ? `ressenti ${x.feel}/5` : "",
        notes.length ? `notes: ${notes.join(", ")}` : "",
      ]
        .filter(Boolean)
        .join(" · ");
      return `${DAY_LONG[weekday(x.date)]} ${x.date} | ${statusMeta(x.status).label}${x.plan?.name ? ` (${safe(x.plan.name, "Séance")})` : ""}${extra ? ` | ${extra}` : ""}${done ? ` | fait : ${done}` : ""}`;
    });

  // Conseils complets et muscles secondaires uniquement pour ses exercices + ceux mentionnés dans le message récent (budget tokens maîtrisé).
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
    calendar: calendarText(day),
    progress: progressContext(),
    details: detailsContext(messageText, [...mentioned], mine),
    pending: pendingContext(),
    profile: `${safe(s.profile.sportGoal, "Autre")} | salle ${s.profile.gym} | niveau ${currentLevel()} | durée ${s.profile.durationMin} min | programme prêt conseillé par l'app : ${recommendedProgram()}`,
    settings: `exigence ${s.coach.demand}, fréquence ${s.coach.frequency}, relances ${s.notifications.enabled ? "actives" : "coupées"}, silence ${s.notifications.quietFrom}-${s.notifications.quietTo}, intensité ${s.notifications.intensity}, bilan dimanche ${s.notifications.sundayRecap ? "oui" : "non"}`,
    sessions: upcoming.map((x) => {
      const p = proposedPlan(x);
      return `${x.id} | ${DAY_LONG[weekday(x.date)]} ${x.date} ${formatTime(x.time)}${x.date === day ? " (aujourd'hui)" : x.date === addDays(day, 1) ? " (demain)" : ""} | ${statusMeta(x.status).label} | ${p?.items.length ? `${safe(p.name, "Séance")} (environ ${estimatedDuration(p.items, s.exercises)}) : ${itemsText(p.items)}` : "sans contenu"}${x.extra ? " | séance en plus" : ""}${x.memo ? ` | pense-bête : ${safe(x.memo, "noté")}` : ""}`;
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
      return `${e.id} | ${e.name} | ${e.muscle} | ${e.equipment}${aid(e)}${last ? ` | dernière fois ${last.text}` : ""}${progressText(e, goals.get(e.id), history)}${detailed && e.tip ? ` | conseil : ${e.tip}` : ""}${detailed && e.secondary.length ? ` | sec : ${e.secondary.join(", ")}` : ""}${mentioned.has(e.id) ? motionText(e) : ""}`;
    }),
  };
}

/** Semaines, mois, volume, excuses, objectif, pauses : de quoi faire un vrai bilan. Des chiffres seulement, jamais un motif de santé. */
function progressContext(): string[] {
  const s = get();
  const day = instantDate(s.now);
  const monday = weekStart(day);
  const cal = calendarOf(s);
  const st = deriveStats(s);
  const weeks = Array.from({ length: 8 }, (_, i) => weekSummary(addDays(monday, -7 * (8 - i)), s.sessions, cal, s.now)).map((w, i) => ({ ...w, from: addDays(monday, -7 * (8 - i)) }));
  const months = monthlyAttendance(s.sessions, periodWeeks(s.sessions, cal, s.now, "6m"));
  const typical = typicalSets(s.sessions, s.templates, libraryOf(s), day);
  const volume = typical ? Object.entries(typical.counts).filter(([m, n]) => m !== "Cardio" && n >= 0.5).sort((a, b) => b[1] - a[1]) : [];
  const excuses = excuseLocker(s.sessions, addDays(monday, -56), day).rows;
  const goal = nextGoal();
  const planned = plannedPauses(s.pauses, day);
  const left = s.sessions.filter((x) => x.date >= day && x.date <= addDays(monday, 6) && ["prevue", "confirmee", "en_cours"].includes(x.status));
  return [
    `Cette semaine : ${st.held} tenue${st.held > 1 ? "s" : ""} sur ${st.goal}. ${left.length ? `Encore prévue${left.length > 1 ? "s" : ""} : ${left.map((x) => DAY_LONG[weekday(x.date)]).join(", ")}` : "Plus rien de prévu d'ici dimanche"}.`,
    `Objectif signé : ${plural(goal.now, "séance", "séances")} par semaine${goal.next !== null ? `, ${goal.next} dès lundi prochain` : ""}. Série en cours : ${plural(st.streak, "semaine", "semaines")}, record ${Math.max(st.record.weeks, st.streak)}. Séances tenues depuis le début : ${s.sessions.filter((x) => x.status === "terminee").length}.`,
    `Semaines (lundi : tenues sur objectif) : ${weeks.filter((w) => w.from >= weekStart(s.profile.signupDate)).map((w) => `${formatDayMonth(w.from)} ${w.state === "pause" ? "en pause" : `${w.held}/${w.goal}`}`).join(" ; ") || "aucune semaine complète"}.`,
    months.length ? `Assiduité par mois : ${months.map((m) => `${MONTH_LONG[m.month]} ${m.pct} %`).join(" ; ")}.` : "",
    volume.length ? `Séries par muscle et par semaine, en moyenne sur ${plural(typical!.weeks, "semaine", "semaines")} (repère : ${WEEK_SETS}) : ${volume.map(([m, n]) => `${m} ${Math.round(n)}`).join(" ; ")}.` : "",
    excuses.length ? `Excuses, 8 dernières semaines : ${excuses.map((r) => `${r.reason} ${r.count}${r.worstWeekday !== null ? ` (surtout le ${DAY_LONG[r.worstWeekday]})` : ""}`).join(" ; ")}.` : "",
    s.pause ? `En pause jusqu'au ${endDot(formatDate(s.pause.until))}` : "",
    planned.length ? `Pause prévue : ${planned.map((p) => `du ${formatDate(p.from)} au ${formatDate(p.to)}`).join(" ; ")}` : "",
  ].filter(Boolean);
}

/** Tout ce qui a été saisi sur les exercices dont il parle ; sur les siens, quand il parle de progrès en général. */
function detailsContext(text: string, mentioned: string[], mine: Set<string>): string[] | undefined {
  const s = get();
  const library = libraryOf(s);
  const history = exerciseHistory(s);
  const weekly = weeklyLoads(s);
  const ids = mentioned.length ? mentioned : /progr[eè]s|progress|[ée]volu|record|stagn|plus fort|bilan|charge/i.test(text) ? [...mine].sort((a, b) => (history[b]?.length ?? 0) - (history[a]?.length ?? 0) || (weekly[b]?.length ?? 0) - (weekly[a]?.length ?? 0)) : [];
  const lines = ids.slice(0, 5).map((id) => {
    const e = shared(exerciseOf(id, library));
    const x = exerciseStats(s.sessions, library, id);
    if (x.list.length) {
      const first = x.list.at(-1)!;
      return `${e.name} | records : ${x.records.map((r) => `${r.label.toLowerCase()} ${r.value}${r.detail ? ` (${r.detail})` : ""}, ${formatDayMonth(r.date)}`).join(" ; ")} | séances, de la plus récente à la plus ancienne : ${x.list.slice(0, 8).map((d) => `${formatDayMonth(d.date)} ${d.text}`).join(" ; ")}${x.list.length > 8 ? ` ; … première saisie ${formatDayMonth(first.date)} ${first.text}` : ""}`;
    }
    if (weekly[id]?.length) return `${e.name} | charge la plus lourde par semaine, de la plus ancienne à la dernière : ${weekly[id]!.map(kg).join(" ; ")}`;
    return `${e.name} | aucune saisie`;
  });
  return lines.length ? lines : undefined;
}

/** Ce qui attend une réponse à l'écran, et le dernier changement qu'il peut annuler. Rien qui touche à la santé. */
function pendingContext(): string[] | undefined {
  const s = get();
  const out: string[] = [];
  const p = pendingProposal(3);
  if (p) out.push(`Proposition sans réponse : « ${p.title} ». ${p.body} S'il l'accepte : intent accept. S'il la refuse : intent refuse. S'il veut la changer : renvoie l'action corrigée.`);
  const c = deriveStats(s).current;
  const ready = reportFor(c);
  if (ready && (c!.status === "prevue" || c!.status === "confirmee"))
    out.push(`Report prêt : ${formatDate(ready.to.date)}, ${formatTime(ready.to.time)}, raison ${ready.reason.toLowerCase()}. S'il confirme : intent confirm_report. S'il y va finalement : intent go.`);
  const last = lastCard();
  if (last && last.status !== "excusee") out.push(`Dernier changement : ${last.title}, ${last.detail}${last.lines?.length ? ` (${last.lines.slice(0, 6).join(" ; ")})` : ""}. S'il veut revenir en arrière : intent undo.`);
  const kept = out.filter((x) => !mentionsHealth(x));
  return kept.length ? kept : undefined;
}

/** La dernière carte du fil, si elle s'annule encore. */
function lastCard() {
  const s = get();
  const last = [...s.thread].reverse().find((x) => x.kind === "action");
  return last?.kind === "action" && !last.undone && undoOf.has(last.id) ? last : null;
}

/** Les séances ajoutées par la dernière carte, tant qu'elle s'annule. */
function justAdded(): string[] {
  const last = lastCard();
  const before = last && undoOf.get(last.id)?.sessions;
  return before ? get().sessions.filter((x) => x.extra && !before.some((y) => y.id === x.id)).map((x) => x.id) : [];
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
export function applyReply(reply: CoachReply, asked = ""): void {
  const actions = parseActions(reply.actions);
  bringToLife(actions);
  const s = get();
  const plan = planActions(
    actions,
    {
      now: s.now,
      sessions: s.sessions,
      templates: s.templates,
      program: s.program,
      exercises: libraryOf(s),
      memoryIds: s.memories.map((m) => m.id),
      programs: PROGRAMS,
      workout: workoutFocus() ?? undefined,
      busy: withPlanned(s.program, s.sessions, s.now, addDays(instantDate(s.now), 28), s.pauses)
        .filter((x) => x.id.startsWith("prog-"))
        .map((x) => x.date),
      goal: nextGoal().next ?? currentGoal(),
      durationMin: s.profile.durationMin,
      signupDate: s.profile.signupDate,
      fresh: justAdded(),
      quiet: { from: s.notifications.quietFrom, to: s.notifications.quietTo },
    },
    proposedPlan,
  );
  // Un exercice expliqué vient avec sa démonstration, même si l'IA a oublié le bouton.
  const explain = parseTopic(asked) === "explain";
  const about = explain ? exercisesMentioned(asked, s.exercises) : [];
  // Explication annoncée mais pas donnée : celle de l'app, avec les vraies erreurs fréquentes.
  const named = about.length === 1 || (workoutFocus() && /\b(cet exercice|ce mouvement)\b/i.test(asked));
  if (explain && named && !/^\s*(-|\d+\.)\s/m.test(reply.text) && reply.text.length < 260 && actions.every((a) => a.type === "open")) return runIntent("explain");
  if (about.length === 1 && about[0]!.motion && !plan.links.some((l) => l.screen === "exercice")) plan.links.push({ screen: "exercice", target: about[0]!.id, label: about[0]!.name });
  // Des exercices conseillés viennent avec leurs fiches, même quand l'IA les annonce sans les poser.
  if (!plan.links.length && (/\b(exercices?|exos?|mouvements?)\b/i.test(asked) || /\b(fiches?|démonstrations?)\b/i.test(reply.text)) && actions.every((a) => a.type === "open"))
    for (const e of exercisesMentioned(reply.text, s.exercises).filter((x) => x.motion).slice(0, 3)) plan.links.push({ screen: "exercice", target: e.id, label: e.name });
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
    const { quietFrom, quietTo, durationMin, gym, sportGoal, firstName, notifTone, notifIntensity, notifications, sessionRecap, maxPerDay, sundayRecap, mutedWeekdays, reminders = [], steps, rests, ...coach } = plan.settings;
    set((x) => ({
      coach: { ...x.coach, ...coach, ...(steps ? { steps: { ...x.coach.steps, ...steps } } : {}) },
      notifications: {
        ...x.notifications,
        ...(quietFrom ? { quietFrom } : {}),
        ...(quietTo ? { quietTo } : {}),
        ...(notifTone !== undefined ? { tone: notifTone } : {}),
        ...(notifIntensity ? { intensity: notifIntensity } : {}),
        ...(notifIntensity || reminders.length
          ? {
              scenario: reminders.reduce(
                (list, r) => list.map((z) => (z.key === r.key ? { ...z, enabled: r.enabled ?? z.enabled, offsetMin: r.offsetMin ?? z.offsetMin } : z)),
                notifIntensity ? applyIntensity(x.notifications.scenario, notifIntensity) : x.notifications.scenario,
              ),
            }
          : {}),
        ...(notifications !== undefined ? { enabled: notifications } : {}),
        ...(sessionRecap !== undefined ? { sessionRecap } : {}),
        ...(maxPerDay ? { maxPerDay } : {}),
        ...(sundayRecap !== undefined ? { sundayRecap } : {}),
        ...(mutedWeekdays !== undefined ? { mutedWeekdays } : {}),
      },
      profile: {
        ...x.profile,
        ...(durationMin ? { durationMin } : {}),
        ...(gym ? { gym } : {}),
        ...(sportGoal ? { sportGoal } : {}),
        ...(firstName ? { firstName } : {}),
      },
    }));
    for (const [id, sec] of Object.entries(rests ?? {})) setRestOf(id, sec);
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
      // Une seule séance : sa date est déjà dans l'en-tête de la carte.
      plan.addedSessions.length > 1 ? plan.addedSessions.flatMap((a) => a.lines) : first.lines.map((l) => l.replace(`${formatDate(first.session.date)}, ${formatTime(first.session.time)} · `, "")),
    );
  }
  if (plan.removedSessions.length) {
    const before = snapshotUndo();
    const gone = new Set(plan.removedSessions.map((x) => x.id));
    set((x) => ({ sessions: x.sessions.filter((y) => !gone.has(y.id)) }));
    card("prevue", gone.size > 1 ? "Séances en plus retirées" : "Séance en plus retirée", plan.removedSessions.map((x) => `${capitalize(formatDate(x.date))} · ${formatTime(x.time)}`).join(", "), before);
  }
  for (const d of plan.doneSessions) {
    const before = snapshotUndo();
    const done = doneExtra({ date: d.date, time: d.time, durationMin: d.minutes, plan: d.plan, log: d.log });
    if (!done) continue;
    set((x) => ({ sessions: [...x.sessions, done] }));
    card("terminee", "Séance faite ajoutée", "Hors planning · déclarée après coup", before, d.lines);
  }
  // Séance en cours : le changement se voit tout de suite à l'écran, et s'annule comme les autres.
  const live = plan.workout;
  if (live.session) {
    const before = snapshotUndo();
    set((x) => ({ sessions: x.sessions.map((y) => (y.id === live.session!.id ? live.session! : y)) }));
    if (live.lines.length) card("en_cours", live.lines.every((l) => / · .*série .*: /.test(l)) ? (live.lines.length > 1 ? "Séries notées" : "Série notée") : "Séance en cours modifiée", `${capitalize(formatDate(live.session.date))} · ${live.session.plan?.name ?? ""}`, before, live.lines);
  }
  if (live.rest) setRestOf(live.rest.exerciseId, live.rest.seconds);
  if (live.check) useWorkoutUi.setState((u) => ({ check: u.check + 1 }));
  if (live.skip) useWorkoutUi.setState((u) => ({ skip: u.skip + 1 }));
  for (const d of plan.durable) {
    if (d.kind === "program") after.push(proposal(d.from, d.to));
    else if (d.kind === "week") {
      after.push({
        kind: "proposal",
        title: d.days.length === get().program.length ? "Changer tes jours" : `Passer à ${plural(d.days.length, "jour", "jours")} par semaine`,
        body: "Ta nouvelle semaine, pour toutes les séances à venir. Celles à moins de 24 h ne bougent pas.",
        lines: d.lines,
        change: { week: { days: d.days, templates: d.templates } },
      } as Omit<ThreadItem, "id" | "at">);
    } else if (d.kind === "pause") {
      const stopped = s.sessions.filter((x) => (x.status === "prevue" || x.status === "confirmee") && x.date >= d.from && x.date <= d.to).length;
      after.push({
        kind: "proposal",
        title: d.from === d.to ? `Pause le ${formatDate(d.from)}` : `Pause du ${formatDate(d.from)} au ${formatDate(d.to)}`,
        body: `Séances et relances suspendues${stopped ? `, dont ${plural(stopped, "séance déjà posée", "séances déjà posées")}` : ""}. Reprise le ${endDot(formatDate(addDays(d.to, 1)))} Ta série ne bouge pas.`,
        change: { pause: { from: d.from, to: d.to, motive: d.motive } },
      } as Omit<ThreadItem, "id" | "at">);
    }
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
  // Le même bouton ne revient pas à chaque réponse.
  const shown = threadOf(s.thread, s.conv).slice(-6);
  for (const l of plan.links) if (!shown.some((x) => x.kind === "link" && x.screen === l.screen && x.target === l.target && x.goal === l.goal)) after.push(linkItem(l));
  for (const text of plan.memories) after.push({ kind: "memory", text } as Omit<ThreadItem, "id" | "at">);
  const applied =
    plan.changes.length +
    plan.addedSessions.length +
    plan.durable.length +
    plan.exercises.length +
    plan.removedMemories.length +
    plan.settingLines.length +
    plan.removedSessions.length +
    plan.doneSessions.length +
    (live.session || live.rest || live.skip ? 1 : 0);
  if (plan.rejected.length && (applied || plan.intent)) after.push({ kind: "sys", text: `Non appliqué : ${plan.rejected.join(" ")}` } as Omit<ThreadItem, "id" | "at">);
  // Un parcours lancé (j'y vais, report, séance terminée…) parle à la place de l'IA, avec ses propres règles.
  if (plan.intent) {
    for (const a of after) push(a);
    return launch(plan.intent, plan.report, plan.free);
  }
  // Une nouvelle proposition sur le même sujet remplace celle qui attendait encore.
  const fresh = after.flatMap((x) => (x.kind === "proposal" ? subject((x as Proposal).change) : []));
  if (fresh.length) set((x) => ({ thread: x.thread.map((y) => (y.kind === "proposal" && !y.state && fresh.includes(subject(y.change)) ? { ...y, state: "old" } : y)) }));
  // Une proposition n'est pas encore faite, même si l'IA l'annonce.
  const text = plan.durable.length ? reply.text.replace(/^(c'est (fait|réglé|noté|en place|ajouté|créé|changé|signé|validé|enregistré|posé|prévu)|fait|réglé|noté|validé)(?= ?[:,.])/i, "Proposition prête") : reply.text;
  // Rien n'a pu être fait : le coach le dit, plutôt que d'annoncer un changement qui n'existe pas.
  coachSay(plan.rejected.length && !applied ? plan.rejected.slice(0, 3).join(" ") : text, { after });
}

type Proposal = Extract<ThreadItem, { kind: "proposal" }>;

/** Ce qu'une proposition change : deux propositions sur le même sujet ne restent pas ouvertes ensemble. */
function subject(change: Proposal["change"]): string {
  if ("templateId" in change) return `type ${change.templateId}`;
  if ("newTemplate" in change) return `nouvelle ${change.newTemplate.name.toLowerCase()}`;
  if ("assignTemplate" in change) return `jour ${change.assignTemplate.weekday}`;
  if ("deleteTemplateId" in change) return `retrait ${change.deleteTemplateId}`;
  if ("pause" in change) return "pause";
  return "templates" in change ? "charges" : "programme";
}

/** Une séance que le programme prévoit sans l'avoir encore créée devient réelle dès que le coach la vise. */
function bringToLife(actions: CoachAction[]) {
  for (const a of actions) {
    const date = "session" in a && typeof a.session === "string" ? /^(?:s-)?(\d{4}-\d{2}-\d{2})$/.exec(a.session)?.[1] : undefined;
    const s = get();
    if (!date || s.sessions.some((x) => x.id === `s-${date}` || (x.date === date && x.status !== "reportee"))) continue;
    const planned = withPlanned(s.program, s.sessions, s.now, date, s.pauses).find((x) => x.id === `prog-${date}`);
    if (planned) materialize(planned);
  }
}

const REASON_INTENT: Partial<Record<ExcuseReason, Intent>> = { Fatigue: "rr_fatigue", "Manque de temps": "rr_temps", "Report au lendemain": "rr_demain" };

/** Un parcours lancé par le coach : le même que les boutons, avec ce qu'il a déjà dit (raison et jour d'un report). */
function launch(name: CoachIntent, report: ActionPlan["report"], free: ActionPlan["free"]): void {
  switch (name) {
    case "undo": {
      const last = lastCard();
      return last ? undoCard(last.id) : coachSay(R.nothingToUndo);
    }
    case "accept":
    case "refuse": {
      const p = pendingProposal(3);
      return p ? answerProposal(p.id, name === "accept") : coachSay(R.nothingPending);
    }
    case "confirm_report":
      return runIntent(reportFor(deriveStats(get()).current) ? "report_ok" : "report");
    case "free":
      return startFree(free);
    case "report":
      wish = report;
      return runIntent((report.reason && REASON_INTENT[report.reason]) ?? "report");
    default:
      return runIntent(name);
  }
}

/** Sur place, sans séance prévue : une séance libre commence, vide ou déjà composée par le coach. */
function startFree(plan: ActionPlan["free"]): void {
  const s = get();
  const c = deriveStats(s).current;
  const before = snapshotUndo();
  if (c && ["prevue", "confirmee"].includes(c.status)) {
    if (plan) set((x) => ({ sessions: x.sessions.map((y) => (y.id === c.id ? { ...y, plan } : y)) }));
    return runIntent("arrive");
  }
  if (c?.status === "en_cours") return coachSay(R.arrived, { after: [linkItem({ screen: "entrainement", target: c.id, label: "Ouvrir la séance en cours" })] });
  const started = startFreeSession();
  if (!started) return coachSay(R.other(c, replyContext().next));
  if (plan) set((x) => ({ sessions: x.sessions.map((y) => (y.id === started.id ? { ...y, plan } : y)) }));
  const lib = libraryOf(get());
  card("en_cours", "Séance libre lancée", `${dayLabel(started)}, ${formatTime(started.time)}${plan ? ` · ${plan.name}` : ""}`, before, plan?.items.map((i) => `${exerciseOf(i.exerciseId, lib).name} : ${dose(i, exerciseOf(i.exerciseId, lib))}`));
  return coachSay(plan ? R.freeReady(estimatedDuration(plan.items, lib)) : R.freeStarted, {
    after: [linkItem(plan ? { screen: "entrainement", target: started.id, label: "Ouvrir ma séance" } : { screen: "seance", target: started.id, label: "Choisir mes exercices" })],
  });
}

/** Le jour qu'il a demandé pour un report, s'il est libre et permis. Sinon, le premier proposé. */
function wishedSlot(c: Session, reason: ExcuseReason): { date: string; time: string } | null {
  const s = get();
  if (!wish.date && !wish.time) return null;
  const to = { date: wish.date ?? c.date, time: wish.time ?? c.time };
  const busy = withPlanned(s.program, s.sessions, s.now, to.date, s.pauses).some((x) => x.id !== c.id && x.date === to.date && x.status !== "reportee");
  return busy || checkReport(c, { to, reason }, s.now, s.sessions).errors.length ? null : to;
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
      pendingReport = null;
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
      const o = wishedSlot(c!, reason) ?? reportChoices(c!)[0];
      wish = {};
      if (!o || (c!.reportCount ?? 0) >= 2) {
        return coachSay(R.locked, { suggestions: [{ label: "J'y vais", intent: "go2" }, { label: "Je n'irai pas", intent: "nope" }] });
      }
      pendingReport = { id: c!.id, reason, to: o };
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
      const p = reportFor(c);
      if (!open || !p) break;
      const before = snapshotUndo();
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

    case "urgent":
      pendingMotive = "Maladie";
      return coachSay(R.urgent, {
        health: true,
        suggestions: open ? [{ label: "Marque la séance excusée", intent: "excuse_ok" }] : [],
      });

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

    // « Je suis à la salle » sans séance prévue : une séance libre, tout de suite.
    case "free":
      return startFree(null);

    case "arrive":
      if (!c) return runIntent("free");
      if (c.status !== "confirmee" && c.status !== "prevue") break;
      {
        const before = snapshotUndo();
        // Déjà sur place sans avoir répondu : la confirmation va avec.
        if (c.status === "prevue") applyQuiet(c.id, { type: "confirmer" });
        const done = applyQuiet(c.id, { type: "arriver" });
        if (!done) break;
        set({ seconds: 0 });
        checkArrivalGps(c.id);
        card("en_cours", "Arrivée signalée", `${dayLabel(c)}, ${formatTime(instantTime(s.now))}`, before);
        const ready = !!proposedPlan(done)?.items.length;
        return coachSay(ready ? R.arrivedReady : R.arrived, { after: ready ? [linkItem({ screen: "entrainement", target: done.id, label: "Ouvrir ma séance" })] : [] });
      }

    case "done": {
      // En plein mode séance : le bouton « Terminer » de l'écran, avec sa confirmation et son récapitulatif.
      if (workoutFocus()) {
        useWorkoutUi.setState((u) => ({ finish: u.finish + 1 }));
        return coachSay(R.wrapUp);
      }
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

    case "did": {
      // Une séance peut être prévue aujourd'hui aussi : celle d'hier se corrige quand même.
      const m = st.missedYesterday ?? yesterdayMissed(s.sessions, instantDate(s.now));
      if (!m) break;
        const before = snapshotUndo();
        const res = applyQuiet(m.id, { type: "corriger_faite" });
        if (!res) return coachSay("Plus de 24 h. Celle-là ne se corrige plus. La prochaine, valide-la sur place.");
        set((x) => ({ memories: withoutMissed(x.memories, m.date) }));
        card("terminee", "Séance terminée", `${dayLabel(m)} · déclarée après coup`, before);
        return coachSay(R.corrected);
    }

    case "r_fatigue":
    case "r_temps":
    case "r_envie": {
      if (!m) break;
      const reason: ExcuseReason = intent === "r_fatigue" ? "Fatigue" : intent === "r_temps" ? "Manque de temps" : "Manque de motivation";
      applyQuiet(m.id, { type: "donner_raison", reason });
      const mem = { kind: "memory", text: missedFact(m.date, reason.toLowerCase()) } as ThreadItem;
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
          coachSay(R.explainHere(e.name, e.tip || "Mouvement contrôlé, amplitude complète.", m ? m.muscles.filter((x) => x.role !== "stabilise").map((x) => x.name.toLowerCase()) : [e.muscle, ...e.secondary].map((x) => x.toLowerCase()), m?.mistakes[0]), {
            after: e.motion ? [linkItem({ screen: "exercice", target: e.id, label: e.name })] : [],
          });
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
  if ("week" in it.change) {
    if (!ok) return coachSay(R.programKeptAny);
    const { days, templates } = it.change.week;
    const before = { ...snapshotUndo(), templates: s.templates };
    const made = templates.map((t) => ({ id: newId("t"), name: t.name, items: t.items }));
    if (made.length) set((x) => ({ templates: [...x.templates, ...made] }));
    const known = get().templates;
    set(
      withProgram(
        days.map((d) => {
          const templateId = d.created !== undefined ? made[d.created]?.id : known.find((t) => t.id === d.templateId)?.id;
          return { weekday: d.weekday, time: d.time, ...(templateId ? { templateId } : {}) };
        }),
      ),
    );
    const list = days.map((d) => DAY_LONG[d.weekday]).join(", ");
    card("confirmee", "Programme modifié", capitalize(list), before);
    const goal = nextGoal().next ?? currentGoal();
    return goal === days.length
      ? coachSay(R.weekSet(list, replyContext().next))
      : coachSay(R.weekSetGoal(list, days.length, goal), { after: [linkItem({ screen: "objectif", goal: days.length, label: `Signer ${plural(days.length, "séance", "séances")} par semaine` })] });
  }
  if ("pause" in it.change) {
    if (!ok) return coachSay(R.pauseKept);
    const { from, to, motive } = it.change.pause;
    const today = instantDate(s.now);
    if (to < today) return coachSay("Ces dates sont passées. Rien à mettre en pause.");
    const before = snapshotUndo();
    const starts = from <= today;
    setPause(motive, from, to, true);
    const until = endDot(formatDate(resumeDay({ to })));
    card("excusee", starts ? "En pause" : "Pause prévue", `Du ${formatDate(starts ? today : from)} au ${formatDate(to)}`, before);
    return coachSay(starts ? R.pauseSet(until) : R.pausePlanned(formatDate(from), endDot(formatDate(to)), until), { after: [linkItem({ screen: "pause", label: "Voir la pause" })] });
  }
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
  if (!("from" in it.change)) return;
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
  settleSpeech();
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
