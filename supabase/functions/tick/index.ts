// Passage toutes les 5 minutes (pg_cron) : transitions automatiques et relances push de chaque compte.
// Protégé par l'en-tête x-cron-secret. Secrets : CRON_SECRET, VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT.
import { createClient } from "jsr:@supabase/supabase-js@2";
import { addDays, instantDate, isSundayRecapWindow, localInstant, pauseNow, planTick, sendPush, sundayStreak, tickWindow, weekIds, weekStart } from "../_shared/core.js";

const env = (k: string) => Deno.env.get(k) ?? "";
const enc = new TextEncoder();

function validSecret(got: string | null, expected: string): boolean {
  if (!expected || !got) return false;
  const a = enc.encode(got);
  const b = enc.encode(expected);
  if (a.byteLength !== b.byteLength) return false;
  let diff = 0;
  for (let i = 0; i < a.byteLength; i++) diff |= a[i]! ^ b[i]!;
  return diff === 0;
}

Deno.serve(async (req) => {
  if (!validSecret(req.headers.get("x-cron-secret"), env("CRON_SECRET"))) {
    return new Response("interdit", { status: 401 });
  }
  // Clé serveur injectée par Supabase (nouvelle clé secrète, ou ancienne clé service_role).
  const db = createClient(env("SUPABASE_URL"), env("SUPABASE_SECRET_KEY") || env("SUPABASE_SERVICE_ROLE_KEY"), { auth: { persistSession: false } });
  const vapid = { publicKey: env("VAPID_PUBLIC_KEY"), privateKey: env("VAPID_PRIVATE_KEY"), subject: env("VAPID_SUBJECT") };
  const { data: profiles, error } = await db.from("profiles").select("*").eq("onboarded", true);
  if (error) return new Response(error.message, { status: 500 });

  let sent = 0;
  for (const p of profiles ?? []) {
    try {
      const now = localInstant(new Date(), p.timezone || "Europe/Paris");
      const day = instantDate(now);
      const monday = weekStart(day);
      const win = tickWindow(now);
      const pausing = pauseNow(!!p.pause, p.pause?.until ?? null, p.pauses ?? [], day);
      // La fenêtre, plus les séances du programme déplacées ailleurs : sinon elles renaîtraient à leur ancienne date.
      const { data: rows, error: rowsError } = await db
        .from("sessions")
        .select("data")
        .eq("user_id", p.user_id)
        .or(`and(date.gte.${win.from},date.lte.${win.to}),id.in.(${weekIds(now).join(",")})`);
      // Lecture en échec : on ne crée rien à l'aveugle, le prochain passage reprendra.
      if (rowsError) throw rowsError;
      const sessions = (rows ?? []).map((r: { data: unknown }) => r.data);
      const ids = [
        ...sessions.map((s: { id: string }) => s.id),
        `s-${addDays(day, 1)}`,
        `w-${monday}`,
        ...(pausing.pauseUntil ? [`pause-${pausing.pauseUntil}`] : []),
      ];
      const { data: already } = await db.from("sent_reminders").select("session_id, key").eq("user_id", p.user_id).in("session_id", ids.length ? ids : ["-"]);
      // Uniquement le dimanche entre 19 h et 19 h 15 : charge l'historique récent pour calculer la vraie série.
      let streak = 0;
      if (!pausing.paused && p.notifications?.sundayRecap && (p.coach?.frequency ?? "normale") !== "min" && isSundayRecapWindow(now)) {
        const { data: histRows } = await db.from("sessions").select("data").eq("user_id", p.user_id).gte("date", addDays(monday, -364)).lte("date", win.to);
        const hist = (histRows ?? []).map((r: { data: unknown }) => r.data);
        streak = sundayStreak(
          hist,
          { signupDate: p.signup_date ?? monday, program: p.program ?? [], goals: p.goals ?? [], pauses: p.pauses ?? [] },
          now,
        );
      }
      // Une carte déjà écrite par l'app ouverte n'est pas réécrite (ignoreDuplicates).
      const result = planTick(
        {
          now,
          sessions,
          notifications: p.notifications,
          frequency: p.coach?.frequency ?? "normale",
          paused: !!p.pause,
          pauseUntil: p.pause?.until ?? null,
          durationMin: p.duration_min ?? 60,
          sent: new Set((already ?? []).map((r: { session_id: string; key: string }) => `${r.session_id}:${r.key}`)),
          program: p.program ?? [],
          goals: p.goals ?? [],
          pauses: p.pauses ?? [],
          signupDate: p.signup_date ?? undefined,
          tone: p.coach?.tone ?? "direct",
          streak,
        },
      );

      if (result.clearPause) {
        await db.from("profiles").update({ pause: null }).eq("user_id", p.user_id);
      }
      if (result.updates.length) {
        await db.from("sessions").upsert(result.updates.map((s: { id: string; date: string; status: string }) => ({ user_id: p.user_id, id: s.id, date: s.date, status: s.status, data: s })));
      }
      if (result.thread.length) {
        await db.from("thread_items").upsert(result.thread.map((t: { id: string; at: string }) => ({ user_id: p.user_id, id: t.id, at: t.at, data: t })), { ignoreDuplicates: true });
      }
      if (!result.pushes.length) continue;

      await db.from("sent_reminders").upsert(result.pushes.map((x: { sessionId: string; key: string }) => ({ user_id: p.user_id, session_id: x.sessionId, key: x.key })));
      const { data: subs } = await db.from("push_subscriptions").select("*").eq("user_id", p.user_id).order("created_at", { ascending: false }).limit(10);
      for (const push of result.pushes) {
        for (const sub of subs ?? []) {
          try {
            const status = await sendPush(sub, { title: push.title, body: push.body, url: push.url, tag: `${push.sessionId}:${push.key}` }, vapid);
            if (status === 404 || status === 410) await db.from("push_subscriptions").delete().eq("id", sub.id);
            else if (status < 300) sent++;
          } catch (e) {
            console.error("envoi impossible", e);
          }
        }
      }
    } catch (e) {
      console.error("erreur compte", p.user_id, e);
    }
  }
  return Response.json({ ok: true, comptes: profiles?.length ?? 0, envoyees: sent });
});
