import { BodyMap } from "@/components/exercise/BodyMap";
import { ExerciseMedia } from "@/components/exercise/ExerciseMedia";
import { MUSCLES } from "@/domain/content";
import type { Exercise, Muscle } from "@/domain/types";

/** Où regarder sur la carte du corps (face à gauche, dos à droite), en % de l'image, et de combien s'approcher. */
const FOCUS: Record<Muscle, [x: number, y: number, width: number]> = {
  Pectoraux: [25, 28, 300],
  Dos: [75, 33, 270],
  Trapèzes: [75, 22, 330],
  Lombaires: [75, 40, 330],
  Épaules: [25, 24, 240],
  Biceps: [25, 32, 235],
  Triceps: [75, 32, 235],
  "Avant-bras": [25, 41, 215],
  Quadriceps: [25, 58, 270],
  Ischios: [75, 62, 280],
  Fessiers: [75, 49, 300],
  Adducteurs: [25, 57, 330],
  Mollets: [75, 76, 300],
  Abdos: [25, 39, 310],
  Cardio: [25, 47, 150],
};

const STRETCH: Pick<Exercise, "muscle" | "secondary" | "motion"> = { muscle: "Fessiers", secondary: [], motion: "worlds-greatest-stretch" };

/** Gros plan sur un muscle, en couleur sur l'écorché. Décor : le nom est écrit à côté. */
export function MuscleCloseUp({ muscle, scale = 1 }: { muscle: Muscle; scale?: number }) {
  const [x, y, width] = FOCUS[muscle];
  return (
    <span className="relative block h-full w-full overflow-hidden" aria-hidden="true">
      <span className="absolute top-1/2 left-1/2 block" style={{ transform: `translate(${-x}%, ${-y}%)` }}>
        <BodyMap main={muscle} width={Math.round(width * scale)} bare />
      </span>
    </span>
  );
}

/** Entrée de la bibliothèque : choisir par muscle, en le voyant. */
export function MuscleGrid({ library, onPick, onStretch }: { library: Exercise[]; onPick: (m: Muscle) => void; onStretch: () => void }) {
  const count = (f: (e: Exercise) => boolean) => library.filter(f).length;
  return (
    <div role="group" aria-label="Muscle" className="grid grid-cols-4 gap-1.5 lg:grid-cols-8">
      {MUSCLES.map((m) => (
        <Tile key={m} name={m} count={count((e) => e.muscle === m && e.move !== "Mobilité")} onClick={() => onPick(m)}>
          <MuscleCloseUp muscle={m} />
        </Tile>
      ))}
      <Tile name="Étirements" count={count((e) => e.move === "Mobilité")} onClick={onStretch}>
        <span className="flex h-full items-center justify-center">
          <ExerciseMedia exercise={STRETCH} width={81} className="bg-transparent" />
        </span>
      </Tile>
    </div>
  );
}

function Tile({ name, count, onClick, children }: { name: string; count: number; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" className="row flex flex-col overflow-hidden rounded-bouton bg-surface-1 text-center" onClick={onClick}>
      <span className="block h-[68px] w-full bg-surface-2">{children}</span>
      <span className="w-full px-0.5 pt-1.5 text-xs leading-tight font-semibold whitespace-nowrap">{name}</span>
      <span className="w-full pb-1.5 text-xs text-texte-2" aria-hidden="true">
        {count}
      </span>
    </button>
  );
}
