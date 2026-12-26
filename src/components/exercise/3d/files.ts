import type { Asset, ClipHeader, EquipmentHeader, RigHeader, Sex } from "./pack";
import { BODY_LAYERS } from "@/data/anatomy";
import { unpack } from "./pack";

/** L'adresse porte la version des fichiers (calculée au build) : le navigateur et `sw.js` peuvent les garder sans fin. */
const at = (file: string) => `/3d/${file}?v=${__MEDIA_VERSION__}`;

export const clipUrl = (motion: string, sex: Sex) => at(`clips/${sex}/${motion}.bin`);
export const thumbUrl = (motion: string, sex: Sex) => at(`thumbs/${sex}/${motion}.webp`);
export const skinUrl = (sex: Sex) => at(`skins/${sex}.webp`);
export const bodyUrl = (sex: Sex, layer: string) => at(`body/${sex}/${layer}.webp`);
export const licencesUrl = at("LICENSES.txt");
const rigUrl = (name: string) => at(`rigs/${name}.bin`);
const equipmentUrl = (name: string) => at(`equipment/${name}.bin`);

async function load<H>(url: string, signal?: AbortSignal): Promise<Asset<H>> {
  const r = await fetch(url, { signal });
  // Une adresse inconnue renvoie la page de l'app : ce n'est pas un mouvement.
  if (!r.ok || r.headers.get("content-type")?.includes("text/html")) throw new Error(`${r.status} pour ${url}`);
  return unpack<H>(await r.arrayBuffer());
}

/** Corps et matériel servent à beaucoup de mouvements : un seul chargement. */
const shared = new Map<string, Promise<Asset<unknown>>>();
function once<H>(url: string): Promise<Asset<H>> {
  let asset = shared.get(url);
  if (!asset) {
    asset = load<unknown>(url);
    asset.catch(() => shared.delete(url));
    shared.set(url, asset);
  }
  return asset as Promise<Asset<H>>;
}

export const loadClip = (motion: string, sex: Sex, signal?: AbortSignal) => load<ClipHeader>(clipUrl(motion, sex), signal);
export const loadRig = (name: string) => once<RigHeader>(rigUrl(name));
export const loadEquipment = (name: string) => once<EquipmentHeader>(equipmentUrl(name));

const equipmentOf = (h: ClipHeader) => [h.prop, h.stationary, ...(h.pieces ?? []).map((p) => p[0]), ...(h.rigid ?? [])].filter((x): x is string => !!x);

/** La carte du corps : l'image et ses masques, 150 Ko en tout. */
export const warmBody = (sex: Sex) => Promise.all(["base", ...Object.keys(BODY_LAYERS)].map((layer) => fetch(bodyUrl(sex, layer)))).then(() => {});

/** Charge tout ce qu'un mouvement utilise, pour qu'il s'ouvre ensuite sans réseau (le service worker garde les fichiers). */
export async function warmUp(motion: string, sex: Sex): Promise<void> {
  const { header } = await loadClip(motion, sex);
  await Promise.all([loadRig(header.rig), ...equipmentOf(header).map(loadEquipment), fetch(skinUrl(sex)), fetch(thumbUrl(motion, sex))]);
}
