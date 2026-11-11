import { demoMode } from "@/api/mode";
import { supabase } from "@/api/supabase";
import type { CoachReply, CoachRequest } from "@/server/coach";

/**
 * Adaptateur IA du coach : la fonction serveur `coach` appelle NanoGPT (GLM) avec la clé, qui ne quitte
 * jamais le serveur. Elle renvoie un texte et des actions proposées, validées ensuite dans l'app. En démo, ou si l'appel échoue ou tarde, ce sont les répliques de secours (coach/replies.ts).
 */
export interface AiCoach {
  reply(input: CoachRequest): Promise<CoachReply>;
}

const TIMEOUT_MS = 28000;

export const aiCoach: AiCoach | null =
  !demoMode && supabase
    ? {
        async reply(input) {
          const call = supabase!.functions.invoke<{ text?: string; actions?: unknown[] }>("coach", { body: input });
          const timeout = new Promise<never>((_, reject) => setTimeout(() => reject(new Error("délai dépassé")), TIMEOUT_MS));
          const { data, error } = await Promise.race([call, timeout]);
          if (error || !data?.text) throw error ?? new Error("réponse vide");
          return { text: data.text, actions: Array.isArray(data.actions) ? data.actions : [] };
        },
      }
    : null;

export type { CoachRequest };
