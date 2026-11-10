import { mockSnapshot } from "@/api";
import { demoMode } from "@/api/mode";
import { currentUserId, deleteAccountRemote, loadAccount, onSignedOut, signOut } from "@/api/remote";
import { hydrate, initialConditions, useApp } from "./app";
import { startSync, stopSync } from "./sync";
import { pushSupported, subscribePush } from "@/api/push";

/**
 * Compte : démo (données fictives), anonyme (à connecter), onboarding (compte créé, à remplir) ou ok.
 * En dehors de la démo, l'état vient du compte Supabase et y repart à chaque changement.
 */
export type AccountState = "demo" | "anonyme" | "onboarding" | "ok";

export async function bootAccount(): Promise<{ state: AccountState; email?: string }> {
  if (demoMode) {
    hydrate(mockSnapshot());
    return { state: "demo" };
  }
  onSignedOut(() => {
    stopSync();
    useApp.setState({ account: "anonyme" });
  });
  try {
    const r = await loadAccount();
    if (r.kind === "anonyme") return set("anonyme");
    if (r.kind === "onboarding") return { ...set("onboarding"), email: r.email };
    hydrate(r.snapshot);
    await connectSync();
    syncPermission();
    return set("ok");
  } catch {
    // Réseau absent ou serveur indisponible : l'app reste utilisable en lecture, et réessaie.
    useApp.setState({ conditions: { ...initialConditions, offline: true } });
    return set("anonyme");
  }
}

function set(state: AccountState) {
  useApp.setState({ account: state });
  return { state };
}

/** La permission réelle de l'appareil fait foi ; un abonnement accordé est renouvelé à chaque ouverture. */
function syncPermission() {
  if (!pushSupported()) return;
  const perm = Notification.permission;
  if (perm === "denied") useApp.setState((s) => ({ notifications: { ...s.notifications, permission: "denied" } }));
  if (perm === "granted") subscribePush().catch(() => {});
}

export async function connectSync() {
  const uid = await currentUserId();
  if (uid) startSync(uid);
}

/** Après la vérification du code : le compte existe-t-il déjà, ou faut-il l'onboarding ? */
export async function afterSignIn(): Promise<AccountState> {
  if (demoMode) return "onboarding";
  const r = await loadAccount();
  if (r.kind === "ok") {
    hydrate(r.snapshot);
    await connectSync();
    return set("ok").state;
  }
  return set(r.kind === "onboarding" ? "onboarding" : "anonyme").state;
}

export async function logoutAccount() {
  if (demoMode) {
    useApp.setState((s) => ({ conditions: { ...s.conditions, expired: true, loggedOut: true } }));
    return;
  }
  stopSync();
  await signOut();
  useApp.setState({ account: "anonyme" });
}

export async function deleteAccountEverywhere() {
  if (!demoMode) {
    stopSync();
    await deleteAccountRemote();
  }
  useApp.setState({ deleted: true, sheet: null, toast: null, banner: null, account: demoMode ? "demo" : "anonyme" });
}
