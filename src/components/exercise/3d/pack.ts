/**
 * Fichiers 3D de `public/3d/`, fabriqués par `scripts/3d/pack.mjs` (le format y est décrit).
 * Le format d'origine est celui de talktofit-3d-exercises (MIT, Mustafa Cihat Aykaş).
 */
export type Sex = "male" | "female";
export type Vec3 = [number, number, number];

export interface Framing {
  center: Vec3;
  from: Vec3;
  height: number;
  width: number;
  /** Taille de la zone marquée, pour une erreur. */
  radius?: number;
}

export interface ClipHeader {
  rig: string;
  fps: number;
  frames: number;
  /** Forme du mouvement → sa suite de poses. `good` est le bon geste. */
  paths: Record<string, string>;
  /** Triangles : le reste du corps, puis un groupe par muscle. */
  counts: number[];
  prop?: string;
  propJoints?: string[];
  stationary?: string;
  /** Machines immobiles : nom, position, rotation. */
  pieces?: [string, number, number, number, number, number, number, number][];
  /** Pièces de machine qui bougent d'un bloc. */
  rigid?: string[];
  parts?: number[][];
  water?: number;
  shadows?: [number, number, number, number][];
  camera: Framing;
  /** Coins de la boîte qui contient tout le mouvement, matériel compris. */
  bounds?: [Vec3, Vec3];
  guides?: Record<string, Framing>;
}

export interface RigHeader {
  joints: string[];
  /** Centre des articulations, au repos. */
  points: Record<string, Vec3>;
}

export interface EquipmentHeader {
  counts: number[];
  colors: number[];
}

type Section = [key: string, kind: "pose" | "real" | "ids" | "mesh", count: number, bytes: number, more: { c?: number; q?: number; o?: number }];
type Numbers = Float32Array | Uint16Array;

export class Asset<H> {
  constructor(
    readonly header: H,
    private readonly arrays: Map<string, Numbers>,
  ) {}
  has(key: string) {
    return this.arrays.has(key);
  }
  floats(key: string): Float32Array {
    return this.get(key) as Float32Array;
  }
  ids(key: string): Uint16Array {
    return this.get(key) as Uint16Array;
  }
  private get(key: string): Numbers {
    const a = this.arrays.get(key);
    if (!a) throw new Error(`Section absente : ${key}`);
    return a;
  }
}

const Q = 8192;
const QR = 32767;

/** Octets faibles puis forts, en zigzag. */
const reader = (bytes: Uint8Array, at: number, n: number) => (i: number) => {
  const z = bytes[at + i]! | (bytes[at + n + i]! << 8);
  return (z >>> 1) ^ -(z & 1);
};

/** Défait la prédiction, canal par canal. Ordre 0 : les valeurs telles quelles. */
function series(read: (i: number) => number, n: number, channels: number, order: number): Int32Array {
  if (!order) return Int32Array.from({ length: n }, (_, i) => read(i));
  const rows = n / channels;
  const out = new Int32Array(n);
  let i = 0;
  for (let c = 0; c < channels; c++) {
    let p = 0;
    let pp = 0;
    for (let t = 0; t < rows; t++) {
      // Écarts gardés modulo 65 536 : le décalage remet la valeur sur 16 bits signés.
      const v = ((read(i++) + (order === 1 || t < 2 ? p : 2 * p - pp)) << 16) >> 16;
      out[t * channels + c] = v;
      pp = p;
      p = v;
    }
  }
  return out;
}

/** Quaternion et position → matrice 3 × 4, ligne par ligne. */
function matrices(v: Int32Array): Float32Array {
  const n = v.length / 7;
  const out = new Float32Array(n * 12);
  for (let i = 0; i < n; i++) {
    const k = 7 * i;
    const l = Math.hypot(v[k]!, v[k + 1]!, v[k + 2]!, v[k + 3]!) || QR;
    const x = v[k]! / l;
    const y = v[k + 1]! / l;
    const z = v[k + 2]! / l;
    const w = v[k + 3]! / l;
    out.set(
      [
        1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w), v[k + 4]! / Q,
        2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w), v[k + 5]! / Q,
        2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y), v[k + 6]! / Q,
      ],
      12 * i,
    );
  }
  return out;
}

/** Lit un fichier déjà décompressé. */
export function readPack<H>(buffer: ArrayBuffer): Asset<H> {
  const bytes = new Uint8Array(buffer);
  const size = new DataView(buffer).getUint32(0, true);
  if (size + 4 > bytes.length) throw new Error("Fichier 3D abîmé");
  const { s, ...header } = JSON.parse(new TextDecoder().decode(bytes.subarray(4, 4 + size))) as { s: Section[] };
  const arrays = new Map<string, Numbers>();
  let at = 4 + size;
  for (const [key, kind, count, length, more] of s) {
    const n = length / 2;
    const read = reader(bytes, at, n);
    if (kind === "pose") arrays.set(key, matrices(series(read, n, n / count, 2)));
    else if (kind === "real") {
      const ints = series(read, n, more.c ?? 1, more.o ?? 2);
      const q = more.q ?? Q;
      arrays.set(key, Float32Array.from(ints, (v) => v / q));
    } else {
      const out = new Uint16Array(n);
      if (kind === "ids") for (let i = 0, p = 0; i < n; i++) out[i] = p += read(i);
      else
        for (let i = 0, top = 0; i < n; i++) {
          out[i] = top - read(i);
          if (out[i] === top) top++;
        }
      arrays.set(key, out);
    }
    at += length;
  }
  return new Asset(header as H, arrays);
}

/** Décompresse (gzip) puis lit. */
export async function unpack<H>(data: ArrayBuffer): Promise<Asset<H>> {
  const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream("gzip"));
  return readPack<H>(await new Response(stream).arrayBuffer());
}
