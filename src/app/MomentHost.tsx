import { X } from "lucide-react";
import { useEffect } from "react";
import { Button } from "@/components/ui/button";
import { milestoneLine, milestoneTitle } from "@/domain/milestones";
import { useApp } from "@/store/app";
import { watchMoments } from "@/store/moments";

/**
 * Moment fort : une animation unique (les cases qui se remplissent d'un coup) et une phrase du coach.
 * Ni confettis ni son ; la réduction des animations est respectée.
 */
export function MomentHost() {
  useEffect(() => watchMoments(), []);
  const m = useApp((s) => s.moment);
  if (!m) return null;
  const close = () => useApp.setState({ moment: null });
  return (
    <div role="dialog" aria-modal="true" aria-label={milestoneTitle(m)} className="anim-in fixed inset-0 z-[48] flex items-center justify-center bg-fond/95 px-5">
      <div className="flex w-full max-w-[430px] flex-col gap-6">
        <div className="flex justify-end">
          <button type="button" aria-label="Fermer" onClick={close} className="flex size-11 items-center justify-center rounded-full border border-contour">
            <X size={20} aria-hidden="true" />
          </button>
        </div>
        <div className="flex gap-2" aria-hidden="true">
          {[0, 1, 2].map((i) => (
            <span key={i} className="case-fill block h-16 flex-1 rounded-bouton border-2 border-accent bg-[linear-gradient(var(--accent),var(--accent))] bg-bottom bg-no-repeat" style={{ animationDelay: `${i * 120}ms` }} />
          ))}
        </div>
        <span className="libelle">Moment fort</span>
        <h1 className="affiche m-0 text-[88px] leading-none text-accent">{milestoneTitle(m)}</h1>
        <p className="affiche m-0 text-[28px]">{milestoneLine(m)}</p>
        <Button onClick={close}>Continuer</Button>
      </div>
    </div>
  );
}
