import { Matrix4, Quaternion, Vector3 } from "three";
import type { Asset, ClipHeader, RigHeader } from "./pack";

/**
 * Le corps d'un mouvement : place la peau, le matériel et les articulations à un instant donné.
 * Adapté du lecteur de talktofit-3d-exercises (MIT, Mustafa Cihat Aykaş), réduit à notre format et complété des articulations.
 * Ne connaît rien de la scène : se teste sans carte graphique.
 */

/** Part de chaque forme (« good » ou une erreur) dans la pose ; leur somme vaut 1. */
export type Weights = Record<string, number>;

interface Joint {
  name: string;
  /** Centre de rotation. Absent : la matrice se mélange telle quelle. */
  pivot: Vector3 | null;
  rest: Quaternion;
  origin: Vector3;
}

interface Path {
  samples: Float32Array;
  keys: number;
  bar: Float32Array | null;
  parts: Float32Array | null;
  rigid: Float32Array | null;
}

const matrix = new Matrix4();
const qa = new Quaternion();
const qb = new Quaternion();
const va = new Vector3();
const vb = new Vector3();
const scratchV = new Vector3();
const scratch = new Float64Array(12);

type Nums = ArrayLike<number>;

function rotation(m: Nums, k: number, out: Quaternion) {
  matrix.set(m[k]!, m[k + 1]!, m[k + 2]!, 0, m[k + 4]!, m[k + 5]!, m[k + 6]!, 0, m[k + 8]!, m[k + 9]!, m[k + 10]!, 0, 0, 0, 0, 1);
  return out.setFromRotationMatrix(matrix).normalize();
}

function apply(m: Nums, k: number, p: Vector3, out: Vector3) {
  return out.set(
    m[k]! * p.x + m[k + 1]! * p.y + m[k + 2]! * p.z + m[k + 3]!,
    m[k + 4]! * p.x + m[k + 5]! * p.y + m[k + 6]! * p.z + m[k + 7]!,
    m[k + 8]! * p.x + m[k + 9]! * p.y + m[k + 10]! * p.z + m[k + 11]!,
  );
}

/** Mélange autour du centre de l'articulation : un mélange direct de deux matrices amincirait le bras. */
function blend(a: Nums, i: number, b: Nums, j: number, t: number, pivot: Vector3, out: Float64Array, k: number) {
  if (t <= 0 || t >= 1) {
    const [from, at] = t <= 0 ? [a, i] : [b, j];
    for (let c = 0; c < 12; c++) out[k + c] = from[at + c]!;
    return;
  }
  rotation(a, i, qa);
  rotation(b, j, qb);
  apply(a, i, pivot, va);
  apply(b, j, pivot, vb);
  qa.slerp(qb, t);
  va.lerp(vb, t).sub(vb.copy(pivot).applyQuaternion(qa));
  const e = matrix.makeRotationFromQuaternion(qa).elements;
  for (let r = 0; r < 3; r++) {
    out[k + 4 * r] = e[r]!;
    out[k + 4 * r + 1] = e[4 + r]!;
    out[k + 4 * r + 2] = e[8 + r]!;
    out[k + 4 * r + 3] = va.getComponent(r);
  }
}

function makeJoint(name: string, rig: string): Joint {
  const female = rig.endsWith("-female");
  const open = rig.includes("-palm-");
  const height = female ? 1.71 : 1.82;
  const s = name.endsWith("L") ? -1 : 1;
  const at = (x: number, y: number, z: number) => new Vector3(s * x, y, z).multiplyScalar(height);
  const joint: Joint = { name, pivot: null, rest: new Quaternion(), origin: new Vector3() };
  if (name.startsWith("upper")) joint.pivot = female ? at(0.081, 0.795, -0.039) : at(0.106, 0.782, -0.029);
  if (name.startsWith("fore")) joint.pivot = female ? at(0.132, 0.646, -0.035) : at(0.162, 0.641, -0.032);
  if (name.startsWith("grip")) {
    // Les mains sont sculptées dans leur propre repère.
    const along = new Vector3(s * (open ? 0.38 : female ? 0.43 : 0.35), -1, open ? 0.12 : 0.1).normalize();
    const side = new Vector3().crossVectors(along, new Vector3(0, 0, open ? -1 : 1)).normalize();
    joint.rest.setFromRotationMatrix(new Matrix4().makeBasis(side, along, new Vector3().crossVectors(side, along)));
    joint.origin
      .copy(female ? at(0.184, 0.541, 0) : at(0.212, 0.52, -0.004))
      .add(new Vector3(0, 0.09, open ? 0 : 0.015).applyQuaternion(joint.rest));
    joint.pivot = new Vector3();
  }
  return joint;
}

export type JointId = "epaule" | "coude" | "poignet" | "dos" | "cou" | "hanche" | "genou" | "cheville";

/** Articulation visible : son point au repos, et l'os qui le porte. */
const MARKS: [id: JointId, point: string, bone: string][] = [
  ["cou", "neck", "chest"],
  ["dos", "waist", "pelvis"],
  ...(["L", "R"] as const).flatMap((k): [JointId, string, string][] => [
    ["epaule", `shoulder${k}`, `upper${k}`],
    ["coude", `elbow${k}`, `fore0${k}`],
    ["poignet", `wrist${k}`, `fore2${k}`],
    ["hanche", `hip${k}`, "pelvis"],
    ["genou", `knee${k}`, `shin${k}`],
    ["cheville", `ankle${k}`, `foot${k}`],
  ]),
];

export class Skin {
  readonly frames: number;
  /** Sommets de la peau sans couture, trois nombres chacun. */
  readonly points: Float32Array;
  readonly normals: Float32Array;
  /** Pour chaque sommet dessiné, le sommet de la peau dessous. */
  readonly weld: Uint16Array;
  /** Triangles dessinés, groupés par muscle. */
  readonly indices: Uint16Array;
  /** Les mêmes triangles sur la peau sans couture. */
  readonly triangles: Uint16Array;
  readonly bar = new Vector3();
  /** Deux bouts de chaque pièce mobile, six nombres. */
  readonly ends: Float32Array;
  /** Position et rotation de chaque pièce de machine mobile, sept nombres. */
  readonly places: Float32Array;
  readonly propJoints: number[];
  /** Articulations dans la salle, après `pose`. */
  readonly marks: { id: JointId; point: string; at: Vector3 }[];

  private readonly paths = new Map<string, Path>();
  private readonly joints: Joint[];
  private readonly anchors: { bone: number; rest: Vector3 }[];
  private readonly now: Float64Array;
  private readonly spans: Uint16Array;
  private readonly bones: Uint16Array;
  private readonly bind: Float32Array;
  private readonly arm: Uint8Array;
  private readonly rest: Float32Array;
  private readonly real: Float64Array;
  private readonly dual: Float64Array;

  constructor(
    readonly clip: Asset<ClipHeader>,
    rig: Asset<RigHeader>,
  ) {
    const h = clip.header;
    const names = rig.header.joints;
    const n = names.length;
    this.joints = names.map((name) => makeJoint(name, h.rig));
    this.propJoints = (h.propJoints ?? []).map((name) => {
      const index = names.indexOf(name);
      this.joints[index]!.pivot ??= new Vector3();
      return index;
    });
    this.marks = MARKS.map(([id, point]) => ({ id, point, at: new Vector3() }));
    this.anchors = MARKS.map(([, point, bone]) => ({ bone: names.indexOf(bone), rest: new Vector3(...rig.header.points[point]!) }));
    this.now = new Float64Array(n * 12);
    this.real = new Float64Array(n * 4);
    this.dual = new Float64Array(n * 4);
    this.frames = h.frames;
    const moving = (h.parts ?? []).filter((p) => p.length === 4).length;
    this.ends = new Float32Array(moving * 6);
    this.places = new Float32Array((h.rigid ?? []).length * 7);
    for (const [mode, key] of Object.entries(h.paths)) {
      const samples = clip.floats(key);
      this.paths.set(mode, {
        samples,
        keys: samples.length / (12 * n),
        bar: h.prop && !h.propJoints ? clip.floats(`${key}Bar`) : null,
        parts: moving ? clip.floats(`${key}Parts`) : null,
        rigid: h.rigid?.length ? clip.floats(`${key}Rigid`) : null,
      });
    }

    this.spans = rig.ids("spans");
    this.bones = rig.ids("bones");
    this.weld = rig.ids("weld");
    // Une copie : le corps est partagé par tous les exercices, et la correction des mains s'écrit dedans plus bas.
    this.rest = rig.floats("rest").slice();
    const weights = rig.floats("weights");
    const shift = rig.floats("shift");
    const odd = new Map(Array.from(rig.ids("odd"), (k, i) => [k, i]));
    const count = this.spans.length;
    this.points = new Float32Array(count * 3);
    this.normals = new Float32Array(count * 3);
    this.arm = new Uint8Array(count);
    this.bind = new Float32Array(weights.length * 4);
    // Chaque sommet dans le repère de chacun de ses os, déjà multiplié par le poids de l'os.
    for (let i = 0, c = 0; i < count; i++) {
      let total = 0;
      for (let j = 0; j < this.spans[i]!; j++) total += weights[c + j]!;
      vb.set(0, 0, 0);
      for (let j = 0; j < this.spans[i]!; j++, c++) {
        const joint = this.joints[this.bones[c]!]!;
        const w = weights[c]! / total;
        va.fromArray(this.rest, 3 * i);
        const o = odd.get(c);
        if (o !== undefined) va.add(scratchV.fromArray(shift, 3 * o));
        vb.addScaledVector(va, w);
        va.sub(joint.origin).applyQuaternion(qa.copy(joint.rest).conjugate()).multiplyScalar(w).toArray(this.bind, 4 * c);
        this.bind[4 * c + 3] = w;
        if (this.spans[i]! > 1 && w > 0 && /^(upper|fore)/.test(joint.name)) this.arm[i] = 1;
      }
      vb.toArray(this.rest, 3 * i);
    }

    const source = rig.ids("indices");
    const faces = clip.ids("faces");
    const used = new Set(faces);
    const order: number[] = [];
    for (let f = 0; f < source.length / 3; f++) if (!used.has(f)) order.push(f);
    order.push(...faces);
    this.indices = new Uint16Array(source.length);
    order.forEach((f, i) => this.indices.set(source.subarray(3 * f, 3 * f + 3), 3 * i));
    this.triangles = this.indices.map((i) => this.weld[i]!);
  }

  /** L'erreur « tempo » est le bon geste, fait deux fois trop vite. */
  get rushes() {
    return this.clip.header.paths.tempo === "good";
  }

  pose(frame: number, weights: Weights = { good: 1 }) {
    const { joints, now, ends, places } = this;
    const n = joints.length;
    now.fill(0);
    ends.fill(0);
    places.fill(0);
    this.bar.set(0, 0, 0);
    let total = 0;
    for (const [mode, weight] of Object.entries(weights)) {
      if (!(weight > 0)) continue;
      const path = this.paths.get(mode) ?? this.paths.get("good")!;
      const x = (frame / this.frames) * (path.keys - 1);
      const key = Math.min(Math.floor(x), path.keys - 2);
      const t = x - key;
      for (let i = 0; i < n; i++) {
        const a = 12 * (n * key + i);
        const b = a + 12 * n;
        const k = 12 * i;
        const pivot = joints[i]!.pivot;
        if (pivot && total === 0) blend(path.samples, a, path.samples, b, t, pivot, now, k);
        else if (pivot) {
          blend(path.samples, a, path.samples, b, t, pivot, scratch, 0);
          blend(now, k, scratch, 0, weight / (total + weight), pivot, now, k);
        } else for (let c = 0; c < 12; c++) now[k + c]! += weight * (path.samples[a + c]! + t * (path.samples[b + c]! - path.samples[a + c]!));
      }
      total += weight;
      if (path.bar) {
        va.fromArray(path.bar, 3 * key).lerp(vb.fromArray(path.bar, 3 * key + 3), t);
        this.bar.addScaledVector(va, weight);
      }
      if (path.parts) mix(path.parts, key, t, weight, ends);
      if (path.rigid) mix(path.rigid, key, t, weight, places);
    }
    this.anchors.forEach((a, i) => apply(now, 12 * a.bone, a.rest, this.marks[i]!.at));
    this.bend();
    this.shade();
  }

  /** Où une main tient son haltère. */
  hold(joint: number, position: Vector3, turn: Quaternion) {
    const k = 12 * joint;
    position.set(this.now[k + 3]!, this.now[k + 7]!, this.now[k + 11]!);
    rotation(this.now, k, turn);
  }

  /** Angle d'une articulation, en degrés : 180 pour un membre tendu. */
  angle(point: string): number | null {
    const at = (name: string) => this.marks.find((m) => m.point === name)?.at;
    const k = point.slice(-1);
    const [a, b, c] =
      point.startsWith("knee") ? [`hip${k}`, point, `ankle${k}`]
      : point.startsWith("elbow") ? [`shoulder${k}`, point, `wrist${k}`]
      : point.startsWith("hip") ? ["neck", point, `knee${k}`]
      : point.startsWith("shoulder") ? ["waist", point, `elbow${k}`]
      : [];
    const [p, q, r] = [at(a ?? ""), at(b ?? ""), at(c ?? "")];
    if (!p || !q || !r) return null;
    return Math.round((va.copy(p).sub(q).angleTo(vb.copy(r).sub(q)) * 180) / Math.PI);
  }

  private bend() {
    const { joints, now, real, dual, spans, bones, bind, arm, rest, points } = this;
    for (let i = 0; i < joints.length; i++) {
      const k = 12 * i;
      rotation(now, k, qa).multiply(qb.copy(joints[i]!.rest).conjugate());
      va.set(now[k + 3]!, now[k + 7]!, now[k + 11]!).sub(vb.copy(joints[i]!.origin).applyQuaternion(qa));
      qa.toArray(real, 4 * i);
      qb.set(va.x / 2, va.y / 2, va.z / 2, 0).multiply(qa).toArray(dual, 4 * i);
    }
    for (let i = 0, c = 0; i < spans.length; i++) {
      const end = c + spans[i]!;
      let x = 0;
      let y = 0;
      let z = 0;
      if (arm[i]) {
        // Quaternions duaux : l'épaule et le coude restent ronds.
        let rx = 0, ry = 0, rz = 0, rw = 0, dx = 0, dy = 0, dz = 0, dw = 0;
        for (; c < end; c++) {
          const b = 4 * bones[c]!;
          let w = bind[4 * c + 3]!;
          if (rx * real[b]! + ry * real[b + 1]! + rz * real[b + 2]! + rw * real[b + 3]! < 0) w = -w;
          rx += w * real[b]!;
          ry += w * real[b + 1]!;
          rz += w * real[b + 2]!;
          rw += w * real[b + 3]!;
          dx += w * dual[b]!;
          dy += w * dual[b + 1]!;
          dz += w * dual[b + 2]!;
          dw += w * dual[b + 3]!;
        }
        const l = Math.hypot(rx, ry, rz, rw) || 1;
        qa.set(rx / l, ry / l, rz / l, rw / l);
        va.fromArray(rest, 3 * i).applyQuaternion(qa);
        qb.set(dx / l, dy / l, dz / l, dw / l).multiply(qa.conjugate());
        x = va.x + 2 * qb.x;
        y = va.y + 2 * qb.y;
        z = va.z + 2 * qb.z;
      } else {
        for (; c < end; c++) {
          const k = 12 * bones[c]!;
          const bx = bind[4 * c]!;
          const by = bind[4 * c + 1]!;
          const bz = bind[4 * c + 2]!;
          const w = bind[4 * c + 3]!;
          x += now[k]! * bx + now[k + 1]! * by + now[k + 2]! * bz + now[k + 3]! * w;
          y += now[k + 4]! * bx + now[k + 5]! * by + now[k + 6]! * bz + now[k + 7]! * w;
          z += now[k + 8]! * bx + now[k + 9]! * by + now[k + 10]! * bz + now[k + 11]! * w;
        }
      }
      points[3 * i] = x;
      points[3 * i + 1] = y;
      points[3 * i + 2] = z;
    }
  }

  private shade() {
    const { points: p, normals: n, triangles } = this;
    n.fill(0);
    for (let i = 0; i < triangles.length; i += 3) {
      const a = 3 * triangles[i]!;
      const b = 3 * triangles[i + 1]!;
      const c = 3 * triangles[i + 2]!;
      const ux = p[b]! - p[a]!, uy = p[b + 1]! - p[a + 1]!, uz = p[b + 2]! - p[a + 2]!;
      const vx = p[c]! - p[a]!, vy = p[c + 1]! - p[a + 1]!, vz = p[c + 2]! - p[a + 2]!;
      const x = uy * vz - uz * vy;
      const y = uz * vx - ux * vz;
      const z = ux * vy - uy * vx;
      n[a]! += x; n[a + 1]! += y; n[a + 2]! += z;
      n[b]! += x; n[b + 1]! += y; n[b + 2]! += z;
      n[c]! += x; n[c + 1]! += y; n[c + 2]! += z;
    }
    for (let i = 0; i < n.length; i += 3) {
      const l = Math.sqrt(n[i]! * n[i]! + n[i + 1]! * n[i + 1]! + n[i + 2]! * n[i + 2]!) || 1;
      n[i]! /= l;
      n[i + 1]! /= l;
      n[i + 2]! /= l;
    }
  }
}

/** Ajoute à `out` la ligne `key` d'un tableau, mêlée à la suivante. */
function mix(from: Float32Array, key: number, t: number, weight: number, out: Float32Array) {
  const start = out.length * key;
  for (let c = 0; c < out.length; c++) {
    const a = from[start + c]!;
    out[c]! += weight * (a + t * (from[start + out.length + c]! - a));
  }
}
