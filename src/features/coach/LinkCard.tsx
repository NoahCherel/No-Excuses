import { ChevronRight } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { ExerciseMedia } from "@/components/exercise/ExerciseMedia";
import type { CoachLink } from "@/domain/types";
import { useApp } from "@/store/app";
import { openLink } from "./links";

/** Un écran à un toucher sous la réponse du coach. Pour un exercice : sa vignette et ses muscles, vers la démonstration 3D. */
export function LinkCard({ link, onOpen }: { link: CoachLink; onOpen?: () => void }) {
  const navigate = useNavigate();
  const exercise = useApp((s) => (link.screen === "exercice" ? s.exercises.find((e) => e.id === link.target) : undefined));
  const open = () => {
    onOpen?.();
    openLink(link, navigate);
  };
  if (exercise)
    return (
      <button type="button" onClick={open} aria-label={`${exercise.name} : voir la démonstration`} className="row flex min-h-16 w-full max-w-[88%] items-center gap-3 rounded-bouton border border-contour bg-surface-1 py-2 pr-3 pl-2 text-left">
        <ExerciseMedia exercise={exercise} width={76} />
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="leading-tight font-semibold">{exercise.name}</span>
          <span className="text-[13px] text-texte-2">
            {exercise.muscle} · {exercise.equipment.toLowerCase()}
          </span>
        </span>
        <ChevronRight size={18} aria-hidden="true" className="flex-none text-texte-2" />
      </button>
    );
  return (
    <button type="button" onClick={open} className="row flex min-h-12 max-w-[88%] items-center gap-2 self-start rounded-full border border-contour bg-surface-1 py-2 pr-3 pl-4 text-left font-semibold">
      <span>{link.label}</span>
      <ChevronRight size={18} aria-hidden="true" className="flex-none text-accent" />
    </button>
  );
}
