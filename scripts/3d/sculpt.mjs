/**
 * Retouche du corps au repos, appliquée par `pack.mjs` : le modèle d'origine a des fesses en ballon, un sillon profond et un
 * entrejambe marqué, comme un corps nu. Ici le bassin devient celui d'un mannequin : moins de volume, aucun détail.
 * Le maillage, les poids et les couleurs de muscles ne changent pas : seuls des sommets du bassin et de la poitrine se déplacent.
 */
const smooth = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
/** Vaut 1 entre b et c, 0 avant a et après d. */
const band = (a, b, c, d, x) => smooth(a, b, x) * (1 - smooth(c, d, x));

/** `keep` : part gardée du volume des fesses, au-delà du plan `back` (mètres). `top` : où s'arrête le lissage, en part de la
 * taille (plus haut chez la femme, dont le modèle porte une bande autour des hanches). `tip` : la pointe du sein droit, à effacer. */
const SHAPE = {
  male: { height: 1.82, back: -0.052, keep: 0.8, top: [0.55, 0.585], tip: [0.131, 1.32, 0.136] },
  female: { height: 1.71, back: -0.05, keep: 0.74, top: [0.585, 0.625], tip: [0.0985, 1.264, 0.133] },
};

const REACH = 0.02;
const gap = (p, i, j) => Math.hypot(p[3 * i] - p[3 * j], p[3 * i + 1] - p[3 * j + 1], p[3 * i + 2] - p[3 * j + 2]);

/** Chaque sommet de `zone` va vers la moyenne de ses voisins, autant que son masque le permet. */
function relax(p, near, zone, mask, rounds) {
  for (let r = 0; r < rounds; r++) {
    const before = p.slice();
    for (const i of zone)
      for (let k = 0; k < 3; k++) {
        let s = 0;
        for (const j of near[i]) s += before[3 * j + k];
        p[3 * i + k] += 0.6 * mask[i] * (s / near[i].size - before[3 * i + k]);
      }
  }
}

/** `rest` : x, y, z par sommet, en mètres. `triangles` : sur la peau sans couture. Rend de nouvelles positions. */
export function sculpt(rest, triangles, sex) {
  const { height, back, keep, top, tip } = SHAPE[sex];
  const p = Float64Array.from(rest);
  const n = p.length / 3;
  const at = (i) => [Math.abs(p[3 * i]), p[3 * i + 1] / height, p[3 * i + 2]];
  const near = Array.from({ length: n }, () => new Set());
  for (let t = 0; t < triangles.length; t += 3)
    for (const [a, b] of [[0, 1], [1, 2], [2, 0]]) {
      near[triangles[t + a]].add(triangles[t + b]);
      near[triangles[t + b]].add(triangles[t + a]);
    }
  /** Sommets où le poids compte, et ce poids. */
  const zoneOf = (weight) => {
    const mask = Float64Array.from({ length: n }, (_, i) => weight(...at(i), i));
    return [mask.reduce((l, w, i) => (w > 0.001 && near[i].size ? [...l, i] : l), []), mask];
  };

  // 1. Le volume des fesses, ramené vers le bassin.
  for (let i = 0; i < n; i++) {
    const [x, y, z] = at(i);
    if (z >= back) continue;
    p[3 * i + 2] = back + (z - back) * (1 - (1 - keep) * band(0.43, 0.49, 0.54, 0.6, y) * (1 - smooth(0.15, 0.21, x)));
  }

  // 2. Le sillon, comblé jusqu'à la hauteur des fesses, tranche par tranche.
  const slice = 0.006;
  const hull = new Map();
  for (let i = 0; i < n; i++) {
    const [x, y, z] = at(i);
    if (x < 0.04 || x > 0.1 || z > back) continue;
    const k = Math.round(y / slice);
    for (const j of [k - 1, k, k + 1]) hull.set(j, Math.min(hull.get(j) ?? 0, z));
  }
  for (let i = 0; i < n; i++) {
    const [x, y, z] = at(i);
    if (z > -0.02) continue;
    const w = 0.85 * band(0.465, 0.495, 0.54, 0.575, y) * (1 - smooth(0.03, 0.07, x)) * smooth(0.02, 0.06, -z);
    const edge = hull.get(Math.round(y / slice));
    if (w > 0 && edge < z) p[3 * i + 2] += w * (edge - z);
  }

  // 3. Le sillon, le pli sous la fesse et l'entrejambe, lissés ; puis la pointe des seins.
  relax(p, near, ...zoneOf((x, y, z) => {
    const rear = band(0.44, 0.475, ...top, y) * (1 - smooth(0.14, 0.2, x)) * (1 - smooth(-0.04, -0.01, z));
    const crotch = band(0.4, 0.44, 0.5, 0.535, y) * (1 - smooth(0.045, 0.085, x));
    return Math.max(rear, crotch);
  }), 40);
  relax(p, near, ...zoneOf((x, y, z) => 1 - smooth(0.018, 0.04, Math.hypot(x - tip[0], y * height - tip[1], z - tip[2]))), 120);

  // 4. La peau est faite de plusieurs morceaux qui se touchent sans être cousus : à l'entrejambe, lisser les écarte et ouvre un trou.
  // Les sommets proches d'un bord y prennent le déplacement moyen de leur voisinage, tous morceaux confondus.
  const uses = new Map();
  for (let t = 0; t < triangles.length; t += 3)
    for (const [a, b] of [[0, 1], [1, 2], [2, 0]]) {
      const [u, v] = [triangles[t + a], triangles[t + b]].sort((x, y) => x - y);
      uses.set(u * 65536 + v, (uses.get(u * 65536 + v) ?? 0) + 1);
    }
  let ring = new Set();
  for (const [edge, count] of uses) if (count === 1) ring.add(Math.floor(edge / 65536)).add(edge % 65536);
  const moved = (i) => [0, 1, 2].map((k) => p[3 * i + k] - rest[3 * i + k]);
  const touched = Array.from({ length: n }, (_, i) => i).filter((i) => Math.hypot(...moved(i)) > 1e-5);
  const edges = [...ring].filter((i) => near[i].size && touched.some((j) => gap(rest, i, j) < REACH));
  const still = Array.from({ length: n }, (_, i) => i).filter((i) => near[i].size && edges.some((j) => gap(rest, i, j) < 2 * REACH));
  const shifts = new Map(still.map((i) => [i, moved(i)]));
  for (const i of still) {
    const far = Math.min(...edges.map((j) => gap(rest, i, j)));
    const [x, y] = [Math.abs(rest[3 * i]), rest[3 * i + 1] / height];
    const w = (1 - smooth(REACH * 0.3, REACH, far)) * (1 - smooth(0.505, 0.525, y)) * (1 - smooth(0.05, 0.08, x)) * smooth(-0.11, -0.08, rest[3 * i + 2]);
    if (w <= 0) continue;
    const sum = [0, 0, 0];
    let total = 0;
    for (const [j, d] of shifts) {
      const g = Math.exp(-((gap(rest, i, j) / (0.4 * REACH)) ** 2));
      total += g;
      d.forEach((v, k) => (sum[k] += g * v));
    }
    shifts.get(i).forEach((v, k) => (p[3 * i + k] = rest[3 * i + k] + v + w * (sum[k] / total - v)));
  }
  return p;
}
