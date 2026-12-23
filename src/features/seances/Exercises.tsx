import { useEffect, useState } from "react";
import { Chips } from "@/components/Choices";
import { ExerciseMedia } from "@/components/exercise/ExerciseMedia";
import { useChunks } from "@/components/MoreList";
import { Button } from "@/components/ui/button";
import { EQUIPMENTS, exercisesLabel, MUSCLES, searchExercises } from "@/domain/content";
import type { Exercise } from "@/domain/types";
import { openSheet, useApp } from "@/store/app";
import { useSeancesUi } from "./Seances";

/** Bibliothèque : les exercices de la salle (muscle, matériel, consigne en étapes) et les exercices perso. */
export function ExerciseLibrary() {
  const library = useApp((s) => s.exercises);
  const [q, setQ] = useState("");
  const [muscle, setMuscle] = useState<Exercise["muscle"] | null>(() => useSeancesUi.getState().muscle);
  useEffect(() => useSeancesUi.setState({ muscle: null }), []);
  const [equipment, setEquipment] = useState<Exercise["equipment"] | null>(null);
  const list = searchExercises(library, q).filter((e) => (!muscle || e.muscle === muscle) && (!equipment || e.equipment === equipment));
  const { shown, more } = useChunks(list, `${q}|${muscle}|${equipment}`);
  return (
    <div className="flex flex-col gap-3.5">
      <input className="field" type="search" aria-label="Chercher un exercice" placeholder="Chercher un exercice" value={q} onChange={(e) => setQ(e.target.value)} />
      <Chips
        small
        line
        label="Muscle"
        items={[{ key: null, label: "Tous" }, ...MUSCLES.map((m) => ({ key: m, label: m }))]}
        value={muscle}
        onChange={(v) => setMuscle(v as Exercise["muscle"] | null)}
      />
      <Chips
        small
        line
        label="Matériel"
        items={[{ key: null, label: "Tous" }, ...EQUIPMENTS.map((m) => ({ key: m, label: m }))]}
        value={equipment}
        onChange={(v) => setEquipment(v as Exercise["equipment"] | null)}
      />
      <span className="libelle" aria-live="polite">
        {exercisesLabel(list.length)}
      </span>
      {!list.length && <span className="py-2">Rien à ce nom, avec ces filtres. Crée-le : il sera à toi.</span>}
      <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4">
        {shown.map((e) => (
          <button
            key={e.id}
            type="button"
            className="row flex flex-col gap-2 rounded-carte border border-bordure bg-surface-1 px-2 pt-2 pb-3 text-left"
            onClick={() => openSheet({ kind: "exo", exerciseId: e.id })}
          >
            <span className="self-center">
              <ExerciseMedia exercise={e} width={150} />
            </span>
            <span className="flex flex-col gap-1 px-1">
              <span className="leading-tight font-semibold">{e.name}</span>
              <span className="text-[13px] font-semibold text-accent">{e.muscle}</span>
              <span className="text-xs text-texte-2">
                {e.equipment}
                {e.own ? " · perso" : ""}
              </span>
            </span>
          </button>
        ))}
      </div>
      {more}
      <Button variant="secondary" onClick={() => openSheet({ kind: "exoNew", name: q.trim(), muscle: muscle ?? "Pectoraux", equipment: equipment ?? "Haltères" })}>
        Créer un exercice
      </Button>
    </div>
  );
}
