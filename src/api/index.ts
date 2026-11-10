import * as mock from "@/data/mock";
import { demoMode } from "./mode";
import * as remote from "./remote";
import type {
  CoachSettings,
  Commitment,
  Exercise,
  GoalChange,
  Memory,
  NotificationSettings,
  PausePeriod,
  ProgramDay,
  Session,
  Template,
  ThreadItem,
} from "@/domain/types";

/**
 * Accès aux données. L'adaptateur mock lit data/mock.ts ; une API réelle implémentera les mêmes interfaces.
 * Les écritures passent par `save*` : sans serveur, elles ne font rien de plus que l'état local.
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
  thread: ThreadItem[];
  templates: Template[];
  exercises: Exercise[];
  /** Charge de travail par exercice, semaine après semaine (S38 à S45). */
  loads: Record<string, number[]>;
  pause?: { motive: PausePeriod["motive"]; until: string } | null;
  firstDay?: boolean;
}

export interface DataApi {
  load(): Promise<Snapshot>;
  save(patch: Partial<Snapshot>): Promise<void>;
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
    thread: mock.thread,
    templates: mock.templates,
    exercises: mock.exercises,
    loads: mock.loadProgression,
  });
}

export const dataApi: DataApi = {
  load: async () => {
    await wait(0);
    return mockSnapshot();
  },
  save: async () => {},
};

/** Connexion : en démo, 123456 passe, 000000 a expiré, le reste est faux ; sinon, code e-mail Supabase. */
export const authApi: AuthApi = demoMode
  ? {
      sendCode: () => wait(900),
      verify: async (code) => (code === "123456" ? "ok" : code === "000000" ? "expire" : "faux"),
    }
  : { sendCode: remote.sendCode, verify: (code, email) => remote.verifyCode(email, code) };

export const aiUsage = { model: mock.aiProvider.model, used: mock.aiProvider.messagesUsed, limit: mock.aiProvider.messagesLimit };
export const devices = mock.devices;
