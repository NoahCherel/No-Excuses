import type { Pose } from "@/domain/physique";
import type { IsoDate } from "@/domain/types";
import { shrinkImage } from "./localVerification";

/**
 * Photos du physique : sur cet appareil seulement (IndexedDB), jamais sur le serveur ni à l'IA.
 * À part des photos de séance, qui s'effacent après 30 jours et à la déconnexion : celles-ci restent jusqu'à ce
 * que la personne les efface. Chaque photo porte son compte : un autre compte sur le même appareil ne les voit pas.
 */

const DB = "no-excuses-physique";
/** Fiches et vignettes, lues d'un coup ; les grandes images se lisent une par une. */
const INDEX = "photos";
const IMAGES = "images";

export interface PhysiquePhoto {
  id: string;
  date: IsoDate;
  pose: Pose;
  thumb: string;
}
type Stored = PhysiquePhoto & { owner: string };

export interface PreparedPhoto {
  full: string;
  thumb: string;
}

function open(): Promise<IDBDatabase | null> {
  return new Promise((resolve) => {
    try {
      if (typeof indexedDB === "undefined") return resolve(null);
      const req = indexedDB.open(DB, 1);
      req.onupgradeneeded = () => {
        req.result.createObjectStore(INDEX, { keyPath: "id" });
        req.result.createObjectStore(IMAGES);
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function read<T>(store: string, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T | null> {
  const db = await open();
  if (!db) return null;
  return new Promise<T | null>((resolve) => {
    try {
      const req = fn(db.transaction(store, "readonly").objectStore(store));
      req.onsuccess = () => resolve(req.result ?? null);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  }).finally(() => db.close());
}

/** Écrit dans les deux tables à la fois. Vrai seulement quand c'est vraiment sur le disque. */
async function write(fn: (index: IDBObjectStore, images: IDBObjectStore) => void): Promise<boolean> {
  const db = await open();
  if (!db) return false;
  return new Promise<boolean>((resolve) => {
    try {
      const tx = db.transaction([INDEX, IMAGES], "readwrite");
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
      tx.onabort = () => resolve(false);
      fn(tx.objectStore(INDEX), tx.objectStore(IMAGES));
    } catch {
      resolve(false);
    }
  }).finally(() => db.close());
}

export async function listPhotos(owner: string): Promise<PhysiquePhoto[]> {
  const all = (await read<Stored[]>(INDEX, (s) => s.getAll() as IDBRequest<Stored[]>)) ?? [];
  return all.filter((p) => p.owner === owner).map(({ owner: _owner, ...p }) => p);
}

export async function readPhoto(owner: string, id: string): Promise<string | null> {
  const p = await read<Stored | undefined>(INDEX, (s) => s.get(id) as IDBRequest<Stored | undefined>);
  return p?.owner === owner ? read<string>(IMAGES, (s) => s.get(id) as IDBRequest<string>) : null;
}

export async function savePhoto(owner: string, p: { date: IsoDate; pose: Pose }, img: PreparedPhoto): Promise<PhysiquePhoto | null> {
  const photo: PhysiquePhoto = { id: crypto.randomUUID(), ...p, thumb: img.thumb };
  const ok = await write((index, images) => {
    index.put({ ...photo, owner } satisfies Stored);
    images.put(img.full, photo.id);
  });
  if (!ok) return null;
  // Demande à l'appareil de ne pas faire le ménage ici s'il manque de place. Il peut refuser.
  void navigator.storage?.persist?.().catch(() => false);
  return photo;
}

export const deletePhoto = async (owner: string, id: string): Promise<boolean> =>
  (await listPhotos(owner)).some((p) => p.id === id) &&
  write((index, images) => {
    index.delete(id);
    images.delete(id);
  });

/** Efface toutes les photos de ce compte (bouton de Confidentialité, suppression du compte). */
export async function clearPhotos(owner: string): Promise<void> {
  const ids = (await listPhotos(owner)).map((p) => p.id);
  if (!ids.length) return;
  await write((index, images) => {
    for (const id of ids) {
      index.delete(id);
      images.delete(id);
    }
  });
}

/** Prépare une photo choisie : une grande (1 600 px) et une vignette. Null si l'image ne s'ouvre pas. */
export function preparePhoto(file: File): Promise<PreparedPhoto | null> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const end = (r: PreparedPhoto | null) => {
      URL.revokeObjectURL(url);
      resolve(r);
    };
    const img = new Image();
    img.onerror = () => end(null);
    img.onload = () => {
      try {
        const full = shrinkImage(img, 1600, 0.85);
        const thumb = shrinkImage(img, 480, 0.72);
        end(full && thumb ? { full, thumb } : null);
      } catch {
        end(null);
      }
    };
    img.src = url;
  });
}

function toFile(dataUrl: string, name: string): File {
  const raw = atob(dataUrl.slice(dataUrl.indexOf(",") + 1));
  return new File([Uint8Array.from(raw, (c) => c.charCodeAt(0))], name, { type: "image/jpeg" });
}

/** Enregistre une photo hors de l'app : la feuille de partage de l'iPhone (« Enregistrer l'image »), sinon un fichier. */
export async function exportPhoto(dataUrl: string, name: string): Promise<"partage" | "fichier" | "annule"> {
  const file = toFile(dataUrl, name);
  const phone = typeof navigator.canShare === "function" && navigator.canShare({ files: [file] }) && window.matchMedia("(pointer: coarse)").matches;
  if (phone) {
    try {
      await navigator.share({ files: [file] });
      return "partage";
    } catch (e) {
      if ((e as Error).name === "AbortError") return "annule";
    }
  }
  const url = URL.createObjectURL(file);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
  return "fichier";
}
