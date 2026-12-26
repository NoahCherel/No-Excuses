import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { createHash } from "node:crypto";
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, URL } from "node:url";
import { brand } from "./src/config/brand.ts";

const manifest = () =>
  JSON.stringify(
    {
      name: brand.name,
      short_name: brand.shortName,
      lang: "fr",
      start_url: "/",
      scope: "/",
      display: "standalone",
      orientation: "portrait",
      background_color: "#090B10",
      theme_color: "#090B10",
      icons: [
        { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
        { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
        { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
      ],
    },
    null,
    2,
  );

/**
 * Version des démonstrations 3D (`public/3d`) : le téléphone les garde d'une mise à jour de l'app à l'autre, et ne les
 * recharge que si elles ont changé. Seul un build a besoin de la vraie.
 */
function mediaVersion() {
  const dir = "public/3d";
  const hash = createHash("sha256");
  for (const f of (readdirSync(dir, { recursive: true }) as string[]).sort()) if (/\.(bin|webp)$/.test(f)) hash.update(f).update(readFileSync(path.join(dir, f)));
  return hash.digest("hex").slice(0, 10);
}

export default defineConfig(({ command }) => {
  const media = command === "build" ? mediaVersion() : "dev";
  return {
  define: { __MEDIA_VERSION__: JSON.stringify(media) },
  plugins: [
    react(),
    tailwindcss(),
    { name: "brand-html", transformIndexHtml: (html) => html.replaceAll("%APP_NAME%", brand.name) },
    {
      // Manifeste de la PWA : le nom vient de brand.ts, comme partout ailleurs.
      name: "manifest",
      configureServer(server) {
        server.middlewares.use("/manifest.webmanifest", (_req, res) => {
          res.setHeader("Content-Type", "application/manifest+json");
          res.end(manifest());
        });
      },
      generateBundle() {
        this.emitFile({ type: "asset", fileName: "manifest.webmanifest", source: manifest() });
      },
    },
    {
      // Essai du coach en local avec la vraie IA (`/?demo=1&ia=1`) : la clé reste ici, dans supabase/functions/.env.
      // Serveur de développement seulement, et seulement pour les pages de l'app elle-même.
      name: "coach-dev",
      apply: "serve",
      configureServer(server) {
        server.middlewares.use("/dev-coach", async (req, res) => {
          const answer = (status: number, body: unknown) => {
            res.statusCode = status;
            res.setHeader("Content-Type", "application/json");
            res.end(JSON.stringify(body));
          };
          if (req.method !== "POST" || req.headers["sec-fetch-site"] !== "same-origin") return answer(403, { error: "refusé" });
          try {
            const env = Object.fromEntries(
              readFileSync("supabase/functions/.env", "utf8")
                .split(/\r?\n/)
                .map((l) => /^([A-Z_]+)=(.*)$/.exec(l))
                .filter((m) => !!m)
                .map((m) => [m[1], m[2]!.replace(/^"|"$/g, "")]),
            );
            const chunks: Buffer[] = [];
            for await (const c of req) chunks.push(c as Buffer);
            const { askModel, sanitizeCoachRequest } = (await server.ssrLoadModule("/src/server/coach.ts")) as typeof import("./src/server/coach");
            const body = sanitizeCoachRequest(JSON.parse(Buffer.concat(chunks).toString("utf8")));
            if (!body) return answer(400, { error: "requête" });
            answer(200, await askModel(body, env.NANOGPT_MODEL || "z-ai/glm-5.3", env.NANOGPT_API_KEY ?? ""));
          } catch (e) {
            answer(502, { error: e instanceof Error ? e.message : "erreur" });
          }
        });
      },
    },
    {
      // Service worker : une version par build (le navigateur voit la mise à jour) et la liste des fichiers à garder hors ligne.
      name: "sw",
      apply: "build",
      writeBundle(options, bundle) {
        const dir = options.dir ?? "dist";
        const assets = Object.keys(bundle)
          .filter((f) => f.startsWith("assets/"))
          .sort()
          .map((f) => `/${f}`);
        const version = createHash("sha256").update(assets.join("\n")).digest("hex").slice(0, 12);
        const file = path.join(dir, "sw.js");
        const src = readFileSync(file, "utf8");
        const marks: [string, string][] = [
          ['const VERSION = "dev";', `const VERSION = "${version}";`],
          ['const MEDIA_VERSION = "dev";', `const MEDIA_VERSION = "${media}";`],
          ["const ASSETS = [];", `const ASSETS = ${JSON.stringify(assets)};`],
        ];
        if (!marks.every(([a]) => src.includes(a))) throw new Error("sw.js : marqueurs VERSION / MEDIA_VERSION / ASSETS introuvables");
        const out = marks.reduce((s, [a, b]) => s.replace(a, b), src);
        writeFileSync(file, out);
      },
    },
  ],
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  test: {
    globals: true,
    environment: "node",
    include: ["src/**/*.test.{ts,tsx}"],
    setupFiles: ["src/test/setup.ts"],
  },
  };
});
