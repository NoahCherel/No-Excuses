// Génère les clés VAPID (relances push) et le secret du cron, sans jamais les afficher.
// Écrit : supabase/functions/.env (secrets serveur), supabase/.cron-setup.sql, et ajoute la clé publique à .env.local.
// Tous ces fichiers sont ignorés par git.
// Usage : node scripts/setup-secrets.mjs ["mailto:toi@exemple.fr"]
import { existsSync, readFileSync, writeFileSync, appendFileSync } from "node:fs";

const b64url = (b) => Buffer.from(b).toString("base64url");
const pair = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
const pub = b64url(new Uint8Array(await crypto.subtle.exportKey("raw", pair.publicKey)));
const priv = (await crypto.subtle.exportKey("jwk", pair.privateKey)).d;
const cron = b64url(crypto.getRandomValues(new Uint8Array(32)));
const subject = process.argv[2] || "mailto:moi@exemple.fr";

const file = "supabase/functions/.env";
if (existsSync(file) && /VAPID_PRIVATE_KEY=/.test(readFileSync(file, "utf8"))) {
  console.log(`${file} contient déjà des clés : rien n'est remplacé.`);
  process.exit(0);
}
writeFileSync(
  file,
  [
    `VAPID_PUBLIC_KEY=${pub}`,
    `VAPID_PRIVATE_KEY=${priv}`,
    `VAPID_SUBJECT=${subject}`,
    `CRON_SECRET=${cron}`,
    "NANOGPT_API_KEY=",
    "NANOGPT_MODEL=z-ai/glm-5.3",
    "",
  ].join("\n"),
);
appendFileSync(".env.local", `\nVITE_VAPID_PUBLIC_KEY=${pub}\n`);

// SQL à coller une fois dans l'éditeur SQL de Supabase : le cron retrouve l'URL et le secret dans le Vault.
const url = (readFileSync(".env.local", "utf8").match(/VITE_SUPABASE_URL=(\S+)/) || [])[1] || "https://<ref>.supabase.co";
writeFileSync("supabase/.cron-setup.sql", `select vault.create_secret('${url}', 'project_url');\nselect vault.create_secret('${cron}', 'cron_secret');\n`);
console.log(`Clés écrites dans ${file} (secrets serveur) et clé publique ajoutée à .env.local.`);
console.log("SQL du cron écrit dans supabase/.cron-setup.sql (à coller dans l'éditeur SQL, puis à supprimer).");
console.log("Complète NANOGPT_API_KEY dans ce fichier, puis : npx supabase secrets set --env-file supabase/functions/.env");
