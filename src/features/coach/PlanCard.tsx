import { Check } from "lucide-react";
import { Badge } from "@/components/Badge";
import { ExerciseMedia } from "@/components/exercise/ExerciseMedia";
import { Button } from "@/components/ui/button";
import { dose, estimatedDuration, exerciseOf, exercisesLabel, planState } from "@/domain/content";
import { goalTag } from "@/domain/goals";
import { openSheet, sessionById, useApp } from "@/store/app";
import { lightenSession, proposedPlan, stalledIn } from "@/store/planning";
import { acceptPlan, canPlan } from "@/store/workout";

/** Carte « Séance du jour » dans le fil : Accepter, Ajuster, ou choisir une autre séance. */
export function PlanCard({ sessionId }: { sessionId: string }) {
  const s = useApp((st) => sessionById(sessionId, st));
  const library = useApp((st) => st.exercises);
  useApp((st) => st.templates);
  const p = s ? proposedPlan(s) : null;
  const open = !!s && !!p && !p.accepted && canPlan(s.status, !!s.log);
  return (
    <div className="flex flex-col gap-2.5 rounded-carte border border-contour bg-surface-1 p-4">
      <span className="libelle">Séance du jour</span>
      <span className="affiche text-[28px]">{p ? p.name : "Séance sans contenu"}</span>
      <span className="text-[13px] text-texte-2">{p ? `${exercisesLabel(p.items.length)} · environ ${estimatedDuration(p.items, library)}` : "Cette séance n'existe plus."}</span>
      {p && (
        <div className="flex flex-col">
          {p.items.map((i, k) => {
            const e = exerciseOf(i.exerciseId, library);
            const tag = goalTag(e, i);
            return (
              <div key={k} className="flex items-center gap-2 border-t border-bordure py-1.5">
                <ExerciseMedia exercise={e} width={42} />
                <span className="min-w-0 flex-1 text-sm">{e.name}</span>
                {tag && <span className="text-[13px] font-bold whitespace-nowrap text-accent">{tag}</span>}
                <span className="text-[13px] whitespace-nowrap text-texte-2">{dose(i, e)}</span>
              </div>
            );
          })}
        </div>
      )}
      {open ? (
        <div className="flex flex-col gap-2">
          <div className="flex gap-2">
            <Button className="min-h-12" onClick={() => acceptPlan(sessionId)}>
              Accepter
            </Button>
            <Button variant="secondary" onClick={() => openSheet({ kind: "contenu", id: sessionId })}>
              Ajuster
            </Button>
          </div>
          {stalledIn(s).length > 0 && (
            <Button variant="secondary" className="min-h-12" onClick={() => lightenSession(sessionId)}>
              Alléger cette séance
            </Button>
          )}
          <Button variant="tertiary" className="min-h-11" onClick={() => openSheet({ kind: "pickTpl", id: sessionId })}>
            Choisir une autre séance
          </Button>
        </div>
      ) : (
        p && (
          <div className="flex items-center justify-between gap-2">
            <Badge icon={Check} label={planState(p)} tone="accent" />
            <button type="button" className="tbtn" onClick={() => openSheet({ kind: "contenu", id: sessionId })}>
              Voir
            </button>
          </div>
        )
      )}
    </div>
  );
}
