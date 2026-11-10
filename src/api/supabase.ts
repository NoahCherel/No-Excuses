import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { supabaseConfigured } from "./mode";

/** Client Supabase du navigateur (clé publishable : publique par conception, la sécurité vient du RLS). */
export const supabase: SupabaseClient | null = supabaseConfigured
  ? createClient(import.meta.env.VITE_SUPABASE_URL as string, import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false },
    })
  : null;
