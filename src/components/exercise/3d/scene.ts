import * as THREE from "three";
import type { Asset, EquipmentHeader } from "./pack";

/** Matériel, sol et eau d'un mouvement. Adapté de talktofit-3d-exercises (MIT, Mustafa Cihat Aykaş). */

/** Le caoutchouc et les mousses, presque noirs à l'origine, s'éclaircissent pour rester lisibles sur le fond sombre de l'app. */
function toned(hex: number): THREE.Color {
  const c = new THREE.Color(hex);
  // Tapis et ballons bleus : calmés, pour que seul le muscle attire l'œil.
  if (hex === 0x6f93b8) return c.setHSL(0.45, 0.06, 0.1);
  const { h, s, l } = c.getHSL({ h: 0, s: 0, l: 0 });
  return l < 0.32 ? c.setHSL(h, s * 0.8, 0.2 + l * 0.75) : c;
}

const STEEL = [0xd4dcde, 0xbac1c2];

export function equipment(asset: Asset<EquipmentHeader>): THREE.Mesh {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(asset.floats("positions"), 3));
  geometry.setAttribute("normal", new THREE.BufferAttribute(asset.floats("normals"), 3));
  geometry.setIndex(new THREE.BufferAttribute(asset.ids("indices"), 1));
  let start = 0;
  const materials = asset.header.colors.map((color, i) => {
    geometry.addGroup(start, asset.header.counts[i]!, i);
    start += asset.header.counts[i]!;
    return new THREE.MeshStandardMaterial({ color: toned(color), roughness: STEEL.includes(color) ? 0.42 : 0.7, side: THREE.DoubleSide });
  });
  return new THREE.Mesh(geometry, materials);
}

/** Bancs, élastiques et câbles sont faits de cylindres, de boîtes et de boules. */
export function primitive([shape, width, depth, color]: number[]): THREE.Mesh {
  const geometry = shape === 0 ? new THREE.CylinderGeometry(0.5, 0.5, 1, 20) : shape === 1 ? new THREE.BoxGeometry() : new THREE.SphereGeometry(0.5, 24, 16);
  const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ color: toned(color!), roughness: STEEL.includes(color!) ? 0.35 : 0.72 }));
  mesh.scale.set(width!, 1, depth!);
  return mesh;
}

const up = new THREE.Vector3(0, 1, 0);
const head = new THREE.Vector3();
const tail = new THREE.Vector3();

/** Étire une pièce entre ses deux bouts. */
export function stretch(mesh: THREE.Object3D, ends: ArrayLike<number>, at: number) {
  tail.set(ends[at]!, ends[at + 1]!, ends[at + 2]!);
  head.set(ends[at + 3]!, ends[at + 4]!, ends[at + 5]!);
  span(mesh, tail, head);
}

export function span(mesh: THREE.Object3D, a: THREE.Vector3, b: THREE.Vector3) {
  const length = a.distanceTo(b);
  mesh.visible = length > 0.0001;
  if (!mesh.visible) return;
  mesh.position.lerpVectors(a, b, 0.5);
  mesh.scale.y = length;
  mesh.quaternion.setFromUnitVectors(up, head.copy(b).sub(a).divideScalar(length));
}

export function place(mesh: THREE.Object3D, at: ArrayLike<number>, i: number) {
  mesh.position.set(at[i]!, at[i + 1]!, at[i + 2]!);
  mesh.quaternion.set(at[i + 3]!, at[i + 4]!, at[i + 5]!, at[i + 6]!).normalize();
}

/** Surface d'un bassin, transparente : le corps se voit dessus et dessous. */
export function water(height: number): THREE.Mesh {
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(1.6, 3.3),
    new THREE.MeshStandardMaterial({ color: 0x4aa3d8, roughness: 0.15, transparent: true, opacity: 0.3, depthWrite: false, side: THREE.DoubleSide }),
  );
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = height;
  mesh.renderOrder = 5;
  return mesh;
}

/** Ombre douce sous le corps et le matériel. */
export function floor(spots: [number, number, number, number][]): THREE.Mesh {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 256;
  const ctx = canvas.getContext("2d");
  if (ctx)
    for (const [x, z, radius, opacity] of spots) {
      const [cx, cy, r] = [(x + 1.25) * 102.4, (z + 1.25) * 102.4, radius * 102.4];
      const fade = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
      fade.addColorStop(0, `rgba(0, 0, 0, ${opacity * 2.2})`);
      fade.addColorStop(1, "rgba(0, 0, 0, 0)");
      ctx.fillStyle = fade;
      ctx.fillRect(0, 0, 256, 256);
    }
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2.5, 2.5), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(canvas), transparent: true, depthWrite: false }));
  mesh.rotation.x = -Math.PI / 2;
  return mesh;
}

/** Libère la mémoire graphique d'un mouvement. */
export function release(root: THREE.Object3D) {
  root.traverse((object) => {
    if (!(object instanceof THREE.Mesh)) return;
    object.geometry.dispose();
    for (const material of [object.material].flat() as THREE.Material[]) {
      if (material instanceof THREE.MeshBasicMaterial) material.map?.dispose();
      material.dispose();
    }
  });
}
