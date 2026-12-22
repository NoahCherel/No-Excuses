import { describe, expect, it, vi } from "vitest";
import { loadAccount } from "./remote";

/** Faux serveur : comme Supabase, jamais plus de 1 000 lignes par lecture, sans erreur ni avertissement. */
const MAX_ROWS = 1000;
const { tables } = vi.hoisted(() => ({ tables: {} as Record<string, Record<string, unknown>[]> }));

vi.mock("./supabase", () => {
  const query = (table: string) => {
    let rows = (tables[table] ?? []).slice();
    let window: [number, number] = [0, Infinity];
    const keys: string[] = [];
    const q = {
      select: () => q,
      eq: () => q,
      order: (k: string) => (keys.push(k), q),
      range: (a: number, b: number) => ((window = [a, b]), q),
      maybeSingle: async () => ({ data: rows[0] ?? null, error: null }),
      then: (ok: (r: { data: unknown[]; error: null }) => unknown) => {
        rows = rows.sort((a, b) => keys.map((k) => String(a[k]).localeCompare(String(b[k]))).find((n) => n) ?? 0);
        return Promise.resolve({ data: rows.slice(window[0], Math.min(window[1] + 1, window[0] + MAX_ROWS)), error: null }).then(ok);
      },
    };
    return q;
  };
  return { supabase: { auth: { getSession: async () => ({ data: { session: { user: { id: "u", email: "u@exemple.fr" } } }, error: null }) }, from: query } };
});

describe("chargement du compte", () => {
  it("un fil de plus de 1 000 messages se charge en entier, les plus récents compris", async () => {
    const at = (n: number) => new Date(Date.UTC(2026, 0, 1, 0, n)).toISOString().slice(0, 16);
    tables.profiles = [{ user_id: "u", onboarded: true, first_name: "Léo" }];
    tables.thread_items = Array.from({ length: 2350 }, (_, n) => ({ id: `c${n}`, at: at(n), data: { kind: "coach", id: `c${n}`, at: at(n), text: `Message ${n}` } }));
    const r = await loadAccount();
    expect(r.kind).toBe("ok");
    const thread = r.kind === "ok" ? r.snapshot.thread : [];
    expect(thread).toHaveLength(2350);
    expect(new Set(thread.map((t) => t.id)).size).toBe(2350);
    expect(thread.at(-1)).toMatchObject({ text: "Message 2349" });
  });
});
