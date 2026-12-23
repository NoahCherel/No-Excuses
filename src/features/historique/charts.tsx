import { ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";

/** Courbe et navigation communes aux graphiques de l'historique. */

export const TONE_FILL = { accent: "var(--accent)", tension: "var(--tension)", echec: "var(--echec)" } as const;

export interface ChartPoint {
  y: number;
  tone: "accent" | "tension" | "echec" | "texte";
  /** Place dans le temps, de 0 à 1, quand les points ne sont pas à intervalles réguliers. */
  x?: number;
}

export function Nav({ label, onPrev, onNext, read, prevOff, nextOff }: { label: string; onPrev: () => void; onNext: () => void; read: string; prevOff?: boolean; nextOff?: boolean }) {
  return (
    <div className="flex items-center gap-2">
      <button type="button" aria-label={`${label} précédent${label === "Semaine" ? "e" : ""}`} onClick={onPrev} disabled={prevOff} className="flex size-11 flex-none items-center justify-center rounded-full border border-contour disabled:opacity-35">
        <ChevronLeft size={18} aria-hidden="true" />
      </button>
      <span role="status" className="flex-1 text-center text-sm font-semibold">
        {read}
      </span>
      <button type="button" aria-label={`${label} suivant${label === "Semaine" ? "e" : ""}`} onClick={onNext} disabled={nextOff} className="flex size-11 flex-none items-center justify-center rounded-full border border-contour disabled:opacity-35">
        <ChevronRight size={18} aria-hidden="true" />
      </button>
    </div>
  );
}

export function LineChart({ points, aria, height = 120, bands = true, highlight }: { points: ChartPoint[]; aria: string; height?: number; bands?: boolean; highlight: number }) {
  const W = 350;
  const n = points.length;
  const xy = points.map((p, i) => ({ x: n === 1 ? W / 2 : Math.round(12 + (p.x ?? i / (n - 1)) * (W - 24)), y: p.y }));
  /** L'étiquette d'un repère passe à gauche quand la courbe traverse sa place à droite, et pas à gauche. */
  const side = (top: number) => {
    const crossed = (list: typeof xy) => list.some((p) => p.y > top - 4 && p.y < top + 20);
    return crossed(xy.filter((p) => p.x > W * 0.68)) && !crossed(xy.filter((p) => p.x < W * 0.32)) ? "left-0" : "right-0";
  };
  return (
    <div className="relative w-full" style={{ height }}>
      {bands && (
        <>
          <div className="absolute inset-x-0 top-[31px] border-t border-bordure" />
          <span className={cn("absolute top-[14px] text-xs text-texte-2", side(14))}>85 % · régulier</span>
          <div className="absolute inset-x-0 top-[67px] border-t border-bordure" />
          <span className={cn("absolute top-[70px] text-xs text-texte-2", side(70))}>60 % · fragile</span>
        </>
      )}
      <svg width="100%" height={height} viewBox={`0 0 ${W} ${height}`} preserveAspectRatio="none" role="img" aria-label={aria} className="absolute inset-0 overflow-visible">
        <polyline points={xy.map((p) => `${p.x},${p.y}`).join(" ")} fill="none" stroke="var(--texte)" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
      </svg>
      {/* Hors du dessin, qui s'étire avec la largeur : les points restent ronds sur ordinateur. */}
      {xy.map((p, i) => {
        // Au-delà de 40 points, la ligne suffit : seul le point lu reste marqué.
        if (n > 40 && i !== highlight) return null;
        const d = i === highlight ? 12 : n > 14 ? 5 : 8;
        return (
          <span
            key={i}
            aria-hidden="true"
            className="absolute rounded-full outline-[1.5px] outline-fond"
            style={{ left: `${(p.x / W) * 100}%`, top: p.y, width: d, height: d, marginLeft: -d / 2, marginTop: -d / 2, background: points[i]!.tone === "texte" ? "var(--texte)" : TONE_FILL[points[i]!.tone] }}
          />
        );
      })}
    </div>
  );
}
