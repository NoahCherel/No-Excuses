import { demoMode } from "@/api/mode";
import { setConditions } from "@/store/app";

/**
 * Mises à jour de l'app : une nouvelle version s'installe en arrière-plan puis attend.
 * Le bandeau « Nouvelle version » la propose ; « Recharger » l'active et recharge la page.
 */

let waiting: ServiceWorker | null = null;
let asked = false;

function offer(w: ServiceWorker | null) {
  // Sans page déjà contrôlée, c'est la première installation : rien à proposer.
  if (!w || !navigator.serviceWorker.controller) return;
  waiting = w;
  setConditions({ update: true });
}

export function registerServiceWorker() {
  if (!("serviceWorker" in navigator)) return;
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    // Seulement après « Recharger » : la toute première installation prend la main sans recharger.
    if (asked) window.location.reload();
  });
  window.addEventListener("load", () => {
    navigator.serviceWorker
      .register("/sw.js")
      .then((reg) => {
        offer(reg.waiting);
        reg.addEventListener("updatefound", () => {
          const w = reg.installing;
          w?.addEventListener("statechange", () => {
            if (w.state === "installed") offer(w);
          });
        });
        // Une PWA iPhone reste ouverte des jours : on cherche une version neuve à chaque retour.
        document.addEventListener("visibilitychange", () => {
          if (document.visibilityState === "visible") reg.update().catch(() => {});
        });
      })
      .catch(() => {});
  });
}

/** « Recharger » : active la version en attente (la page se recharge quand elle prend la main). */
export function applyUpdate() {
  if (demoMode) return setConditions({ update: false });
  if (!waiting) return window.location.reload();
  asked = true;
  waiting.postMessage("skip");
}
