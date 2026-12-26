/**
 * node scripts/3d/render.mjs thumbs [id…]            → public/3d/thumbs/ (homme et femme)
 * node scripts/3d/render.mjs views [id…]             → `v` dans src/data/motions.json : le côté d'où l'exercice se lit le mieux
 * node scripts/3d/render.mjs body                   → public/3d/body/ : la carte du corps, un masque par groupe musculaire
 * node scripts/3d/render.mjs sheet <image.png> [cle=valeur…] [id…]   → planche de contrôle ; sans identifiant, toute la bibliothèque,
 *                                                                    en plusieurs planches (image-1.png, image-2.png…) de `per` mouvements
 *
 * Ouvre le studio dans Chrome sans fenêtre (CHROME : son chemin, s'il n'est pas trouvé), plusieurs pages à la fois.
 */
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createServer } from "vite";

/** Côtés choisis à l'œil, là où le calcul se trompe : machine qui cache tout, geste qui ne se lit que de face, dos penché vu par les fesses. */
const CHOSEN = {
  "barbell-deadlift": 125,
  "deficit-deadlift": 125,
  "dumbbell-deadlift": 125,
  "pendulum-squat-v-squat": 0,
  "machine-plate-loaded-front-military-press": 0,
  "hanging-windshield-wipers": 0,
  "dumbbell-lying-single-arm-rear-lateral-raise": 150,
  "frog-pump": 75,
  "thread-the-needle": 75,
  "barbell-bent-over-row": 112,
  "barbell-bent-over-row-overhand": 112,
  "underhand-barbell-row": 112,
  "pendlay-row": 112,
  "yates-row": 112,
  "barbell-rear-delt-row": 112,
  "dumbbell-row-bilateral": 112,
  "dumbbell-row-unilateral": 100,
  "kettlebell-row": 112,
  "kettlebell-row-single": 100,
  "kettlebell-gorilla-row": -100,
  "landmine-t-bar-rows": 100,
  "single-arm-landmine-row": 100,
  "meadows-row": 75,
  "chest-supported-dumbbell-row": 125,
  "backpack-row": 100,
  "walking-knee-hugs": 75,
};

const [mode, ...rest] = process.argv.slice(2);
const chrome =
  process.env.CHROME ??
  ["C:/Program Files/Google/Chrome/Application/chrome.exe", "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", "/usr/bin/google-chrome"].find((f) => fs.existsSync(f));
if (!chrome) throw new Error("Chrome introuvable : indique son chemin dans CHROME");

const body = (req) => new Promise((ok) => {
  const parts = [];
  req.on("data", (d) => parts.push(d)).on("end", () => ok(Buffer.concat(parts)));
});
/** Windows refuse d'écrire un fichier qu'une autre page est en train de lire : on réessaie. */
async function save(file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  for (let i = 0; ; i++)
    try {
      return fs.writeFileSync(file, data);
    } catch (e) {
      if (i === 20) throw e;
      await new Promise((ok) => setTimeout(ok, 100));
    }
}
const views = {};
let left = 0;
let finish;
const done = new Promise((ok) => (finish = ok));
const server = await createServer({
  server: { port: 5390, strictPort: false },
  logLevel: "error",
  plugins: [{
    name: "studio",
    configureServer(s) {
      s.middlewares.use(async (req, res, next) => {
        const url = new URL(req.url, "http://x");
        if (req.method !== "POST" || !url.pathname.startsWith("/__")) return next();
        const data = await body(req);
        if (url.pathname === "/__save") await save(path.resolve(url.searchParams.get("file")), data);
        else if (url.pathname === "/__views") Object.assign(views, JSON.parse(data.toString()));
        else if (url.pathname === "/__log") console.log(data.toString());
        else {
          openNext();
          if (!--left) finish();
        }
        res.end("ok");
      });
    },
  }],
});
await server.listen();
const base = `http://localhost:${server.config.server.port ?? 5390}/scripts/3d/studio.html`;

/** Les vignettes ont la couleur dans l'image : elle vient des tokens de l'app. Après un changement de palette, refaire `thumbs`. */
const css = fs.readFileSync("src/styles/tokens.css", "utf8");
const token = (name) => css.match(new RegExp(`${name}:\\s*(#\\w{6})`))[1];
const colors = { main: token("--muscle"), help: token("--muscle-aide") };

let pages;
if (mode === "thumbs" || mode === "views") {
  const named = rest.filter((a) => !a.includes("="));
  // main=, help=, dir= et sex= : essayer une palette à part, sans toucher aux vignettes de l'app.
  const options = Object.fromEntries(rest.filter((a) => a.includes("=")).map((a) => a.split("=")));
  const ids = named.length ? named : Object.keys(JSON.parse(fs.readFileSync("src/data/motions.json", "utf8")));
  const n = Math.min(6, Math.ceil(ids.length / 20));
  const size = Math.ceil(ids.length / n);
  pages = Array.from({ length: n }, (_, i) => new URLSearchParams({ mode, ...(mode === "views" ? { size: "120x100" } : { sex: "male,female", ...colors, ...options }), ids: ids.slice(i * size, (i + 1) * size).join() }));
} else if (mode === "body") {
  pages = [new URLSearchParams({ mode, sex: "male,female", size: "680x1440", main: "#000000" })];
} else {
  const [out, ...args] = rest;
  const options = Object.fromEntries(args.filter((a) => a.includes("=")).map((a) => a.split("=")));
  const named = args.filter((a) => !a.includes("="));
  const ids = named.length ? named : Object.keys(JSON.parse(fs.readFileSync("src/data/motions.json", "utf8")));
  const per = Number(options.per ?? (named.length ? ids.length : 48));
  pages = Array.from({ length: Math.ceil(ids.length / per) }, (_, i) =>
    new URLSearchParams({ mode: "sheet", ...colors, ...options, out: ids.length > per ? out.replace(/(\.\w+)$/, `-${i + 1}$1`) : out, ids: ids.slice(i * per, (i + 1) * per).join() }));
}
left = pages.length;
const dirs = [];
const children = [];
/** Six pages à la fois au plus : une finie, la suivante s'ouvre. */
function openNext() {
  const q = pages[children.length];
  if (!q) return;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), `studio-${children.length}-`));
  dirs.push(dir);
  children.push(spawn(chrome, ["--headless=new", `--user-data-dir=${dir}`, "--no-first-run", "--enable-unsafe-swiftshader", "--window-size=900,700", `${base}?${q}`], { stdio: "ignore" }));
}
for (let i = 0; i < 6; i++) openNext();
await done;
children.forEach((c) => c.kill());
if (mode === "views") {
  const file = "src/data/motions.json";
  const motions = JSON.parse(fs.readFileSync(file, "utf8"));
  for (const [id, found] of Object.entries(views)) {
    const side = id in CHOSEN ? CHOSEN[id] : found;
    delete motions[id].v;
    if (side !== null) motions[id].v = side;
  }
  fs.writeFileSync(file, `{\n${Object.keys(motions).map((k) => `${JSON.stringify(k)}:${JSON.stringify(motions[k])}`).join(",\n")}\n}\n`);
  console.log(Object.keys(views).length, "mouvements,", Object.values(views).filter((x) => x !== null).length, "vus d'un autre côté");
}
await server.close();
for (const dir of dirs) try { fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch { /* Chrome finit de se fermer */ }
process.exit(0);
