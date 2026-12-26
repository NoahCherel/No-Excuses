import type { Skin } from "./skin";

/**
 * Couleurs posées sur la peau. Adapté de talktofit-3d-exercises (MIT, Mustafa Cihat Aykaş).
 * Chaque sommet reçoit deux forces, de 0 à 1 : celle du muscle qui travaille le plus, celle des muscles qui aident.
 */
export function paintMuscles(skin: Skin, shares: number[], selected = 0): Float32Array {
  const { triangles } = skin;
  const count = skin.points.length / 3;
  const out = new Float32Array(count * 2);
  const share = new Float32Array(count);
  let start = 0;
  skin.clip.header.counts.forEach((size, group) => {
    const part = shares[group - 1] ?? 0;
    const seen = group > 0 && part > 0 && (selected === 0 || selected === group);
    // Le premier muscle et ceux qui travaillent presque autant : couleur principale. Les autres : couleur d'appoint.
    const main = selected ? 1 : part >= MAIN_SHARE ? part : 0;
    const help = selected ? 0 : part >= MAIN_SHARE ? 0 : 0.35 + 0.65 * part;
    for (let i = start; i < start + size; i++) {
      const v = triangles[i]!;
      if (seen) {
        out[2 * v]! += main;
        out[2 * v + 1]! += help;
      }
      share[v]!++;
    }
    start += size;
  });
  for (let i = 0; i < count; i++) {
    share[i] = 1 / Math.max(1, share[i]!);
    out[2 * i]! *= share[i]!;
    out[2 * i + 1]! *= share[i]!;
  }
  // Fondu le long de la peau seulement : une main posée sur la poitrine n'en prend pas la couleur.
  const next = new Float32Array(count * 2);
  for (let pass = 0; pass < 5; pass++) {
    for (let i = 0; i < triangles.length; i += 3) {
      const [a, b, c] = [2 * triangles[i]!, 2 * triangles[i + 1]!, 2 * triangles[i + 2]!];
      for (let k = 0; k < 2; k++) {
        const sum = (out[a + k]! + out[b + k]! + out[c + k]!) / 3;
        next[a + k]! += sum;
        next[b + k]! += sum;
        next[c + k]! += sum;
      }
    }
    for (let i = 0; i < count; i++) {
      out[2 * i] = next[2 * i]! * share[i]!;
      out[2 * i + 1] = next[2 * i + 1]! * share[i]!;
    }
    next.fill(0);
  }
  return out;
}

/** À partir de cette part de l'effort, un muscle compte comme principal. */
export const MAIN_SHARE = 0.8;

/** Zone d'une erreur : pleine au centre, éteinte à `radius` mètres, mesurés le long de la peau. */
export function paintSpot(skin: Skin, region: string, radius: number): Float32Array | null {
  const { points: p, triangles, clip } = skin;
  const count = p.length / 3;
  const distance = new Float32Array(count).fill(Infinity);
  let frontier: number[] = [];
  for (const side of ["L", "R"]) if (clip.has(region + side)) frontier.push(...clip.ids(region + side));
  if (!frontier.length) return null;
  for (const i of frontier) distance[i] = 0;
  const edges = Array.from({ length: count }, (): number[] => []);
  for (let i = 0; i < triangles.length; i += 3) {
    const [a, b, c] = [triangles[i]!, triangles[i + 1]!, triangles[i + 2]!];
    edges[a]!.push(b);
    edges[b]!.push(c);
    edges[c]!.push(a);
  }
  while (frontier.length) {
    const next: number[] = [];
    for (const a of frontier)
      for (const b of edges[a]!) {
        const d = distance[a]! + Math.hypot(p[3 * a]! - p[3 * b]!, p[3 * a + 1]! - p[3 * b + 1]!, p[3 * a + 2]! - p[3 * b + 2]!);
        if (d < radius && d < distance[b]!) {
          distance[b] = d;
          next.push(b);
        }
      }
    frontier = next;
  }
  const out = new Float32Array(count * 2);
  for (let i = 0; i < count; i++) out[2 * i] = Math.max(0, 1 - distance[i]! / radius);
  return out;
}
