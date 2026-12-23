import * as mock from "@/data/mock";
import { demoMode } from "./mode";
import * as remote from "./remote";
import type {
  CoachSettings,
  Commitment,
  Exercise,
  GoalChange,
  Measure,
  Memory,
  NotificationSettings,
  PausePeriod,
  ProgramDay,
  Session,
  Template,
  ThreadItem,
} from "@/domain/types";

/**
 * Accès aux données : instantané fictif en mode démo (`data/mock.ts`) et adaptateur d'authentification.
 */

export interface Profile {
  firstName: string;
  email: string;
  signupDate: string;
  sportGoal: string;
  gym: string;
  durationMin: number;
}

export interface Snapshot {
  now: string;
  profile: Profile;
  commitment: Commitment;
  program: ProgramDay[];
  goals: GoalChange[];
  pauses: PausePeriod[];
  sessions: Session[];
  coach: CoachSettings;
  notifications: NotificationSettings;
  verification: { photo: boolean; gps: boolean; photoRetention: "30" | "jamais" };
  memories: Memory[];
  measures: Measure[];
  thread: ThreadItem[];
  templates: Template[];
  exercises: Exercise[];
  /** Charge de travail par exercice, semaine après semaine (S38 à S45). */
  loads: Record<string, number[]>;
  pause?: { motive: PausePeriod["motive"]; until: string; suspended?: Session[] } | null;
  firstDay?: boolean;
}

export interface AuthApi {
  sendCode(email: string): Promise<void>;
  verify(code: string, email: string): Promise<"ok" | "faux" | "expire">;
}

const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

export function mockSnapshot(): Snapshot {
  return structuredClone({
    now: mock.DEMO_NOW,
    profile: {
      firstName: mock.user.firstName,
      email: mock.user.email,
      signupDate: mock.user.signupDate,
      sportGoal: mock.user.sportGoal,
      gym: mock.user.gym,
      durationMin: mock.user.durationMin,
    },
    commitment: mock.commitment,
    program: mock.program,
    goals: mock.calendar.goals,
    pauses: mock.pauses,
    sessions: mock.sessions,
    coach: mock.coachSettings,
    notifications: mock.notificationSettings,
    verification: { photo: mock.verification.photo, gps: mock.verification.gps, photoRetention: "30" },
    memories: mock.memories,
    measures: mock.measures,
    thread: mock.thread,
    templates: mock.templates,
    exercises: mock.exercises,
    loads: mock.loadProgression,
  });
}

/** Connexion : en démo, 123456 passe, 000000 a expiré, le reste est faux ; sinon, code e-mail Supabase. */
export const authApi: AuthApi = demoMode
  ? {
      sendCode: () => wait(900),
      verify: async (code) => (code === "123456" ? "ok" : code === "000000" ? "expire" : "faux"),
    }
  : { sendCode: remote.sendCode, verify: (code, email) => remote.verifyCode(email, code) };

export const aiUsage = { model: mock.aiProvider.model, used: mock.aiProvider.messagesUsed, limit: mock.aiProvider.messagesLimit };
export const devices = mock.devices;
