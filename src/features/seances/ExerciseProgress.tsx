import { useState } from "react";
import { Chips, Note } from "@/components/Choices";
import { kg, loadStep, stepChoices, takesLoad } from "@/domain/content";
import { capitalize, formatDate } from "@/domain/format";
import { exerciseStats, goalText, stallOf, withGoal } from "@/domain/goals";
import type { Exercise } from "@/domain/types";
import { LineChart } from "@/features/historique/charts";
import { useApp } from "@/store/app";
import { exerciseHistory, libraryOf } from "@/store/derived";
import { setStep } from "@/store/planning";

/** Pas de charge d'un exercice : celui des haltères ou de la machine de ta salle. */
export function StepChips({ exercise, weightKg }: { exercise: Exercise; weightKg: number }) {
  return <Chips small label="Pas de charge" items={stepChoices(exercise).map((n) => ({ key: n, label: kg(n) }))} value={loadStep(exercise, weightKg)} onChange={(n) => setStep(exercise.id, n)} />;
}

/** Séance après séance : la courbe, ses deux bouts écrits. */
function Trend({ points, what }: { points: { date: string; value: number; text: string }[]; what: string }) {
  const values = points.map((p) => p.value);
  const [lo, hi] = [Math.min(...values), Math.max(...values)];
  const [first, last] = [points[0]!, points.at(-1)!];
  return (
    <section className="mt-2 flex flex-col gap-1">
      <h3 className="m-0 text-lg font-bold">Ta progression</h3>
      <LineChart
        bands={false}
        height={96}
        highlight={points.length - 1}
        aria={`${what} sur ${points.length} séances : ${first.text} le ${formatDate(first.date)}, ${last.text} le ${formatDate(last.date)}.`}
        points={points.map((p, i) => ({ y: hi === lo ? 48 : 84 - ((p.value - lo) / (hi - lo)) * 70, tone: i === points.length - 1 ? "accent" : "texte" }))}
      />
      <span className="flex justify-between text-[13px] text-texte-2" aria-hidden="true">
        <span>
          {first.text} · {formatDate(first.date)}
        </span>
        <span>
          <span className="font-bold text-texte">{last.text}</span> · {formatDate(last.date)}
        </span>
      </span>
    </section>
  );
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
  const stalled = stallOf(e, next, exerciseHistory(state));
  const shown = all ? stats.list : stats.list.slice(0, 5);
  return (
    <>
      {stats.trend.length > 2 && <Trend points={stats.trend.slice(-16)} what={e.assisted ? "Aide" : e.kind !== "force" ? "Durée" : takesLoad(e) ? "Charge" : "Répétitions"} />}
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
          {stalled > 0 && <span className="text-[13px] text-tension">Pas de progrès depuis {stalled} séances.</span>}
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
