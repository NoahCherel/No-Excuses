import type { Exercise, PlanItem } from "@/domain/types";
import { exerciseOf } from "@/domain/content";
import { cn } from "@/lib/utils";
import { ExerciseMedia } from "./ExerciseMedia";

/** Les six premiers exercices d'une séance, en images, sur toute la largeur. */
export function PlanStrip({ items, library, className }: { items: Pick<PlanItem, "exerciseId">[]; library: Exercise[]; className?: string }) {
  return (
    <span className={cn("grid grid-cols-6 gap-1.5", className)}>
      {items.slice(0, 6).map((i, k) => (
        <ExerciseMedia key={k} exercise={exerciseOf(i.exerciseId, library)} width={48} fluid />
      ))}
    </span>
  );
}
