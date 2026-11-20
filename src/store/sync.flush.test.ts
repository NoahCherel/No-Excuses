// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { useApp } from "./app";
import { flush, pendingIds, startSync, stopSync } from "./sync";

// Pas de session : le serveur refuse, comme saveProfile sans utilisateur.
const { saveProfile } = vi.hoisted(() => ({ saveProfile: vi.fn(async () => Promise.reject(new Error("non connecté"))) }));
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
});
