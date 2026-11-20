import { demoMode } from "./mode";
import { deleteSubscription, saveSubscription } from "./remote";

/** Abonnement Web Push de l'appareil, enregistré sur le compte. Sans effet en démo. */

function keyBytes(b64url: string): Uint8Array {
  const pad = "=".repeat((4 - (b64url.length % 4)) % 4);
  const raw = atob((b64url + pad).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

export const pushSupported = () => typeof window !== "undefined" && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;

export async function subscribePush(): Promise<boolean> {
  const key = import.meta.env.VITE_VAPID_PUBLIC_KEY as string | undefined;
  if (demoMode || !key || !pushSupported() || Notification.permission !== "granted") return false;
  const reg = await navigator.serviceWorker.ready;
  const sub = (await reg.pushManager.getSubscription()) ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(key) as BufferSource }));
  await saveSubscription(sub);
  return true;
}

/** Déconnexion : l'appareil cesse de recevoir les relances de ce compte. Jamais bloquant. */
export async function unsubscribePush(): Promise<void> {
  if (demoMode || !pushSupported()) return;
  try {
    const reg = await navigator.serviceWorker.getRegistration();
    const sub = await reg?.pushManager.getSubscription();
    if (!sub) return;
    await deleteSubscription(sub.endpoint).catch(() => {});
    await sub.unsubscribe();
  } catch {
    // Rien à faire : au pire, le serveur supprimera l'abonnement à son prochain échec.
  }
}

/** Demande la permission (après un toucher) puis abonne l'appareil. */
export async function enablePush(): Promise<NotificationPermission> {
  if (!pushSupported()) return "denied";
  const r = await Notification.requestPermission();
  if (r === "granted") await subscribePush().catch(() => false);
  return r;
}
