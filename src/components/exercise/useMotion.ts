import { useEffect, useState } from "react";
import { loadMotion, type Motion } from "@/api/motions";

/** Muscles, articulations et erreurs d'un mouvement. `undefined` : pas encore là ; `null` : rien à montrer. */
export function useMotion(id: string | undefined): Motion | null | undefined {
  const [state, setState] = useState<{ id: string; motion: Motion | null } | null>(null);
  useEffect(() => {
    if (!id) return;
    let on = true;
    loadMotion(id)
      .catch(() => null)
      .then((motion) => on && setState({ id, motion }));
    return () => {
      on = false;
    };
  }, [id]);
  if (!id) return null;
  return state?.id === id ? state.motion : undefined;
}
