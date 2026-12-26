/**
 * node scripts/3d/render.mjs thumbs [id…]            → public/3d/thumbs/ (homme et femme)
 * node scripts/3d/render.mjs views [id…]             → `v` dans src/data/motions.json : le côté d'où le muscle se voit le mieux
 * node scripts/3d/render.mjs body                   → public/3d/body/ : la carte du corps, un masque par groupe musculaire
 * node scripts/3d/render.mjs sheet <image.png> [cle=valeur…] <id…>   → planche de contrôle
 *
 * Ouvre le studio dans Chrome sans fenêtre (CHROME : son chemin, s'il n'est pas trouvé), plusieurs pages à la fois.
 */
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createServer } from "vite";

const [mode, ...rest] = process.argv.slice(2);
const chrome =
  process.env.CHROME ??
  ["C:/Program Files/Google/Chrome/Application/chrome.exe", "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", "/usr/bin/google-chrome"].find((f) => fs.existsSync(f));
if (!chrome) throw new Error("Chrome introuvable : indique son chemin dans CHROME");

const body = (req) => new Promise((ok) => {
  const parts = [];
  req.on("data", (d) => parts.push(d)).on("end", () => ok(Buffer.concat(parts)));
});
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
        if (url.pathname === "/__save") {
          const file = path.resolve(url.searchParams.get("file"));
          fs.mkdirSync(path.dirname(file), { recursive: true });
          fs.writeFileSync(file, data);
        } else if (url.pathname === "/__views") Object.assign(views, JSON.parse(data.toString()));
        else if (url.pathname === "/__log") console.log(data.toString());
        else if (!--left) finish();
        res.end("ok");
      });
    },
  }],
});
await server.listen();
const base = `http://localhost:${server.config.server.port ?? 5390}/scripts/3d/studio.html`;

let pages;
if (mode === "thumbs" || mode === "views") {
  const ids = rest.length ? rest : Object.keys(JSON.parse(fs.readFileSync("src/data/motions.json", "utf8")));
  const n = Math.min(6, Math.ceil(ids.length / 20));
  const size = Math.ceil(ids.length / n);
  pages = Array.from({ length: n }, (_, i) => new URLSearchParams({ mode, ...(mode === "views" ? { size: "120x100" } : { sex: "male,female" }), ids: ids.slice(i * size, (i + 1) * size).join() }));
} else if (mode === "body") {
  pages = [new URLSearchParams({ mode, sex: "male,female", size: "680x1440", main: "#000000" })];
} else {
  const [out, ...args] = rest;
  const options = Object.fromEntries(args.filter((a) => a.includes("=")).map((a) => a.split("=")));
  pages = [new URLSearchParams({ mode: "sheet", out, ...options, ids: args.filter((a) => !a.includes("=")).join() })];
}
left = pages.length;
const dirs = [];
const children = pages.map((q, i) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), `studio-${i}-`));
  dirs.push(dir);
  return spawn(chrome, ["--headless=new", `--user-data-dir=${dir}`, "--no-first-run", "--enable-unsafe-swiftshader", "--window-size=900,700", `${base}?${q}`], { stdio: "ignore" });
});
await done;
children.forEach((c) => c.kill());
if (mode === "views") {
  const file = "src/data/motions.json";
  const motions = JSON.parse(fs.readFileSync(file, "utf8"));
  for (const [id, side] of Object.entries(views)) {
    delete motions[id].v;
    if (side !== null) motions[id].v = side;
  }
  fs.writeFileSync(file, `{\n${Object.keys(motions).map((k) => `${JSON.stringify(k)}:${JSON.stringify(motions[k])}`).join(",\n")}\n}\n`);
  console.log(Object.keys(views).length, "mouvements,", Object.values(views).filter((x) => x !== null).length, "vus d'un autre côté");
}
await server.close();
for (const dir of dirs) try { fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch { /* Chrome finit de se fermer */ }
process.exit(0);
