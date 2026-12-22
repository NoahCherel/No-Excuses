import { mockSnapshot } from "@/api";
import { clearCache, readCache } from "@/api/localCache";
import { demoMode } from "@/api/mode";
import { currentUserId, deleteAccountRemote, loadAccount, onSignedOut, saveTimezone, signOut, timezone } from "@/api/remote";
import { exercises as library } from "@/data/library";
import { localInstant } from "@/domain/dates";
import { staleMissedCards } from "@/domain/reminders";
import { applyTime, hydrate, initialConditions, setConditions, toast, useApp } from "./app";
import { dropCache, parkCache, startCache, type Cached } from "./cache";
import { changeCount, flush, hasPending, mergeRemote, pendingIds, quietly, restorePending, startSync, stopSync } from "./sync";
import { pushSupported, subscribePush, unsubscribePush } from "@/api/push";

/**
 * Compte : démo (données fictives), anonyme (à connecter), onboarding (compte créé, à remplir) ou ok.
 * En dehors de la démo, l'app s'ouvre sur la copie locale du compte, se met à jour depuis Supabase,
 * et y renvoie chaque changement.
 */
export type AccountState = "demo" | "anonyme" | "onboarding" | "ok";

/** Déconnexion ou suppression voulue : la fin de session qui suit n'est pas une expiration. */
let leaving = false;
/** Écran où était l'utilisateur quand sa session a expiré : il y revient après la reconnexion. */
let returnTo: string | null = null;

/** L'écran à retrouver après la reconnexion (une seule fois). */
export function takeReturnTo(): string | null {
  const to = returnTo;
  returnTo = null;
  return to;
}

export async function bootAccount(): Promise<{ state: AccountState; email?: string }> {
  if (demoMode) {
    hydrate(mockSnapshot());
    return { state: "demo" };
  }
  onSignedOut(() => {
    if (!leaving) void parkAccount();
  });
  // Copie locale : l'app s'ouvre tout de suite, même sans réseau, puis se met à jour.
  const cached = await readCache<Cached>();
  if (cached?.uid && cached.snapshot) {
    let uid: string | null;
    try {
      uid = await currentUserId();
    } catch {
      uid = cached.uid; // Réseau absent : la copie locale ouvre l'app.
    }
    if (uid === cached.uid) {
      resume(cached);
      return set("ok");
    }
    // Session perdue : la copie reste pour la reconnexion du même compte. Un autre compte : elle part.
    if (!uid) return set("anonyme");
    await clearCache();
  }
  return loadAndOpen();
}

/** Ouvre le compte depuis la copie locale, puis fusionne avec le serveur. */
function resume(cached: Cached) {
  // La bibliothèque vient de l'app, pas de la copie : elle a pu changer avec une mise à jour. Ses exercices à lui restent.
  const exercises = [...library, ...cached.snapshot.exercises.filter((e) => e.own)];
  hydrate({ ...cached.snapshot, exercises, now: localInstant() }, false);
  open(cached.uid);
  restorePending(cached.pending, useApp.getState());
  void refreshAccount(true);
}

/** Sans copie locale : charge depuis le serveur. S'il ne répond pas, on réessaie plutôt que de croire la session perdue. */
async function loadAndOpen(attempt = 0): Promise<{ state: AccountState; email?: string }> {
  try {
    const r = await loadAccount();
    if (r.kind === "anonyme") return set("anonyme");
    if (r.kind === "onboarding") return { ...set("onboarding"), email: r.email };
    hydrate(r.snapshot, false);
    await connectSync();
    if (attempt) setConditions({ offline: false });
    return set("ok");
  } catch {
    useApp.setState({ conditions: { ...initialConditions, offline: true } });
    setTimeout(() => {
      // Entre-temps, une connexion a pu réussir : on ne revient pas dessus.
      if (useApp.getState().account === "anonyme") void loadAndOpen(attempt + 1);
    }, Math.min(60000, 5000 * 2 ** attempt));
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
  void syncTimezone(uid);
}

/** Session perdue (expirée, déconnectée ailleurs) : rien n'est effacé, on se reconnecte puis on reprend. */
async function parkAccount() {
  const path = window.location.pathname;
  if (!path.startsWith("/entree")) returnTo = path;
  await parkCache();
  stopSync();
  useApp.setState({ account: "anonyme" });
}

/**
 * Le serveur envoie les relances à l'heure du fuseau du profil : chaque ouverture le réécrit (voyage).
 * Un seul fuseau par compte : l'appareil ouvert en dernier fait foi, et c'est le plus souvent l'iPhone.
 */
async function syncTimezone(uid: string) {
  try {
    await saveTimezone(uid, timezone());
  } catch {
    // Hors ligne : réessayé à la prochaine ouverture.
  }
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
      // La session a vraiment expiré : il faut se reconnecter, sans rien perdre.
      await parkAccount();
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
    // Hors de quietly : ces cartes sont aussi supprimées sur le serveur.
    const stale = new Set(staleMissedCards(merged.sessions, merged.thread));
    if (stale.size) useApp.setState((s) => ({ thread: s.thread.filter((t) => !stale.has(t.id)) }));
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
  const uid = await currentUserId();
  const cached = await readCache<Cached>();
  // Même compte qu'avant l'expiration : la copie et ce qui attendait reprennent, puis fusionnent avec le serveur.
  if (uid && cached?.uid === uid && cached.snapshot) {
    resume(cached);
    return "ok";
  }
  // Rien d'un autre compte ne reste sur l'appareil.
  if (cached) await clearCache();
  returnTo = null;
  const r = await loadAccount();
  if (r.kind === "ok") {
    hydrate(r.snapshot, false);
    await connectSync();
    return set("ok").state;
  }
  return set(r.kind === "onboarding" ? "onboarding" : "anonyme").state;
}

/**
 * Déconnexion voulue : ce qui attend part d'abord. Si ça ne peut pas partir (hors ligne), on ne déconnecte pas :
 * ce serait perdre des séances. Renvoie vrai si la déconnexion a eu lieu.
 */
export async function logoutAccount(): Promise<boolean> {
  if (demoMode) {
    useApp.setState((s) => ({ conditions: { ...s.conditions, expired: true, loggedOut: true } }));
    return true;
  }
  await flush();
  if (hasPending()) {
    toast("Des changements ne sont pas encore partis. Retrouve du réseau, puis déconnecte-toi.");
    return false;
  }
  leaving = true;
  try {
    await unsubscribePush();
    stopSync();
    await dropCache();
    await signOut();
    useApp.setState({ account: "anonyme" });
    return true;
  } finally {
    leaving = false;
  }
}

/** Le serveur d'abord : si la suppression échoue, rien n'est effacé sur l'appareil et l'app continue. */
export async function deleteAccountEverywhere() {
  if (!demoMode) {
    leaving = true;
    try {
      await deleteAccountRemote();
      stopSync();
      await dropCache();
      await unsubscribePush();
    } finally {
      leaving = false;
    }
  }
  useApp.setState({ deleted: true, sheet: null, toast: null, banner: null, account: demoMode ? "demo" : "anonyme" });
}
