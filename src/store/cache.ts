import type { Snapshot } from "@/api";
import { clearCache, writeCache } from "@/api/localCache";
import { useApp, type AppState } from "./app";
import { onSynced, pendingIds, type Pending } from "./sync";

/** Copie locale du compte : écrite après chaque changement, avec ce qui attend encore d'être envoyé. */
export interface Cached {
  uid: string;
  snapshot: Snapshot;
  pending: Pending;
}

export function toSnapshot(s: AppState): Snapshot {
  return {
    now: s.now,
    profile: s.profile,
    commitment: s.commitment,
    program: s.program,
    goals: s.goals,
    pauses: s.pauses,
    pause: s.pause,
    firstDay: s.firstDay,
    sessions: s.sessions,
    coach: s.coach,
    notifications: s.notifications,
    verification: s.verification,
    memories: s.memories,
    // L'affichage progressif d'une réponse ne survit pas à la fermeture.
    thread: s.thread.map((t) => (t.kind === "coach" && t.shown != null ? { ...t, shown: undefined } : t)),
    templates: s.templates,
    exercises: s.exercises,
    loads: s.loads,
  };
}

let timer: ReturnType<typeof setTimeout> | undefined;
let unsubscribe: (() => void) | null = null;

export function startCache(uid: string) {
  stopCache();
  const save = () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      const s = useApp.getState();
      if (s.account === "ok") void writeCache({ uid, snapshot: toSnapshot(s), pending: pendingIds() } satisfies Cached);
    }, 800);
  };
  unsubscribe = useApp.subscribe(save);
  onSynced(save);
  save();
}

export function stopCache() {
  clearTimeout(timer);
  unsubscribe?.();
  unsubscribe = null;
  onSynced(null);
}

/** Déconnexion, suppression du compte : plus rien ne reste sur l'appareil. */
export async function dropCache() {
  stopCache();
  await clearCache();
}
