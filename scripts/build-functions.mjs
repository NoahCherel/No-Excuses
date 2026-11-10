// Empaquette la logique partagée (domaine, répliques, Web Push) pour les fonctions Supabase.
// Usage : npm run build:functions (avant `supabase functions deploy`).
import { build } from "esbuild";

await build({
  entryPoints: ["src/server/index.ts"],
  bundle: true,
  format: "esm",
  platform: "neutral",
  target: "es2022",
  outfile: "supabase/functions/_shared/core.js",
  tsconfig: "tsconfig.json",
  banner: { js: "// Fichier généré par scripts/build-functions.mjs : ne pas modifier à la main." },
});
console.log("supabase/functions/_shared/core.js");
