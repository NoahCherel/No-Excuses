import { resignedText } from "@/coach/settings";
import { timezone } from "@/api/remote";
import { useWorkoutUi } from "./workout";
import { clearAllLocalVerification } from "@/api/localVerification";
import { addDays, instant, instantDate, isBefore, weekday, weekStart } from "@/domain/dates";
import { endDot, formatDate } from "@/domain/format";
import { applyProgram } from "@/domain/program";
import { scaleTemplates, type Level } from "@/domain/progression";
import type { Memory, MemoryCategory, PausePeriod, Session } from "@/domain/types";
import { commit, newId, snapshotUndo, toast, useApp, type AppState } from "./app";
import { deleteAccountEverywhere, logoutAccount } from "./account";
import { erasePhotos, photoOwner } from "./physique";

/** Paramètres : enregistrés automatiquement, avec une confirmation brève. */

const get = () => useApp.getState();
const set = useApp.setState;

export function saved(patch: Partial<AppState> | ((s: AppState) => Partial<AppState>), message = "Enregistré.") {
  set(patch);
  toast(message);
}

/** Nouvel objectif signé : il s'applique le lundi suivant, avec un nouvel engagement. */
export function signGoal(n: number) {
  const s = get();
  const from = addDays(weekStart(instantDate(s.now)), 7);
  set({
    goals: [...s.goals.filter((g) => g.from < from), { from, goal: n }],
    commitment: { text: resignedText(s.commitment.text, n), signedAt: instantDate(s.now) },
    sheet: null,
  });
  toast(`Signé. ${n} séance${n > 1 ? "s" : ""} par semaine dès lundi prochain.`, false, 5000);
}

export function nextGoal(): { now: number; next: number | null } {
  const s = get();
  const monday = weekStart(instantDate(s.now));
  const cur = [...s.goals].filter((g) => g.from <= monday).at(-1)?.goal ?? s.program.length;
  const fut = s.goals.find((g) => g.from > monday)?.goal ?? null;
  return { now: cur, next: fut };
}

/** Une séance mise de côté peut revenir : elle n'est pas déjà là, et son jour est libre. */
const isFree = (x: Session, sessions: Session[]) => !sessions.some((y) => y.id === x.id || (y.date === x.date && y.status !== "reportee"));

/**
 * Mode pause : séances et relances suspendues, jusqu'à une date de reprise. Tout ce qui était à venir s'arrête,
 * séances confirmées et en plus comprises : aucune ne doit devenir manquée pendant la pause. Elles sont gardées
 * de côté, pour revenir telles quelles si la pause est levée avant.
 */
export function startPause(motive: PausePeriod["motive"], days: number) {
  const s = get();
  const today = instantDate(s.now);
  const until = addDays(today, days);
  const before = snapshotUndo();
  // Déjà en pause : la nouvelle date remplace l'ancienne, et ce qui était de côté y reste, ou revient s'il est après.
  const running = s.pause && s.pauses.at(-1)?.to && s.pauses.at(-1)!.to >= today ? s.pauses.at(-1)! : null;
  const back = (s.pause?.suspended ?? []).filter((x) => isFree(x, s.sessions));
  const all = [...s.sessions, ...back];
  const stopped = (x: Session) => (x.status === "prevue" || x.status === "confirmee") && x.date >= today && x.date < until && isBefore(s.now, instant(x.date, x.time));
  commit(
    {
      pause: { motive, until, suspended: all.filter(stopped) },
      pauses: [...(running ? s.pauses.slice(0, -1) : s.pauses), { from: running?.from ?? today, to: addDays(until, -1), motive }],
      sessions: all.filter((x) => !stopped(x) && (s.sessions.includes(x) || isBefore(s.now, instant(x.date, x.time)))),
    },
    `Pause jusqu'au ${endDot(formatDate(until))} Séances et relances suspendues.`,
    before,
  );
}

/** Reprendre maintenant : la pause s'arrête hier, les séances à venir reviennent, celle de ce soir comprise. */
export function resumeNow(quiet?: unknown) {
  const s = get();
  const today = instantDate(s.now);
  const before = snapshotUndo();
  const back = (s.pause?.suspended ?? []).filter((x) => isBefore(s.now, instant(x.date, x.time)) && isFree(x, s.sessions));
  // L'heure de la séance du jour est passée pendant la pause : ce jour reste en pause, l'objectif ne la réclame pas.
  const slot = s.program.find((p) => p.weekday === weekday(today));
  const lost = !!slot && !isBefore(s.now, instant(today, slot.time)) && !s.sessions.some((x) => x.date === today && x.status !== "reportee");
  const end = lost ? today : addDays(today, -1);
  const pauses = s.pauses.map((p, i) => (i === s.pauses.length - 1 && p.to >= today ? { ...p, to: end } : p)).filter((p) => p.to >= p.from);
  const patch = {
    pause: null,
    pauses,
    sessions: applyProgram(s.program, [...s.sessions, ...back], s.now, () => newId("p"), { pauses, noticeMin: 0 }),
  };
  if (quiet === true) set(patch);
  else commit(patch, "Pause levée. On reprend.", before);
}

/* ---------- Mémoire du coach ---------- */

export function saveMemory(id: string | null, category: MemoryCategory, text: string) {
  const s = get();
  const date = instantDate(s.now);
  const memories: Memory[] = id
    ? s.memories.map((m) => (m.id === id ? { ...m, category, text, origin: "Corrigée", date } : m))
    : [...s.memories, { id: newId("m"), category, text, origin: "Déclarée", date }];
  saved({ memories, sheet: null }, "Mémoire mise à jour.");
}

export function deleteMemory(id: string) {
  saved((s) => ({ memories: s.memories.filter((m) => m.id !== id) }), "Observation supprimée.");
}

export function resetMemories() {
  saved({ memories: [] }, "Mémoire vidée.");
}

/* ---------- Données et compte ---------- */

/** Export : un fichier avec toutes les données, en clair. */
export function exportData(): { name: string; url: string; size: string } {
  const s = get();
  const data = {
    profil: s.profile,
    engagement: s.commitment,
    programme: s.program,
    objectifs: s.goals,
    pauses: s.pauses,
    pauseEnCours: s.pause,
    seances: s.sessions,
    coach: s.coach,
    relances: s.notifications,
    verification: s.verification,
    fuseau: timezone(),
    reposParExercice: useWorkoutUi.getState().rest,
    memoire: s.memories,
    mesures: s.measures,
    conversation: s.thread,
    seancesTypes: s.templates,
    exercicesPerso: s.exercises.filter((e) => e.own),
  };
  const json = JSON.stringify(data, null, 2);
  const blob = new Blob([json], { type: "application/json" });
  const kb = Math.max(1, Math.round(blob.size / 1024));
  return {
    name: `no-excuses-${s.profile.firstName.toLowerCase()}-${instantDate(s.now)}.json`,
    url: URL.createObjectURL(blob),
    size: `${kb} Ko`,
  };
}

/** Les photos du physique restent : elles n'existent que là. Seul le même compte les reverra. */
export function logout() {
  void logoutAccount().then((done) => {
    if (done) void clearAllLocalVerification();
  });
}

export function deleteAccount() {
  // Lu avant : une fois le compte supprimé, on ne sait plus à qui étaient les photos de cet appareil.
  const owner = photoOwner();
  deleteAccountEverywhere()
    .then(() => Promise.all([clearAllLocalVerification(), erasePhotos(owner)]))
    .catch(() => toast("Suppression impossible pour l'instant. Réessaie dans un moment."));
}

/** Recale les charges des séances types sur un niveau (charges de référence de la bibliothèque : niveau intermédiaire). */
export function resetLoads(level: Level) {
  set((s) => ({ templates: scaleTemplates(s.templates, s.exercises, level) }));
  toast("Charges recalées. La prochaine séance part de là.");
}
