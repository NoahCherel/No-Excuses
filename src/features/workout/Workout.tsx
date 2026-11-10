import { ChevronDown } from "lucide-react";
import { useEffect, useState } from "react";
import { Navigate, useNavigate, useParams } from "react-router-dom";
import { ExerciseMedia } from "@/components/exercise/ExerciseMedia";
import { Button } from "@/components/ui/button";
import { exerciseOf, kg } from "@/domain/content";
import { minutesBetween } from "@/domain/dates";
import type { SetLog } from "@/domain/types";
import { cn } from "@/lib/utils";
import { sessionById, useApp } from "@/store/app";
import { completeSet, finishWorkout, REST_SECONDS, setLog } from "@/store/workout";

const pad = (n: number) => String(n).padStart(2, "0");

/** Mode séance : un exercice à la fois, un toucher par série, minuteur de repos. */
export function Workout() {
  const { id = "" } = useParams();
  const navigate = useNavigate();
  const s = useApp((st) => sessionById(id, st));
  const library = useApp((st) => st.exercises);
  const now = useApp((st) => st.now);
  const seconds = useApp((st) => st.seconds);
  const [index, setIndex] = useState(() => Math.max(0, s?.log?.findIndex((l) => l.some((q) => !q.done)) ?? 0));
  const [rest, setRest] = useState<{ end: number; total: number } | null>(null);
  const [, tick] = useState(0);

  useEffect(() => {
    if (!rest) return;
    const t = setInterval(() => tick((n) => n + 1), 500);
    return () => clearInterval(t);
  }, [rest]);

  if (!s?.plan || !s.log) return <Navigate to="/" replace />;
  const items = s.plan.items;
  const i = Math.min(index, items.length - 1);
  const it = items[i]!;
  const e = exerciseOf(it.exerciseId, library);
  const L = s.log[i]!;
  const j = L.findIndex((q) => !q.done);
  const q0 = j >= 0 ? L[j]! : null;
  const last = i === items.length - 1;
  const elapsed = Math.max(0, (s.arrivedAt ? minutesBetween(s.arrivedAt, now) : 0) * 60 + seconds);
  const left = rest ? Math.max(0, Math.ceil((rest.end - Date.now()) / 1000)) : 0;
  const goTo = (a: number) => {
    setIndex(a);
    setRest(null);
  };
  const finish = () => {
    finishWorkout(s.id);
    navigate(`/recap/${s.id}`, { replace: true });
  };
  /** Ajuste les séries restantes de l'exercice en cours. */
  const update = (p: Partial<SetLog>) => setLog(s.id, s.log!.map((l, a) => (a === i ? l.map((z, b) => (b >= j && !z.done ? { ...z, ...p } : z)) : l)));
  const toggle = (b: number) => setLog(s.id, s.log!.map((l, a) => (a === i ? l.map((z, c) => (c === b ? { ...z, done: !z.done } : z)) : l)));

  const primary = () => {
    if (!q0) return last ? finish() : goTo(i + 1);
    const lastSet = j === L.length - 1;
    completeSet(s.id, i, j);
    if (lastSet && last) return finish();
    if (lastSet) setIndex(i + 1);
    setRest(e.kind !== "cardio" ? { end: Date.now() + REST_SECONDS * 1000, total: REST_SECONDS } : null);
  };
  const primaryLabel = q0
    ? j === L.length - 1
      ? e.kind === "cardio"
        ? last
          ? "C'est fait, fini"
          : "C'est fait, suivant"
        : last
          ? "Dernière série, fini"
          : `Série ${j + 1}, puis suivant`
      : `Série ${j + 1} faite`
    : last
      ? "Terminer la séance"
      : "Exercice suivant";
  const base = it.previousWeightKg ?? it.weightKg;

  return (
    <main className="anim-in mx-auto flex h-dvh max-w-[430px] flex-col gap-2.5 px-5 pt-[max(54px,env(safe-area-inset-top))] pb-[max(34px,env(safe-area-inset-bottom))] lg:my-6 lg:h-[820px] lg:rounded-[24px] lg:border lg:border-bordure lg:pt-6">
      <div className="flex items-center justify-between gap-2">
        <button type="button" aria-label="Réduire la séance et rejoindre l'accueil" onClick={() => navigate("/")} className="flex size-11 flex-none items-center justify-center rounded-full border border-contour">
          <ChevronDown size={20} aria-hidden="true" />
        </button>
        <div className="flex flex-col items-center gap-0.5">
          <span className="affiche text-[28px]" role="timer" aria-label="Durée de la séance">
            {pad(Math.floor(elapsed / 3600))}:{pad(Math.floor(elapsed / 60) % 60)}:{pad(elapsed % 60)}
          </span>
          <span className="libelle">
            Exercice {i + 1} sur {items.length}
          </span>
        </div>
        <button type="button" className="tbtn" onClick={finish}>
          Terminer
        </button>
      </div>

      <div className="flex gap-1">
        {items.map((v, a) => {
          const l = s.log![a]!;
          const d = l.filter((z) => z.done).length;
          return (
            <button key={a} type="button" aria-label={`${exerciseOf(v.exerciseId, library).name}, ${d} sur ${l.length}${a === i ? ", en cours" : ""}`} onClick={() => goTo(a)} className="flex h-11 flex-1 items-center">
              <span className={cn("block h-4 w-full rounded-[5px] border-2", d === l.length ? "border-accent bg-accent" : a === i ? "border-texte" : d ? "border-accent" : "border-contour")} />
            </button>
          );
        })}
      </div>

      <div className="scroll flex flex-1 flex-col gap-3 overflow-y-auto">
        <div className="flex justify-center rounded-carte bg-surface-2 py-0.5">
          <ExerciseMedia exercise={e} width={216} animated label={`Démonstration animée : ${e.name}`} />
        </div>
        <div className="flex flex-col gap-0.5">
          <h1 className="affiche m-0 text-[40px]">{e.name}</h1>
          <span className="text-sm font-semibold text-accent">
            {e.muscle} · {e.equipment}
          </span>
          <span className="text-[13px] text-texte-2">
            {e.kind === "force"
              ? `La dernière fois : ${it.sets} × ${it.reps}${base ? ` · ${kg(base)}` : ""}${it.why && it.weightKg ? `. Le coach propose ${kg(it.weightKg)}.` : "."}`
              : e.tip}
          </span>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {L.map((q, b) => (
            <button
              key={b}
              type="button"
              aria-pressed={q.done}
              aria-label={`Série ${b + 1}${q.done ? ", faite. Toucher pour annuler." : ", à faire."}`}
              onClick={() => toggle(b)}
              className={cn(
                "chip gap-1.5 border-2 font-bold",
                q.done ? "border-accent bg-accent text-sur-accent" : b === j ? "border-texte" : "border-contour",
              )}
            >
              <span className="affiche text-[17px]">{b + 1}</span>
              <span>{e.kind === "cardio" ? `${q.minutes} min` : e.kind === "temps" ? `${q.seconds} s` : `${q.reps} × ${q.weightKg ? kg(q.weightKg) : "corps"}`}</span>
            </button>
          ))}
        </div>
        {q0 && (
          <div className="flex gap-3">
            {(e.kind === "cardio"
              ? [["Durée", `${q0.minutes} min`, () => update({ minutes: Math.max(5, (q0.minutes ?? 15) - 5) }), () => update({ minutes: Math.min(120, (q0.minutes ?? 15) + 5) })]]
              : e.kind === "temps"
                ? [["Durée", `${q0.seconds} s`, () => update({ seconds: Math.max(10, (q0.seconds ?? 45) - 5) }), () => update({ seconds: Math.min(300, (q0.seconds ?? 45) + 5) })]]
                : [
                    ["Répétitions", String(q0.reps), () => update({ reps: Math.max(1, (q0.reps ?? 10) - 1) }), () => update({ reps: Math.min(30, (q0.reps ?? 10) + 1) })],
                    ["Charge", q0.weightKg ? kg(q0.weightKg) : "Corps", () => update({ weightKg: Math.max(0, (q0.weightKg ?? 0) - 2.5) }), () => update({ weightKg: Math.min(300, (q0.weightKg ?? 0) + 2.5) })],
                  ]
            ).map(([l, v, minus, plus]) => (
              <div key={l as string} className="flex min-w-0 flex-1 flex-col gap-1">
                <span className="libelle">{l as string}</span>
                <div className="flex items-center gap-1">
                  <button type="button" className="chip w-11 flex-none p-0" aria-label={`${l} : moins`} onClick={minus as () => void}>
                    −
                  </button>
                  <span className="affiche min-w-0 flex-1 text-center text-[22px] whitespace-nowrap" aria-live="polite">
                    {v as string}
                  </span>
                  <button type="button" className="chip w-11 flex-none p-0" aria-label={`${l} : plus`} onClick={plus as () => void}>
                    +
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
        {left > 0 && rest && (
          <div role="timer" aria-label="Repos" className="flex items-center gap-2 rounded-bouton border border-tension bg-surface-1 px-3.5 py-3">
            <div className="flex min-w-0 flex-1 flex-col gap-1">
              <span className="libelle text-tension">Repos</span>
              <span className="affiche text-[40px]">
                {Math.floor(left / 60)}:{pad(left % 60)}
              </span>
              <div className="h-1.5 overflow-hidden rounded-[3px] bg-surface-2">
                <div className="h-1.5 bg-tension" style={{ width: `${Math.round((left / rest.total) * 100)}%` }} />
              </div>
            </div>
            <button type="button" className="chip" onClick={() => setRest({ end: rest.end + 30000, total: rest.total + 30 })}>
              + 30 s
            </button>
            <button type="button" className="chip" onClick={() => setRest(null)}>
              Passer
            </button>
          </div>
        )}
      </div>

      <div className="flex flex-col gap-2">
        <Button size="xl" className="min-h-[68px] text-[28px]" onClick={primary}>
          {primaryLabel}
        </Button>
        <div className="flex gap-2">
          <Button variant="secondary" disabled={i === 0} onClick={() => goTo(Math.max(0, i - 1))}>
            Précédent
          </Button>
          <Button variant="tertiary" onClick={last ? finish : () => goTo(i + 1)}>
            {last ? "Terminer sans le faire" : "Passer cet exercice"}
          </Button>
        </div>
      </div>
    </main>
  );
}
