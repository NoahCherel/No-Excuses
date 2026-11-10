import { describe, expect, it } from "vitest";
import { mockSnapshot } from "@/api";
import { rowsToSnapshot, profileToRow, sessionToRow, threadToRow } from "@/api/convert";
import { mk } from "@/domain/__fixtures__/session";
import { diffById } from "./sync";

describe("synchronisation", () => {
  it("ne renvoie que ce qui a changé, et les suppressions", () => {
    const a = mk({ id: "a" });
    const b = mk({ id: "b" });
    const c = mk({ id: "c" });
    const b2 = { ...b, status: "confirmee" as const };
    expect(diffById([a, b2], [a, b, c])).toEqual({ changed: [b2], removed: ["c"] });
    const same = [a];
    expect(diffById(same, same)).toEqual({ changed: [], removed: [] });
  });

  it("« à synchroniser » et l'affichage progressif ne partent pas au serveur", () => {
    expect(sessionToRow("u", mk({ id: "a", pendingSync: true })).data).not.toHaveProperty("pendingSync");
    expect(threadToRow("u", { kind: "coach", id: "t", at: "2026-11-09T18:12", text: "x", shown: 1 }).data).toMatchObject({ shown: undefined });
  });

  it("aller-retour profil et lignes ↔ état complet", () => {
    const snap = mockSnapshot();
    const state = { ...snap, pause: null, firstDay: false };
    const row = profileToRow("u", state, "Europe/Paris");
    expect(row).toMatchObject({ onboarded: true, timezone: "Europe/Paris", first_name: "Léo" });
    const back = rowsToSnapshot(
      {
        profile: row,
        sessions: snap.sessions.slice(0, 3).map((s) => ({ data: s })),
        thread: [...snap.thread].reverse().map((t) => ({ data: t })),
        memories: snap.memories.map((m) => ({ data: m })),
        templates: snap.templates.map((t, i) => ({ data: t, position: 2 - i })),
        exercises: [{ data: { ...snap.exercises[0]!, id: "perso", own: true } }],
      },
      snap,
      "2026-11-10T08:00",
    );
    expect(back.profile).toEqual(snap.profile);
    expect(back.program).toEqual(snap.program);
    expect(back.thread[0]!.id).toBe(snap.thread[0]!.id);
    expect(back.templates[0]!.id).toBe("t3");
    expect(back.exercises).toHaveLength(26);
    expect(back.now).toBe("2026-11-10T08:00");
  });
});
