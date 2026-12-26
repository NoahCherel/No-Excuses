/**
 * Prépare les mouvements 3D pour l'app : node scripts/3d/pack.mjs <copie de talktofit-3d-exercises> [identifiant…]
 *
 * Entrée : le dossier `data` du dépôt d'origine (docs/FORMAT.md chez eux). Sortie : `public/3d/` (mouvements, corps, matériel)
 * et `src/data/motions.json` (muscles, erreurs, articulations de chaque mouvement).
 *
 * Chaque fichier est un gzip de : longueur de l'en-tête (uint32), en-tête JSON, puis des entiers 16 bits prédits et séparés en
 * octets faibles et forts. Les matrices deviennent un quaternion et une position : 160 Ko tombent à une quinzaine.
 * Le décodage est dans `src/components/exercise/3d/pack.ts` ; toute évolution du format se fait des deux côtés, avec un nouveau
 * numéro de version (VERSION), car les fichiers sont gardés longtemps par le téléphone.
 */
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { sculpt } from "./sculpt.mjs";

const [src, ...only] = process.argv.slice(2);
if (!src) throw new Error("Chemin du dépôt talktofit-3d-exercises manquant");
const DATA = path.join(src, "data");
const OUT = "public/3d";
const Q = 8192; // positions : un huitième de millimètre
const QR = 32767; // rotations

const zig = (v) => (v << 1) ^ (v >> 31);
/** Entiers 16 bits en zigzag, octets faibles puis octets forts : le gzip y gagne beaucoup. */
function bytes(ints) {
  const n = ints.length;
  const out = Buffer.alloc(n * 2);
  for (let i = 0; i < n; i++) {
    const z = zig(ints[i]);
    if (z < 0 || z > 65535) throw new Error(`Valeur hors limites : ${ints[i]}`);
    out[i] = z & 255;
    out[n + i] = z >> 8;
  }
  return out;
}
/** Les écarts sont gardés modulo 65 536 : une secousse ne déborde pas, tant que la valeur tient sur 16 bits. */
const wrap = (v) => ((v + 32768) & 65535) - 32768;
/** Suite de valeurs par canal, prédites par la droite des deux précédentes. */
function series(values, channels, order = 2) {
  const rows = values.length / channels;
  const out = [];
  for (let c = 0; c < channels; c++) {
    let p = 0;
    let pp = 0;
    for (let t = 0; t < rows; t++) {
      const v = values[t * channels + c];
      if (v !== wrap(v)) throw new Error(`Valeur hors limites : ${v}`);
      out.push(wrap(v - (order === 1 || t < 2 ? p : 2 * p - pp)));
      pp = p;
      p = v;
    }
  }
  return out;
}
const delta = (a) => {
  let p = 0;
  return Array.from(a, (v) => {
    const d = wrap(v - p);
    p = v;
    return d;
  });
};
const quant = (a, q = Q) => Array.from(a, (v) => Math.round(v * q));

function write(file, header, sections) {
  const s = [];
  const blobs = [];
  for (const [key, kind, count, data, more = {}] of sections) {
    s.push([key, kind, count, data.length, more]);
    blobs.push(data);
  }
  const text = Buffer.from(JSON.stringify({ ...header, s }));
  const head = Buffer.alloc(4);
  head.writeUInt32LE(text.length);
  const out = zlib.gzipSync(Buffer.concat([head, text, ...blobs]), { level: 9 });
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, out);
  return out.length;
}

const slice = (buf, start, [o, n], T) => new T(buf.buffer.slice(buf.byteOffset + start + o, buf.byteOffset + start + o + n));
const readJson = (f) => JSON.parse(fs.readFileSync(f, "utf8"));

/* ---------- Petite algèbre ---------- */
function quatOf(m, k) {
  const [a, b, c, , d, e, f, , g, h, i] = m.subarray(k, k + 11);
  const t = a + e + i;
  let q;
  if (t > 0) {
    const s = Math.sqrt(t + 1) * 2;
    q = [(h - f) / s, (c - g) / s, (d - b) / s, s / 4];
  } else if (a > e && a > i) {
    const s = Math.sqrt(1 + a - e - i) * 2;
    q = [s / 4, (b + d) / s, (c + g) / s, (h - f) / s];
  } else if (e > i) {
    const s = Math.sqrt(1 + e - a - i) * 2;
    q = [(b + d) / s, s / 4, (f + h) / s, (c - g) / s];
  } else {
    const s = Math.sqrt(1 + i - a - e) * 2;
    q = [(c + g) / s, (f + h) / s, s / 4, (d - b) / s];
  }
  const l = Math.hypot(...q);
  return q.map((x) => x / l);
}
const mul = (a, b) => [
  a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
  a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
  a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
  a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
];
const conj = (q) => [-q[0], -q[1], -q[2], q[3]];
const angle = (a, b) => (2 * Math.acos(Math.min(1, Math.abs(a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3]))) * 180) / Math.PI;

/** Articulation : le segment qui bouge, et celui sur lequel il tourne. */
const JOINTS = [
  ["epaule", "upper", "chest"],
  ["coude", "fore0", "upper"],
  ["poignet", "grip", "fore2"],
  ["dos", "chest", "pelvis"],
  ["cou", "head", "chest"],
  ["hanche", "thigh", "pelvis"],
  ["genou", "shin", "thigh"],
  ["cheville", "foot", "shin"],
];
/** Amplitude de chaque articulation sur le bon geste, en degrés : le plus grand écart entre deux moments du mouvement. */
function ranges(joints, quats, keys) {
  const out = {};
  const at = (name, t) => quats[t * joints.length + joints.indexOf(name)];
  for (const [label, child, parent] of JOINTS) {
    let best = 0;
    for (const side of ["L", "R"]) {
      const c = joints.includes(child) ? child : child + side;
      const p = joints.includes(parent) ? parent : parent + side;
      const rel = Array.from({ length: keys }, (_, t) => mul(conj(at(p, t)), at(c, t)));
      const step = Math.max(1, Math.floor(keys / 40));
      for (let i = 0; i < keys; i += step) for (let j = i + step; j < keys; j += step) best = Math.max(best, angle(rel[i], rel[j]));
    }
    out[label] = Math.round(best);
  }
  return out;
}

/* ---------- Mouvements ---------- */
const rigs = {};
const rigOf = (name) => (rigs[name] ??= readJson(path.join(DATA, "rigs", `${name}.json`)));

function packClip(id, sex) {
  const b = fs.readFileSync(path.join(DATA, "clips", `${id}-${sex}.bin`));
  if (b.toString("latin1", 0, 4) !== "TTF1") throw new Error(`${id} : format inconnu`);
  const start = b.readUInt32LE(4);
  const h = JSON.parse(b.subarray(8, start).toString().trim());
  if (h.offsets || h.timings || h.overheadSwitch) throw new Error(`${id} : forme de mouvement non prise en charge`);
  const { joints } = rigOf(h.rig);
  const poses = new Set(Object.values(h.paths));
  const sections = [];
  let rom;
  for (const [key, span] of Object.entries(h.layout)) {
    if (poses.has(key)) {
      const m = slice(b, start, span, Float32Array);
      const keys = m.length / (12 * joints.length);
      const quats = [];
      const flat = [];
      for (let t = 0; t < keys; t++) {
        for (let j = 0; j < joints.length; j++) {
          const k = 12 * (t * joints.length + j);
          let q = quatOf(m, k);
          const before = t ? quats[(t - 1) * joints.length + j] : [0, 0, 0, 1];
          if (q.reduce((s, x, i) => s + x * before[i], 0) < 0) q = q.map((x) => -x);
          quats.push(q);
          flat.push(...q.map((x) => Math.round(x * QR * 0.5)), ...[3, 7, 11].map((i) => Math.round(m[k + i] * Q)));
        }
      }
      if (key === "good") rom = ranges(joints, quats, keys);
      sections.push([key, "pose", keys, bytes(series(flat, 7 * joints.length))]);
    } else if (key === "depth") {
      const d = slice(b, start, span, Float32Array);
      if (d.some((v, i) => Math.abs(v - i / d.length) > 1e-4)) throw new Error(`${id} : cadence inattendue`);
      h.frames = d.length;
    } else if (key === "faces" || /[LR]$/.test(key)) {
      const a = slice(b, start, span, Uint16Array);
      sections.push([key, "ids", a.length, bytes(delta(a))]);
    } else {
      const a = slice(b, start, span, Float32Array);
      const keys = [...poses].find((p) => key.startsWith(p) && ["Bar", "Parts", "Rigid"].includes(key.slice(p.length)));
      if (!keys) throw new Error(`${id} : section inconnue ${key}`);
      const rows = sections.find((s) => s[0] === keys)?.[2] ?? slice(b, start, h.layout[keys], Float32Array).length / (12 * joints.length);
      sections.push([key, "real", a.length, bytes(series(quant(a), a.length / rows)), { c: a.length / rows }]);
    }
  }
  const { layout, rigHash, steps, colors, ...head } = h;
  void [layout, rigHash, steps, colors];
  const equipment = [h.prop, h.stationary, ...(h.pieces ?? []).map((p) => p[0]), ...(h.rigid ?? [])].filter(Boolean);
  return { size: write(path.join(OUT, "clips", sex, `${id}.bin`), head, sections), rom, equipment, frames: h.frames };
}

/* ---------- Matériel et corps ---------- */
function packEquipment(name) {
  const h = readJson(path.join(DATA, "equipment", `${name}.json`));
  const b = fs.readFileSync(path.join(DATA, "equipment", `${name}.bin`));
  const pos = slice(b, 0, h.layout.positions, Float32Array);
  const nor = slice(b, 0, h.layout.normals, Float32Array);
  const ind = slice(b, 0, h.layout.indices, Uint16Array);
  // Sommets regroupés dans l'ordre des triangles, les doublons (même place, même normale) fusionnés.
  const seen = new Map();
  const order = [];
  const next = Array.from(ind, (i) => {
    const key = [0, 1, 2].map((c) => Math.round(pos[3 * i + c] * 4096)).join() + "|" + [0, 1, 2].map((c) => Math.round(nor[3 * i + c] * 60)).join();
    if (!seen.has(key)) {
      seen.set(key, order.length);
      order.push(i);
    }
    return seen.get(key);
  });
  const counts = [];
  const tris = [];
  let at = 0;
  for (const n of h.counts) {
    let kept = 0;
    for (let i = at; i < at + n; i += 3) {
      const [x, y, z] = [next[i], next[i + 1], next[i + 2]];
      if (x === y || y === z || x === z) continue;
      tris.push(x, y, z);
      kept += 3;
    }
    counts.push(kept);
    at += n;
  }
  const P = order.flatMap((i) => [0, 1, 2].map((c) => Math.round(pos[3 * i + c] * 4096)));
  const N = order.flatMap((i) => [0, 1, 2].map((c) => Math.round(nor[3 * i + c] * 120)));
  let top = 0;
  const T = tris.map((v) => {
    const d = top - v;
    if (v === top) top++;
    return d;
  });
  return write(path.join(OUT, "equipment", `${name}.bin`), { counts, colors: h.colors }, [
    ["positions", "real", P.length, bytes(series(P, 3, 1)), { c: 3, q: 4096, o: 1 }],
    ["normals", "real", N.length, bytes(series(N, 3, 1)), { c: 3, q: 120, o: 1 }],
    ["indices", "mesh", T.length, bytes(T)],
  ]);
}

/** Repère d'une main au repos (voir `makeJoint`, `src/components/exercise/3d/skin.ts`) : les autres os partagent celui du corps. */
function restOf(name, rig) {
  if (!name.startsWith("grip")) return { q: [0, 0, 0, 1], o: [0, 0, 0] };
  const female = rig.endsWith("-female");
  const open = rig.includes("-palm-");
  const height = female ? 1.71 : 1.82;
  const s = name.endsWith("L") ? -1 : 1;
  const unit = (v) => v.map((x) => x / Math.hypot(...v));
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const along = unit([s * (open ? 0.38 : female ? 0.43 : 0.35), -1, open ? 0.12 : 0.1]);
  const side = unit(cross(along, [0, 0, open ? -1 : 1]));
  const deep = cross(side, along);
  const q = quatOf(Float64Array.from([side[0], along[0], deep[0], 0, side[1], along[1], deep[1], 0, side[2], along[2], deep[2], 0]), 0);
  const at = (female ? [0.184, 0.541, 0] : [0.212, 0.52, -0.004]).map((x, i) => (i ? 1 : s) * x * height);
  return { q, o: turn(q, [0, 0.09, open ? 0 : 0.015]).map((x, i) => x + at[i]) };
}
const turn = (q, v) => mul(mul(q, [...v, 0]), conj(q)).slice(0, 3);

/** Peau : une position au repos par sommet et un poids par os, au lieu d'une position par os. */
function packRig(name, points) {
  const h = rigOf(name);
  const b = fs.readFileSync(path.join(DATA, "rigs", `${name}.bin`));
  const get = (k, T) => slice(b, 0, h.layout[k], T);
  const [bind, spans, bones, uv] = [get("bind", Float32Array), get("spans", Uint8Array), get("bones", Uint8Array), get("uv", Uint16Array)];
  const frames = h.joints.map((j) => restOf(j, name));
  const rest = [];
  const weights = [];
  // Au poignet, la main et l'avant-bras ne placent pas la peau au même endroit : l'écart est gardé à part.
  const odd = [];
  const shift = [];
  for (let i = 0, c = 0; i < spans.length; i++) {
    const at = [];
    for (let j = 0; j < spans[i]; j++, c++) {
      const w = bind[4 * c + 3];
      weights.push(Math.round(w * 4096));
      if (w > 0.002) at.push([w, turn(frames[bones[c]].q, [0, 1, 2].map((k) => bind[4 * c + k] / w)).map((x, k) => x + frames[bones[c]].o[k]), c]);
    }
    const best = at.sort((x, y) => y[0] - x[0])[0][1];
    for (const [w, p, k] of at) {
      const d = p.map((x, i) => x - best[i]);
      if (w * Math.hypot(...d) < 0.0002) continue;
      odd.push(k);
      shift.push(...d.map((x) => Math.round(x * 16384)));
    }
    rest.push(...best);
  }
  const weld = get("weld", Uint16Array);
  const skin = sculpt(rest, get("indices", Uint16Array).map((i) => weld[i]), name.endsWith("-female") ? "female" : "male").map((x) => Math.round(x * 16384));
  return write(path.join(OUT, "rigs", `${name}.bin`), { joints: h.joints, points }, [
    ["weld", "ids", weld.length, bytes(delta(weld))],
    ["uv", "real", uv.length, bytes(series(Array.from(uv, (v) => v >> 4), 2, 1)), { c: 2, q: 4095, o: 1 }],
    ["indices", "ids", get("indices", Uint16Array).length, bytes(delta(get("indices", Uint16Array)))],
    ["spans", "ids", spans.length, bytes(delta(spans))],
    ["bones", "ids", bones.length, bytes(delta(bones))],
    ["rest", "real", skin.length, bytes(series(skin, 3, 1)), { c: 3, q: 16384, o: 1 }],
    ["weights", "real", weights.length, bytes(weights), { q: 4096, o: 0 }],
    ["odd", "ids", odd.length, bytes(delta(Uint16Array.from(odd)))],
    ["shift", "real", shift.length, bytes(shift), { q: 16384, o: 0 }],
  ]);
}

/* ---------- Tout ---------- */
const catalog = readJson(path.join(DATA, "catalog.json")).filter((e) => !only.length || only.includes(e.id));
const points = readJson(path.join("scripts/3d", "points.json"));
/** Erreurs héritées d'un mouvement voisin, mais qui n'ont pas de sens ici. */
const OFF = {
  "adductor-ball-squeeze": ["back", "squat", "over"],
  "barbell-push-press": ["back"],
  "barbell-overhead-squat": ["back", "stiff"],
  "side-lying-hip-adduction": ["side"],
  "stomach-vacuum": ["neck", "half"],
};
const equipment = new Set();
const total = { clips: 0, equipment: 0, rigs: 0 };
const known = fs.existsSync("src/data/motions.json") ? readJson("src/data/motions.json") : {};
const motions = only.length ? known : {};
for (const e of catalog) {
  let info;
  for (const sex of ["male", "female"]) {
    if (!fs.existsSync(path.join(DATA, "clips", `${e.id}-${sex}.bin`))) continue;
    const r = packClip(e.id, sex);
    total.clips += r.size;
    r.equipment.forEach((q) => equipment.add(q));
    info ??= r;
  }
  // Le corps debout de la carte des muscles : rendu par `render.mjs body`, pas proposé comme exercice.
  if (!info || e.id === "anatomy") continue;
  motions[e.id] = {
    m: e.muscles.map((m) => [m.name, m.share]),
    e: e.mistakes.filter((m) => !OFF[e.id]?.includes(m.id)).map((m) => [m.id, m.region, m.label]),
    j: Object.entries(info.rom).filter(([, d]) => d >= 12).sort((a, b) => b[1] - a[1]),
    s: Math.round((info.frames / e.fps) * 10) / 10,
    // Côté de la caméra, choisi par `render.mjs views`.
    ...(known[e.id]?.v === undefined ? {} : { v: known[e.id].v }),
  };
}
for (const name of equipment) total.equipment += packEquipment(name);
for (const f of fs.readdirSync(path.join(DATA, "rigs")).filter((x) => x.endsWith(".json"))) {
  const name = f.replace(".json", "");
  total.rigs += packRig(name, points[name.endsWith("female") ? "female" : "male"]);
}
fs.mkdirSync(path.join(OUT, "skins"), { recursive: true });
fs.writeFileSync("src/data/motions.json", `{\n${Object.keys(motions).sort().map((k) => `${JSON.stringify(k)}:${JSON.stringify(motions[k])}`).join(",\n")}\n}\n`);
console.log(catalog.length, "mouvements", equipment.size, "équipements", Object.fromEntries(Object.entries(total).map(([k, v]) => [k, `${(v / 1e6).toFixed(1)} Mo`])));
