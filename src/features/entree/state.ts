import { create } from "zustand";
import { commitmentText } from "@/coach/settings";
import { addDays, instant, isBefore, localInstant, minutesToTime, weekStart } from "@/domain/dates";
import { demoMode } from "@/api/mode";
import { connectSync } from "@/store/account";
import { enqueueAll } from "@/store/sync";
import type { Personality, ProgramDay, Session, ThreadItem, Tone, Weekday } from "@/domain/types";
import { DAY_LONG, formatTime } from "@/domain/format";
import { installProgram, recommendProgram } from "@/domain/programs";
import { scaleTemplates, type Level } from "@/domain/progression";
import { PROGRAMS } from "@/data/programs";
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
  /** Règle les charges de départ des séances types. */
  level: Level;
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
  level: "debutant",
  gym: "",
  personality: "lucide",
  tone: "direct",
  extra: true,
  own: "",
});

export const useEntree = create<Onboarding & { step: number }>(() => ({ ...freshOnboarding(), step: 1 }));

export const engagementOf = (o: Onboarding) => commitmentText(o.days.length, o.extra, o.own);

export const timeOf = (o: Onboarding, d: Weekday) => (o.sameTime || o.times[d] == null ? o.time : o.times[d]!);

/** Le premier jour : lundi 2 mars 2026 dans la démo ; aujourd'hui sur un vrai compte. */
export const SIGNUP = "2026-03-02";
const signupInstant = () => (demoMode ? instant(SIGNUP, "10:00") : localInstant());
export const signupDate = () => signupInstant().slice(0, 10);

export const isDesktop = () => typeof window !== "undefined" && !!window.matchMedia?.("(min-width: 1024px)").matches;

/** Installée sur l'écran d'accueil (mode standalone) ? */
export const isStandalone = () =>
  typeof window !== "undefined" &&
  (window.matchMedia?.("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true);

/**
 * Fin de l'entrée : le compte est créé avec ses réponses. Un nouvel inscrit reçoit le programme conseillé pour
 * son objectif, réparti sur ses jours ; la semaine d'inscription ne compte que les séances restantes.
 */
export function finishEntry(denied: boolean) {
  const o = useEntree.getState();
  const snap = mockSnapshot();
  const now = signupInstant();
  const day = now.slice(0, 10);
  const monday = weekStart(day);
  const days = o.days.slice().sort((a, b) => a - b);
  // Vrai compte : le programme conseillé pour son objectif, son nombre de séances et son niveau.
  // Démo : les trois séances types de la maquette.
  const ready = demoMode ? null : PROGRAMS.find((p) => p.id === recommendProgram(o.goal ?? "Autre", days.length, o.level));
  const plain: ProgramDay[] = days.map((d, i) => ({ weekday: d, time: minutesToTime(timeOf(o, d)), templateId: ["t1", "t2", "t3"][i % 3] }));
  const installed = ready ? installProgram(ready, [], plain, scaleTemplates(ready.templates, snap.exercises, o.level)) : null;
  const program: ProgramDay[] = installed?.program ?? plain;
  const sessions: Session[] = program
    .map((p) => ({ id: newId("s"), date: addDays(monday, p.weekday), time: p.time, status: "prevue" as const, templateId: p.templateId }))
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
    profile: { firstName: name, email: o.email.trim() || snap.profile.email, signupDate: day, sportGoal: o.goal ?? "Autre", gym: o.gym.trim() || "Ma salle", durationMin: o.duration },
    commitment: { text: engagementOf(o), signedAt: day },
    program,
    goals: [{ from: monday, goal: program.length }],
    pauses: [],
    pause: null,
    firstDay: true,
    sessions,
    coach: { ...snap.coach, personality: o.personality, tone: o.tone },
    notifications: { ...snap.notifications, permission: denied ? "denied" : "granted" },
    memories: [],
    measures: [],
    thread: [first],
    templates: installed?.templates ?? scaleTemplates(snap.templates, snap.exercises, o.level),
    exercises: snap.exercises,
    loads: {},
    conditions: initialConditions,
    sheet: null,
    banner: null,
    confront: null,
    unread: false,
    deleted: false,
    account: demoMode ? "demo" : "ok",
  });
  useEntree.setState({ ...freshOnboarding(), step: 1 });
  if (!demoMode) {
    // Vrai compte : tout part vers Supabase, puis chaque changement suit.
    // Sans réseau, la session ne se lit pas toujours : on réessaie jusqu'à ce que tout soit parti.
    // shortcut: l'état ne vit qu'en mémoire jusque-là ; fermer l'app avant le retour du réseau refait l'onboarding.
    const send = (attempt = 0): void => {
      connectSync()
        .then(() => enqueueAll(useApp.getState()))
        .catch(() => setTimeout(() => send(attempt + 1), Math.min(60000, 5000 * 2 ** attempt)));
    };
    send();
  }
  if (!denied && !isDesktop()) toast("Relances activées. Je t'écris avant chaque séance.");
}
