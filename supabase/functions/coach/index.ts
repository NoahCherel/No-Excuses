// Coach IA : répond au texte libre et propose des changements de séance, via NanoGPT (API compatible OpenAI).
// Appelée par l'app avec la session de l'utilisateur. Secrets : NANOGPT_API_KEY, NANOGPT_MODEL (défaut z-ai/glm-5.3).
// La clé ne quitte jamais le serveur ; en cas d'échec, l'app répond avec ses répliques de secours.
import { chatMessages, parseCoachReply } from "../_shared/core.js";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  const key = Deno.env.get("NANOGPT_API_KEY");
  if (!key) return Response.json({ error: "indisponible" }, { status: 503, headers: cors });
  const model = Deno.env.get("NANOGPT_MODEL") || "z-ai/glm-5.3";
  try {
    const body = await req.json();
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
