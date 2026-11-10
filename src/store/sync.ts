import { deleteRows, saveProfile, toRows, upsertRows } from "@/api/remote";
import type { Exercise, Memory, Session, Template, ThreadItem } from "@/domain/types";
import { setConditions, toast, useApp, type AppState } from "./app";

/**
 * Synchronisation avec le compte : chaque changement du store part vers Supabase, regroupé sur 500 ms.
 * Hors ligne, tout reste en file (les séances sont marquées « à synchroniser ») et part au retour du réseau.
 */

type Table = "sessions" | "thread_items" | "memories" | "templates" | "custom_exercises";
type Item = { id: string };

const PROFILE_KEYS = ["profile", "commitment", "program", "goals", "pauses", "pause", "firstDay", "coach", "notifications", "verification"] as const;

const pick: Record<Table, (s: AppState) => Item[]> = {
  sessions: (s) => s.sessions,
  thread_items: (s) => s.thread,
  memories: (s) => s.memories,
  templates: (s) => s.templates,
  custom_exercises: (s) => s.exercises.filter((e) => e.own),
};

/** Ce qui a changé entre deux listes : éléments ajoutés ou modifiés, identifiants supprimés. */
export function diffById<T extends Item>(next: T[], prev: T[]): { changed: T[]; removed: string[] } {
  if (next === prev) return { changed: [], removed: [] };
  const before = new Map(prev.map((x) => [x.id, x]));
  const ids = new Set(next.map((x) => x.id));
  return { changed: next.filter((x) => before.get(x.id) !== x), removed: prev.filter((x) => !ids.has(x.id)).map((x) => x.id) };
}

interface Queue {
  profile: boolean;
  upserts: Record<Table, Map<string, Item>>;
  deletes: Record<Table, Set<string>>;
}

const empty = (): Queue => ({
  profile: false,
  upserts: { sessions: new Map(), thread_items: new Map(), memories: new Map(), templates: new Map(), custom_exercises: new Map() },
  deletes: { sessions: new Set(), thread_items: new Set(), memories: new Set(), templates: new Set(), custom_exercises: new Set() },
});

let queue = empty();
let userId: string | null = null;
let timer: ReturnType<typeof setTimeout> | undefined;
let unsubscribe: (() => void) | null = null;
let failures = 0;

export function enqueue(next: AppState, prev: AppState) {
  for (const t of Object.keys(pick) as Table[]) {
    const { changed, removed } = diffById(pick[t](next), pick[t](prev));
    for (const x of changed) {
      queue.upserts[t].set(x.id, x);
      queue.deletes[t].delete(x.id);
    }
    for (const id of removed) {
      queue.upserts[t].delete(id);
      queue.deletes[t].add(id);
    }
  }
  if (PROFILE_KEYS.some((k) => next[k] !== prev[k])) queue.profile = true;
}

const pending = () => queue.profile || (Object.keys(queue.upserts) as Table[]).some((t) => queue.upserts[t].size || queue.deletes[t].size);

function schedule(delay = 500) {
  clearTimeout(timer);
  timer = setTimeout(flush, delay);
}

export async function flush() {
  const s = useApp.getState();
  if (!userId || !pending()) return;
  if (s.conditions.offline) return;
  const q = queue;
  queue = empty();
  try {
    if (q.profile) await saveProfile(s);
    for (const t of Object.keys(q.upserts) as Table[]) {
      const items = [...q.upserts[t].values()];
      const rows =
        t === "templates"
          ? (items as Template[]).map((x) => ({ ...toRows.templates(userId!, x), position: s.templates.findIndex((y) => y.id === x.id) }))
          : t === "sessions"
            ? (items as Session[]).map((x) => toRows.sessions(userId!, x))
            : t === "thread_items"
              ? (items as ThreadItem[]).map((x) => toRows.thread_items(userId!, x))
              : (items as (Memory | Exercise)[]).map((x) => toRows.memories(userId!, x));
      await upsertRows(t, rows);
      await deleteRows(t, [...q.deletes[t]]);
    }
    failures = 0;
    // Tout est parti : plus rien « à synchroniser ».
    if (s.sessions.some((x) => x.pendingSync)) useApp.setState((x) => ({ sessions: x.sessions.map((y) => (y.pendingSync ? { ...y, pendingSync: false } : y)) }));
  } catch {
    // Remet en file, et réessaie un peu plus tard.
    for (const t of Object.keys(q.upserts) as Table[]) {
      for (const [id, x] of q.upserts[t]) if (!queue.upserts[t].has(id)) queue.upserts[t].set(id, x);
      for (const id of q.deletes[t]) queue.deletes[t].add(id);
    }
    queue.profile ||= q.profile;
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
  clearTimeout(timer);
  window.removeEventListener("online", onOnline);
  window.removeEventListener("offline", onOffline);
}

/** Écrit tout l'état d'un coup (fin de l'onboarding). */
export function enqueueAll(s: AppState) {
  queue.profile = true;
  for (const t of Object.keys(pick) as Table[]) for (const x of pick[t](s)) queue.upserts[t].set(x.id, x);
  schedule(0);
}
