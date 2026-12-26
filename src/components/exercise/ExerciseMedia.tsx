import { useState } from "react";
import type { Exercise } from "@/domain/types";
import { cn } from "@/lib/utils";
import { thumbUrl } from "./3d/files";
import { BodyMap } from "./BodyMap";
import { useSex } from "./useSex";

/**
 * Image d'un exercice : le mouvement 3D pris à mi-course, le muscle qui travaille en couleur. Un exercice perso, ou une image
 * introuvable hors ligne, montre la carte du corps à la place. La démonstration animée est dans `Demo`.
 */
export function ExerciseMedia({
  exercise,
  width = 56,
  fluid = false,
  label,
  className,
}: {
  exercise: Pick<Exercise, "muscle" | "secondary" | "motion">;
  width?: number;
  /** Prend toute la largeur donnée par son parent ; `width` reste l'ordre de grandeur. */
  fluid?: boolean;
  label?: string;
  className?: string;
}) {
  const sex = useSex();
  const [failed, setFailed] = useState<string | null>(null);
  const src = exercise.motion ? thumbUrl(exercise.motion, sex) : null;
  const height = Math.round((width * 5) / 6);
  return (
    <span data-exercise-image aria-hidden={label ? undefined : true} className={cn("flex flex-none items-center justify-center overflow-hidden rounded-xl bg-surface-2", className)} style={fluid ? { width: "100%", aspectRatio: "6 / 5" } : { width, height }}>
      {src && failed !== src ? (
        <img src={src} alt={label ?? ""} width={width} height={height} loading="lazy" decoding="async" className="vignette h-full w-full object-contain" onError={() => setFailed(src)} />
      ) : (
        <BodyMap main={exercise.muscle} secondary={exercise.secondary} label={label} width={Math.round(height * 0.92)} bare />
      )}
    </span>
  );
}
