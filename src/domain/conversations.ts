import { capitalize, formatDate } from "./format";
import type { ThreadItem } from "./types";

/**
 * Conversations avec le coach. Le fil principal (« Suivi ») porte les relances, les réponses de séance et
 * tout ce que l'app écrit seule. Une question à part (« comment faire un squat ? ») ouvre sa propre conversation :
 * ses messages portent son identifiant (`conv`) et ne se mêlent pas au suivi.
 */

export interface Conversation {
  /** null : le fil principal. */
  id: string | null;
  title: string;
  /** Dernier message, pour l'aperçu. */
  preview: string;
  at: string;
  count: number;
}

export const MAIN_TITLE = "Suivi";

/** Conversation ouverte depuis le mode séance : une par séance. */
export const workoutConv = (sessionId: string) => `w-${sessionId}`;

/** Messages d'une conversation (null : le fil principal). */
export function threadOf(thread: ThreadItem[], conv: string | null): ThreadItem[] {
  return thread.filter((x) => (x.conv ?? null) === conv);
}

/** Dernier message lu sur cet appareil. */
export interface Seen {
  id: string;
  at: string;
}

/** Le coach a écrit depuis la dernière lecture. Sans lecture connue (nouvel appareil) : `unknown`. */
export function hasNews(thread: ThreadItem[], seen: Seen | null, unknown = false): boolean {
  if (!seen) return unknown && thread.some((x) => x.kind === "coach");
  const i = thread.findIndex((x) => x.id === seen.id);
  return (i < 0 ? thread.filter((x) => x.at > seen.at) : thread.slice(i + 1)).some((x) => x.kind === "coach");
}

const textOf = (x: ThreadItem) => ("text" in x ? x.text : "title" in x ? x.title : "");

function titleOf(id: string, items: ThreadItem[]): string {
  if (id.startsWith("w-")) return `Pendant la séance · ${formatDate(items[0]!.at.slice(0, 10))}`;
  const first = items.find((x) => x.kind === "me");
  const text = (first ? textOf(first) : textOf(items[0]!)).replace(/\s+/g, " ").trim();
  return text.length > 44 ? `${text.slice(0, 43).trimEnd()}…` : text || "Conversation";
}

/** Le suivi d'abord, puis les conversations, de la plus récente à la plus ancienne. */
export function conversations(thread: ThreadItem[]): Conversation[] {
  const groups = new Map<string, ThreadItem[]>();
  const main: ThreadItem[] = [];
  for (const x of thread) {
    if (!x.conv) main.push(x);
    else groups.set(x.conv, [...(groups.get(x.conv) ?? []), x]);
  }
  const preview = (items: ThreadItem[]) => {
    const last = [...items].reverse().find((x) => x.kind === "coach" || x.kind === "me");
    return last ? textOf(last).replace(/\*\*/g, "").replace(/\s+/g, " ").slice(0, 80) : "";
  };
  const others = [...groups.entries()]
    .map(([id, items]) => ({ id, title: capitalize(titleOf(id, items)), preview: preview(items), at: items.at(-1)!.at, count: items.length }))
    .sort((a, b) => b.at.localeCompare(a.at));
  return [{ id: null, title: MAIN_TITLE, preview: preview(main), at: main.at(-1)?.at ?? "", count: main.length }, ...others];
}

/** Supprime une conversation et tous ses messages. Le fil principal ne se supprime pas. */
export function withoutConversation(thread: ThreadItem[], conv: string): ThreadItem[] {
  return thread.filter((x) => x.conv !== conv);
}
