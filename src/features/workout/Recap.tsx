import { ArrowUp, Check, X } from "lucide-react";
import { Navigate, useNavigate, useParams } from "react-router-dom";
import { BodyMap, ExerciseMedia } from "@/components/exercise/ExerciseMedia";
import { PhotoProofBlock } from "@/components/PhotoProofBlock";
import { Button } from "@/components/ui/button";
import { instantDate } from "@/domain/dates";
import { capitalize, formatDate, formatDuration, momentOf } from "@/domain/format";
import { recordLine } from "@/coach/lines";
import { exerciseOf, formatVolume, kg, loadText, recap } from "@/domain/content";
import type { Feel } from "@/domain/types";
import { cn } from "@/lib/utils";
import { sessionById, useApp } from "@/store/app";
import { recordLoads, useStats } from "@/store/derived";
import { nextGoals } from "@/store/planning";
import { isLocked } from "@/domain/transitions";
import { FeelPicker } from "../sheets/SessionSheets";

/** Récapitulatif d'une séance suivie : durée, séries, volume, charges jamais atteintes, carte du corps, ressenti. */
export function Recap() {
  const { id = "" } = useParams();
  const navigate = useNavigate();
  const s = useApp((st) => sessionById(id, st));
  const library = useApp((st) => st.exercises);
  const now = useApp((st) => st.now);
  const usualMin = useApp((st) => st.profile.durationMin);
  const st = useStats();
  if (!s?.plan || !s.log) return <Navigate to="/" replace />;
  const r = recap(s.plan, s.log, library, recordLoads(useApp.getState(), s.id));
  const coming = nextGoals(s);
  const low = (a: string[]) => a.map((m) => m.toLowerCase()).join(", ");
  const head = r.records[0]
    ? recordLine(exerciseOf(r.records[0].exerciseId, library), r.records[0].weight)
    : !r.total
      ? "Tenue. Sans contenu, ça compte quand même."
      : r.done === r.total
        ? "Tout est fait. Rien à redire."
        : r.done
          ? "C'est fait. Pas tout, mais c'est fait."
          : "Tenue. Sans rien noter, ça compte quand même.";
  const setFeel = (f: Feel) => useApp.setState((x) => ({ sessions: x.sessions.map((y) => (y.id === s.id ? { ...y, feel: f } : y)) }));
  const close = () => navigate("/");
  // Au-delà de 24 h, la séance est verrouillée : ni ressenti ni saisie ne changent plus.
  const locked = s.status !== "terminee" || isLocked(s, now, { durationMin: usualMin });
  return (
    <main className="anim-in scroll mx-auto flex min-h-dvh max-w-[430px] flex-col gap-[22px] px-5 pt-[max(54px,env(safe-area-inset-top))] pb-[max(34px,env(safe-area-inset-bottom))] lg:my-6 lg:min-h-0 lg:rounded-[24px] lg:border lg:border-bordure lg:pt-6">
      <div className="flex items-center justify-between">
        <span className="libelle">Récapitulatif · {formatDate(s.date)}</span>
        <button type="button" aria-label="Fermer le récapitulatif" onClick={close} className="flex size-11 items-center justify-center rounded-full border border-contour">
          <X size={20} aria-hidden="true" />
        </button>
      </div>
      <div className="flex flex-col gap-2">
        <h1 className="affiche m-0 text-[46px] text-accent [text-wrap:balance]">{head.replace(" :", "\u00a0:")}</h1>
        <p className="m-0 text-texte-2">
          {r.name}. {st.held} sur {st.goal} cette semaine.
          {r.goals.total > 0 && r.done > 0 ? ` Objectifs atteints : ${r.goals.reached} sur ${r.goals.total}.` : ""}
        </p>
      </div>
      <dl className="m-0 flex justify-between gap-5 border-y border-bordure py-3">
        {[
          ["Durée", s.durationMin ? formatDuration(s.durationMin) : "—"],
          ["Séries", `${r.done} sur ${r.total}`],
          // Au poids du corps, il n'y a pas de volume à compter.
          ...(r.volume ? [["Volume", formatVolume(r.volume)]] : []),
        ].map(([l, v]) => (
          <div key={l} className="flex flex-col gap-0.5">
            <dt className="libelle">{l}</dt>
            <dd className="affiche m-0 text-[28px] whitespace-nowrap">{v}</dd>
          </div>
        ))}
      </dl>
      {locked ? (
        s.feel && <p className="m-0 text-texte-2">Ressenti : {s.feel} sur 5.</p>
      ) : (
        <FeelPicker label="Ressenti sur 5 · facultatif" value={s.feel} onChange={setFeel} />
      )}
      <PhotoProofBlock session={s} />
      {r.records.length > 0 && (
        <div className="flex flex-col gap-0.5">
          <span className="libelle">Charges jamais atteintes avant</span>
          {r.records.map((x) => (
            <div key={x.exerciseId} className="flex items-center gap-2.5 border-b border-bordure py-2.5">
              <ArrowUp size={18} aria-hidden="true" className="text-accent" />
              <span className="min-w-0 flex-1 font-semibold">{x.name}</span>
              <span className="affiche text-xl whitespace-nowrap text-accent">{loadText(exerciseOf(x.exerciseId, library), x.weight)}</span>
              <span className="text-[13px] whitespace-nowrap text-texte-2">avant : {x.previous ? kg(x.previous) : loadText(exerciseOf(x.exerciseId, library), 0)}</span>
            </div>
          ))}
        </div>
      )}
      <div className="flex items-center gap-3.5">
        <BodyMap counts={r.counts} label={`Muscles travaillés : ${low(r.order) || "aucun"}.`} />
        <div className="flex min-w-0 flex-1 flex-col gap-2.5">
          <div className="flex flex-col gap-0.5">
            <span className="libelle">{s.date === instantDate(now) ? capitalize(momentOf(s.time)) : "Cette séance"}, surtout</span>
            <span className="affiche text-[28px] text-accent">{r.order.length ? r.order.slice(0, 2).join(", ") : "Rien de noté"}</span>
          </div>
          <div className="flex flex-col gap-0.5">
            <span className="libelle">Aussi</span>
            <span className="text-sm">{r.order.length > 2 ? capitalize(low(r.order.slice(2))) : "Rien d'autre"}</span>
          </div>
        </div>
      </div>
      <div className="flex flex-col">
        <span className="libelle">Exercices</span>
        {r.items.map((x, k) => (
          <div key={k} className="flex items-center gap-3 border-b border-bordure py-2">
            <ExerciseMedia exercise={x.exercise} width={56} />
            <span className="flex min-w-0 flex-1 flex-col gap-px">
              <span className="font-semibold">{x.exercise.name}</span>
              <span className={cn("text-[13px]", x.skipped ? "text-tension" : "text-texte-2")}>{x.summary}</span>
              {coming[k] && <span className="text-[13px] text-texte-2">{`Prochaine fois : ${coming[k]}`}</span>}
            </span>
            {x.reached && (
              <span role="img" aria-label="Objectif atteint" className="flex-none text-accent">
                <Check size={20} aria-hidden="true" />
              </span>
            )}
          </div>
        ))}
      </div>
      <div className="flex flex-col gap-2">
        <Button onClick={close}>Retour à l'accueil</Button>
        {!locked && (
          <Button variant="secondary" onClick={() => navigate(`/seance/${s.id}`)}>
            Corriger la saisie
          </Button>
        )}
        <Button variant="tertiary" onClick={() => navigate("/coach")}>
          En parler au coach
        </Button>
      </div>
    </main>
  );
}
