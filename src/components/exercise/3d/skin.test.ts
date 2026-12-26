// @vitest-environment node
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { readPack, type ClipHeader, type RigHeader, type Sex } from "./pack";
import { Skin } from "./skin";

const file = <H>(path: string) => {
  const b = gunzipSync(readFileSync(`public/3d/${path}.bin`));
  return readPack<H>(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer);
};

/** Plus long côté des triangles de la peau, en mètres : une main éclatée étire les siens. */
function longest(skin: Skin) {
  const { points: p, triangles: t } = skin;
  let top = 0;
  for (let i = 0; i < t.length; i += 3)
    for (const [a, b] of [[0, 1], [1, 2], [2, 0]] as const) {
      const [u, v] = [3 * t[i + a]!, 3 * t[i + b]!];
      top = Math.max(top, Math.hypot(p[u]! - p[v]!, p[u + 1]! - p[v + 1]!, p[u + 2]! - p[v + 2]!));
    }
  return top;
}

describe("le corps en 3D", () => {
  it.each<Sex>(["male", "female"])("reste le même au vingtième exercice ouvert (%s)", (sex) => {
    const clip = file<ClipHeader>(`clips/${sex}/dumbbell-bench-press`);
    // Le corps est chargé une fois et partagé par tous les exercices.
    const rig = file<RigHeader>(`rigs/${clip.header.rig}`);
    const first = new Skin(clip, rig);
    first.pose(first.frames / 2);
    const points = first.points.slice();
    let last = first;
    for (let i = 0; i < 19; i++) last = new Skin(clip, rig);
    last.pose(last.frames / 2);
    expect(longest(last)).toBeCloseTo(longest(first), 5);
    expect(last.points).toEqual(points);
  });
});
