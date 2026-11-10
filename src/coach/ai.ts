import { demoMode } from "@/api/mode";
import { supabase } from "@/api/supabase";
import type { CoachRequest } from "@/server/coach";

/**
 * Adaptateur IA du coach : la fonction serveur `coach` appelle NanoGPT (GLM) avec la clé, qui ne quitte
 * jamais le serveur. En démo, ou si l'appel échoue ou tarde, ce sont les répliques de secours (coach/replies.ts).
 */
export interface AiCoach {
  reply(input: CoachRequest): Promise<string>;
}

const TIMEOUT_MS = 20000;

export const aiCoach: AiCoach | null =
  !demoMode && supabase
    ? {
        async reply(input) {
          const call = supabase!.functions.invoke<{ text?: string }>("coach", { body: input });
          const timeout = new Promise<never>((_, reject) => setTimeout(() => reject(new Error("délai dépassé")), TIMEOUT_MS));
          const { data, error } = await Promise.race([call, timeout]);
          if (error || !data?.text) throw error ?? new Error("réponse vide");
          return data.text;
        },
      }
    : null;

export type { CoachRequest };
