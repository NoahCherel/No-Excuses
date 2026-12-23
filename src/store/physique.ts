import { create } from "zustand";
import { demoMode } from "@/api/mode";
import { clearPhotos, deletePhoto, listPhotos, savePhoto, type PhysiquePhoto, type PreparedPhoto } from "@/api/physiquePhotos";
import { withMeasure, type Pose } from "@/domain/physique";
import type { IsoDate, Measure } from "@/domain/types";
import { commit, snapshotUndo, toast, useApp } from "./app";
import { accountId } from "./sync";

/** Suivi du physique : mesures (sur le compte) et photos (sur cet appareil seulement). */

/** Enregistre un jour de mesures. `editing` : la ligne corrigée. */
export function saveMeasure(entry: Pick<Measure, "date" | "values">, editing?: string) {
  const { measures } = useApp.getState();
  commit({ measures: withMeasure(measures, entry, editing) }, editing ? "Mesure corrigée." : "Mesure enregistrée.", { ...snapshotUndo(), measures });
}

export function removeMeasure(id: string) {
  const { measures } = useApp.getState();
  commit({ measures: measures.filter((m) => m.id !== id) }, "Mesure supprimée.", { ...snapshotUndo(), measures });
}

/* ---------- Photos ---------- */

/** À qui sont les photos de cet appareil : le compte ouvert, ou la démo. */
export const photoOwner = (): string | null => (demoMode ? "demo" : accountId());

/** Hors de l'état de l'app, qui part au serveur et dans l'export : les photos n'y entrent jamais. */
const usePhotoStore = create<{ owner: string | null; list: PhysiquePhoto[] | null }>(() => ({ owner: null, list: null }));

/** Photos du compte ouvert (null : pas encore lues). */
export const usePhotos = () => usePhotoStore((s) => (s.owner === photoOwner() ? s.list : null));

export async function loadPhotos(): Promise<void> {
  const owner = photoOwner();
  if (!owner) return;
  const list = await listPhotos(owner);
  if (owner === photoOwner()) usePhotoStore.setState({ owner, list });
}

/** Faux si l'appareil n'a pas pu la garder : on ne dit « gardée » que si elle l'est. */
export async function addPhoto(p: { date: IsoDate; pose: Pose }, img: PreparedPhoto): Promise<boolean> {
  const owner = photoOwner();
  if (!owner || !(await savePhoto(owner, p, img))) return false;
  await loadPhotos();
  toast("Photo gardée sur cet appareil.");
  return true;
}

export async function removePhoto(id: string): Promise<void> {
  const owner = photoOwner();
  if (!owner) return;
  const ok = await deletePhoto(owner, id);
  await loadPhotos();
  toast(ok ? "Photo effacée." : "Impossible d'effacer cette photo pour l'instant.");
}

export async function erasePhotos(owner = photoOwner()): Promise<void> {
  if (!owner) return;
  await clearPhotos(owner);
  usePhotoStore.setState({ owner: null, list: null });
}
