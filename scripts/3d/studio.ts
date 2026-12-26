/** Rend des mouvements en images : planches de contrôle, ou vignettes de l'app. Piloté par `render.mjs`. */
import { ExercisePlayer, type Layer } from "../../src/components/exercise/3d/player";
import type { Sex } from "../../src/components/exercise/3d/pack";
import { BODY_LAYERS } from "../../src/data/anatomy";
import motions from "../../src/data/motions.json";

type Motion = { m: [string, number][]; e: [string, string, string][]; j: [string, number][]; v?: number };
const all = motions as unknown as Record<string, Motion>;
const q = new URLSearchParams(location.search);
const canvas = document.getElementById("c") as HTMLCanvasElement;
const [w, h] = (q.get("size") ?? "288x240").split("x").map(Number) as [number, number];
canvas.style.width = `${w}px`;
canvas.style.height = `${h}px`;
const views = q.get("mode") === "views";
const palette = views
  ? { main: "#ff00ff", help: "#808080", good: "#5b96ff", bad: "#ff9340", joint: "#5b96ff" }
  : { main: q.get("main") ?? "#ff3b47", help: q.get("help") ?? "#ff8f6b", good: "#5b96ff", bad: "#ff9340", joint: "#5b96ff" };
const player = new ExercisePlayer(canvas, { palette, still: true });
const say = (text: string) => fetch("/__log", { method: "POST", body: text });
const save = async (file: string, c: HTMLCanvasElement, type: string, quality?: number) => {
  const blob = await new Promise<Blob | null>((r) => c.toBlob(r, type, quality));
  await fetch(`/__save?file=${encodeURIComponent(file)}`, { method: "POST", body: blob });
};
const ids = (q.get("ids") ?? "").split(",");
const sexes = (q.get("sex") ?? "male").split(",") as Sex[];
const load = (id: string, sex: Sex) => player.load(id, sex, all[id]!.m.map((x) => x[1]), all[id]!.j.map((x) => x[0]), views || q.get("origin") ? undefined : all[id]!.v);
const two = document.createElement("canvas");
const ctx = two.getContext("2d", { willReadFrequently: views || q.get("mode") === "body" })!;
await new Promise((r) => setTimeout(r, 50));

/**
 * Ce qu'on voit de ce côté, en taille réelle, sur l'ensemble du mouvement : le muscle principal, le corps entier, et le geste.
 * En taille réelle, et pas en part d'image : vu par les pieds, un corps couché remplit l'image de ses fesses.
 */
function seen(side?: number) {
  let muscle = 0;
  let body = 0;
  const inside = player as unknown as { camera: { position: { x: number; y: number; z: number; distanceTo(p: unknown): number } }; target: { x: number; y: number; z: number }; loaded: { skin: { points: Float32Array } } };
  const poses: Float32Array[] = [];
  let view = [0, 0, 1];
  for (const t of [0.02, 0.25, 0.48]) {
    player.still(player.frames * t, 0.1, side);
    poses.push(inside.loaded.skin.points.slice());
    ctx.clearRect(0, 0, w, h);
    ctx.drawImage(canvas, 0, 0, w, h);
    const { data } = ctx.getImageData(0, 0, w, h);
    const far = inside.camera.position.distanceTo(inside.target);
    const scale = far ** 2;
    view = (["x", "y", "z"] as const).map((k) => (inside.camera.position[k] - inside.target[k]) / far);
    // Le corps est peint en bleu, le muscle en magenta, le matériel reste gris : ce qui passe devant ne compte pas.
    for (let i = 0; i < data.length; i += 4) {
      if (data[i + 3]! < 128 || data[i + 2]! < 1.7 * data[i + 1]!) continue;
      body += scale;
      if (data[i]! > 1.7 * data[i + 1]!) muscle += scale;
    }
  }
  // Le déplacement du corps, tel qu'il se voit de ce côté : une charnière se lit de profil, une élévation latérale de face.
  let motion = 0;
  const [a, b, c] = poses as [Float32Array, Float32Array, Float32Array];
  for (const [from, to] of [[a, b], [b, c]] as const)
    for (let i = 0; i < from.length; i += 3 * 23) {
      const d = [0, 1, 2].map((k) => to[i + k]! - from[i + k]!);
      const deep = d.reduce((n, x, k) => n + x * view[k]!, 0);
      motion += Math.sqrt(Math.max(0, d.reduce((n, x) => n + x * x, 0) - deep * deep));
    }
  return { muscle, body, motion };
}

/** Le moment qui dit le mieux l'exercice : celui où le corps est le plus loin de sa position de départ. */
function telling() {
  const { points } = (player as unknown as { loaded: { skin: { points: Float32Array } } }).loaded.skin;
  const pose = (t: number) => {
    player.still(player.frames * t);
    return points.slice();
  };
  const start = pose(0.02);
  const far = [0.46, 0.2, 0.3, 0.38, 0.55, 0.65, 0.75].map((t) => {
    const p = pose(t);
    let n = 0;
    for (let i = 0; i < p.length; i += 3 * 23) n += Math.hypot(p[i]! - start[i]!, p[i + 1]! - start[i + 1]!, p[i + 2]! - start[i + 2]!);
    return { t, n };
  });
  const top = Math.max(...far.map((x) => x.n));
  return far[0]!.n >= top * 0.8 ? 0.46 : far.find((x) => x.n === top)!.t;
}

try {
  if (views) {
    // Le meilleur côté pour chaque mouvement : le muscle se voit, et le geste se lit (corps déployé, rien devant).
    // La vue d'origine montre bien le geste : on ne la quitte que si le muscle s'y voit mal.
    two.width = w;
    two.height = h;
    const best: Record<string, number | null> = {};
    for (const id of ids) {
      await load(id, "male");
      (player as unknown as { loaded: { figure: { material: { color: { set(c: string): void } } } } }).loaded.figure.material.color.set("#2020ff");
      const all = [undefined, -150, -125, -100, -75, -50, -30, 30, 50, 75, 100, 125, 150].map((side) => ({ side, ...seen(side) }));
      const wide = Math.max(...all.map((x) => x.body));
      const far = Math.max(...all.map((x) => x.motion), 1e-6);
      const [first, ...sides] = all.map((x) => ({ side: x.side ?? 0, n: x.muscle * (x.body / wide) ** 2 * (0.05 + x.motion / far) ** 2 }));
      const origin = first!.n;
      const top = Math.max(...sides.map((x) => x.n));
      // Presque aussi bien vu de plusieurs côtés : le plus proche de la vue d'origine garde le geste lisible.
      const near = (side: number) => Math.abs(((side - player.azimuth + 540) % 360) - 180);
      best[id] = origin >= top * 0.5 ? null : sides.filter((x) => x.n >= top * 0.8).sort((x, y) => near(x.side) - near(y.side))[0]!.side;
    }
    await fetch("/__views", { method: "POST", body: JSON.stringify(best) });
  } else if (q.get("mode") === "body") {
    // Carte du corps : face et dos côte à côte. L'écorché gris, puis un masque par groupe de l'app : ce que ce muscle assombrit
    // quand on le peint en noir. L'app pose sa couleur par-dessus, en gardant les fibres.
    const NAMES = ["Quads", "Glutes", "Hamstrings", "Adductors", "Abductors", "Calves", "Tibialis", "Hip Flexors", "Chest", "Front Delts", "Side Delts", "Rear Delts", "Triceps", "Biceps", "Forearms", "Lats", "Upper Back", "Traps", "Lower Back", "Core", "Obliques", "Neck"];
    two.width = w * 2;
    two.height = h;
    const linear = Float32Array.from({ length: 256 }, (_, i) => (i <= 10 ? i / 255 / 12.92 : ((i / 255 + 0.055) / 1.055) ** 2.4));
    const both = async (sex: Sex, on: string[]) => {
      await player.load("anatomy", sex, NAMES.map((n) => (on.includes(n) ? 1 : 0)));
      ctx.clearRect(0, 0, two.width, h);
      [0, 180].forEach((side, i) => {
        player.still(0, 0.04, side);
        ctx.drawImage(canvas, i * w, 0, w, h);
      });
      return ctx.getImageData(0, 0, two.width, h);
    };
    for (const sex of sexes) {
      const grey = await both(sex, []);
      await save(`public/3d/body/${sex}/base.webp`, two, "image/webp", 0.82);
      for (const [layer, names] of Object.entries(BODY_LAYERS)) {
        const dark = await both(sex, names);
        const mask = ctx.createImageData(two.width, h);
        for (let i = 0; i < mask.data.length; i += 4) {
          // Mains et poignets : aucun groupe, et la peau y scintille d'une image à l'autre.
          const [x, y] = [(i / 4) % w, Math.floor(i / 4 / two.width)];
          if (grey.data[i + 3]! < 40 || (y > h * 0.45 && Math.abs(x - w / 2) > w * 0.28)) continue;
          const [a, b] = [linear[grey.data[i + 1]!]!, linear[dark.data[i + 1]!]!];
          const m = a > 0.004 ? Math.min(1, Math.max(0, (1 - b / a - 0.06) / 0.72)) : 0;
          mask.data[i + 3] = Math.round(255 * m * (grey.data[i + 3]! / 255));
        }
        ctx.putImageData(mask, 0, 0);
        const half = document.createElement("canvas");
        half.width = w / 2;
        half.height = h / 4;
        half.getContext("2d")!.drawImage(two, 0, 0, w / 2, h / 4);
        await save(`public/3d/body/${sex}/${layer}.webp`, half, "image/webp", 0.7);
      }
    }
  } else if (q.get("mode") === "thumbs") {
    two.width = w;
    two.height = h;
    for (const sex of sexes)
      for (const id of ids) {
        try {
          await load(id, sex);
          player.still(player.frames * telling(), 0.08);
          ctx.clearRect(0, 0, w, h);
          ctx.drawImage(canvas, 0, 0, w, h);
          await save(`${q.get("dir") ?? "public/3d/thumbs"}/${sex}/${id}.webp`, two, "image/webp", 0.8);
        } catch (e) {
          await say(`${id} ${sex} : ${String(e)}`);
        }
      }
  } else {
    // Planche : une ligne par mouvement, ses moments côte à côte. Ou, avec `sides`, le même moment vu de plusieurs côtés.
    const sides = q.get("sides")?.split(",").map(Number);
    const shots = sides ?? (q.get("shots") ?? "0,.25,.46,.75").split(",").map(Number);
    const across = Number(q.get("across") ?? 2);
    const layer = (q.get("layer") ?? "muscles") as Layer;
    const fit = q.get("fit") ? Number(q.get("fit")) : undefined;
    const jobs = ids.flatMap((id) => sexes.map((sex) => [id, sex] as const));
    two.width = w * shots.length * across;
    two.height = h * Math.ceil(jobs.length / across);
    ctx.fillStyle = "#141821";
    ctx.fillRect(0, 0, two.width, two.height);
    ctx.font = "12px sans-serif";
    for (const [n, [id, sex]] of jobs.entries()) {
      const [x, y] = [(n % across) * w * shots.length, Math.floor(n / across) * h];
      try {
        await load(id, sex);
        player.show(layer);
        const wrong = q.get("wrong") ? all[id]!.e[Number(q.get("wrong")) - 1] : null;
        if (wrong) player.compare({ id: wrong[0], region: wrong[1] });
        shots.forEach((t, i) => {
          if (sides) player.still(player.frames * telling(), fit, t);
          else player.still(player.frames * t, fit);
          ctx.drawImage(canvas, x + i * w, y, w, h);
          if (sides) {
            ctx.fillStyle = "#9aa5b8";
            ctx.fillText(String(t), x + i * w + 4, y + h - 5);
          }
        });
      } catch (e) {
        await say(`${id} ${sex} : ${String(e)}`);
      }
      ctx.fillStyle = "#f2f5fa";
      ctx.fillText(`${id}${sexes.length > 1 ? ` ${sex}` : ""}`, x + 4, y + 13);
      ctx.strokeStyle = "#4b566b";
      ctx.strokeRect(x, y, w * shots.length, h);
    }
    await save(q.get("out")!, two, "image/png");
  }
} catch (e) {
  await say(String(e));
}
await fetch("/__done", { method: "POST" });
