// Coach IA : répond au texte libre et propose des changements de séance, via NanoGPT (API compatible OpenAI).
// Appelée par l'app avec la session de l'utilisateur. Secrets : NANOGPT_API_KEY, NANOGPT_MODEL (défaut z-ai/glm-5.3),
// COACH_DAILY_LIMIT (défaut 50), ALLOWED_ORIGIN (défaut *).
// La clé ne quitte jamais le serveur ; en cas d'échec, l'app répond avec ses répliques de secours.
import { createClient } from "jsr:@supabase/supabase-js@2";
import { chatMessages, parseCoachReply, sanitizeCoachRequest } from "../_shared/core.js";

const env = (k: string) => Deno.env.get(k) ?? "";
const MAX_BODY_BYTES = 98_304;
const DEFAULT_DAILY_LIMIT = 50;

Deno.serve(async (req) => {
  const cors = {
    "Access-Control-Allow-Origin": env("ALLOWED_ORIGIN") || "*",
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  };
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });

  const key = env("NANOGPT_API_KEY");
  const secretKey = env("SUPABASE_SECRET_KEY") || env("SUPABASE_SERVICE_ROLE_KEY");
  if (!key || !secretKey) return Response.json({ error: "indisponible" }, { status: 503, headers: cors });

  // 1. Utilisateur connecté obligatoire (bloque la clé publique anon).
  const authHeader = req.headers.get("Authorization") ?? "";
  const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
  if (!token) return Response.json({ error: "interdit" }, { status: 401, headers: cors });

  const db = createClient(env("SUPABASE_URL"), secretKey, { auth: { persistSession: false } });
  const { data: authData, error: authErr } = await db.auth.getUser(token);
  if (authErr || !authData?.user) return Response.json({ error: "interdit" }, { status: 401, headers: cors });

  // 2. Taille brute maximale (96 Ko).
  const raw = await req.text();
  if (raw.length > MAX_BODY_BYTES) return Response.json({ error: "trop_long" }, { status: 413, headers: cors });

  // 3. Validation et troncature de la requête avant de toucher au quota.
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return Response.json({ error: "invalide" }, { status: 400, headers: cors });
  }
  const body = sanitizeCoachRequest(parsed);
  if (!body) return Response.json({ error: "invalide" }, { status: 400, headers: cors });

  // 4. Décompte du quota journalier (en cas d'erreur RPC, 503 fait retomber l'app sur ses répliques locales).
  const parsedLimit = Number.parseInt(env("COACH_DAILY_LIMIT"), 10);
  const limit = Number.isNaN(parsedLimit) ? DEFAULT_DAILY_LIMIT : parsedLimit;
  const { data: allowed, error: quotaErr } = await db.rpc("consume_ai_quota", { p_user_id: authData.user.id, p_limit: limit });
  if (quotaErr) return Response.json({ error: "indisponible" }, { status: 503, headers: cors });
  if (!allowed) return Response.json({ error: "limite" }, { status: 429, headers: cors });

  // 5. Appel à NanoGPT.
  const model = env("NANOGPT_MODEL") || "z-ai/glm-5.3";
  try {
    const res = await fetch("https://nano-gpt.com/api/v1/chat/completions", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ model, messages: chatMessages(body), temperature: 0.5, max_tokens: 1400 }),
      signal: AbortSignal.timeout(25000),
    });
    if (res.status === 429) return Response.json({ error: "limite" }, { status: 429, headers: cors });
    if (!res.ok) return Response.json({ error: "fournisseur", status: res.status }, { status: 502, headers: cors });
    const data = await res.json();
    // Les actions repartent telles quelles : l'app les valide avant d'en appliquer une seule.
    const reply = parseCoachReply(data.choices?.[0]?.message?.content ?? "");
    if (!reply.text) return Response.json({ error: "vide" }, { status: 502, headers: cors });
    return Response.json({ text: reply.text, actions: reply.actions, model }, { headers: cors });
  } catch (e) {
    console.error(e);
    return Response.json({ error: "indisponible" }, { status: 503, headers: cors });
  }
});
