/**
 * Copie locale du compte (IndexedDB) : l'app s'ouvre dessus sans réseau, à la salle par exemple.
 * Tout échec est silencieux : sans copie, l'app charge simplement depuis le serveur.
 */
const DB = "no-excuses";
const STORE = "compte";
const KEY = "etat";

function open(): Promise<IDBDatabase | null> {
  return new Promise((resolve) => {
    try {
      if (typeof indexedDB === "undefined") return resolve(null);
      const req = indexedDB.open(DB, 1);
      req.onupgradeneeded = () => req.result.createObjectStore(STORE);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function run<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T | null> {
  const db = await open();
  if (!db) return null;
  return new Promise<T | null>((resolve) => {
    try {
      const req = fn(db.transaction(STORE, mode).objectStore(STORE));
      req.onsuccess = () => resolve(req.result ?? null);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  }).finally(() => db.close());
}

export const readCache = <T>() => run<T>("readonly", (s) => s.get(KEY) as IDBRequest<T>);
export const writeCache = (value: unknown) => run("readwrite", (s) => s.put(value, KEY));
export const clearCache = () => run("readwrite", (s) => s.delete(KEY));
