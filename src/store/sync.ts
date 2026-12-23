import { PROFILE_KEYS, type ProfileKey } from "@/api/convert";
import { deleteRows, saveProfile, toRows, upsertRows, type Table } from "@/api/remote";
import type { Exercise, Measure, Memory, Session, Template, ThreadItem } from "@/domain/types";
import { setConditions, toast, useApp, type AppState } from "./app";

/**
 * Synchronisation avec le compte : chaque changement du store part vers Supabase, regroupé sur 500 ms.
 * Hors ligne, tout reste en file (les séances sont marquées « à synchroniser ») et part au retour du réseau.
 */

type Item = { id: string };

const pick: Record<Table, (s: AppState) => Item[]> = {
  sessions: (s) => s.sessions,
  thread_items: (s) => s.thread,
  memories: (s) => s.memories,
  templates: (s) => s.templates,
  custom_exercises: (s) => s.exercises.filter((e) => e.own),
  measurements: (s) => s.measures,
};

/** Ce qui a changé entre deux listes : éléments ajoutés ou modifiés, identifiants supprimés. */
export function diffById<T extends Item>(next: T[], prev: T[]): { changed: T[]; removed: string[] } {
  if (next === prev) return { changed: [], removed: [] };
  const before = new Map(prev.map((x) => [x.id, x]));
  const ids = new Set(next.map((x) => x.id));
  return { changed: next.filter((x) => before.get(x.id) !== x), removed: prev.filter((x) => !ids.has(x.id)).map((x) => x.id) };
}

interface Queue {
  /** Parties du profil changées : seules leurs colonnes partent. */
  profile: Set<ProfileKey>;
  upserts: Record<Table, Map<string, Item>>;
  deletes: Record<Table, Set<string>>;
}

const empty = (): Queue => ({
  profile: new Set(),
  upserts: { sessions: new Map(), thread_items: new Map(), memories: new Map(), templates: new Map(), custom_exercises: new Map(), measurements: new Map() },
  deletes: { sessions: new Set(), thread_items: new Set(), memories: new Set(), templates: new Set(), custom_exercises: new Set(), measurements: new Set() },
});

let queue = empty();
/** Envoi en cours : compte encore comme « en attente » tant que le serveur n'a pas répondu. */
let sending: Queue | null = null;
/** Vrai pendant qu'on applique l'état du serveur : ce n'est pas un changement à renvoyer. */
let muted = false;
/** Nombre de changements locaux depuis le lancement. */
let changes = 0;
let afterChange: (() => void) | null = null;
let userId: string | null = null;
let timer: ReturnType<typeof setTimeout> | undefined;
let unsubscribe: (() => void) | null = null;
let failures = 0;

export function enqueue(next: AppState, prev: AppState) {
  if (muted) return;
  for (const t of Object.keys(pick) as Table[]) {
    const { changed, removed } = diffById(pick[t](next), pick[t](prev));
    changes += changed.length + removed.length;
    for (const x of changed) {
      queue.upserts[t].set(x.id, x);
      queue.deletes[t].delete(x.id);
    }
    for (const id of removed) {
      queue.upserts[t].delete(id);
      queue.deletes[t].add(id);
    }
  }
  for (const k of PROFILE_KEYS) {
    if (next[k] === prev[k]) continue;
    queue.profile.add(k);
    changes++;
  }
}

/** Le compte ouvert sur cet appareil (null en démo ou sans connexion). */
export const accountId = () => userId;

/** Des changements attendent encore d'être envoyés (ou sont en cours d'envoi). */
export const hasPending = () => pending() || sending !== null;

/** Sert à savoir si un rechargement lancé plus tôt est déjà périmé. */
export const changeCount = () => changes;

const pending = () => queue.profile.size > 0 || (Object.keys(queue.upserts) as Table[]).some((t) => queue.upserts[t].size || queue.deletes[t].size);

function schedule(delay = 500) {
  clearTimeout(timer);
  timer = setTimeout(flush, delay);
}

let inflight: Promise<void> | null = null;

/** Envoie ce qui attend. Un envoi déjà en cours est attendu d'abord : l'appelant voit l'état réel de la file. */
export async function flush(): Promise<void> {
  while (inflight) await inflight;
  inflight = send().finally(() => {
    inflight = null;
  });
  return inflight;
}

async function send() {
  const s = useApp.getState();
  if (!userId || !pending()) return;
  if (s.conditions.offline) return;
  const q = queue;
  queue = empty();
  sending = q;
  try {
    if (q.profile.size) await saveProfile(s, [...q.profile]);
    for (const t of Object.keys(q.upserts) as Table[]) {
      const items = [...q.upserts[t].values()];
      const rows =
        t === "templates"
          ? (items as Template[]).map((x) => ({ ...toRows.templates(userId!, x), position: s.templates.findIndex((y) => y.id === x.id) }))
          : t === "sessions"
            ? (items as Session[]).map((x) => toRows.sessions(userId!, x))
            : t === "thread_items"
              ? (items as ThreadItem[]).map((x) => toRows.thread_items(userId!, x))
              : t === "measurements"
                ? (items as Measure[]).map((x) => toRows.measurements(userId!, x))
                : (items as (Memory | Exercise)[]).map((x) => toRows.memories(userId!, x));
      await upsertRows(t, rows);
      await deleteRows(t, [...q.deletes[t]]);
    }
    sending = null;
    failures = 0;
    afterChange?.();
    // Tout est parti : plus rien « à synchroniser ».
    if (s.sessions.some((x) => x.pendingSync)) useApp.setState((x) => ({ sessions: x.sessions.map((y) => (y.pendingSync ? { ...y, pendingSync: false } : y)) }));
  } catch {
    sending = null;
    // Remet en file, et réessaie un peu plus tard. Un changement fait pendant l'envoi est plus récent : il l'emporte,
    // sinon une séance supprimée puis rendue (« Annuler ») repartirait en suppression.
    for (const t of Object.keys(q.upserts) as Table[]) {
      for (const [id, x] of q.upserts[t]) if (!queue.upserts[t].has(id) && !queue.deletes[t].has(id)) queue.upserts[t].set(id, x);
      for (const id of q.deletes[t]) if (!queue.upserts[t].has(id)) queue.deletes[t].add(id);
    }
    for (const k of q.profile) queue.profile.add(k);
    failures++;
    if (failures === 3) toast("Enregistrement en attente. Je réessaie tout seul.");
    schedule(Math.min(60000, 5000 * failures));
  }
}

const onOnline = () => {
  setConditions({ offline: false });
  schedule(0);
};
const onOffline = () => setConditions({ offline: true });

/** Démarre la synchronisation pour un compte connecté. */
export function startSync(uid: string) {
  stopSync();
  userId = uid;
  queue = empty();
  unsubscribe = useApp.subscribe((next, prev) => {
    enqueue(next, prev);
    if (pending()) schedule();
  });
  window.addEventListener("online", onOnline);
  window.addEventListener("offline", onOffline);
  if (!navigator.onLine) onOffline();
}

export function stopSync() {
  unsubscribe?.();
  unsubscribe = null;
  userId = null;
  queue = empty();
  sending = null;
  clearTimeout(timer);
  window.removeEventListener("online", onOnline);
  window.removeEventListener("offline", onOffline);
}

/** Écrit tout l'état d'un coup (fin de l'onboarding). */
export function enqueueAll(s: AppState) {
  queue.profile = new Set(PROFILE_KEYS);
  for (const t of Object.keys(pick) as Table[]) for (const x of pick[t](s)) queue.upserts[t].set(x.id, x);
  schedule(0);
}

/* ---------- Ce qui attend encore d'être envoyé ---------- */

export interface Pending {
  profile: ProfileKey[];
  upserts: Record<Table, string[]>;
  deletes: Record<Table, string[]>;
}

const TABLES = Object.keys(pick) as Table[];

export const noPending = (): Pending => ({
  profile: [],
  upserts: { sessions: [], thread_items: [], memories: [], templates: [], custom_exercises: [], measurements: [] },
  deletes: { sessions: [], thread_items: [], memories: [], templates: [], custom_exercises: [], measurements: [] },
});

/** Identifiants en file ou en cours d'envoi : ils priment sur ce que dit le serveur. */
export function pendingIds(): Pending {
  const out = noPending();
  for (const q of [sending, queue]) {
    if (!q) continue;
    for (const k of q.profile) if (!out.profile.includes(k)) out.profile.push(k);
    for (const t of TABLES) {
      out.upserts[t].push(...q.upserts[t].keys());
      out.deletes[t].push(...q.deletes[t]);
    }
  }
  return out;
}

/** Remet en file ce qui attendait à la fermeture de l'app (copie locale). */
export function restorePending(p: Pending, s: AppState) {
  // Une copie locale d'avant cette version note `profile: true` : tout le profil attendait.
  const keys = (p.profile as unknown) === true ? PROFILE_KEYS : Array.isArray(p.profile) ? p.profile : [];
  for (const k of keys) queue.profile.add(k);
  for (const t of TABLES) {
    const byId = new Map(pick[t](s).map((x) => [x.id, x]));
    for (const id of p.upserts[t] ?? []) {
      const x = byId.get(id);
      if (x) queue.upserts[t].set(id, x);
    }
    for (const id of p.deletes[t] ?? []) queue.deletes[t].add(id);
  }
  if (pending()) schedule(0);
}

/** Prévenu après chaque envoi réussi (la copie locale se met à jour). */
export function onSynced(fn: (() => void) | null) {
  afterChange = fn;
}

/** Applique un état venu du serveur sans le renvoyer. */
export function quietly(fn: () => void) {
  muted = true;
  try {
    fn();
  } finally {
    muted = false;
  }
}

type Lists = Pick<AppState, "sessions" | "thread" | "memories" | "templates" | "exercises" | "measures">;
export type Mergeable = Lists & Pick<AppState, ProfileKey>;

function mergeList<T extends Item>(local: T[], remote: T[], upserts: string[], deletes: string[]): T[] {
  const mine = new Map(local.filter((x) => upserts.includes(x.id)).map((x) => [x.id, x]));
  const gone = new Set(deletes);
  const out = remote.filter((x) => !gone.has(x.id)).map((x) => mine.get(x.id) ?? x);
  const seen = new Set(out.map((x) => x.id));
  for (const x of mine.values()) if (!seen.has(x.id)) out.push(x);
  return out;
}

/**
 * Fusion au retour dans l'app : le serveur fait foi, sauf pour ce qui attend encore d'être envoyé.
 * Une ligne en attente garde sa version locale ; une suppression en attente reste supprimée.
 */
export function mergeRemote<T extends Mergeable>(local: T, remote: Mergeable, p: Pending): Mergeable {
  // Partie par partie : seule une partie encore en attente garde sa version locale.
  const profile = Object.fromEntries(PROFILE_KEYS.map((k) => [k, (p.profile.includes(k) ? local : remote)[k]])) as Pick<Mergeable, ProfileKey>;
  const own = (xs: Exercise[]) => xs.filter((e) => e.own);
  return {
    ...profile,
    sessions: mergeList(local.sessions, remote.sessions, p.upserts.sessions, p.deletes.sessions),
    thread: mergeList(local.thread, remote.thread, p.upserts.thread_items, p.deletes.thread_items).sort((a, b) => a.at.localeCompare(b.at)),
    measures: mergeList(local.measures, remote.measures, p.upserts.measurements, p.deletes.measurements),
    memories: mergeList(local.memories, remote.memories, p.upserts.memories, p.deletes.memories),
    templates: mergeList(local.templates, remote.templates, p.upserts.templates, p.deletes.templates),
    exercises: [...remote.exercises.filter((e) => !e.own), ...mergeList(own(local.exercises), own(remote.exercises), p.upserts.custom_exercises, p.deletes.custom_exercises)],
  };
}
