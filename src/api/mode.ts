/**
 * Démo ou vrai compte. La démo (données fictives, heure simulée, panneau) tourne :
 * avec `?demo=1`, sans variables Supabase, et dans les tests.
 */

const env = import.meta.env;

export const supabaseConfigured = !!(env.VITE_SUPABASE_URL && env.VITE_SUPABASE_PUBLISHABLE_KEY);

function detectDemo(): boolean {
  if (env.MODE === "test" || !supabaseConfigured) return true;
  try {
    if (new URLSearchParams(window.location.search).get("demo") === "1") sessionStorage.setItem("demo", "1");
    return sessionStorage.getItem("demo") === "1";
  } catch {
    return false;
  }
}

export const demoMode = typeof window === "undefined" ? true : detectDemo();

/** Quitter la démo (retour au vrai compte). */
export function leaveDemo() {
  try {
    sessionStorage.removeItem("demo");
  } catch {
    /* rien à faire */
  }
  window.location.href = "/";
}
