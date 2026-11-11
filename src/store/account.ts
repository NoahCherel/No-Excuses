import { mockSnapshot } from "@/api";
import { readCache } from "@/api/localCache";
import { demoMode } from "@/api/mode";
import { currentUserId, deleteAccountRemote, loadAccount, onSignedOut, signOut } from "@/api/remote";
import { localInstant } from "@/domain/dates";
import { applyTime, hydrate, initialConditions, setConditions, useApp } from "./app";
import { dropCache, startCache, type Cached } from "./cache";
import { changeCount, flush, mergeRemote, pendingIds, quietly, restorePending, startSync, stopSync } from "./sync";
import { pushSupported, subscribePush } from "@/api/push";

/**
 * Compte : démo (données fictives), anonyme (à connecter), onboarding (compte créé, à remplir) ou ok.
 * En dehors de la démo, l'app s'ouvre sur la copie locale du compte, se met à jour depuis Supabase,
 * et y renvoie chaque changement.
 */
export type AccountState = "demo" | "anonyme" | "onboarding" | "ok";

export async function bootAccount(): Promise<{ state: AccountState; email?: string }> {
  if (demoMode) {
    hydrate(mockSnapshot());
    return { state: "demo" };
  }
  onSignedOut(() => {
    stopSync();
    void dropCache();
    useApp.setState({ account: "anonyme" });
  });
  // Copie locale : l'app s'ouvre tout de suite, même sans réseau, puis se met à jour.
  const cached = await readCache<Cached>();
  if (cached?.uid && cached.snapshot) {
    hydrate({ ...cached.snapshot, now: localInstant() }, false);
    open(cached.uid);
    restorePending(cached.pending, useApp.getState());
    void refreshAccount(true);
    return set("ok");
  }
  try {
    const r = await loadAccount();
    if (r.kind === "anonyme") return set("anonyme");
    if (r.kind === "onboarding") return { ...set("onboarding"), email: r.email };
    hydrate(r.snapshot, false);
    await connectSync();
    return set("ok");
  } catch {
    // Réseau absent et aucune copie locale : la connexion sera proposée au retour du réseau.
    useApp.setState({ conditions: { ...initialConditions, offline: true } });
    return set("anonyme");
  }
}

function set(state: AccountState) {
  useApp.setState({ account: state });
  return { state };
}

/** Compte chargé : envois, copie locale, puis l'horloge (les transitions faites ici partent au serveur). */
function open(uid: string) {
  useApp.setState({ account: "ok" });
  startSync(uid);
  startCache(uid);
  applyTime(localInstant(), true);
  syncPermission();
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
  if (uid) open(uid);
}

let refreshing = false;
let lastRefresh = 0;

/**
 * Retour dans l'app : recharge le compte et fusionne. Le serveur fait foi (séance passée en Manquée,
 * relances écrites pendant l'absence), sauf pour ce qui attend encore d'être envoyé.
 */
export async function refreshAccount(force = false) {
  if (demoMode || refreshing || useApp.getState().account !== "ok") return;
  if (!force && Date.now() - lastRefresh < 30000) return;
  if (typeof navigator !== "undefined" && !navigator.onLine) return;
  refreshing = true;
  try {
    const before = changeCount();
    const r = await loadAccount();
    if (r.kind === "anonyme") {
      // La session a vraiment expiré : il faut se reconnecter.
      stopSync();
      await dropCache();
      useApp.setState({ account: "anonyme" });
      return;
    }
    if (r.kind !== "ok") return;
    // Un changement local pendant le chargement : ce qu'on vient de lire est peut-être déjà périmé.
    if (changeCount() !== before) {
      setTimeout(() => void refreshAccount(true), 2000);
      return;
    }
    const local = useApp.getState();
    const remote = { ...r.snapshot, pause: r.snapshot.pause ?? null, firstDay: r.snapshot.firstDay ?? false };
    const merged = mergeRemote(local, remote, pendingIds());
    const news = merged.thread.some((t) => t.kind === "coach" && !local.thread.some((x) => x.id === t.id));
    quietly(() => useApp.setState({ ...merged, ...(news ? { unread: true } : {}) }));
    applyTime(localInstant(), true);
    lastRefresh = Date.now();
    if (local.conditions.offline) setConditions({ offline: false });
    void flush();
  } catch {
    // Hors ligne : la copie locale reste affichée, les changements attendent.
  } finally {
    refreshing = false;
  }
}

/** Après la vérification du code : le compte existe-t-il déjà, ou faut-il l'onboarding ? */
export async function afterSignIn(): Promise<AccountState> {
  if (demoMode) return "onboarding";
  const r = await loadAccount();
  if (r.kind === "ok") {
    hydrate(r.snapshot, false);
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
  await dropCache();
  await signOut();
  useApp.setState({ account: "anonyme" });
}

export async function deleteAccountEverywhere() {
  if (!demoMode) {
    stopSync();
    await dropCache();
    await deleteAccountRemote();
  }
  useApp.setState({ deleted: true, sheet: null, toast: null, banner: null, account: demoMode ? "demo" : "anonyme" });
}
