// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { mockSnapshot } from "@/api";
import { staleMissedCards } from "@/domain/reminders";
import { mk } from "@/domain/__fixtures__/session";

// Faux serveur et fausse copie locale : on suit ce que le cycle du compte écrit et efface.
const h = vi.hoisted(() => ({
  uid: "u1" as string | null,
  load: "ok" as "ok" | "anonyme",
  disk: null as unknown,
  deleteFails: false,
  offline: false,
  signOut: vi.fn(async () => {}),
  saveProfile: vi.fn(async () => {}),
}));
vi.mock("@/api/mode", async (orig) => ({ ...(await orig<typeof import("@/api/mode")>()), demoMode: false }));
vi.mock("@/api/localCache", () => ({
  readCache: async () => h.disk,
  writeCache: async (v: unknown) => {
    h.disk = structuredClone(v);
  },
  clearCache: async () => {
    h.disk = null;
  },
}));
vi.mock("@/api/remote", async (orig) => ({
  ...(await orig<typeof import("@/api/remote")>()),
  currentUserId: async () => h.uid,
  loadAccount: async () => {
    if (h.offline) throw new Error("réseau");
    return h.load === "ok" ? { kind: "ok", snapshot: mockSnapshot() } : { kind: "anonyme" };
  },
  onSignedOut: () => () => {},
  signOut: h.signOut,
  saveTimezone: async () => {},
  saveProfile: h.saveProfile,
  upsertRows: async () => {},
  deleteRows: async () => {},
  deleteAccountRemote: async () => {
    if (h.deleteFails) throw new Error("réseau");
  },
}));

const { afterSignIn, bootAccount, deleteAccountEverywhere, logoutAccount, refreshAccount } = await import("./account");
const { setConditions, useApp } = await import("./app");
const { pendingIds } = await import("./sync");

beforeEach(() => {
  Object.assign(h, { uid: "u1", load: "ok", disk: null, deleteFails: false, offline: false });
  h.signOut.mockClear();
  setConditions({ offline: false });
});

describe("cycle du compte", () => {
  it("session expirée : la copie et ce qui attend restent, et reviennent à la reconnexion du même compte", async () => {
    await bootAccount();
    setConditions({ offline: true }); // le changement ne peut pas partir
    useApp.setState((s) => ({ coach: { ...s.coach, tone: "pose" } }));
    setConditions({ offline: false });
    h.load = "anonyme";
    await refreshAccount(true);
    expect(useApp.getState().account).toBe("anonyme");
    expect(h.disk).toMatchObject({ uid: "u1", pending: { profile: expect.arrayContaining(["coach"]) } });

    h.load = "ok";
    expect(await afterSignIn()).toBe("ok");
    expect(useApp.getState().coach.tone).toBe("pose");
    expect(pendingIds().profile).toContain("coach");
  });

  it("copie d'une ancienne version de l'app : la bibliothèque est celle d'aujourd'hui, ses exercices à lui restent", async () => {
    const snap = mockSnapshot();
    const mine = { ...snap.exercises[0]!, id: "perso-1", name: "Tirage maison", own: true };
    const old = snap.exercises.slice(0, 40).map((e) => ({ ...e, assisted: undefined, tip: "Ancien conseil." }));
    h.disk = { uid: "u1", snapshot: { ...snap, exercises: [...old, mine] }, pending: { profile: [], upserts: {}, deletes: {} } };
    h.offline = true;
    await bootAccount();
    const now = useApp.getState().exercises;
    expect(now).toHaveLength(snap.exercises.length + 1);
    expect(now.find((e) => e.id === "tra")!.assisted).toBe(true);
    expect(now[0]!.tip).toBe(snap.exercises[0]!.tip);
    expect(now.at(-1)).toMatchObject({ id: "perso-1", own: true });
  });

  it("copie d'avant les mesures : l'app s'ouvre, sans mesure", async () => {
    const { measures: _none, ...old } = mockSnapshot();
    h.disk = { uid: "u1", snapshot: old, pending: { profile: [], upserts: {}, deletes: {} } };
    h.offline = true;
    await bootAccount();
    expect(useApp.getState().measures).toEqual([]);
  });

  it("un autre compte se connecte : rien de l'ancien ne reste", async () => {
    h.disk = { uid: "u1", snapshot: mockSnapshot(), pending: { profile: ["coach"], upserts: {}, deletes: {} } };
    h.uid = "u2";
    await afterSignIn();
    expect((h.disk as { uid?: string } | null)?.uid).not.toBe("u1");
    expect(pendingIds().profile).toEqual([]);
  });

  it("déconnexion hors ligne avec des changements en attente : refusée, rien n'est effacé", async () => {
    await bootAccount();
    setConditions({ offline: true });
    useApp.setState((s) => ({ coach: { ...s.coach, tone: "sansfiltre" } }));
    expect(await logoutAccount()).toBe(false);
    expect(h.signOut).not.toHaveBeenCalled();
    expect(useApp.getState().account).toBe("ok");
  });

  it("suppression du compte qui échoue : la copie locale reste", async () => {
    await bootAccount();
    await new Promise((r) => setTimeout(r, 1500)); // la copie locale est écrite (après le premier envoi)
    h.deleteFails = true;
    await expect(deleteAccountEverywhere()).rejects.toThrow();
    expect(h.disk).toMatchObject({ uid: "u1" });
  });
});

describe("cartes « Séance manquée » périmées", () => {
  it("retire la carte d'une séance finalement tenue, garde les autres", () => {
    const thread = [{ id: "a-s1-manquee" }, { id: "a-s2-manquee" }, { id: "c-1" }];
    const sessions = [mk({ id: "s1", status: "terminee" }), mk({ id: "s2", status: "manquee" })];
    expect(staleMissedCards(sessions, thread)).toEqual(["a-s1-manquee"]);
  });
});
