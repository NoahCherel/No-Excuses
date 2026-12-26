import { ChevronRight } from "lucide-react";
import { BodyMap } from "@/components/exercise/BodyMap";
import { estimatedDuration, exercisesLabel, muscleCounts, planState } from "@/domain/content";
import { capitalize, momentOf, plural } from "@/domain/format";
import type { Session } from "@/domain/types";
import { openSheet, useApp } from "@/store/app";
import { proposedPlan, stalledIn } from "@/store/planning";
import { canPlan } from "@/store/workout";

/** La séance du jour : les muscles qu'elle vise sur l'écorché, son nom, sa durée. Ouvre son contenu. */
export function PlanRow({ session }: { session: Session | null }) {
  const library = useApp((s) => s.exercises);
  useApp((s) => s.templates);
  useApp((s) => s.conditions);
  if (!session || !canPlan(session.status, !!session.log)) return null;
  const p = proposedPlan(session);
  if (!p) return null;
  const stalled = stalledIn(session).length;
  const muscles = muscleCounts(p.items, library);
  return (
    <button type="button" onClick={() => openSheet({ kind: "contenu", id: session.id })} className="row flex w-full items-center gap-3 rounded-carte bg-surface-1 py-3 pr-3 pl-2 text-left">
      <BodyMap counts={Object.fromEntries(Object.keys(muscles).map((m) => [m, muscles[m]! >= 3 ? 10 : 2]))} width={92} bare />
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="text-[17px] leading-tight font-bold">
          {capitalize(momentOf(session.time))} : {p.name}
        </span>
        <span className="text-sm text-texte-2">
          {" "}
          {exercisesLabel(p.items.length)} · environ {estimatedDuration(p.items, library)}
        </span>
        <span className="text-sm text-texte-2"> {p.light ? "Séance allégée" : planState(p)}</span>
        {stalled > 0 && <span className="text-[13px] text-tension">{plural(stalled, "exercice stagne", "exercices stagnent")} : l'alléger ?</span>}
      </span>
      <ChevronRight size={18} aria-hidden="true" className="flex-none text-texte-2" />
    </button>
  );
}
