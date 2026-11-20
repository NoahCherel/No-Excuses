// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/api/mode", async (orig) => ({ ...(await orig<typeof import("@/api/mode")>()), demoMode: false }));

/** Faux navigateur : un service worker en attente, une page déjà contrôlée ou non. */
function fakeBrowser(controlled: boolean) {
  const sw = new EventTarget() as EventTarget & { controller: unknown; register: unknown };
  const waiting = { postMessage: vi.fn() };
  sw.controller = controlled ? {} : null;
  sw.register = vi.fn(async () => Object.assign(new EventTarget(), { waiting, update: vi.fn(async () => {}) }));
  Object.defineProperty(navigator, "serviceWorker", { value: sw, configurable: true });
  const reload = vi.fn();
  vi.stubGlobal("location", { ...window.location, reload });
  return { sw, waiting, reload };
}

async function boot(controlled: boolean) {
  vi.resetModules();
  const b = fakeBrowser(controlled);
  const mod = await import("./swUpdate");
  const { useApp, setConditions } = await import("@/store/app");
  setConditions({ update: false });
  mod.registerServiceWorker();
  window.dispatchEvent(new Event("load"));
  await new Promise((r) => setTimeout(r, 0));
  return { ...b, ...mod, useApp };
}

beforeEach(() => vi.unstubAllGlobals());

describe("mises à jour de l'app", () => {
  it("une version en attente affiche le bandeau ; « Recharger » l'active puis recharge", async () => {
    const { useApp, applyUpdate, waiting, sw, reload } = await boot(true);
    expect(useApp.getState().conditions.update).toBe(true);
    applyUpdate();
    expect(waiting.postMessage).toHaveBeenCalledWith("skip");
    sw.dispatchEvent(new Event("controllerchange"));
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it("première installation : pas de bandeau, et pas de rechargement quand elle prend la main", async () => {
    const { useApp, sw, reload } = await boot(false);
    expect(useApp.getState().conditions.update).toBe(false);
    sw.dispatchEvent(new Event("controllerchange"));
    expect(reload).not.toHaveBeenCalled();
  });
});
