import type { Coords } from "@/domain/verification";

/**
 * Stockage strictement local (appareil uniquement) pour la vérification optionnelle :
 * - Position de référence de la salle en localStorage (jamais envoyée en base ni à l'IA).
 * - Vignettes photo compressées en IndexedDB avec expiration automatique à 30 jours.
 */

const GYM_COORDS_KEY = "ne-gym-coords";
const PHOTO_DB = "no-excuses-photos";
const PHOTO_STORE = "vignettes";
const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;

export function readGymCoords(): Coords | null {
  try {
    const raw = localStorage.getItem(GYM_COORDS_KEY);
    if (!raw) return null;
    const p = JSON.parse(raw) as Partial<Coords>;
    return typeof p.lat === "number" && typeof p.lng === "number" && Number.isFinite(p.lat) && Number.isFinite(p.lng) ? { lat: p.lat, lng: p.lng } : null;
  } catch {
    return null;
  }
}

export function saveGymCoords(coords: Coords): void {
  try {
    localStorage.setItem(GYM_COORDS_KEY, JSON.stringify(coords));
  } catch {
    // Stockage indisponible.
  }
}

export function clearGymCoords(): void {
  try {
    localStorage.removeItem(GYM_COORDS_KEY);
  } catch {
    // Stockage indisponible.
  }
}

export function requestPosition(): Promise<{ ok: true; coords: Coords } | { ok: false; denied: boolean }> {
  return new Promise((resolve) => {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      return resolve({ ok: false, denied: false });
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => resolve({ ok: true, coords: { lat: pos.coords.latitude, lng: pos.coords.longitude } }),
      (err) => resolve({ ok: false, denied: err.code === err.PERMISSION_DENIED }),
      { enableHighAccuracy: true, timeout: 8000, maximumAge: 60_000 },
    );
  });
}

interface StoredPhoto {
  dataUrl: string;
  expiresAt: number;
}

function openPhotoDb(): Promise<IDBDatabase | null> {
  return new Promise((resolve) => {
    try {
      if (typeof indexedDB === "undefined") return resolve(null);
      const req = indexedDB.open(PHOTO_DB, 1);
      req.onupgradeneeded = () => req.result.createObjectStore(PHOTO_STORE);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function runPhoto<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T | null> {
  const db = await openPhotoDb();
  if (!db) return null;
  return new Promise<T | null>((resolve) => {
    try {
      const req = fn(db.transaction(PHOTO_STORE, mode).objectStore(PHOTO_STORE));
      req.onsuccess = () => resolve(req.result ?? null);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  }).finally(() => db.close());
}

export async function saveLocalPhoto(sessionId: string, dataUrl: string): Promise<void> {
  const entry: StoredPhoto = { dataUrl, expiresAt: Date.now() + THIRTY_DAYS_MS };
  await runPhoto("readwrite", (s) => s.put(entry, sessionId));
  void pruneExpiredLocalPhotos();
}

export async function readLocalPhoto(sessionId: string): Promise<string | null> {
  const entry = await runPhoto<StoredPhoto>("readonly", (s) => s.get(sessionId) as IDBRequest<StoredPhoto>);
  if (!entry) return null;
  if (entry.expiresAt <= Date.now()) {
    await deleteLocalPhoto(sessionId);
    return null;
  }
  return entry.dataUrl;
}

export async function deleteLocalPhoto(sessionId: string): Promise<void> {
  await runPhoto("readwrite", (s) => s.delete(sessionId));
}

/** Supprime toutes les vignettes expirées (> 30 jours) stockées localement. */
export async function pruneExpiredLocalPhotos(): Promise<void> {
  const db = await openPhotoDb();
  if (!db) return;
  const now = Date.now();
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(PHOTO_STORE, "readwrite");
      const req = tx.objectStore(PHOTO_STORE).openCursor();
      req.onsuccess = () => {
        const cur = req.result;
        if (!cur) return;
        const val = cur.value as Partial<StoredPhoto> | undefined;
        if (!val?.expiresAt || val.expiresAt <= now) cur.delete();
        cur.continue();
      };
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  }).finally(() => db.close());
}

/** Efface toutes les vignettes photo conservées sur cet appareil (ex. passage à « Jamais conservées »). */
export async function clearLocalPhotos(): Promise<void> {
  await runPhoto("readwrite", (s) => s.clear());
}

/** Efface toutes les données locales de vérification (position de la salle + vignettes) à la déconnexion / suppression. */
export async function clearAllLocalVerification(): Promise<void> {
  clearGymCoords();
  await clearLocalPhotos();
}

/** Redessine une image en JPEG, au plus `max` pixels de côté. Le lieu et la date cachés dans le fichier d'origine disparaissent. */
export function shrinkImage(img: HTMLImageElement, max: number, quality: number): string | null {
  const scale = Math.min(1, max / Math.max(img.width || 1, img.height || 1));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(img.width * scale));
  canvas.height = Math.max(1, Math.round(img.height * scale));
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL("image/jpeg", quality);
}

/** Compresse une image côté client en vignette légère (640 px max, JPEG 0.72) pour rester sous ~40 Ko. */
export function compressPhotoFile(file: File): Promise<string | null> {
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onerror = () => resolve(null);
    reader.onload = () => {
      const src = typeof reader.result === "string" ? reader.result : null;
      if (!src) return resolve(null);
      const img = new Image();
      img.onerror = () => resolve(src.length <= 120_000 ? src : null);
      img.onload = () => {
        try {
          resolve(shrinkImage(img, 640, 0.72));
        } catch {
          resolve(null);
        }
      };
      img.src = src;
    };
    reader.readAsDataURL(file);
  });
}
