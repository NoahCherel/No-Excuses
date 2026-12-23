import { localInstant } from "@/domain/dates";
import { mockSnapshot, type Snapshot } from "./index";
import { measureToRow, plainRow, profilePatch, rowsToSnapshot, sessionToRow, threadToRow, type ProfileKey, type ProfileState, type RemoteRows } from "./convert";
import { COACH_DAILY_LIMIT } from "@/server/coach";
import { supabase } from "./supabase";

/** Adaptateur Supabase : connexion par code, chargement et écritures du compte. */

const db = () => {
  if (!supabase) throw new Error("Supabase non configuré");
  return supabase;
};

export const timezone = () => Intl.DateTimeFormat().resolvedOptions().timeZone || "Europe/Paris";

/** Une erreur (réseau absent pendant le renouvellement de la session) n'est pas une déconnexion : elle remonte. */
export async function currentUserId(): Promise<string | null> {
  const { data, error } = await db().auth.getSession();
  if (error && !data.session) throw error;
  return data.session?.user.id ?? null;
}

export async function currentEmail(): Promise<string | null> {
  const { data } = await db().auth.getSession();
  return data.session?.user.email ?? null;
}

export async function sendCode(email: string): Promise<void> {
  const { error } = await db().auth.signInWithOtp({ email, options: { shouldCreateUser: true } });
  if (error) throw error;
}

export async function verifyCode(email: string, token: string): Promise<"ok" | "faux" | "expire"> {
  const { error } = await db().auth.verifyOtp({ email, token, type: "email" });
  if (!error) return "ok";
  return /expired/i.test(error.message) ? "expire" : "faux";
}

export async function signOut(): Promise<void> {
  await db().auth.signOut();
}

/** Prévient quand la session disparaît (expiration, déconnexion ailleurs). */
export function onSignedOut(fn: () => void): () => void {
  const { data } = db().auth.onAuthStateChange((event) => {
    if (event === "SIGNED_OUT") fn();
  });
  return () => data.subscription.unsubscribe();
}

export type LoadResult = { kind: "anonyme" } | { kind: "onboarding"; email: string } | { kind: "ok"; snapshot: Snapshot };

/** Supabase coupe chaque lecture à 1 000 lignes, sans le dire (`max_rows`) : au-delà, il faut lire page par page. */
const PAGE = 1000;

async function readAll<T>(page: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>): Promise<T[]> {
  const out: T[] = [];
  for (;;) {
    const { data, error } = await page(out.length, out.length + PAGE - 1);
    if (error) throw error;
    out.push(...(data ?? []));
    if ((data?.length ?? 0) < PAGE) return out;
  }
}

/** La table n'est pas (encore) dans la base : l'app est arrivée avant sa migration. */
const missingTable = (e: unknown) => ["PGRST205", "42P01"].includes((e as { code?: string } | null)?.code ?? "");

/** Charge le compte : pas de session, onboarding à faire, ou l'état complet. */
export async function loadAccount(): Promise<LoadResult> {
  const uid = await currentUserId();
  if (!uid) return { kind: "anonyme" };
  const c = db();
  const { data: profile, error } = await c.from("profiles").select("*").eq("user_id", uid).maybeSingle();
  if (error) throw error;
  if (!profile || !profile.onboarded) return { kind: "onboarding", email: (await currentEmail()) ?? "" };
  const [sessions, thread, memories, templates, exercises, measures] = await Promise.all([
    readAll((a, b) => c.from("sessions").select("data").eq("user_id", uid).order("date").order("id").range(a, b)),
    readAll((a, b) => c.from("thread_items").select("data").eq("user_id", uid).order("at").order("id").range(a, b)),
    c.from("memories").select("data").eq("user_id", uid),
    c.from("templates").select("data, position").eq("user_id", uid),
    c.from("custom_exercises").select("data").eq("user_id", uid),
    readAll((a, b) => c.from("measurements").select("data").eq("user_id", uid).order("date").order("id").range(a, b)).catch((e: unknown) => {
      if (missingTable(e)) return [];
      throw e;
    }),
  ]);
  for (const r of [memories, templates, exercises]) if (r.error) throw r.error;
  const rows: RemoteRows = {
    profile,
    sessions,
    thread,
    memories: memories.data ?? [],
    templates: templates.data ?? [],
    exercises: exercises.data ?? [],
    measures,
  };
  return { kind: "ok", snapshot: rowsToSnapshot(rows, mockSnapshot(), localInstant()) };
}

/* ---------- Écritures ---------- */

/** Sans session, on lève une erreur : la file d'envoi garde le changement au lieu de le perdre. */
const NOT_SIGNED_IN = "non connecté";

/** N'écrit que les colonnes des parties changées (l'upsert ne touche pas aux autres). */
export async function saveProfile(s: ProfileState, keys: readonly ProfileKey[]) {
  const uid = await currentUserId();
  if (!uid) throw new Error(NOT_SIGNED_IN);
  const { error } = await db().from("profiles").upsert(profilePatch(uid, s, timezone(), keys));
  if (error) throw error;
}

export type Table = "sessions" | "thread_items" | "memories" | "templates" | "custom_exercises" | "measurements";

export async function upsertRows(table: Table, rows: object[]) {
  if (!rows.length) return;
  const { error } = await db().from(table).upsert(rows);
  if (error) throw error;
}

export async function deleteRows(table: Table, ids: string[]) {
  if (!ids.length) return;
  const uid = await currentUserId();
  if (!uid) throw new Error(NOT_SIGNED_IN);
  const { error } = await db().from(table).delete().eq("user_id", uid).in("id", ids);
  if (error) throw error;
}

export const toRows = {
  sessions: sessionToRow,
  thread_items: threadToRow,
  memories: plainRow,
  templates: plainRow,
  custom_exercises: plainRow,
  measurements: measureToRow,
};

export async function saveSubscription(sub: PushSubscription) {
  const uid = await currentUserId();
  const json = sub.toJSON();
  if (!uid || !json.keys) return;
  const { error } = await db()
    .from("push_subscriptions")
    .upsert({ user_id: uid, endpoint: sub.endpoint, p256dh: json.keys.p256dh, auth: json.keys.auth }, { onConflict: "endpoint" });
  if (error) throw error;
}

/** Cet appareil ne doit plus recevoir les relances du compte (déconnexion). */
export async function deleteSubscription(endpoint: string) {
  const { error } = await db().from("push_subscriptions").delete().eq("endpoint", endpoint);
  if (error) throw error;
}

/** Le serveur garde le fuseau des relances : envoyé à l'ouverture s'il a changé (voyage). */
export async function saveTimezone(uid: string, tz: string) {
  const { error } = await db().from("profiles").update({ timezone: tz }).eq("user_id", uid);
  if (error) throw error;
}

export async function deleteAccountRemote() {
  const { error } = await db().rpc("delete_my_account");
  if (error) throw error;
  await db().auth.signOut();
}

export async function fetchAiUsage(): Promise<{ used: number; limit: number } | null> {
  try {
    const { data, error } = await db().rpc("get_my_ai_usage");
    if (error || typeof data !== "number") return null;
    return { used: data, limit: COACH_DAILY_LIMIT };
  } catch {
    return null;
  }
}
