import { useEffect, useRef, useState } from "react";

/** Nombre d'éléments dessinés d'un coup : assez pour remplir l'écran, peu pour ouvrir vite. */
const CHUNK = 24;

/**
 * Longue liste affichée par morceaux. `filter` change quand la recherche ou un filtre change : on repart alors du début.
 * `more` se place sous la liste : la suite arrive en défilant, ou au toucher.
 */
export function useChunks<T>(list: T[], filter: string): { shown: T[]; more: React.ReactNode } {
  const [state, setState] = useState({ filter, n: CHUNK });
  const n = state.filter === filter ? state.n : CHUNK;
  const left = list.length - n;
  return { shown: list.slice(0, n), more: left > 0 ? <More key={`${filter}-${n}`} left={left} onMore={() => setState({ filter, n: n + CHUNK })} /> : null };
}

function More({ left, onMore }: { left: number; onMore: () => void }) {
  const ref = useRef<HTMLButtonElement>(null);
  const go = useRef(onMore);
  go.current = onMore;
  useEffect(() => {
    if (!ref.current || typeof IntersectionObserver === "undefined") return;
    const seen = new IntersectionObserver((entries) => entries.some((e) => e.isIntersecting) && go.current(), { rootMargin: "600px" });
    seen.observe(ref.current);
    return () => seen.disconnect();
  }, []);
  return (
    <button ref={ref} type="button" className="tbtn self-center" onClick={onMore}>
      Afficher la suite · {left}
    </button>
  );
}
