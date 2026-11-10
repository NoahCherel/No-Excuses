import { create } from "zustand";
import { commitmentText } from "@/coach/settings";
import { addDays, instant, isBefore, minutesToTime } from "@/domain/dates";
import type { Personality, ProgramDay, Session, ThreadItem, Tone, Weekday } from "@/domain/types";
import { DAY_LONG, formatTime } from "@/domain/format";
import { mockSnapshot } from "@/api";
import { initialConditions, newId, toast, useApp } from "@/store/app";

/** Réponses de l'entrée : onboarding en sept étapes, puis signature. */
export interface Onboarding {
  email: string;
  firstName: string;
  goal: string | null;
  days: Weekday[];
  sameTime: boolean;
  time: number;
  times: Partial<Record<Weekday, number>>;
  duration: number;
  gym: string;
  personality: Personality;
  tone: Tone;
  extra: boolean;
  own: string;
}

export const freshOnboarding = (): Onboarding => ({
  email: "",
  firstName: "",
  goal: null,
  days: [0, 2, 4],
  sameTime: true,
  time: 1170,
  times: {},
  duration: 60,
  gym: "",
  personality: "lucide",
  tone: "direct",
  extra: true,
  own: "",
});

export const useEntree = create<Onboarding & { step: number }>(() => ({ ...freshOnboarding(), step: 1 }));

export const engagementOf = (o: Onboarding) => commitmentText(o.days.length, o.extra, o.own);

export const timeOf = (o: Onboarding, d: Weekday) => (o.sameTime || o.times[d] == null ? o.time : o.times[d]!);

/** Le premier jour : lundi 2 mars 2026 dans la démo. */
export const SIGNUP = "2026-03-02";

export const isDesktop = () => typeof window !== "undefined" && !!window.matchMedia?.("(min-width: 1024px)").matches;

/** Installée sur l'écran d'accueil (mode standalone) ? */
export const isStandalone = () =>
  typeof window !== "undefined" &&
  (window.matchMedia?.("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true);

/**
 * Fin de l'entrée : le compte est créé avec ses réponses. Un nouvel inscrit reçoit les trois séances types
 * par défaut, réparties sur ses jours ; la semaine d'inscription ne compte que les séances restantes.
 */
export function finishEntry(denied: boolean) {
  const o = useEntree.getState();
  const snap = mockSnapshot();
  const now = instant(SIGNUP, "10:00");
  const days = o.days.slice().sort((a, b) => a - b);
  const tpl = ["t1", "t2", "t3"];
  const program: ProgramDay[] = days.map((d, i) => ({ weekday: d, time: minutesToTime(timeOf(o, d)), templateId: tpl[i % 3] }));
  const sessions: Session[] = program
    .map((p) => ({ id: newId("s"), date: addDays(SIGNUP, p.weekday), time: p.time, status: "prevue" as const, templateId: p.templateId }))
    .filter((s) => isBefore(now, instant(s.date, s.time)));
  const name = o.firstName.trim() || "Toi";
  const same = program.every((p) => p.time === program[0]?.time);
  const first: ThreadItem = {
    kind: "coach",
    id: newId("c"),
    at: now,
    text: `${name}. ${program.length} séance${program.length > 1 ? "s" : ""} par semaine : ${program.map((p) => DAY_LONG[p.weekday]).join(", ")}${same && program[0] ? `, ${formatTime(program[0].time)}` : ", à tes horaires"}. C'est toi qui l'as signé. Avant de commencer : qu'est-ce qui t'a fait lâcher les fois d'avant ?`,
  };
  useApp.setState({
    ready: true,
    now,
    seconds: 0,
    profile: { firstName: name, email: o.email.trim() || snap.profile.email, signupDate: SIGNUP, sportGoal: o.goal ?? "Autre", gym: o.gym.trim() || "Ma salle", durationMin: o.duration },
    commitment: { text: engagementOf(o), signedAt: SIGNUP },
    program,
    goals: [{ from: SIGNUP, goal: program.length }],
    pauses: [],
    pause: null,
    firstDay: true,
    sessions,
    coach: { ...snap.coach, personality: o.personality, tone: o.tone },
    notifications: { ...snap.notifications, permission: denied ? "denied" : "granted" },
    memories: [],
    thread: [first],
    templates: snap.templates,
    exercises: snap.exercises,
    loads: {},
    conditions: initialConditions,
    sheet: null,
    banner: null,
    confront: null,
    unread: false,
    deleted: false,
  });
  useEntree.setState({ ...freshOnboarding(), step: 1 });
  if (!denied && !isDesktop()) toast("Relances activées. Je t'écris avant chaque séance.");
}
