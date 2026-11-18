import type { Session } from "./types";

/**
 * Vérification de présence optionnelle (GPS 150 m et preuve photo).
 * Les coordonnées restent strictement sur l'appareil : seul le résultat (« à la salle » / « hors zone »)
 * est conservé sur la séance.
 */

export interface Coords {
  lat: number;
  lng: number;
}

const EARTH_RADIUS_M = 6_371_000;
const toRad = (deg: number) => (deg * Math.PI) / 180;

/** Distance en mètres entre deux coordonnées GPS (formule de Haversine). */
export function distanceMeters(a: Coords, b: Coords): number {
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const s1 = Math.sin(dLat / 2);
  const s2 = Math.sin(dLng / 2);
  const h = s1 * s1 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * s2 * s2;
  return Math.round(2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(h))));
}

/** Vérifie si la position se trouve dans le rayon autorisé autour de la salle (150 m par défaut). */
export function checkGymProximity(pos: Coords, gym: Coords, radiusMeters = 150): "a_la_salle" | "hors_zone" {
  return distanceMeters(pos, gym) <= radiusMeters ? "a_la_salle" : "hors_zone";
}

/** Un fichier modifié il y a plus de 2 minutes est considéré comme importé de la galerie. */
export function isPhotoImported(lastModifiedMs: number, nowMs = Date.now()): boolean {
  if (!Number.isFinite(lastModifiedMs) || lastModifiedMs <= 0) return false;
  return nowMs - lastModifiedMs > 120_000;
}

export function gpsProofLabel(status?: Session["gpsStatus"]): string | null {
  if (status === "a_la_salle") return "à la salle (GPS)";
  if (status === "hors_zone") return "hors zone (validée sans preuve GPS)";
  if (status === "indisponible") return "position indisponible";
  return null;
}

export function photoProofLabel(proof?: Session["photoProof"]): string | null {
  if (!proof) return null;
  return proof.imported ? "photo importée" : "photo prise sur place";
}
