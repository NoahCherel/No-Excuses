import * as THREE from "three";
import { loadClip, loadEquipment, loadRig, skinUrl } from "./files";
import type { Framing, Sex } from "./pack";
import { paintMuscles, paintSpot } from "./paint";
import { equipment, floor, place, primitive, release, span, stretch, water } from "./scene";
import { Skin, type JointId, type Weights } from "./skin";

/**
 * Joue un mouvement 3D à la fois dans un canvas. Adapté de talktofit-3d-exercises (MIT, Mustafa Cihat Aykaş) :
 * deux couleurs de muscles, vue des articulations, rotation au doigt qui laisse défiler la page, 30 images par seconde.
 */

export interface Mistake {
  id: string;
  region: string;
}
export type Angle = "auto" | "face" | "profil" | "dos";
export type Layer = "muscles" | "articulations";

export interface Palette {
  main: THREE.ColorRepresentation;
  help: THREE.ColorRepresentation;
  good: THREE.ColorRepresentation;
  bad: THREE.ColorRepresentation;
  /** Articulation qui bouge, sur le corps transparent. */
  joint: THREE.ColorRepresentation;
}

/** Position à l'écran (en pixels du canvas) et angle d'une articulation suivie. */
export interface JointTag {
  id: JointId;
  x: number;
  y: number;
  angle: number;
}

export interface PlayerOptions {
  palette: Palette;
  /** Pas de lecture automatique ni de transition. */
  still?: boolean;
  /** « Réduire les animations » : le mouvement attend qu'on le lance, la caméra change de place d'un coup. */
  quiet?: boolean;
  onFrame?: (frame: number, frames: number) => void;
  onJoints?: (tags: JointTag[]) => void;
  onPlaying?: (playing: boolean) => void;
}

const FOV = 6;
/** Hauteur de la caméra au-dessus d'un corps allongé : environ 35 degrés. */
const RISE = 0.7;
const ANGLES: Record<Exclude<Angle, "auto">, [number, number, number]> = { face: [0, 0.12, 1], profil: [1, 0.1, 0.02], dos: [0, 0.14, -1] };
const BONES: [string, string][] = [
  ["neck", "waist"], ["shoulderL", "shoulderR"], ["hipL", "hipR"],
  ...["L", "R"].flatMap((k): [string, string][] => [[`shoulder${k}`, `elbow${k}`], [`elbow${k}`, `wrist${k}`], [`hip${k}`, `knee${k}`], [`knee${k}`, `ankle${k}`]]),
];
const ease = (t: number) => t * t * (3 - 2 * t);

interface View {
  target: THREE.Vector3;
  /** Direction de la cible vers la caméra, longueur 1. */
  from: THREE.Vector3;
  distance: number;
}

interface Loaded {
  skin: Skin;
  group: THREE.Group;
  figure: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
  props: [joint: number | null, object: THREE.Object3D][];
  parts: THREE.Mesh[];
  rigid: THREE.Mesh[];
  skeleton: THREE.Group;
  bones: THREE.Mesh[];
  dots: THREE.Mesh[];
}

export class ExercisePlayer {
  speed = 1;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 200);
  private readonly size: ResizeObserver;
  private readonly uniforms = { tint: { value: new THREE.Color() }, tint2: { value: new THREE.Color() } };
  private readonly colors: Record<keyof Palette, THREE.Color>;
  private readonly skins = new Map<Sex, Promise<THREE.Texture>>();
  private loaded: Loaded | null = null;
  private request: AbortController | null = null;
  private raf = 0;
  private last = 0;
  private clock = 0;
  private running = false;
  private hidden = false;
  private weights: Weights = { good: 1 };
  private change: { from: Weights; to: string; time: number } | null = null;
  private move: { from: View; to: View; time: number } | null = null;
  private shares: number[] = [];
  private active = new Set<string>();
  private muscle = 0;
  private mistake: Mistake | null = null;
  private wrong = false;
  private layer: Layer = "muscles";
  private angle: Angle = "auto";
  /** Côté d'où le muscle principal se voit le mieux (degrés autour du corps), quand ce n'est pas la vue d'origine. */
  private side: number | undefined;
  /** Allongé, le muscle principal vers le haut : la caméra monte, sinon on ne le verrait que par la tranche. */
  private above = false;
  /** Où passe le corps pendant le mouvement : de quoi cadrer serré, de n'importe quel côté. */
  private reach: Float32Array = new Float32Array(0);
  private disposers: (() => void)[] = [];

  constructor(
    readonly canvas: HTMLCanvasElement,
    private readonly options: PlayerOptions,
  ) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: "low-power" });
    this.renderer.setPixelRatio(Math.min(2, devicePixelRatio || 1));
    const p = options.palette;
    this.colors = { main: new THREE.Color(p.main), help: new THREE.Color(p.help), good: new THREE.Color(p.good), bad: new THREE.Color(p.bad), joint: new THREE.Color(p.joint) };
    this.scene.add(new THREE.HemisphereLight(0xffffff, 0x59645f, 1.35));
    for (const [strength, x, y, z] of [[2.3, -2.5, 5, 3.5], [1.3, 2.4, 2.4, -3], [0.55, 1, 0, 2]] as const) {
      const light = new THREE.DirectionalLight(0xffffff, strength);
      light.position.set(x, y, z);
      this.scene.add(light);
    }
    this.size = new ResizeObserver(() => this.resize());
    this.size.observe(canvas);
    // iOS reprend parfois le contexte graphique à une app en arrière-plan : au retour, on redessine.
    const back = () => this.render();
    canvas.addEventListener("webglcontextrestored", back);
    this.disposers.push(() => canvas.removeEventListener("webglcontextrestored", back));
    this.turnByHand();
  }

  get playing() {
    return this.running;
  }
  get frames() {
    return this.loaded?.skin.frames ?? 0;
  }

  /**
   * `shares` : part de chaque muscle du mouvement (1 : celui qui travaille le plus). `active` : articulations qui bougent.
   * `side` : côté de départ de la caméra (voir `motions.json`).
   */
  async load(motion: string, sex: Sex, shares: number[], active: string[] = [], side?: number): Promise<boolean> {
    this.request?.abort();
    const request = (this.request = new AbortController());
    const clip = await loadClip(motion, sex, request.signal);
    const { rig, prop, stationary, pieces = [], rigid = [], parts: bits = [] } = clip.header;
    const [bones, moving, fixed, texture, ...machine] = await Promise.all([
      loadRig(rig),
      prop ? loadEquipment(prop) : null,
      stationary ? loadEquipment(stationary) : null,
      this.texture(sex),
      ...[...pieces.map((x) => x[0]), ...rigid].map(loadEquipment),
    ]);
    if (request.signal.aborted) return false;
    const skin = new Skin(clip, bones);
    this.clear();

    const group = new THREE.Group();
    const body = new THREE.BufferGeometry();
    for (const [name, size] of [["position", 3], ["normal", 3], ["paint", 2]] as const) body.setAttribute(name, new THREE.BufferAttribute(new Float32Array(skin.weld.length * size), size));
    body.setAttribute("uv", new THREE.BufferAttribute(bones.floats("uv"), 2));
    body.setIndex(new THREE.BufferAttribute(skin.indices, 1));
    const figure = new THREE.Mesh(body, this.skinMaterial(texture));
    figure.frustumCulled = false;
    group.add(figure);

    if (fixed) group.add(equipment(fixed));
    const props: Loaded["props"] = [];
    if (moving) {
      const mesh = equipment(moving);
      (skin.propJoints.length ? skin.propJoints : [null]).forEach((joint, i) => props.push([joint, i ? mesh.clone() : mesh]));
      group.add(...props.map(([, object]) => object));
    }
    const parts: THREE.Mesh[] = [];
    for (const part of bits) {
      const mesh = primitive(part);
      group.add(mesh);
      if (part.length === 4) parts.push(mesh);
      else stretch(mesh, part, 4);
    }
    const machines = machine.map((asset, i) => {
      const mesh = equipment(asset);
      if (i < pieces.length) place(mesh, pieces[i]!.slice(1) as number[], 0);
      group.add(mesh);
      return mesh;
    });
    if (clip.header.water) group.add(water(clip.header.water));
    else if (clip.header.shadows) group.add(floor(clip.header.shadows));

    this.active = new Set(active);
    const skeleton = new THREE.Group();
    const flat = (color: THREE.Color, opacity = 1) => new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthTest: false });
    const white = new THREE.Color(0xf4f6f1);
    const limbs = BONES.map(() => new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, 1, 8), flat(white, 0.75)));
    const dots = skin.marks.map((m) => {
      const on = this.active.has(m.id);
      return new THREE.Mesh(new THREE.SphereGeometry(on ? 0.042 : 0.02, 16, 12), flat(on ? this.colors.joint : white, on ? 0.95 : 0.7));
    });
    limbs.forEach((x) => (x.renderOrder = 8));
    dots.forEach((x) => (x.renderOrder = 9));
    skeleton.add(...limbs, ...dots);
    group.add(skeleton);

    this.scene.add(group);
    this.loaded = { skin, group, figure, props, parts, rigid: machines.slice(pieces.length), skeleton, bones: limbs, dots };
    this.clock = 0;
    this.last = 0;
    this.weights = { good: 1 };
    this.change = this.move = this.mistake = null;
    this.wrong = false;
    this.muscle = 0;
    this.angle = "auto";
    this.shares = shares;
    this.side = side;
    this.reach = this.sweep(skin);
    this.above = this.facesUp(skin);
    this.look(this.home());
    this.draw();
    this.repaint();
    this.show(this.layer);
    this.render();
    if (this.options.still || this.options.quiet) this.pause();
    else this.play();
    return true;
  }

  play() {
    if (!this.running) this.options.onPlaying?.(true);
    this.running = true;
    this.wake();
  }
  pause() {
    if (this.running) this.options.onPlaying?.(false);
    this.running = false;
  }
  /** Hors de l'écran ou app en arrière-plan : plus rien ne tourne, la lecture reprend au retour. */
  sleep(hidden: boolean) {
    this.hidden = hidden;
    if (!hidden) this.wake();
  }
  seek(frame: number) {
    if (!this.frames) return;
    this.clock = ((frame % this.frames) + this.frames) % this.frames;
    this.draw();
    this.render();
  }

  /** Un seul muscle en couleur, ou tous avec 0. */
  select(muscle: number) {
    this.muscle = muscle;
    this.repaint();
    this.render();
  }

  /** Muscles en couleur sur le corps, ou corps transparent et articulations. */
  show(layer: Layer) {
    this.layer = layer;
    if (!this.loaded) return;
    const xray = layer === "articulations";
    const { figure, skeleton } = this.loaded;
    figure.material.transparent = xray;
    figure.material.opacity = xray ? 0.34 : 1;
    figure.material.needsUpdate = true;
    skeleton.visible = xray;
    if (!xray) this.options.onJoints?.([]);
    this.repaint();
    this.draw();
    this.render();
  }

  look3d(angle: Angle) {
    this.angle = angle;
    if (this.loaded) this.go(this.home());
    this.wake();
  }

  /** Montre une erreur, ou le bon geste au même endroit (`wrong` à faux). Sans erreur : retour au corps entier. */
  compare(mistake: Mistake | null, wrong = true) {
    if (!this.loaded) return;
    const moved = mistake?.id !== this.mistake?.id;
    this.mistake = mistake;
    this.wrong = !!mistake && wrong;
    const to = this.wrong ? mistake!.id : "good";
    if (this.options.still || this.options.quiet) {
      this.change = null;
      this.weights = { [to]: 1 };
      this.draw();
    } else this.change = this.weights[to] === 1 ? null : { from: { ...this.weights }, to, time: 0 };
    if (moved) {
      const guide = mistake && this.loaded.skin.clip.header.guides?.[mistake.id];
      this.go(guide ? this.view(guide) : this.home());
    }
    this.repaint();
    this.wake();
  }

  dispose() {
    this.request?.abort();
    cancelAnimationFrame(this.raf);
    this.size.disconnect();
    this.disposers.forEach((f) => f());
    this.clear();
    for (const skin of this.skins.values()) void skin.then((t) => t.dispose(), () => {});
    this.renderer.dispose();
    // Un téléphone ne garde qu'une poignée de contextes graphiques : on rend celui-ci tout de suite.
    this.renderer.forceContextLoss();
  }

  private clear() {
    if (!this.loaded) return;
    this.scene.remove(this.loaded.group);
    release(this.loaded.group);
    this.loaded = null;
  }

  private texture(sex: Sex) {
    let skin = this.skins.get(sex);
    if (!skin) {
      skin = new THREE.TextureLoader().loadAsync(skinUrl(sex)).then((texture) => {
        texture.colorSpace = THREE.SRGBColorSpace;
        texture.flipY = false;
        texture.needsUpdate = true;
        texture.anisotropy = 4;
        return texture;
      });
      skin.catch(() => this.skins.delete(sex));
      this.skins.set(sex, skin);
    }
    return skin;
  }

  private skinMaterial(map: THREE.Texture) {
    const material = new THREE.MeshStandardMaterial({ map, color: 0xd9e0e2, roughness: 0.62, side: THREE.DoubleSide });
    material.onBeforeCompile = (shader) => {
      shader.uniforms.paintTint = this.uniforms.tint;
      shader.uniforms.paintTint2 = this.uniforms.tint2;
      shader.vertexShader = shader.vertexShader
        .replace("#include <common>", "#include <common>\nattribute vec2 paint;\nvarying vec2 vPaint;")
        .replace("#include <begin_vertex>", "#include <begin_vertex>\nvPaint = paint;");
      shader.fragmentShader = shader.fragmentShader
        .replace("#include <common>", "#include <common>\nvarying vec2 vPaint;\nuniform vec3 paintTint;\nuniform vec3 paintTint2;")
        .replace(
          "#include <map_fragment>",
          `#include <map_fragment>
          vec2 mark = smoothstep(0.12, 0.88, clamp(vPaint, 0.0, 1.0));
          float fiber = 0.62 + 0.38 * dot(diffuseColor.rgb, vec3(0.3333));
          diffuseColor.rgb = mix(diffuseColor.rgb, paintTint2 * fiber, 0.86 * mark.y);
          diffuseColor.rgb = mix(diffuseColor.rgb, paintTint * fiber, 0.92 * mark.x);`,
        );
    };
    return material;
  }

  private repaint() {
    if (!this.loaded) return;
    const { skin, figure } = this.loaded;
    const radius = this.mistake && skin.clip.header.guides?.[this.mistake.id]?.radius;
    const spot = this.mistake && radius ? paintSpot(skin, this.mistake.region, radius) : null;
    const weights = spot ?? (this.layer === "articulations" ? new Float32Array((skin.points.length / 3) * 2) : paintMuscles(skin, this.shares, this.muscle));
    this.uniforms.tint.value.copy(spot ? (this.wrong ? this.colors.bad : this.colors.good) : this.colors.main);
    this.uniforms.tint2.value.copy(this.colors.help);
    const paint = figure.geometry.getAttribute("paint") as THREE.BufferAttribute;
    const out = paint.array as Float32Array;
    skin.weld.forEach((id, i) => {
      out[2 * i] = weights[2 * id]!;
      out[2 * i + 1] = weights[2 * id + 1]!;
    });
    paint.needsUpdate = true;
  }

  private draw() {
    if (!this.loaded) return;
    const { skin, figure, props, parts, rigid } = this.loaded;
    skin.pose(this.clock, this.weights);
    const position = figure.geometry.getAttribute("position") as THREE.BufferAttribute;
    const normal = figure.geometry.getAttribute("normal") as THREE.BufferAttribute;
    const p = position.array as Float32Array;
    const n = normal.array as Float32Array;
    const { weld, points, normals } = skin;
    for (let i = 0; i < weld.length; i++) {
      const k = 3 * weld[i]!;
      const o = 3 * i;
      p[o] = points[k]!;
      p[o + 1] = points[k + 1]!;
      p[o + 2] = points[k + 2]!;
      n[o] = normals[k]!;
      n[o + 1] = normals[k + 1]!;
      n[o + 2] = normals[k + 2]!;
    }
    position.needsUpdate = true;
    normal.needsUpdate = true;
    for (const [joint, object] of props) {
      if (joint === null) object.position.copy(skin.bar);
      else skin.hold(joint, object.position, object.quaternion);
    }
    parts.forEach((part, i) => stretch(part, skin.ends, 6 * i));
    rigid.forEach((part, i) => place(part, skin.places, 7 * i));
    if (this.layer === "articulations") {
      const at = (name: string) => skin.marks.find((m) => m.point === name)!.at;
      this.loaded.bones.forEach((bone, i) => span(bone, at(BONES[i]![0]), at(BONES[i]![1])));
      this.loaded.dots.forEach((dot, i) => dot.position.copy(skin.marks[i]!.at));
    }
    this.options.onFrame?.(this.clock, skin.frames);
  }

  private tag() {
    if (!this.loaded || this.layer !== "articulations" || !this.options.onJoints) return;
    const { skin } = this.loaded;
    const { clientWidth: w, clientHeight: h } = this.canvas;
    const at = new THREE.Vector3();
    const best = new Map<JointId, JointTag & { near: number }>();
    for (const m of skin.marks) {
      if (!this.active.has(m.id)) continue;
      const angle = skin.angle(m.point);
      if (angle === null) continue;
      at.copy(m.at).project(this.camera);
      // Des deux côtés du corps, celui qui est face à la caméra porte l'étiquette.
      const near = -at.z;
      if ((best.get(m.id)?.near ?? -Infinity) >= near) continue;
      best.set(m.id, { id: m.id, x: ((at.x + 1) / 2) * w, y: ((1 - at.y) / 2) * h, angle, near });
    }
    this.options.onJoints([...best.values()]);
  }

  private render() {
    this.renderer.render(this.scene, this.camera);
    this.tag();
  }

  private wake() {
    if (!this.hidden) this.raf ||= requestAnimationFrame((time) => this.tick(time));
  }

  private tick(time: number) {
    this.raf = 0;
    if (this.hidden) {
      this.last = 0;
      return;
    }
    const dt = Math.min(1 / 12, this.last ? (time - this.last) / 1000 : 0);
    // Les mouvements sont faits à 30 images par seconde : dessiner plus souvent ne ferait que vider la batterie.
    if (this.last && dt < 1 / 34 && !this.move) return this.wake();
    this.last = time;
    let stale = false;
    if (this.loaded) {
      if (this.change) {
        const change = this.change;
        change.time += dt;
        const t = Math.min(1, change.time / 0.5);
        this.weights = Object.fromEntries(Object.entries(change.from).map(([k, w]) => [k, w * (1 - ease(t))]));
        this.weights[change.to] = (this.weights[change.to] ?? 0) + ease(t);
        if (t === 1) {
          this.weights = { [change.to]: 1 };
          this.change = null;
        }
        stale = true;
      }
      if (this.move) {
        const { from, to } = this.move;
        this.move.time += dt;
        const t = ease(Math.min(1, this.move.time / 0.4));
        this.look({ target: from.target.clone().lerp(to.target, t), from: from.from.clone().lerp(to.from, t).normalize(), distance: from.distance + (to.distance - from.distance) * t });
        if (t === 1) this.move = null;
      }
      if (this.running) {
        const rush = this.loaded.skin.rushes ? (this.weights.tempo ?? 0) : 0;
        this.clock = (this.clock + dt * this.loaded.skin.clip.header.fps * this.speed * (1 + rush)) % this.frames;
        stale = true;
      }
      if (stale) this.draw();
    }
    this.render();
    if (this.loaded && (this.running || this.change || this.move)) this.wake();
    else this.last = 0;
  }

  /* ---------- Caméra ---------- */

  private home(): View {
    if (this.angle !== "auto") return this.around(ANGLES[this.angle]);
    return this.around(this.start(this.side));
  }

  /** D'où part la caméra : la vue d'origine ou un côté choisi, d'un peu plus haut quand le muscle regarde vers le haut. */
  private start(side: number | undefined): [number, number, number] {
    const [x, y, z] = side === undefined ? this.loaded!.skin.clip.header.camera.from : this.fromSide(side);
    return [x, this.above ? Math.max(y, Math.hypot(x, z) * RISE) : y, z];
  }

  /** Buste allongé, et le muscle qui travaille le plus tourné vers le haut (à mi-mouvement, où `sweep` s'arrête). */
  private facesUp(skin: Skin): boolean {
    const at = (name: string) => skin.marks.find((m) => m.point === name)!.at;
    const back = at("shoulderL").clone().add(at("shoulderR")).sub(at("hipL")).sub(at("hipR"));
    if (Math.abs(back.y) > back.length() / 2) return false;
    const paint = paintMuscles(skin, this.shares);
    let [up, all] = [0, 0];
    for (let i = 0; i < paint.length; i += 2) {
      up += paint[i]! * skin.normals[(3 * i) / 2 + 1]!;
      all += paint[i]!;
    }
    return all > 0 && up / all > 0.25;
  }

  /** Quelques centaines de points du corps à cinq moments du mouvement. */
  private sweep(skin: Skin): Float32Array {
    const out: number[] = [];
    for (let t = 0; t < 5; t++) {
      skin.pose((skin.frames * t) / 8, { good: 1 });
      for (let i = 0; i < skin.points.length; i += 3 * 41) out.push(skin.points[i]!, skin.points[i + 1]!, skin.points[i + 2]!);
    }
    return Float32Array.from(out);
  }

  /** Côté de la vue d'origine, en degrés autour du corps (0 : de face). */
  get azimuth() {
    const [x, , z] = this.loaded!.skin.clip.header.camera.from;
    return THREE.MathUtils.radToDeg(Math.atan2(x, z));
  }

  /** Une direction à cette distance angulaire de la face, à la hauteur de la vue d'origine. */
  private fromSide(degrees: number): [number, number, number] {
    const [x, y, z] = this.loaded!.skin.clip.header.camera.from;
    const a = THREE.MathUtils.degToRad(degrees);
    const flat = Math.hypot(x, z);
    return [Math.sin(a) * flat, Math.max(y, 0.12), Math.cos(a) * flat];
  }

  /** Cadre le corps en mouvement, avec un peu de place pour le matériel : une grande machine peut sortir de l'image. */
  private around(from: [number, number, number]): View {
    const v = new THREE.Vector3(...from).normalize();
    const right = new THREE.Vector3(0, 1, 0).cross(v).normalize();
    const top = v.clone().cross(right);
    const flat = (points: ArrayLike<number>, step = 3) => {
      const box = new THREE.Box2();
      const p = new THREE.Vector3();
      for (let i = 0; i + 2 < points.length; i += step) box.expandByPoint(new THREE.Vector2(p.fromArray(points as number[], i).dot(right), p.dot(top)));
      return box;
    };
    const body = flat(this.reach);
    const { camera, bounds } = this.loaded!.skin.clip.header;
    const center = body.getCenter(new THREE.Vector2());
    const size = body.getSize(new THREE.Vector2()).multiplyScalar(1.12);
    if (bounds) {
      // Le matériel tout entier s'il tient dans un cadre un tiers plus grand, sinon ce tiers-là.
      const [lo, hi] = bounds;
      const all = flat(Array.from({ length: 8 }, (_, i) => [(i & 1 ? hi : lo)[0], (i & 2 ? hi : lo)[1], (i & 4 ? hi : lo)[2]]).flat());
      const [a, b] = [body.min.clone(), body.max.clone()];
      a.set(Math.max(all.min.x, a.x - size.x * 0.22), Math.max(all.min.y, a.y - size.y * 0.1));
      b.set(Math.min(all.max.x, b.x + size.x * 0.22), Math.min(all.max.y, b.y + size.y * 0.16));
      center.addVectors(a, b).multiplyScalar(0.5);
      size.subVectors(b, a).multiplyScalar(1.05);
    }
    const middle = new THREE.Vector3(...camera.center);
    middle.addScaledVector(right, center.x - middle.dot(right)).addScaledVector(top, center.y - middle.dot(top));
    return this.view({ center: middle.toArray(), from: v.toArray(), height: size.y, width: size.x });
  }

  private view({ center, from, height, width }: Framing): View {
    const tall = Math.max(height, width / this.camera.aspect) * 0.98;
    return { target: new THREE.Vector3(...center), from: new THREE.Vector3(...from).normalize(), distance: tall / (2 * Math.tan(THREE.MathUtils.degToRad(FOV / 2))) };
  }

  private readonly target = new THREE.Vector3();

  private look({ target, from, distance }: View) {
    this.target.copy(target);
    this.camera.position.copy(target).addScaledVector(from, distance);
    this.camera.lookAt(target);
    this.camera.updateMatrixWorld();
  }

  private go(to: View) {
    if (this.options.still || this.options.quiet) {
      this.move = null;
      this.look(to);
      return this.render();
    }
    const from = this.camera.position.clone().sub(this.target);
    const distance = from.length();
    this.move = { from: { target: this.target.clone(), from: from.normalize(), distance }, to, time: 0 };
  }

  private resize() {
    const { clientWidth, clientHeight } = this.canvas;
    if (!clientWidth || !clientHeight) return;
    this.renderer.setSize(clientWidth, clientHeight, false);
    this.camera.aspect = clientWidth / clientHeight;
    this.camera.updateProjectionMatrix();
    if (!this.loaded) return;
    this.move = null;
    const guide = this.mistake && this.loaded.skin.clip.header.guides?.[this.mistake.id];
    this.look(guide ? this.view(guide) : this.home());
    this.render();
  }

  /** Un doigt de côté fait tourner le corps ; de haut en bas, il fait défiler la page (`touch-action: pan-y`). */
  private turnByHand() {
    const { canvas } = this;
    canvas.style.touchAction = "pan-y";
    let grip: { x: number; y: number } | null = null;
    const listen = <K extends keyof HTMLElementEventMap>(type: K, f: (e: HTMLElementEventMap[K]) => void) => {
      canvas.addEventListener(type, f);
      this.disposers.push(() => canvas.removeEventListener(type, f));
    };
    listen("pointerdown", (e) => {
      grip = { x: e.clientX, y: e.clientY };
      canvas.setPointerCapture?.(e.pointerId);
    });
    listen("pointermove", (e) => {
      if (!grip || !this.loaded) return;
      this.move = null;
      const offset = this.camera.position.clone().sub(this.target);
      const s = new THREE.Spherical().setFromVector3(offset);
      s.theta -= ((e.clientX - grip.x) / canvas.clientWidth) * Math.PI * 1.4;
      s.phi = THREE.MathUtils.clamp(s.phi - ((e.clientY - grip.y) / canvas.clientHeight) * Math.PI * 0.7, 0.15, Math.PI / 2 + 0.05);
      grip = { x: e.clientX, y: e.clientY };
      this.look({ target: this.target.clone(), from: new THREE.Vector3().setFromSpherical(s).normalize(), distance: s.radius });
      this.wake();
    });
    const drop = () => (grip = null);
    listen("pointerup", drop);
    listen("pointercancel", drop);
  }

  /** Image fixe, pour les vignettes (scripts/3d) : cadrée sur le corps, `margin` autour. Sans marge : le cadre du mouvement. */
  still(frame: number, margin?: number, side = this.side) {
    this.clock = frame;
    this.draw();
    let view = this.around(this.start(side));
    if (margin !== undefined) {
      const right = new THREE.Vector3(0, 1, 0).cross(view.from).normalize();
      const top = view.from.clone().cross(right);
      const { points } = this.loaded!.skin;
      const box = new THREE.Box2();
      const p = new THREE.Vector3();
      for (let i = 0; i < points.length; i += 9) box.expandByPoint(new THREE.Vector2(p.fromArray(points, i).dot(right), p.dot(top)));
      const [c, s] = [box.getCenter(new THREE.Vector2()), box.getSize(new THREE.Vector2())];
      const center = view.target.clone().addScaledVector(right, c.x - view.target.dot(right)).addScaledVector(top, c.y - view.target.dot(top));
      view = this.view({ center: center.toArray(), from: view.from.toArray(), height: s.y * (1 + margin), width: s.x * (1 + margin) });
    }
    this.look(view);
    this.renderer.render(this.scene, this.camera);
  }
}
