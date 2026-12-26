import { ChevronLeft, Search, X } from "lucide-react";
import { useEffect, useState } from "react";
import { Chips } from "@/components/Choices";
import { ExerciseMedia } from "@/components/exercise/ExerciseMedia";
import { useChunks } from "@/components/MoreList";
import { Button } from "@/components/ui/button";
import { EQUIPMENTS, exercisesLabel, isMobility, searchExercises } from "@/domain/content";
import type { Exercise, Muscle } from "@/domain/types";
import { openSheet, useApp } from "@/store/app";
import { MuscleCloseUp, MuscleGrid } from "./MuscleGrid";
import { useSeancesUi } from "./Seances";

/**
 * Bibliothèque : on entre par le muscle, qu'on voit, ou par le nom. Les étirements ont leur entrée à eux et ne se mêlent pas
 * au renforcement. Dans une liste, le matériel affine ; les classiques sont devant.
 */
export function ExerciseLibrary() {
  const library = useApp((s) => s.exercises);
  const [q, setQ] = useState("");
  const [group, setGroup] = useState<Muscle | "etirements" | null>(() => useSeancesUi.getState().muscle);
  useEffect(() => useSeancesUi.setState({ muscle: null }), []);
  const [equipment, setEquipment] = useState<Exercise["equipment"] | null>(null);
  const searching = !!q.trim();
  const inGroup = searchExercises(library, q).filter((e) => !group || (group === "etirements" ? isMobility(e) : e.muscle === group && (searching || !isMobility(e))));
  const list = inGroup.filter((e) => !equipment || e.equipment === equipment);
  // Seulement le matériel qui donne quelque chose ici.
  const usable = EQUIPMENTS.filter((m) => m === equipment || inGroup.some((e) => e.equipment === m));
  const elsewhere = list.length || !(group || equipment) ? 0 : searchExercises(library, q).length;
  const { shown, more } = useChunks(list, `${q}|${group}|${equipment}`);
  const open = (g: Muscle | "etirements" | null) => {
    setGroup(g);
    setEquipment(null);
  };
  return (
    <div className="flex flex-col gap-4">
      <div className="relative">
        <Search size={18} aria-hidden="true" className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-texte-2" />
        <input className="field pr-12 pl-11" type="search" aria-label="Chercher un exercice" placeholder="Nom, muscle, matériel…" value={q} onChange={(e) => setQ(e.target.value)} />
        {q && (
          <button type="button" className="absolute top-0.5 right-0.5 flex size-11 items-center justify-center text-texte-2" aria-label="Effacer la recherche" onClick={() => setQ("")}>
            <X size={18} aria-hidden="true" />
          </button>
        )}
      </div>

      {group ? (
        <div className="relative flex h-[104px] items-center overflow-hidden rounded-carte bg-surface-1">
          <button type="button" className="z-[1] flex h-full flex-1 items-center gap-2 pl-3 text-left" aria-label={`${group === "etirements" ? "Étirements" : group}. Revenir à tous les muscles.`} onClick={() => open(null)}>
            <ChevronLeft size={22} aria-hidden="true" className="flex-none text-texte-2" />
            <span className="flex flex-col gap-1">
              <span className="affiche text-[34px]">{group === "etirements" ? "Étirements" : group}</span>
              <span className="text-[13px] text-texte-2">Tous les muscles</span>
            </span>
          </button>
          {group !== "etirements" && (
            <span className="h-full w-[46%]">
              <MuscleCloseUp muscle={group} scale={1.25} />
            </span>
          )}
        </div>
      ) : (
        !searching && <MuscleGrid library={library} onPick={open} onStretch={() => open("etirements")} />
      )}

      {(usable.length > 1 || equipment) && (
        <Chips
          small
          line
          aria="Matériel"
          items={[{ key: null, label: "Tout" }, ...usable.map((m) => ({ key: m, label: m }))]}
          value={equipment}
          onChange={(v) => setEquipment(v as Exercise["equipment"] | null)}
        />
      )}
      <span className="-mb-1 text-sm font-semibold text-texte-2" aria-live="polite">
        {exercisesLabel(list.length)}
      </span>
      {!list.length && (
        <div className="flex flex-col gap-3 py-2">
          <span>{elsewhere ? `Rien à ce nom ici. ${exercisesLabel(elsewhere)} ailleurs.` : "Rien à ce nom. Crée-le : il sera à toi."}</span>
          {elsewhere > 0 && (
            <Button variant="secondary" onClick={() => open(null)}>
              Chercher partout
            </Button>
          )}
        </div>
      )}
      <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
        {shown.map((e) => (
          <button key={e.id} type="button" className="row flex flex-col overflow-hidden rounded-carte bg-surface-1 text-left" onClick={() => openSheet({ kind: "exo", exerciseId: e.id })}>
            <span className="scene flex w-full justify-center py-1.5">
              <ExerciseMedia exercise={e} width={156} className="bg-transparent" />
            </span>
            <span className="flex flex-col gap-0.5 px-3 pt-2 pb-3">
              <span className="leading-tight font-semibold">{e.name}</span>
              <span className="text-[13px] text-texte-2">
                {group && group !== "etirements" ? "" : `${e.muscle} · `}
                {e.equipment}
                {e.own ? " · perso" : ""}
              </span>
            </span>
          </button>
        ))}
      </div>
      {more}
      <Button variant="secondary" onClick={() => openSheet({ kind: "exoNew", name: q.trim(), muscle: group && group !== "etirements" ? group : "Pectoraux", equipment: equipment ?? "Haltères" })}>
        Créer un exercice
      </Button>
    </div>
  );
}
