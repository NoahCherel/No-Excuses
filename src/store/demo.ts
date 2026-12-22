import { mockSnapshot } from "@/api";
import { addDays, instant, instantDate } from "@/domain/dates";
import type { Session, SessionStatus, ThreadItem } from "@/domain/types";
import { applyTime, hydrate, initialConditions, newId, setConditions, toast, useApp, type AppState } from "./app";

/**
 * Panneau de démo : atteindre chaque état sans attendre. Les réglages (coach, relances, mémoire,
 * séances types, profil) persistent d'un scénario à l'autre ; la remise à zéro repart de mock.ts.
 */

const MONDAY = "2026-11-09";
const at = (time: string, date = MONDAY) => instant(date, time);

function base() {
  return mockSnapshot();
}

/** Repart des données fictives en gardant les réglages de la personne. */
export function preset(patch: Partial<AppState> = {}, opts: { now?: string; mutate?: (sessions: Session[]) => Session[] } = {}) {
  const keep = useApp.getState();
  const snap = base();
  const sessions = opts.mutate ? opts.mutate(snap.sessions) : snap.sessions;
  useApp.setState({
    now: opts.now ?? snap.now,
    seconds: 0,
    sessions,
    program: snap.program,
    goals: snap.goals,
    pauses: snap.pauses,
    pause: null,
    firstDay: false,
    thread: snap.thread,
    profile: { ...keep.profile, signupDate: snap.profile.signupDate },
    commitment: keep.commitment,
    sheet: null,
    toast: null,
    banner: null,
    confront: null,
    confirm: null,
    interpDone: false,
    unread: true,
    ...patch,
  });
}

export function resetAll() {
  hydrate(base());
  useApp.setState({ conditions: initialConditions, demoOpen: false, unread: true });
}

const editMonday = (fn: (s: Session) => Session | Session[]) => (list: Session[]) =>
  list.flatMap((s) => (s.date === MONDAY && s.status === "prevue" ? fn(s) : [s]));

const STATUS_PRESETS: Record<SessionStatus, { now: string; edit: (s: Session) => Session | Session[] }> = {
  prevue: { now: at("18:12"), edit: (s) => s },
  confirmee: { now: at("18:12"), edit: (s) => ({ ...s, status: "confirmee", confirmedAt: at("18:12"), answeredAt: at("18:12") }) },
  en_cours: {
    now: at("19:54"),
    edit: (s) => ({ ...s, status: "en_cours", confirmedAt: at("18:12"), answeredAt: at("18:12"), arrivedAt: at("19:32") }),
  },
  a_valider: {
    now: at("21:05"),
    edit: (s) => ({ ...s, status: "a_valider", confirmedAt: at("18:12"), answeredAt: at("18:12"), awaitingSince: at("21:00") }),
  },
  terminee: {
    now: at("20:41"),
    edit: (s) => ({
      ...s,
      status: "terminee",
      confirmedAt: at("18:12"),
      answeredAt: at("18:12"),
      arrivedAt: at("19:32"),
      endedAt: at("20:38"),
      durationMin: 66,
      feel: 4,
      proof: "direct",
    }),
  },
  reportee: {
    now: at("18:12"),
    edit: (s) => [
      { ...s, status: "reportee", reportedTo: { date: "2026-11-10", time: "19:30" }, reportedAt: at("18:12"), answeredAt: at("18:12"), reason: "Fatigue" },
      { id: "s-2026-11-10", date: "2026-11-10", time: "19:30", status: "prevue", reportedFrom: s.id, reportCount: 1, reason: "Fatigue", templateId: s.templateId },
    ],
  },
  abandonnee: { now: at("18:12"), edit: (s) => ({ ...s, status: "abandonnee", reason: "Fatigue", answeredAt: at("18:12") }) },
  manquee: { now: at("21:05"), edit: (s) => ({ ...s, status: "manquee", autoMissed: true, missedAt: at("21:00") }) },
  excusee: { now: at("18:12"), edit: (s) => ({ ...s, status: "excusee", motive: "Maladie", answeredAt: at("18:12") }) },
};

export function demoStatus(k: SessionStatus) {
  const p = STATUS_PRESETS[k];
  preset({}, { now: p.now, mutate: editMonday(p.edit) });
}

const done = (s: Session, arrived: string, ended: string, dur: number, feel: 1 | 2 | 3 | 4 | 5): Session => ({
  ...s,
  status: "terminee",
  confirmedAt: instant(s.date, "18:12"),
  answeredAt: instant(s.date, "18:12"),
  arrivedAt: instant(s.date, arrived),
  endedAt: instant(s.date, ended),
  durationMin: dur,
  feel,
  proof: "direct",
});

export type Situation = "repos" | "objectif" | "compromise" | "pause" | "premier" | "sansprog";

export function demoSituation(k: Situation) {
  const week = (fn: (s: Session) => Session) => (list: Session[]) => list.map((s) => (s.date >= MONDAY ? fn(s) : s));
  if (k === "repos") preset({}, { now: at("18:12", "2026-11-10"), mutate: week((s) => (s.date === MONDAY ? done(s, "19:32", "20:38", 66, 4) : s)) });
  if (k === "objectif")
    preset(
      {},
      {
        now: at("20:41", "2026-11-13"),
        mutate: week((s) =>
          s.date === MONDAY ? done(s, "19:32", "20:38", 66, 4) : s.date === "2026-11-11" ? done(s, "19:28", "20:25", 57, 3) : done(s, "19:32", "20:38", 66, 4),
        ),
      },
    );
  if (k === "compromise")
    preset(
      {},
      {
        now: at("18:12", "2026-11-12"),
        mutate: week((s) =>
          s.date === MONDAY
            ? { ...s, status: "manquee", autoMissed: true, missedAt: at("21:00") }
            : s.date === "2026-11-11"
              ? { ...s, status: "abandonnee", reason: "Fatigue", answeredAt: at("18:12", "2026-11-11") }
              : s,
        ),
      },
    );
  if (k === "pause") preset({ pause: { motive: "Vacances", until: addDays(MONDAY, 14) } });
  if (k === "premier") firstDayPreset();
  if (k === "sansprog") preset({ program: [] }, { mutate: (list) => list.filter((s) => s.date < MONDAY) });
}

/** Premier jour d'un nouvel inscrit : lundi 2 mars 2026, 10 h, rien d'autre que sa semaine. */
export function firstDayPreset() {
  const keep = useApp.getState();
  const snap = base();
  const monday = "2026-03-02";
  const sessions: Session[] = snap.program.map((p) => ({
    id: newId("s"),
    date: addDays(monday, p.weekday),
    time: p.time,
    status: "prevue",
    templateId: p.templateId,
  }));
  const days = snap.program.map((p) => ["lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi", "dimanche"][p.weekday]).join(", ");
  const thread: ThreadItem[] = [
    {
      kind: "coach",
      id: newId("c"),
      at: `${monday}T10:00`,
      text: `${keep.profile.firstName}. ${snap.program.length} séances par semaine : ${days}, 19 h 30. C'est toi qui l'as signé. Avant de commencer : qu'est-ce qui t'a fait lâcher les fois d'avant ?`,
    },
  ];
  preset(
    {
      firstDay: true,
      thread,
      memories: snap.memories.filter((m) => m.id === "m6"),
      measures: [],
      profile: { ...keep.profile, signupDate: monday },
      unread: false,
    },
    { now: `${monday}T10:00`, mutate: () => sessions },
  );
}

export const DEMO_TIMES = [
  ["17:40", "17 h 40"],
  ["18:12", "18 h 12"],
  ["19:05", "19 h 05"],
  ["19:35", "19 h 35"],
  ["20:35", "20 h 35"],
  ["21:05", "21 h 05"],
] as const;

/** Heure simulée : la journée avance, les relances partent comme en vrai. */
export function demoTime(time: string | "next") {
  const s = useApp.getState();
  const day = instantDate(s.now);
  if (time === "next") applyTime(instant(addDays(day, 1), "09:00"));
  else applyTime(instant(day, time));
  useApp.setState({ demoOpen: false });
}

export type Condition = "ia" | "offline" | "notifOff" | "expired" | "limit" | "update" | "loading" | "error";

export function demoCondition(k: Condition) {
  const s = useApp.getState();
  if (k === "ia") return setConditions({ ia: !s.conditions.ia });
  if (k === "notifOff") {
    useApp.setState({ notifications: { ...s.notifications, permission: s.notifications.permission === "denied" ? "granted" : "denied" } });
    return;
  }
  if (k === "offline" && s.conditions.offline) {
    useApp.setState({ sessions: s.sessions.map((x) => (x.pendingSync ? { ...x, pendingSync: false } : x)) });
    setConditions({ offline: false });
    toast("De retour en ligne. Tout est synchronisé.");
    return;
  }
  setConditions({ [k]: !s.conditions[k] } as Partial<typeof s.conditions>);
}

export function conditionOn(k: Condition, s: AppState): boolean {
  if (k === "ia") return !s.conditions.ia;
  if (k === "notifOff") return s.notifications.permission === "denied";
  return s.conditions[k];
}

/** Interpellation : avant la séance, commencée, bilan, déjà traitée. */
export function demoInterp(k: "avant" | "commencee" | "bilan" | "traitee") {
  if (k === "avant") preset({}, { now: at("18:12") });
  if (k === "commencee") preset({}, { now: at("19:35") });
  if (k === "bilan") demoStatus("a_valider");
  if (k === "traitee") demoStatus("terminee");
}
