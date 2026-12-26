import { motionNow } from "@/api/motions";
import { PROGRAMS } from "@/data/programs";
import { mentionsHealth } from "@/coach/intents";
import { measureSaid } from "@/coach/measures";
import type { ReplyContext } from "@/coach/replies";
import { calendarText } from "@/domain/coachCalendar";
import { weekSummary } from "@/domain/attendance";
import { threadOf } from "@/domain/conversations";
import { dose, estimatedDuration, exerciseOf, exercisesMentioned, kg, shortList } from "@/domain/content";
import { addDays, instantDate, instantTime, weekday, weekStart } from "@/domain/dates";
import { excuseEntries, excuseLocker } from "@/domain/excuses";
import { doneText, exerciseStats, goalText, stallOf } from "@/domain/goals";
import { DAY_LONG, endDot, formatDate, formatDayMonth, formatTime, MONTH_LONG, plural } from "@/domain/format";
import { monthlyAttendance, periodWeeks } from "@/domain/history";
import { plannedPauses } from "@/domain/pauses";
import { typicalSets, WEEK_SETS } from "@/domain/physique";
import { withPlanned } from "@/domain/program";
import { lastPerf, type History } from "@/domain/progression";
import { focusText } from "@/domain/workout";
import { statusMeta } from "@/domain/status";
import type { Exercise, PlanItem, ThreadItem } from "@/domain/types";
import type { CoachRequest } from "@/server/coach";
import { calendarOf, useApp } from "./app";
import { deriveStats, exerciseHistory, libraryOf, weeklyLoads } from "./derived";
import { currentLevel, proposedPlan, recommendedProgram } from "./planning";
import { nextGoal } from "./settings";
import { canPlan, useWorkoutUi } from "./workout";

/**
 * Tout ce que l'IA du coach lit, et rien d'autre : l'historique de la conversation, les chiffres, les séances, les exercices.
 * Ni santé, ni mesures du corps, ni motif d'une séance excusée : ces textes sont écartés ici, avant l'envoi.
 */

const get = () => useApp.getState();

/** Les chiffres du moment, pour les répliques et pour l'IA. */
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

/** La séance jouée en ce moment, si le mode séance est ouvert dessus. */
export function workoutFocus() {
  const f = useWorkoutUi.getState().focus;
  const s = f && get().sessions.find((x) => x.id === f.sessionId);
  return s && s.status === "en_cours" && s.plan && s.log ? f : null;
}

/* ---------- Conversation ---------- */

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

/* ---------- Séances, programme, exercices ---------- */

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
export const safe = (text: string, instead = "") => (mentionsHealth(text) ? instead : text);

/** Un exercice tel que l'IA le connaît : nom et conseil d'un exercice personnel sont aussi écrits à la main. */
const shared = (e: Exercise): Exercise => (e.own ? { ...e, name: safe(e.name, "Exercice personnel"), tip: safe(e.tip) } : e);

/** Ce que le coach doit connaître pour proposer un changement : séances, programme, historique récent et exercices. */
export function contextFor(messageText = ""): Pick<CoachRequest, "today" | "calendar" | "sessions" | "templates" | "exercises" | "program" | "programTemplates" | "programs" | "workout" | "profile" | "recent" | "settings" | "progress" | "details"> {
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
