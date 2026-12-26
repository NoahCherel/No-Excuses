import { create } from "zustand";
import { mockSnapshot, type Profile, type Snapshot } from "@/api";
import { deleteLocalPhoto, readGymCoords, requestPosition } from "@/api/localVerification";
import { demoMode } from "@/api/mode";
import type { Suggestion } from "@/coach/intents";
import type { Milestone } from "@/domain/milestones";
import { eveSessionNotification, MISSED_NEXT_DAY, notificationFor, notificationForPhase, pauseResumeEveNotification, sundayNotification } from "@/coach/lines";
import { weekSummary } from "@/domain/attendance";
import { addDays, addMinutes, instant, instantDate, instantTime, isBefore, localInstant, timeToMinutes, weekday, weekStart } from "@/domain/dates";
import { hasNews, type Seen } from "@/domain/conversations";
import { excusedReview } from "@/domain/excuses";
import { resumeDay, startingPause } from "@/domain/pauses";
import { materializeWeek } from "@/domain/program";
import { DAY_LONG, endDot, formatDate, formatTime } from "@/domain/format";
import { canSend, canSendAt, canSendPauseEve, canSendSunday, eveReminder, missedCardId, offsetOf, reminderId } from "@/domain/reminders";
import { applyReport, confrontation, type ReportRequest } from "@/domain/reports";
import { currentStreak } from "@/domain/streak";
import { currentSession, reminderPhase, stillFirstDay, yesterdayMissed, type ReminderPhase } from "@/domain/today";
import { advance, transition, type SessionEvent } from "@/domain/transitions";
import { checkGymProximity } from "@/domain/verification";
import type {
  CoachSettings,
  Commitment,
  ConstraintMotive,
  ExcuseReason,
  Exercise,
  Feel,
  GoalChange,
  HourMinute,
  Instant,
  IsoDate,
  Measure,
  Memory,
  NotificationSettings,
  PausePeriod,
  ProgramDay,
  ReminderKey,
  Session,
  SessionStatus,
  Template,
  ThreadItem,
} from "@/domain/types";

/** État de l'app. La logique métier vient de domain/ ; ce store orchestre et garde l'état local. */

/** Feuille modale ouverte : son type, et ses paramètres (séance visée, preuve du bilan…). */
export interface SheetState {
  kind: string;
  id?: string;
  proof?: "direct" | "apres";
  [k: string]: unknown;
}

export interface Toast {
  id: number;
  message: string;
  undo?: Undo;
}

export interface Undo {
  sessions: Session[];
  program: ProgramDay[];
  pause: PauseState | null;
  pauses: PausePeriod[];
  durationMin: number;
  /** Mémoire du coach, quand l'action l'a touchée (observation oubliée). */
  memories?: Memory[];
  /** Mesures du corps, quand l'action les a touchées. */
  measures?: Measure[];
  /** Séances types, quand l'action en a créé. */
  templates?: Template[];
}

export interface Banner {
  title: string;
  body: string;
  to: "interpellation" | "coach" | "bilan-hebdo" | "seances" | "none";
}

export interface PauseState {
  motive: PausePeriod["motive"];
  until: IsoDate;
  /** Séances mises de côté : elles reviennent telles quelles si la pause est levée avant leur heure. */
  suspended?: Session[];
}

export interface Conditions {
  ia: boolean;
  offline: boolean;
  limit: boolean;
  expired: boolean;
  loggedOut: boolean;
  update: boolean;
  loading: boolean;
  error: boolean;
}

export interface Confront {
  id: string;
  rank: number;
  request: ReportRequest;
}

export interface ConfirmDialog {
  title: string;
  body: string;
  okLabel: string;
  danger?: boolean;
  typed?: boolean;
  onOk: () => void;
}

export interface AppState {
  ready: boolean;
  now: Instant;
  /** Secondes écoulées dans la minute simulée en cours, pour les chronomètres. */
  seconds: number;
  profile: Profile;
  commitment: Commitment;
  program: ProgramDay[];
  goals: GoalChange[];
  pauses: PausePeriod[];
  pause: PauseState | null;
  firstDay: boolean;
  sessions: Session[];
  coach: CoachSettings;
  notifications: NotificationSettings;
  verification: Snapshot["verification"];
  memories: Memory[];
  /** Poids et mensurations, facultatifs. Sur le compte, jamais envoyés à l'IA. */
  measures: Measure[];
  thread: ThreadItem[];
  templates: Template[];
  exercises: Exercise[];
  loads: Record<string, number[]>;
  conditions: Conditions;

  sheet: SheetState | null;
  toast: Toast | null;
  banner: Banner | null;
  confront: Confront | null;
  confirm: ConfirmDialog | null;
  unread: boolean;
  /** Dernière confirmation de l'interpellation (« Noté. »). */
  interpDone: boolean;
  /** Clavier ouvert dans le fil du coach : la barre du bas disparaît. */
  keyboard: boolean;
  demoOpen: boolean;
  /** Brouillon du champ de saisie du coach. */
  coachDraft: string;
  /** Conversation ouverte avec le coach (null : le fil principal, « Suivi »). */
  conv: string | null;
  /** Le coach écrit (indicateur de génération). */
  typing: boolean;
  /** Suggestions contextuelles après un message du coach (remplacent les réponses rapides). */
  suggestions: Suggestion[] | null;
  /** Compte supprimé : écran de fin. */
  deleted: boolean;
  /** Moment fort à montrer (animation unique et phrase du coach). */
  moment: Milestone | null;
  /** Démo, compte à connecter, onboarding à faire, ou compte chargé. */
  account: "demo" | "anonyme" | "onboarding" | "ok";
}

export const initialConditions: Conditions = {
  ia: true,
  offline: false,
  limit: false,
  expired: false,
  loggedOut: false,
  update: false,
  loading: false,
  error: false,
};

function fromSnapshot(s: Snapshot): Omit<AppState, "conditions"> {
  return {
    ready: true,
    now: s.now,
    seconds: 0,
    profile: s.profile,
    commitment: s.commitment,
    program: s.program,
    goals: s.goals,
    pauses: s.pauses,
    pause: s.pause ?? null,
    firstDay: s.firstDay ?? false,
    sessions: s.sessions,
    coach: s.coach,
    notifications: s.notifications,
    verification: s.verification,
    memories: s.memories,
    // Une copie locale d'avant cette version n'en a pas.
    measures: s.measures ?? [],
    thread: s.thread,
    templates: s.templates,
    exercises: s.exercises,
    loads: s.loads,
    sheet: null,
    toast: null,
    banner: null,
    confront: null,
    confirm: null,
    unread: hasNews(s.thread, readSeen(), demoMode),
    interpDone: false,
    keyboard: false,
    demoOpen: false,
    coachDraft: "",
    conv: null,
    typing: false,
    suggestions: null,
    deleted: false,
    moment: null,
    account: "demo",
  };
}

/* ---------- Dernier message lu, sur cet appareil ---------- */

// La démo a la sienne : ses faux messages ne touchent pas au vrai compte.
const SEEN_KEY = demoMode ? "coach-lu-demo" : "coach-lu";

function readSeen(): Seen | null {
  try {
    return JSON.parse(localStorage.getItem(SEEN_KEY) ?? "null") as Seen | null;
  } catch {
    return null;
  }
}

/** Le fil est à l'écran : plus rien à signaler, même après la fermeture de l'app. */
export function markRead() {
  const last = get().thread.at(-1);
  set({ unread: false });
  try {
    if (last) localStorage.setItem(SEEN_KEY, JSON.stringify({ id: last.id, at: last.at } satisfies Seen));
  } catch {
    // Stockage refusé (navigation privée) : la pastille reviendra à la prochaine ouverture, rien de plus.
  }
}

let seq = 0;
export const newId = (prefix: string) => `${prefix}-${Date.now().toString(36)}-${(seq++).toString(36)}`;

let toastTimer: ReturnType<typeof setTimeout> | undefined;

export const useApp = create<AppState>()(() => ({
  ...fromSnapshot(mockSnapshot()),
  ready: false,
  conditions: initialConditions,
}));

const get = () => useApp.getState();
const set = useApp.setState;

/* ---------- Lecture ---------- */

export const today = (s: Pick<AppState, "now"> = get()) => instantDate(s.now);
export const timing = (s: Pick<AppState, "profile"> = get()) => ({ durationMin: s.profile.durationMin });
export const sessionById = (id: string, s: Pick<AppState, "sessions"> = get()) => s.sessions.find((x) => x.id === id) ?? null;
export const calendarOf = (s: Pick<AppState, "profile" | "program" | "goals" | "pauses"> = get()) => ({
  signupDate: s.profile.signupDate,
  program: s.program,
  goals: s.goals,
  pauses: s.pauses,
});

/* ---------- Chargement ---------- */

export function hydrate(snapshot: Snapshot, advanceNow = true) {
  clearTimeout(toastTimer);
  const account = get().account;
  set({ ...fromSnapshot(snapshot), account });
  if (advanceNow) applyTime(snapshot.now, true);
}

/* ---------- Confirmations brèves ---------- */

export function toast(message: string, withUndo = false, duration = withUndo ? 5000 : 3000) {
  const s = get();
  const undo: Undo | undefined = withUndo ? snapshotUndo() : undefined;
  clearTimeout(toastTimer);
  set({ toast: { id: Date.now(), message: s.conditions.offline && withUndo ? `${message} À synchroniser.` : message, undo } });
  toastTimer = setTimeout(() => set({ toast: null }), duration);
}

/** Capture l'état avant une écriture, pour « Annuler ». */
export function snapshotUndo(): Undo {
  const s = get();
  return { sessions: s.sessions, program: s.program, pause: s.pause, pauses: s.pauses, durationMin: s.profile.durationMin };
}

export type AppPatch = Partial<AppState> | ((s: AppState) => Partial<AppState>);

export function commit(patch: AppPatch, message: string, before: Undo) {
  clearTimeout(toastTimer);
  set((s) => ({
    ...(typeof patch === "function" ? patch(s) : patch),
    sheet: null,
    confront: null,
    banner: null,
    toast: { id: Date.now(), message: s.conditions.offline ? `${message} À synchroniser.` : message, undo: before },
  }));
  toastTimer = setTimeout(() => set({ toast: null }), 5000);
}

export function undo() {
  const t = get().toast;
  clearTimeout(toastTimer);
  if (!t?.undo) return set({ toast: null });
  set((s) => ({
    sessions: t.undo!.sessions,
    program: t.undo!.program,
    pause: t.undo!.pause,
    pauses: t.undo!.pauses,
    profile: { ...s.profile, durationMin: t.undo!.durationMin },
    ...(t.undo!.measures ? { measures: t.undo!.measures } : {}),
    toast: null,
    interpDone: false,
  }));
}

/* ---------- Écritures de séance ---------- */

function replace(list: Session[], next: Session): Session[] {
  const offline = get().conditions.offline;
  return list.map((x) => (x.id === next.id ? { ...next, ...(offline ? { pendingSync: true } : {}) } : x));
}

/** Applique un événement du domaine. Renvoie la séance mise à jour, ou null si la transition est refusée. */
export function apply(id: string, event: SessionEvent, message?: string): Session | null {
  const s = get();
  const cur = sessionById(id, s);
  if (!cur) return null;
  const res = transition(cur, event, s.now, timing(s));
  if (!res.ok) {
    toast(errorMessage(res.error));
    return null;
  }
  const before = snapshotUndo();
  const sessions = replace(s.sessions, res.session);
  if (message) commit({ sessions }, message, before);
  else set({ sessions });
  return res.session;
}

function errorMessage(e: string): string {
  switch (e) {
    case "raison_requise":
      return "Il me faut une raison.";
    case "texte_requis":
      return "Dis-le avec tes mots.";
    case "motif_requis":
      return "Choisis un motif.";
    case "delai_depasse":
      return "Plus de 24 h : cette séance ne se modifie plus.";
    default:
      return "Pas possible depuis ce statut.";
  }
}

/** Applique un événement sans confirmation brève (le fil du coach laisse sa propre carte d'action). */
export function applyQuiet(id: string, event: SessionEvent): Session | null {
  const s = get();
  const cur = sessionById(id, s);
  if (!cur) return null;
  const res = transition(cur, event, s.now, timing(s));
  if (!res.ok) return null;
  set({ sessions: replace(s.sessions, res.session) });
  return res.session;
}

/** Revient à un état capturé (carte d'action annulée dans le fil). */
export function restore(u: Undo) {
  set((s) => ({
    sessions: u.sessions,
    program: u.program,
    pause: u.pause,
    pauses: u.pauses,
    profile: { ...s.profile, durationMin: u.durationMin },
    ...(u.memories ? { memories: u.memories } : {}),
    ...(u.templates ? { templates: u.templates } : {}),
  }));
}

export function confirmGo(id: string): void {
  const s = sessionById(id);
  if (!s) return;
  if (s.status !== "prevue") {
    set({ sheet: null, confront: null });
    toast(`Tu maintiens. ${formatTime(s.time)}.`);
    return;
  }
  apply(id, { type: "confirmer" }, `Confirmée pour ${formatTime(s.time)}.`);
}

/** Vérification GPS strictement optionnelle à l'arrivée : jamais bloquante, coordonnées conservées localement. */
export function checkArrivalGps(id: string) {
  if (!get().verification.gps) return;
  const gymCoords = readGymCoords();
  if (!gymCoords) return;
  void requestPosition().then((res) => {
    const active = (x: Session) => x.id === id && (x.status === "en_cours" || x.status === "terminee");
    if (!res.ok) {
      if (res.denied) {
        set((st) => ({ verification: { ...st.verification, gps: false } }));
        toast("Localisation refusée : la vérification GPS se coupe, la validation manuelle reste.");
      } else {
        set((st) => ({ sessions: st.sessions.map((x) => (active(x) ? { ...x, gpsStatus: "indisponible" } : x)) }));
      }
      return;
    }
    const gpsStatus = checkGymProximity(res.coords, gymCoords, 150);
    set((st) => ({ sessions: st.sessions.map((x) => (active(x) ? { ...x, gpsStatus } : x)) }));
    if (gpsStatus === "a_la_salle" && get().sessions.some(active)) toast("Présence GPS confirmée à la salle.");
  });
}

export function arrive(id: string) {
  const done = apply(id, { type: "arriver" }, "Arrivée notée. Chrono lancé.");
  if (!done) return;
  set({ seconds: 0 });
  checkArrivalGps(id);
}

/** Enregistre la trace d'une preuve photo optionnelle sur la séance (l'image reste uniquement sur l'appareil). */
export function attachPhotoProof(id: string, imported: boolean) {
  const takenAt = get().now;
  set((st) => ({
    sessions: st.sessions.map((x) => (x.id === id ? { ...x, photoProof: { takenAt, imported } } : x)),
  }));
}

export function removePhotoProof(id: string) {
  void deleteLocalPhoto(id);
  set((st) => ({
    sessions: st.sessions.map((x) => {
      if (x.id !== id) return x;
      const { photoProof: _drop, ...rest } = x;
      return rest;
    }),
  }));
}

export function markNotDone(id: string) {
  apply(id, { type: "declarer_non_faite" }, "Notée comme manquée.");
}

export interface BilanInput {
  durationMin: number;
  feel?: Feel;
  note?: string;
}

/** Bilan rapide : en direct, après coup, ou correction d'une manquée. */
export function saveBilan(id: string, proof: "direct" | "apres", b: BilanInput | null) {
  const s = sessionById(id);
  if (!s) return;
  let event: SessionEvent;
  if (s.status === "en_cours") event = { type: "terminer", feel: b?.feel, note: b?.note };
  else if (s.status === "manquee") event = { type: "corriger_faite", durationMin: b?.durationMin, feel: b?.feel, note: b?.note };
  else event = { type: "declarer_faite", durationMin: b?.durationMin, feel: b?.feel, note: b?.note };
  const done = apply(id, event, "Séance validée.");
  if (done && proof === "direct" && b && b.durationMin !== done.durationMin) {
    set((st) => ({ sessions: st.sessions.map((x) => (x.id === id ? { ...x, durationMin: b.durationMin } : x)) }));
  }
  if (done) set({ sheet: null });
}

export function abandon(id: string, reason: ExcuseReason, reasonText?: string) {
  apply(id, { type: "abandonner", reason, reasonText }, "Séance abandonnée. Raison notée.");
}

export function excuse(id: string, motive: ConstraintMotive, detail?: string) {
  const s = sessionById(id);
  // À partir de la troisième en 30 jours : signalée comme dans le fil du coach, et la pause proposée. Jamais de pression.
  const review = excusedReview(get().sessions, get().now);
  const message = review.needsDetails
    ? `Séance excusée, la ${review.rank === 3 ? "troisième" : `${review.rank}e`} en 30 jours. Si ça dure, la pause est faite pour ça.`
    : "Séance excusée. Ta série ne bouge pas.";
  const done = apply(id, { type: s?.status === "manquee" ? "corriger_excusee" : "excuser", motive, detail }, message);
  if (done && review.needsDetails) set((x) => ({ sessions: x.sessions.map((y) => (y.id === done.id ? { ...y, flagged: true } : y)) }));
}

export function giveReason(id: string, reason: ExcuseReason, reasonText?: string) {
  apply(id, { type: "donner_raison", reason, reasonText }, `Raison notée : ${reason.toLowerCase()}. Elle va au casier.`);
}

/** Report : confrontation d'abord si le seuil d'exigence est atteint. */
export function submitReport(id: string, request: ReportRequest) {
  const s = get();
  const c = confrontation(s.sessions, s.now, s.coach.demand);
  if (c.needed) set({ sheet: null, confront: { id, rank: c.rank, request } });
  else doReport(id, request);
}

export function doReport(id: string, request: ReportRequest, quiet = false): Session | null {
  const s = get();
  const cur = sessionById(id, s);
  if (!cur) return null;
  const res = applyReport(cur, request, s.now, s.sessions, newId("r"));
  if (!res.ok) {
    toast(res.errors.includes("max_atteint") ? "Deux reports déjà. Cette séance ne se déplace plus." : "Report impossible avec ces choix.");
    return null;
  }
  const before = snapshotUndo();
  const sessions = [...replace(s.sessions, res.trace), res.created];
  if (quiet) {
    set({ sessions, sheet: null, confront: null });
    return res.created;
  }
  commit({ sessions }, `Séance reportée à ${DAY_LONG[weekday(request.to.date)]}, ${formatTime(request.to.time)}.`, before);
  return res.created;
}

/** Séance exceptionnelle, à venir seulement : à une heure passée, elle serait aussitôt manquée. */
export function addExtra(date: IsoDate, time: HourMinute): Session | null {
  const s = get();
  if (!isBefore(s.now, instant(date, time))) {
    toast("Cette heure est déjà passée. Choisis plus tard.");
    return null;
  }
  const created: Session = { id: newId("x"), date, time, status: "prevue", extra: true };
  commit({ sessions: [...s.sessions, created] }, `Séance ajoutée : ${formatDate(date)}, ${formatTime(time)}.`, snapshotUndo());
  return created;
}

/** Fait les événements d'une séance neuve dans l'ordre, par les transitions officielles. */
function through(base: Session, events: SessionEvent[]): Session | null {
  const s = get();
  let cur = base;
  for (const ev of events) {
    const r = transition(cur, ev, s.now, timing(s));
    if (!r.ok) return null;
    cur = r.session;
  }
  return cur;
}

/** La séance faite hors planning, pas encore enregistrée (le coach peut y joindre ce qui a été fait). */
export const doneExtra = (x: { date: IsoDate; time: HourMinute; durationMin: number } & Pick<Session, "plan" | "log">): Session | null =>
  through({ id: newId("x"), date: x.date, time: x.time, status: "a_valider", extra: true, ...(x.plan && x.log ? { plan: x.plan, log: x.log } : {}) }, [{ type: "declarer_faite", durationMin: x.durationMin }]);

/**
 * Séance faite hors planning, déclarée après coup : une séance en plus, tenue, preuve « déclarée après coup ».
 * Elle compte dans l'assiduité, comme toute séance en plus tenue.
 */
export function logDoneExtra(date: IsoDate, time: HourMinute, durationMin: number) {
  const done = doneExtra({ date, time, durationMin });
  if (!done) return toast("Impossible de l'ajouter.");
  commit((st) => ({ sessions: [...st.sessions, done], sheet: null }), `Séance faite ajoutée : ${endDot(formatDate(date))} Elle compte.`, snapshotUndo());
}

/** Séance libre, tout de suite : une séance en plus, confirmée puis commencée (comme « J'y vais » puis « J'arrive »). */
export function startFreeSession(): Session | null {
  const s = get();
  const t = instantTime(s.now);
  const time = `${t.slice(0, 3)}${String(Math.floor(Number(t.slice(3)) / 5) * 5).padStart(2, "0")}` as HourMinute;
  const started = through({ id: newId("x"), date: instantDate(s.now), time, status: "prevue", extra: true }, [{ type: "confirmer" }, { type: "arriver" }]);
  if (!started) return null;
  commit((st) => ({ sessions: [...st.sessions, started], seconds: 0 }), "Séance libre lancée. Ajoute tes exercices.", snapshotUndo());
  return started;
}

/** Une séance en plus pas encore commencée se retire sans pénalité (annulable). Celles du programme, non. */
export const canRemoveExtra = (x: Session) => !!x.extra && !x.log && (x.status === "prevue" || x.status === "confirmee");

export function removeExtra(id: string) {
  const x = sessionById(id);
  if (!x || !canRemoveExtra(x)) return;
  commit((st) => ({ sessions: st.sessions.filter((y) => y.id !== id), sheet: null }), `Séance en plus retirée : ${endDot(formatDate(x.date))}`, snapshotUndo());
}

/* ---------- Temps simulé ---------- */

let lastPhase: { id: string; phase: ReminderPhase } | null = null;

/**
 * Avance l'horloge : transitions automatiques (Manquée, À valider), relance en bandeau quand l'app est ouverte,
 * trace « Séance manquée » dans le fil, message du lendemain d'une manquée.
 */
export function applyTime(now: Instant, silent = false) {
  const s = get();
  const prevNow = s.now;
  const day = instantDate(now);
  const prevDay = instantDate(prevNow);
  // Une pause prévue commence toute seule le jour venu ; elle finit à sa date de reprise.
  const due = s.pause ? null : startingPause(s.pauses, day);
  const pauses = due ? s.pauses.map((p) => (p === due ? { from: p.from, to: p.to, motive: p.motive } : p)) : s.pauses;
  const pause = due ? { motive: due.motive, until: resumeDay(due), suspended: due.suspended } : s.pause && day >= s.pause.until ? null : s.pause;
  const pauseEnded = !!s.pause && !pause;
  // Une nouvelle semaine commence (ou une pause s'achève) : ses séances naissent du programme.
  const base = (silent || pauseEnded || weekStart(day) !== weekStart(prevDay)) && !pause ? materializeWeek(s.program, s.sessions, now, pauses, s.profile.signupDate) : s.sessions;
  const sessions = base.map((x) => advance(x, now, timing(s)));
  const cur = currentSession(sessions, day);
  const ctx = { settings: s.notifications, paused: !!pause };
  const tone = s.notifications.tone ?? s.coach.tone;
  let banner: Banner | null = null;
  const thread = s.thread.slice();
  // Identifiants stables : le serveur écrit les mêmes cartes, une seule reste dans le fil.
  const add = (item: ThreadItem) => {
    if (!thread.some((t) => t.id === item.id)) thread.push(item);
  };
  let bannerId = "";

  sessions.forEach((x, i) => {
    const before = base[i]!;
    if (x.status === "manquee" && before.status === "prevue") {
      add({
        kind: "action",
        id: missedCardId(x.id),
        at: x.missedAt ?? now,
        status: "manquee",
        title: "Séance manquée",
        detail: `${formatDate(x.date)} · sans réponse aux relances`,
      });
    }
  });

  if (!silent && !s.firstDay) {
    const prevCur = currentSession(s.sessions, prevDay);
    const nowMin = timeToMinutes(instantTime(now));
    const prevMin = prevDay === day ? timeToMinutes(instantTime(prevNow)) : -1;
    if (pause && day === addDays(pause.until, -1) && nowMin >= 1140 && prevMin < 1140 && canSendPauseEve(`${day}T19:00`, ctx)) {
      const n = pauseResumeEveNotification(pause.until);
      banner = { title: n.title, body: n.body, to: "none" };
      bannerId = reminderId(`pause-${pause.until}`, "veille");
    } else if (cur && cur.status === "prevue") {
      const dur = s.profile.durationMin;
      const p = reminderPhase(cur, now, dur);
      const prevP = prevCur?.id === cur.id && prevDay === day ? reminderPhase(cur, prevNow, dur) : 0;
      const keys: ReminderKey[] = ["rappel", "confirmation", "relance", "derniere"];
      if (p >= 1 && p <= 4 && p !== prevP && (lastPhase?.id !== cur.id || lastPhase.phase !== p)) {
        const key = keys[p - 1]!;
        const step = s.notifications.scenario.find((r) => r.key === key);
        const offset = step ? offsetOf(step, dur) : 0;
        if (canSend(key, addMinutes(instant(cur.date, cur.time), offset), ctx)) {
          const n = notificationForPhase(p, cur, now, tone, dur);
          banner = { title: n.title, body: n.body, to: "interpellation" };
          bannerId = reminderId(cur.id, key);
        }
        lastPhase = { id: cur.id, phase: p };
      }
    } else if (cur && cur.status === "a_valider" && prevCur?.id === cur.id && prevCur.status === "confirmee") {
      const step = s.notifications.scenario.find((r) => r.key === "bilan");
      const offset = step ? offsetOf(step, s.profile.durationMin) : 90;
      if (canSend("bilan", addMinutes(instant(cur.date, cur.time), offset), ctx)) {
        const n = notificationFor("bilan", cur, now, tone);
        banner = { title: n.title, body: n.body, to: "interpellation" };
        bannerId = reminderId(cur.id, "bilan");
      }
    }
    if (
      !banner &&
      !cur &&
      day > prevDay &&
      nowMin >= 540 &&
      yesterdayMissed(sessions, day) &&
      s.coach.frequency !== "min" &&
      canSend("relance", now, ctx)
    ) {
      banner = { ...MISSED_NEXT_DAY, to: "coach" };
      bannerId = reminderId(yesterdayMissed(sessions, day)!.id, "hier");
    }
    if (!banner && !pause && weekday(day) === 6 && s.coach.frequency !== "min" && nowMin >= 1140 && prevMin < 1140 && canSendSunday(`${day}T19:00`, ctx)) {
      const cal = calendarOf({ ...s, pauses });
      const monday = weekStart(day);
      const sum = weekSummary(monday, sessions, cal, now);
      const st = currentStreak(sessions, cal, now).weeks;
      const n = sundayNotification(sum.held, sum.goal, st);
      banner = { title: n.title, body: n.body, to: "bilan-hebdo" };
      bannerId = reminderId(`w-${monday}`, "dimanche");
    }
    if (!banner && !pause && nowMin >= 1200 && prevMin < 1200 && canSendAt(`${day}T20:00`, ctx)) {
      const eve = eveReminder(sessions, s.program, pauses, day, { frequency: s.coach.frequency, settings: s.notifications, signupDate: s.profile.signupDate });
      if (eve) {
        const n = eveSessionNotification(eve.session, tone, eve.silenced);
        banner = { title: n.title, body: n.body, to: "seances" };
        bannerId = reminderId(eve.session.id, "veille");
      }
    }
  }
  if (banner) add({ kind: "coach", id: demoMode ? newId("c") : bannerId, at: now, tag: "Relance", text: `${banner.title} ${banner.body}` });

  set({
    now,
    pause,
    pauses,
    firstDay: stillFirstDay(s.firstDay, day, s.profile.signupDate, sessions),
    sessions,
    thread,
    seconds: 0,
    // La limite de messages repart à zéro à minuit.
    ...(day > prevDay && s.conditions.limit ? { conditions: { ...s.conditions, limit: false } } : {}),
    ...(banner ? { banner, unread: true } : {}),
  });
}

/** Démo : une seconde réelle fait avancer le chrono ; toutes les 60 secondes, une minute simulée passe. */
export function tickSecond() {
  const s = get();
  if (s.seconds >= 59) applyTime(addMinutes(s.now, 1));
  else set({ seconds: s.seconds + 1 });
}

/** Vrai compte : l'horloge suit l'heure réelle de l'appareil. */
export function tickReal(d: Date = new Date()) {
  const now = localInstant(d);
  if (now !== get().now) applyTime(now);
  set({ seconds: d.getSeconds() });
}

/* ---------- Réglages divers ---------- */

export function setConditions(patch: Partial<Conditions>) {
  set((s) => ({ conditions: { ...s.conditions, ...patch } }));
}

export function openSheet(sheet: SheetState) {
  set({ sheet });
}

export function closeSheet() {
  set({ sheet: null });
}

export function askConfirm(c: ConfirmDialog) {
  set({ confirm: c });
}

export type { SessionStatus, Feel };
