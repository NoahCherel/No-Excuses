import { milestoneLine, milestoneOf } from "@/domain/milestones";
import { isHeld } from "@/domain/status";
import type { ThreadItem } from "@/domain/types";
import { calendarOf, newId, useApp } from "./app";

/**
 * Détecte les moments forts : une séance qui vient d'être tenue (une seule à la fois, pas un changement
 * de scénario de démo) peut déclencher l'objectif atteint, un record, une reprise ou un palier.
 */
const held = (list: { status: Parameters<typeof isHeld>[0] }[]) => list.filter((s) => isHeld(s.status)).length;

export function watchMoments() {
  return useApp.subscribe((state, prev) => {
    if (state.sessions === prev.sessions || held(state.sessions) !== held(prev.sessions) + 1) return;
    const m = milestoneOf(prev.sessions, state.sessions, calendarOf(state), state.now);
    if (!m) return;
    const line: ThreadItem = { kind: "coach", id: newId("c"), at: state.now, text: milestoneLine(m) };
    useApp.setState({ moment: m, thread: [...state.thread, line], unread: true });
  });
}
