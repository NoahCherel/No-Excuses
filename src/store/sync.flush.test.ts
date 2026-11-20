// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { useApp } from "./app";
import { flush, hasPending, pendingIds, startSync, stopSync } from "./sync";

// Pas de session : le serveur refuse, comme saveProfile sans utilisateur.
const { saveProfile } = vi.hoisted(() => ({ saveProfile: vi.fn(async (): Promise<void> => {
    throw new Error("non connecté");
  }) }));
vi.mock("@/api/remote", async (orig) => ({ ...(await orig<typeof import("@/api/remote")>()), saveProfile, upsertRows: vi.fn(), deleteRows: vi.fn() }));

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
