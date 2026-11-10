import { aiCoach } from "@/coach/ai";
import { MISSED_REPLIES, parseIntent, type Intent, type Suggestion } from "@/coach/intents";
import { FEEL_WORD, R, type ReplyContext } from "@/coach/replies";
import { addMinutes, instant, instantTime, minutesBetween, weekday } from "@/domain/dates";
import { excusedReview, excuseEntries } from "@/domain/excuses";
import { capitalize, DAY_LONG, formatDate, formatDuration, formatTime } from "@/domain/format";
import { moveProgramDay } from "@/domain/program";
import { reportOptions } from "@/domain/reports";
import type { ConstraintMotive, ExcuseReason, Feel, Memory, Session, ThreadItem, Weekday } from "@/domain/types";
import {
  applyQuiet,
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
import { deriveStats } from "./derived";
import { proposedPlan } from "./planning";
import { resumeNow } from "./settings";

/**
 * Le fil du coach : réponses rapides, suggestions, texte libre, cartes d'action et de contexte.
 * Toutes les actions de séance marchent sans IA ; l'IA ne fait que reformuler quand elle est là.
 */

export const coachTiming = { typing: 650, step: 30, chars: 3 };

const get = () => useApp.getState();
const set = useApp.setState;

/** Instantanés pour annuler la dernière carte d'action. */
const undoOf = new Map<string, Undo>();

const prefersReduced = () => typeof window !== "undefined" && !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

function push(item: ThreadItem | Omit<ThreadItem, "id" | "at">) {
  const full = { id: newId("t"), at: get().now, ...item } as ThreadItem;
  set((s) => ({ thread: [...s.thread, full] }));
  return full;
}

/** Carte d'action : toute action du coach laisse une trace, annulable. */
function card(status: Session["status"], title: string, detail: string, before: Undo) {
  const offline = get().conditions.offline;
  const item = push({ kind: "action", status, title, detail: offline ? `${detail} · à synchroniser` : detail } as ThreadItem);
  undoOf.set(item.id, before);
  return item;
}

let typingTimer: ReturnType<typeof setTimeout> | undefined;
let revealTimer: ReturnType<typeof setInterval> | undefined;

/** Réponse du coach : indicateur de génération, puis texte affiché progressivement. */
export function coachSay(text: string, opt: { after?: (ThreadItem | Omit<ThreadItem, "id" | "at">)[]; suggestions?: Suggestion[] } = {}) {
  clearTimeout(typingTimer);
  clearInterval(revealTimer);
  if (get().conditions.offline) {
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
    next: st.next ? `${DAY_LONG[weekday(st.next.date)]}, ${formatTime(st.next.time)}` : (st.nextLong ?? "rien de prévu").toLowerCase(),
    mondays: st.mondays,
    excuses: { total: last8.length, byReason },
  };
}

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
  const blocked = !s.conditions.ia || s.conditions.offline || s.conditions.limit;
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

function answerFreeText(text: string) {
  const intent = parseIntent(text);
  // Avec un adaptateur IA, la réponse libre vient de lui ; les actions de séance restent pilotées ici.
  if (aiCoach && intent === "other") {
    const s = get();
    set({ typing: true });
    aiCoach
      .reply({
        message: text,
        context: R.status(replyContext()),
        personality: s.coach.personality,
        tone: s.coach.tone,
        firstName: s.profile.firstName,
        commitment: s.commitment.text,
        memories: s.memories.slice(0, 12).map((m) => m.text),
        history: s.thread
          .filter((x) => x.kind === "coach" || x.kind === "me")
          .slice(-11, -1)
          .map((x) => ({ role: x.kind === "me" ? ("user" as const) : ("assistant" as const), content: (x as { text: string }).text })),
      })
      .then((reply) => coachSay(reply))
      .catch(() => runIntent(intent));
    return;
  }
  runIntent(intent);
}

/* ---------- Intentions ---------- */

export function runIntent(intent: Intent) {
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
      resumeNow();
      set({ toast: null });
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
      if ((c!.reportCount ?? 0) >= 2 || !reportOptions(c!, s.sessions).length) {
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
      const o = reportOptions(c!, s.sessions)[0];
      if (!o || (c!.reportCount ?? 0) >= 2) {
        return coachSay(R.locked, { suggestions: [{ label: "J'y vais", intent: "go2" }, { label: "Je n'irai pas", intent: "nope" }] });
      }
      pendingReport = { reason, to: o };
      const target = `${DAY_LONG[weekday(o.date)]} ${formatTime(o.time)}`;
      const remindAt = instantTime(addMinutes(instant(o.date, o.time), -90));
      push({ kind: "tally" } as ThreadItem);
      // Dans le fil, la confrontation est le message du coach lui-même, sans modale.
      return coachSay(R.reportPitch(reason, c!, ctx, target, remindAt), {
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
      return coachSay(R.reported(created, instantTime(addMinutes(instant(created.date, created.time), -90))));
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
      if (!open) return coachSay(R.healthNothingToCancel);
      pendingMotive = intent === "sick" ? "Maladie" : "Blessure";
      return coachSay(intent === "sick" ? R.sick : R.hurt, {
        suggestions: [
          { label: "Oui, marque-la excusée", intent: "excuse_ok" },
          { label: "Non, laisse-la comme ça", intent: "keep" },
        ],
      });
    }

    case "excuse_ok":
    case "excuse_force": {
      if (!open) break;
      const review = excusedReview(s.sessions, s.now);
      // À partir de la troisième excusée en 30 jours : précisions et proposition de pause, jamais de pression.
      if (review.needsDetails && intent === "excuse_ok") {
        return coachSay(R.thirdExcused(review.rank), {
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
      return coachSay(R.excused(after.streak, after.next ? `${DAY_LONG[weekday(after.next.date)]}, ${formatTime(after.next.time)}` : ctx.next));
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
        applyQuiet(c.id, { type: "arriver" });
        set({ seconds: 0 });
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
      if (weekday(m.date) === 0) {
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
      return coachSay(R.planPitch(ctx), { after: ctx.mondays.reported >= 2 && s.program.some((p) => p.weekday === 0) ? [proposal(0, 1)] : [] });

    case "plan_today":
      return planToday();

    case "add":
      openSheet({ kind: "ajout" });
      return;

    default:
      break;
  }
  coachSay(R.other(c, ctx.next));
}

/** Point d'extension : contenu de la séance du jour (branché par l'étape Mode séance). */
export let planToday: () => void = () => coachSay("Pas de séance type pour ce jour. Choisis-en une dans Séances, ou viens comme tu es : ça comptera.");
export function setPlanToday(fn: () => void) {
  planToday = fn;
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
    body: `${capitalize(DAY_LONG[to]!)}, ${formatTime(t)}, pour toutes les séances à venir. Objectif inchangé : ${goal} séances par semaine.`,
    change: { from, to },
  };
}

/** Une proposition acceptée modifie réellement le programme. */
export function answerProposal(itemId: string, ok: boolean) {
  const s = get();
  const it = s.thread.find((x) => x.id === itemId);
  if (!it || it.kind !== "proposal" || it.state) return;
  set({ thread: s.thread.map((x) => (x.id === itemId ? { ...it, state: ok ? "ok" : "no" } : x)) });
  if (!ok) return coachSay(R.programKept);
  const day = s.program.find((p) => p.weekday === it.change.from);
  if (!day) return coachSay("Ce jour n'est plus dans ton programme. Rien à changer.");
  const before = snapshotUndo();
  const change = moveProgramDay(s.program, s.sessions, it.change.from, it.change.to, day.time, s.now);
  set({ program: change.program, sessions: change.sessions });
  const days = change.program.map((p) => DAY_LONG[p.weekday]).join(", ");
  card(
    "confirmee",
    "Programme modifié",
    `${capitalize(DAY_LONG[it.change.from]!)} devient ${DAY_LONG[it.change.to]}${change.from ? ` · à partir du ${formatDate(change.from)}` : ""}`,
    before,
  );
  coachSay(R.programChanged(days, day.time));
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
