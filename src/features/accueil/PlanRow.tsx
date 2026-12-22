import { ChevronRight } from "lucide-react";
import { ExerciseMedia } from "@/components/exercise/ExerciseMedia";
import { exerciseOf, exercisesLabel, planState } from "@/domain/content";
import { capitalize, momentOf } from "@/domain/format";
import type { Session } from "@/domain/types";
import { openSheet, useApp } from "@/store/app";
import { proposedPlan } from "@/store/planning";
import { canPlan } from "@/store/workout";

/** « Ce soir : Haut du corps · 6 exercices, proposée par le coach » : ouvre le contenu de la séance. */
export function PlanRow({ session }: { session: Session | null }) {
  const library = useApp((s) => s.exercises);
  useApp((s) => s.templates);
  useApp((s) => s.conditions);
  if (!session || !canPlan(session.status, !!session.log)) return null;
  const p = proposedPlan(session);
  if (!p) return null;
  const first = exerciseOf(p.items[0]?.exerciseId ?? "sq", library);
  return (
    <button
      type="button"
      onClick={() => openSheet({ kind: "contenu", id: session.id })}
      className="row flex min-h-11 w-full items-center gap-2.5 border-y border-bordure py-1 text-left"
    >
      <ExerciseMedia exercise={first} width={46} />
      <span className="min-w-0 flex-1 text-sm">
        <span className="font-semibold">
          {capitalize(momentOf(session.time))} : {p.name}
        </span>
        <span className="text-texte-2">
          {" "}
          · {exercisesLabel(p.items.length)}, {planState(p).toLowerCase()}
        </span>
      </span>
      <ChevronRight size={18} aria-hidden="true" className="text-texte-2" />
    </button>
  );
}
