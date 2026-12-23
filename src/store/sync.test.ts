import { describe, expect, it, vi } from "vitest";
import { mockSnapshot } from "@/api";
import { measureToRow, PROFILE_KEYS, profilePatch, rowsToSnapshot, profileToRow, sessionToRow, threadToRow } from "@/api/convert";
import { mk } from "@/domain/__fixtures__/session";
import { commit, snapshotUndo, toast, useApp } from "./app";
import { diffById, mergeRemote, noPending, type Mergeable } from "./sync";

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

  it("le profil n'envoie que les colonnes des parties changées", () => {
    const state = { ...mockSnapshot(), pause: null, firstDay: false };
    const patch = profilePatch("u", state, "Europe/Paris", ["coach"]);
    expect(Object.keys(patch).sort()).toEqual(["coach", "onboarded", "timezone", "user_id"]);
    expect(Object.keys(profilePatch("u", state, "Europe/Paris", ["profile"]))).toEqual(expect.arrayContaining(["first_name", "gym", "duration_min"]));
    expect(Object.keys(profilePatch("u", state, "Europe/Paris", PROFILE_KEYS)).sort()).toEqual(Object.keys(profileToRow("u", state, "Europe/Paris")).sort());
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
    expect(back.exercises).toHaveLength(snap.exercises.length + 1);
    expect(back.now).toBe("2026-11-10T08:00");
    // Un vrai compte sans mesure n'hérite d'aucune mesure de la démo.
    expect(snap.measures.length).toBeGreaterThan(0);
    expect(back.measures).toEqual([]);
  });

  it("les mesures ont leur table : une ligne par jour, lue et réécrite telle quelle", () => {
    const m = { id: "m-2026-11-02", date: "2026-11-02", values: { poids: 77.2, bras: 35 } };
    const row = measureToRow("u", m);
    expect(row).toEqual({ user_id: "u", id: "m-2026-11-02", date: "2026-11-02", data: m });
    const snap = mockSnapshot();
    const profile = profileToRow("u", { ...snap, pause: null, firstDay: false }, "Europe/Paris");
    expect(rowsToSnapshot({ profile, sessions: [], thread: [], memories: [], templates: [], exercises: [], measures: [{ data: row.data }] }, snap, "2026-11-10T08:00").measures).toEqual([m]);
  });

  it("une mesure en attente d'envoi survit à la fusion avec le serveur", () => {
    const snap = mockSnapshot();
    const m = { id: "m-2026-11-09", date: "2026-11-09", values: { poids: 77 } };
    const base: Mergeable = { ...snap, pause: null, firstDay: false, measures: [] };
    const p = noPending();
    p.upserts.measurements = [m.id];
    expect(mergeRemote({ ...base, measures: [m] }, base, p).measures).toEqual([m]);
    expect(mergeRemote({ ...base, measures: [m] }, base, noPending()).measures).toEqual([]);
  });

  describe("fusion au retour dans l'app", () => {
    const snap = mockSnapshot();
    const base: Mergeable = { ...snap, pause: null, firstDay: false, sessions: [mk({ id: "a" }), mk({ id: "b" })], thread: [] };

    it("le serveur fait foi : séance passée en Manquée et relance écrite pendant l'absence", () => {
      const remote: Mergeable = {
        ...base,
        sessions: [mk({ id: "a", status: "manquee" }), mk({ id: "b" })],
        thread: [{ kind: "coach", id: "r-a-rappel", at: "2026-11-09T18:00", text: "x", tag: "Relance" }],
      };
      const out = mergeRemote(base, remote, noPending());
      expect(out.sessions[0]!.status).toBe("manquee");
      expect(out.thread.map((t) => t.id)).toEqual(["r-a-rappel"]);
    });

    it("ce qui attend d'être envoyé garde sa version locale", () => {
      const local: Mergeable = { ...base, sessions: [mk({ id: "a", status: "confirmee" }), mk({ id: "b" }), mk({ id: "neuve" })] };
      const p = noPending();
      p.upserts.sessions = ["a", "neuve"];
      const out = mergeRemote(local, base, p);
      expect(out.sessions.map((s) => `${s.id}:${s.status}`)).toEqual(["a:confirmee", "b:prevue", "neuve:prevue"]);
    });

    it("une suppression en attente reste supprimée, une ligne supprimée ailleurs disparaît", () => {
      const p = noPending();
      p.deletes.sessions = ["b"];
      expect(mergeRemote({ ...base, sessions: [base.sessions[0]!] }, base, p).sessions.map((s) => s.id)).toEqual(["a"]);
      expect(mergeRemote(base, { ...base, sessions: [base.sessions[1]!] }, noPending()).sessions.map((s) => s.id)).toEqual(["b"]);
    });

    it("le profil local ne prime que s'il attend d'être envoyé", () => {
      const local: Mergeable = { ...base, coach: { ...base.coach, tone: "pose" } };
      expect(mergeRemote(local, base, noPending()).coach.tone).toBe(base.coach.tone);
      expect(mergeRemote(local, base, { ...noPending(), profile: ["coach"] }).coach.tone).toBe("pose");
    });

    it("partie par partie : un réglage changé ailleurs n'est pas écrasé par la partie en attente ici", () => {
      // Ici : le ton du coach attend d'être envoyé. Ailleurs : les relances ont changé.
      const local: Mergeable = { ...base, coach: { ...base.coach, tone: "pose" } };
      const remote: Mergeable = { ...base, notifications: { ...base.notifications, quietFrom: "21:00" } };
      const out = mergeRemote(local, remote, { ...noPending(), profile: ["coach"] });
      expect(out.coach.tone).toBe("pose");
      expect(out.notifications.quietFrom).toBe("21:00");
    });

    it("le fil reste dans l'ordre du temps", () => {
      const mine = { kind: "me" as const, id: "m1", at: "2026-11-09T18:05", text: "j'arrive" };
      const p = noPending();
      p.upserts.thread_items = ["m1"];
      const remote: Mergeable = {
        ...base,
        thread: [
          { kind: "coach", id: "c0", at: "2026-11-09T18:00", text: "a" },
          { kind: "coach", id: "c2", at: "2026-11-09T18:10", text: "b" },
        ],
      };
      expect(mergeRemote({ ...base, thread: [mine] }, remote, p).thread.map((t) => t.id)).toEqual(["c0", "m1", "c2"]);
    });
  });

  it("un toast lancé après commit ne s'éteint pas sur le minuteur du premier", () => {
    vi.useFakeTimers();
    commit({}, "Premier", snapshotUndo());
    vi.advanceTimersByTime(4000);
    toast("Second");
    vi.advanceTimersByTime(1500);
    expect(useApp.getState().toast?.message).toBe("Second");
    vi.advanceTimersByTime(1600);
    expect(useApp.getState().toast).toBeNull();
    vi.useRealTimers();
  });
});
