import type { CoachSettings, Commitment, Exercise, GoalChange, Measure, Memory, NotificationSettings, PausePeriod, ProgramDay, Session, Template, ThreadItem } from "@/domain/types";
import type { Profile, Snapshot } from "./index";

/** Conversions entre l'état de l'app et les lignes Supabase. Pures, testées. */

export interface ProfileRow {
  user_id: string;
  email: string | null;
  first_name: string;
  sport_goal: string;
  gym: string;
  duration_min: number;
  signup_date: string | null;
  timezone: string;
  onboarded: boolean;
  first_day: boolean;
  commitment: Commitment | null;
  program: ProgramDay[];
  goals: GoalChange[];
  pauses: PausePeriod[];
  pause: Snapshot["pause"];
  coach: CoachSettings | null;
  notifications: NotificationSettings | null;
  verification: Snapshot["verification"] | null;
}

export interface Row<T> {
  user_id: string;
  id: string;
  data: T;
}

export interface ProfileState {
  profile: Profile;
  commitment: Commitment;
  program: ProgramDay[];
  goals: GoalChange[];
  pauses: PausePeriod[];
  pause: Snapshot["pause"];
  firstDay: boolean;
  coach: CoachSettings;
  notifications: NotificationSettings;
  verification: Snapshot["verification"];
}

export function profileToRow(userId: string, s: ProfileState, timezone: string): ProfileRow {
  return {
    user_id: userId,
    email: s.profile.email,
    first_name: s.profile.firstName,
    sport_goal: s.profile.sportGoal,
    gym: s.profile.gym,
    duration_min: s.profile.durationMin,
    signup_date: s.profile.signupDate,
    timezone,
    onboarded: true,
    first_day: s.firstDay,
    commitment: s.commitment,
    program: s.program,
    goals: s.goals,
    pauses: s.pauses,
    pause: s.pause ?? null,
    coach: s.coach,
    notifications: s.notifications,
    verification: s.verification,
  };
}

export type ProfileKey = keyof ProfileState;

/** Colonnes de la ligne profil que chaque partie de l'état écrit. */
const PROFILE_COLUMNS: Record<ProfileKey, (keyof ProfileRow)[]> = {
  profile: ["email", "first_name", "sport_goal", "gym", "duration_min", "signup_date"],
  commitment: ["commitment"],
  program: ["program"],
  goals: ["goals"],
  pauses: ["pauses"],
  pause: ["pause"],
  firstDay: ["first_day"],
  coach: ["coach"],
  notifications: ["notifications"],
  verification: ["verification"],
};

export const PROFILE_KEYS = Object.keys(PROFILE_COLUMNS) as ProfileKey[];

/** Seulement les colonnes des parties changées : un autre appareil garde les siennes. */
export function profilePatch(userId: string, s: ProfileState, timezone: string, keys: readonly ProfileKey[]): Partial<ProfileRow> {
  const cols = new Set<string>(["user_id", "timezone", "onboarded", ...keys.flatMap((k) => PROFILE_COLUMNS[k])]);
  return Object.fromEntries(Object.entries(profileToRow(userId, s, timezone)).filter(([c]) => cols.has(c))) as Partial<ProfileRow>;
}

export const sessionToRow = (userId: string, s: Session) => {
  // L'état « à synchroniser » n'existe que sur l'appareil.
  const { pendingSync: _sync, ...data } = s;
  return { user_id: userId, id: s.id, date: s.date, status: s.status, data };
};

export const threadToRow = (userId: string, t: ThreadItem) => {
  const data = t.kind === "coach" ? { ...t, shown: undefined } : t;
  return { user_id: userId, id: t.id, at: t.at, data };
};

export const plainRow = <T extends { id: string }>(userId: string, x: T): Row<T> => ({ user_id: userId, id: x.id, data: x });

export const measureToRow = (userId: string, m: Measure) => ({ user_id: userId, id: m.id, date: m.date, data: m });

export interface RemoteRows {
  profile: ProfileRow;
  sessions: { data: Session }[];
  thread: { data: ThreadItem }[];
  memories: { data: Memory }[];
  templates: { data: Template; position?: number }[];
  exercises: { data: Exercise }[];
  measures?: { data: Measure }[];
}

/** Reconstruit l'état complet de l'app à partir des lignes du compte. */
export function rowsToSnapshot(r: RemoteRows, base: Snapshot, now: string): Snapshot {
  const p = r.profile;
  return {
    now,
    profile: {
      firstName: p.first_name,
      email: p.email ?? "",
      signupDate: p.signup_date ?? now.slice(0, 10),
      sportGoal: p.sport_goal,
      gym: p.gym,
      durationMin: p.duration_min,
    },
    commitment: p.commitment ?? base.commitment,
    program: p.program ?? [],
    goals: p.goals ?? [],
    pauses: p.pauses ?? [],
    pause: p.pause ?? null,
    firstDay: p.first_day,
    sessions: r.sessions.map((x) => x.data),
    coach: p.coach ?? base.coach,
    notifications: p.notifications ?? base.notifications,
    verification: p.verification ?? base.verification,
    memories: r.memories.map((x) => x.data),
    measures: (r.measures ?? []).map((x) => x.data),
    thread: r.thread.map((x) => x.data).sort((a, b) => a.at.localeCompare(b.at)),
    templates: r.templates
      .slice()
      .sort((a, b) => (a.position ?? 0) - (b.position ?? 0))
      .map((x) => x.data),
    // La bibliothèque d'exercices reste dans le code ; le compte ne garde que les exercices perso.
    exercises: [...base.exercises, ...r.exercises.map((x) => x.data)],
    loads: {},
  };
}
