// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { useApp } from "./app";
import { flush, hasPending, pendingIds, startSync, stopSync } from "./sync";

// Pas de session : le serveur refuse, comme saveProfile sans utilisateur.
const { saveProfile, server } = vi.hoisted(() => ({
  saveProfile: vi.fn(async (): Promise<void> => {
    throw new Error("non connecté");
  }),
  /** Ce que contient la table des séances du serveur, et la panne en cours. */
  server: { sessions: new Set<string>(), down: null as null | Promise<void> },
}));
vi.mock("@/api/remote", async (orig) => ({ ...(await orig<typeof import("@/api/remote")>()), saveProfile,
  upsertRows: vi.fn(async (t: string, rows: { id: string }[]) => {
    if (t === "sessions") for (const r of rows) server.sessions.add(r.id);
  }),
  deleteRows: vi.fn(async (t: string, ids: string[]) => {
    if (t !== "sessions" || !ids.length) return;
    if (server.down) {
      await server.down;
      throw new Error("réseau");
    }
    for (const id of ids) server.sessions.delete(id);
  }),
}));

afterEach(() => stopSync());

describe("envoi refusé", () => {
  it("garde en file les parties du profil changées, et n'envoie que celles-là", async () => {
    startSync("u");
    useApp.setState((s) => ({ coach: { ...s.coach, tone: "pose" } }));
    await flush();
    expect(saveProfile).toHaveBeenCalledWith(expect.anything(), ["coach"]);
    expect(pendingIds().profile).toEqual(["coach"]);
  });

  it("un second envoi attend celui en cours : après lui, plus rien n'attend", async () => {
    let finish!: () => void;
    saveProfile.mockImplementationOnce(() => new Promise<void>((r) => (finish = r)));
    startSync("u");
    useApp.setState((s) => ({ coach: { ...s.coach, tone: "direct" } }));
    const first = flush();
    const second = flush();
    expect(hasPending()).toBe(true);
    finish();
    await second; // sans attendre « first » : le second l'a déjà attendu
    expect(hasPending()).toBe(false);
    await first;
  });
});

describe("supprimer puis annuler pendant une coupure", () => {
  it("la séance rendue reste sur le serveur", async () => {
    startSync("u");
    const x = useApp.getState().sessions.find((s) => s.date >= "2026-11-09")!;
    server.sessions.add(x.id);
    let cut!: () => void;
    server.down = new Promise<void>((r) => (cut = r));
    useApp.setState((s) => ({ sessions: s.sessions.filter((y) => y.id !== x.id) }));
    const sending = flush();
    // « Annuler » pendant que la suppression est en route.
    useApp.setState((s) => ({ sessions: [...s.sessions, x] }));
    cut();
    await sending;
    server.down = null;
    await flush();
    expect(server.sessions.has(x.id)).toBe(true);
    expect(pendingIds().deletes.sessions).toEqual([]);
  });

  it("une suppression jamais annulée repart au retour du réseau", async () => {
    startSync("u");
    const x = useApp.getState().sessions.find((s) => s.date >= "2026-11-09")!;
    server.sessions.add(x.id);
    server.down = Promise.resolve();
    useApp.setState((s) => ({ sessions: s.sessions.filter((y) => y.id !== x.id) }));
    await flush();
    expect(server.sessions.has(x.id)).toBe(true);
    server.down = null;
    await flush();
    expect(server.sessions.has(x.id)).toBe(false);
  });
});

describe("mesures du corps", () => {
  it("partent dans leur table, et une mesure supprimée y est supprimée", async () => {
    const { upsertRows, deleteRows } = await import("@/api/remote");
    server.down = null;
    saveProfile.mockResolvedValue();
    useApp.setState({ measures: [] });
    startSync("u");
    const m = { id: "m-2026-11-09", date: "2026-11-09", values: { poids: 77 } };
    useApp.setState({ measures: [m] });
    await flush();
    expect(upsertRows).toHaveBeenCalledWith("measurements", [{ user_id: "u", id: m.id, date: m.date, data: m }]);
    useApp.setState({ measures: [] });
    await flush();
    expect(deleteRows).toHaveBeenCalledWith("measurements", [m.id]);
  });
});
