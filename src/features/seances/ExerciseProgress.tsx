import { useState } from "react";
import { Chips, Note } from "@/components/Choices";
import { kg, loadStep, STEP_CHOICES } from "@/domain/content";
import { capitalize, formatDate } from "@/domain/format";
import { exerciseStats, goalText, STALL_AFTER, stalledFor, withGoal } from "@/domain/goals";
import type { Exercise } from "@/domain/types";
import { useApp } from "@/store/app";
import { exerciseHistory, libraryOf } from "@/store/derived";
import { setStep } from "@/store/planning";

/** Pas de charge d'un exercice : celui des haltères ou de la machine de ta salle. */
export function StepChips({ exercise, weightKg }: { exercise: Exercise; weightKg: number }) {
  return <Chips small label="Pas de charge" items={STEP_CHOICES.map((n) => ({ key: n, label: kg(n) }))} value={loadStep(exercise, weightKg)} onChange={(n) => setStep(exercise.id, n)} />;
}

/** Ce qui a été fait sur un exercice : records, dernières séances, et ce qui vient. */
export function ExerciseProgress({ exercise: e }: { exercise: Exercise }) {
  const state = useApp();
  const [all, setAll] = useState(false);
  const library = libraryOf(state);
  const stats = exerciseStats(state.sessions, library, e.id);
  if (!stats.list.length) return <Note>Rien de saisi encore. Ta première séance donne ta référence.</Note>;
  const base = state.templates.flatMap((t) => t.items).find((i) => i.exerciseId === e.id);
  const next = base && e.kind !== "cardio" ? withGoal(base, exerciseHistory(state), library) : null;
  const stalled = stalledFor(e, exerciseHistory(state));
  const shown = all ? stats.list : stats.list.slice(0, 5);
  return (
    <>
      <div className="flex flex-col gap-1">
        <span className="libelle">{stats.records.length > 1 ? "Tes records" : "Ton record"}</span>
        <dl className="m-0 flex flex-col">
          {stats.records.map((r) => (
            <div key={r.label} className="flex items-baseline gap-3 border-b border-bordure py-2">
              <dt className="min-w-0 flex-1 text-sm text-texte-2">{r.label}</dt>
              <dd className="m-0 flex flex-col items-end">
                <span className="affiche text-[24px] text-accent">{r.value}</span>
                <span className="text-[13px] text-texte-2">
                  {r.detail && `${r.detail} · `}
                  {formatDate(r.date)}
                </span>
              </dd>
            </div>
          ))}
        </dl>
      </div>
      {next?.goal && (
        <div className="flex flex-col gap-0.5 rounded-bouton bg-surface-2 px-3.5 py-3">
          <span className="font-semibold">{`Prochaine fois : ${goalText(e, next)}.`}</span>
          {next.why && <span className="text-[13px] text-texte-2">{next.why}.</span>}
          {stalled >= STALL_AFTER && <span className="text-[13px] text-tension">Pas de progrès depuis {stalled} séances.</span>}
        </div>
      )}
      <div className="flex flex-col">
        <span className="libelle">Tes séances · {stats.list.length}</span>
        {shown.map((d, k) => (
          <div key={k} className="flex gap-3 border-b border-bordure py-2 text-sm">
            <span className="w-[92px] flex-none text-texte-2">{capitalize(formatDate(d.date))}</span>
            <span className="min-w-0 flex-1">{d.text}</span>
          </div>
        ))}
        {!all && stats.list.length > shown.length && (
          <button type="button" className="tbtn self-start" onClick={() => setAll(true)}>
            Voir toutes les séances
          </button>
        )}
      </div>
    </>
  );
}
