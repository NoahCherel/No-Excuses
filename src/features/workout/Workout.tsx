import { ArrowDown, ArrowUp, Check, ChevronDown, Flame, Link2, ListPlus, MessageSquare, Minus, NotebookPen, Plus, Repeat, Timer, Trash2, Weight } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Navigate, useNavigate, useParams } from "react-router-dom";
import { ExerciseMedia } from "@/components/exercise/ExerciseMedia";
import { Stepper } from "@/components/Stepper";
import { Button } from "@/components/ui/button";
import { bumpLoad, exerciseOf, goalReached, kg, loadStep, stepChoices, takesLoad, typedLoad } from "@/domain/content";
import { minutesBetween } from "@/domain/dates";
import { goalNext, goalTag, goalText } from "@/domain/goals";
import type { Exercise, PlanItem, SetLog } from "@/domain/types";
import { cn } from "@/lib/utils";
import { askConfirm, sessionById, toast, useApp } from "@/store/app";
import { isLocked } from "@/domain/transitions";
import { formatDate } from "@/domain/format";
import { lastPerf, lastSets, platesLabel } from "@/domain/progression";
import { addSet, moveExerciseInWorkout, nextAfterSet, removeExerciseInWorkout, removeSet, REST_CHOICES, setName, setOne, setRemaining, toggleSuperset, toggleWarmup, toggleWarmups } from "@/domain/workout";
import { libraryOf } from "@/store/derived";
import { setStep } from "@/store/planning";
import { completeSet, editWorkout, finishWorkout, restOf, setRestOf, useWorkoutUi } from "@/store/workout";
import { AddExerciseSheet, CoachSheet, NoteSheet, SwapSheet } from "./WorkoutSheets";

const pad = (n: number) => String(n).padStart(2, "0");
const clock = (sec: number) => `${Math.floor(sec / 60)}:${pad(sec % 60)}`;
/** Saisie au clavier : un nombre entier dans ses bornes. */
const clampInt = (n: number, min: number, max: number) => Math.min(max, Math.max(min, Math.round(n)));
/** Une série telle qu'elle s'affiche : « 8 × 60 kg », « 45 s », « 15 min ». */
const setText = (q: SetLog, e: Exercise) => (e.kind === "cardio" ? `${q.minutes} min` : e.kind === "temps" ? `${q.seconds} s` : !takesLoad(e) ? `${q.reps} rép.` : `${q.reps} × ${q.weightKg ? kg(q.weightKg) : "corps"}`);

/** Le temps de se mettre en place avant une série chronométrée, en secondes. */
const PREP = 5;
/** Repos après une série d'échauffement : une minute suffit. */
const WARM_REST = 60;

/** Son de fin de repos et de fin de série chronométrée. Le contexte audio se crée au premier toucher : iOS l'exige. */
let audio: AudioContext | null = null;
function unlockSound() {
  try {
    audio ??= new (window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)();
    if (audio.state === "suspended") void audio.resume();
  } catch {
    audio = null;
  }
}
function beep() {
  if (!audio) return;
  try {
    [0, 0.22].forEach((at) => {
      const o = audio!.createOscillator();
      const g = audio!.createGain();
      o.frequency.value = 880;
      g.gain.setValueAtTime(0.25, audio!.currentTime + at);
      g.gain.exponentialRampToValueAtTime(0.001, audio!.currentTime + at + 0.18);
      o.connect(g).connect(audio!.destination);
      o.start(audio!.currentTime + at);
      o.stop(audio!.currentTime + at + 0.2);
    });
  } catch {
    // Pas de son : le flash à l'écran suffit.
  }
}

/** L'écran reste allumé pendant la séance (sans effet si le navigateur ne le permet pas). */
function useAwake() {
  useEffect(() => {
    let lock: { release: () => Promise<void> } | null = null;
    const nav = navigator as Navigator & { wakeLock?: { request: (t: "screen") => Promise<{ release: () => Promise<void> }> } };
    const ask = () => {
      if (document.visibilityState !== "visible") return;
      nav.wakeLock
        ?.request("screen")
        .then((l) => (lock = l))
        .catch(() => {});
    };
    ask();
    document.addEventListener("visibilitychange", ask);
    return () => {
      document.removeEventListener("visibilitychange", ask);
      void lock?.release().catch(() => {});
    };
  }, []);
}

/** L'objectif du jour : quoi viser, ce qui change depuis la dernière fois, et la suite. */
function GoalCard({ item, exercise, log }: { item: PlanItem; exercise: Exercise; log: SetLog[] }) {
  const tag = goalTag(exercise, item);
  const next = goalNext(item);
  const reached = goalReached(exercise, item, log);
  return (
    <div role="group" aria-label="Objectif du jour" className={cn("flex items-center gap-3 rounded-bouton border px-3.5 py-2", reached ? "border-accent" : "border-bordure")}>
      <div className="flex min-w-0 flex-1 flex-col">
        <span className="libelle">Objectif du jour</span>
        <span className="affiche text-[24px]">{goalText(exercise, item)}</span>
        {next && !reached && <span className="text-[13px] text-texte-2">{next}</span>}
      </div>
      {reached ? (
        <span role="status" className="flex items-center gap-1 text-sm font-bold text-accent">
          <Check size={18} aria-hidden="true" />
          Atteint
        </span>
      ) : (
        tag && <span className="text-sm font-bold whitespace-nowrap text-accent">{tag}</span>
      )}
    </div>
  );
}

/** Mode séance : un exercice à la fois, un toucher par série, minuteur de repos. */
export function Workout() {
  const { id = "" } = useParams();
  const navigate = useNavigate();
  const s = useApp((st) => sessionById(id, st));
  const library = useApp(libraryOf);
  const now = useApp((st) => st.now);
  const usualMin = useApp((st) => st.profile.durationMin);
  const seconds = useApp((st) => st.seconds);
  const [index, setIndex] = useState(() => Math.max(0, s?.log?.findIndex((l) => l.some((q) => !q.done)) ?? 0));
  // Le repos vit dans le store : il continue quand on change d'exercice ou qu'on quitte l'écran.
  const timer = useWorkoutUi((u) => u.timer);
  const rest = timer && timer.sessionId === id ? timer : null;
  const setRest = (r: { end: number; total: number } | null) => useWorkoutUi.setState({ timer: r ? { sessionId: id, ...r } : null });
  const [, tick] = useState(0);
  const [panel, setPanel] = useState<"swap" | "note" | "coach" | "add" | null>(null);
  const [flash, setFlash] = useState(false);
  const [pickedSet, setPickedSet] = useState<number | null>(null);
  /** Série chronométrée en cours : elle part après le temps de se placer. */
  const [hold, setHold] = useState<{ start: number; seconds: number } | null>(null);
  const sessions = useApp((st) => st.sessions);
  const rests = useWorkoutUi((u) => u.rest);
  const skip = useWorkoutUi((u) => u.skip);
  const seenSkip = useRef(skip);
  useAwake();

  useEffect(() => {
    if (!rest && !hold) return;
    const t = setInterval(() => tick((n) => n + 1), hold ? 250 : 500);
    return () => clearInterval(t);
  }, [rest, hold]);

  const count = s?.plan?.items.length ?? 0;
  const shown = Math.min(index, Math.max(0, count - 1));
  // Le coach sait quel exercice est à l'écran.
  useEffect(() => {
    useWorkoutUi.setState({ focus: { sessionId: id, index: shown } });
    return () => useWorkoutUi.setState({ focus: null });
  }, [id, shown]);
  // « Passe à la suite », demandé au coach.
  useEffect(() => {
    if (skip === seenSkip.current) return;
    seenSkip.current = skip;
    setIndex((a) => Math.min(a + 1, Math.max(0, count - 1)));
    setRest(null);
  }, [skip, count]);
  // Fin du repos : deux bips et un flash.
  const restOver = !!rest && rest.end <= Date.now();
  useEffect(() => {
    if (!restOver) return;
    setRest(null);
    beep();
    setFlash(true);
    const t = setTimeout(() => setFlash(false), 900);
    return () => clearTimeout(t);
  }, [restOver]);

  // Exercice remplacé, ou « passe à la suite » : le chrono s'arrête avec l'exercice qu'il mesurait.
  const onScreen = s?.plan?.items[shown]?.exerciseId;
  useEffect(() => setHold(null), [onScreen]);
  // La série chronométrée va au bout : elle sonne et se coche seule, les mains n'ont rien à faire.
  const holdOver = !!hold && hold.start + hold.seconds * 1000 <= Date.now();
  const endHold = useRef<(seconds: number) => void>(() => {});
  useEffect(() => {
    if (!holdOver) return;
    beep();
    endHold.current(hold!.seconds);
  }, [holdOver]);

  if (!s?.plan || !s.log) return <Navigate to="/" replace />;
  // Une séance finie ne se rouvre que pour être corrigée, tant qu'elle n'est pas verrouillée (24 h).
  const correcting = s.status === "terminee";
  if (!["en_cours", "a_valider", "terminee"].includes(s.status) || (correcting && isLocked(s, now, { durationMin: usualMin })))
    return <Navigate to={s.status === "terminee" ? `/recap/${s.id}` : "/"} replace />;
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
    setPickedSet(null);
    setHold(null);
  };
  const finish = () => {
    if (correcting) {
      toast("Correction enregistrée.");
      return navigate(`/recap/${s.id}`, { replace: true });
    }
    const go = () => {
      if (finishWorkout(s.id)) navigate(`/recap/${s.id}`, { replace: true });
    };
    // Lu dans le store : la série qu'on vient de cocher compte déjà.
    const remaining = (sessionById(s.id)?.log ?? []).flat().filter((q) => !q.done && !q.warmup).length;
    if (!remaining) return go();
    askConfirm({
      title: "Terminer maintenant ?",
      body: `Il reste ${remaining} série${remaining > 1 ? "s" : ""}. Ce qui est fait compte, le reste est noté comme sauté.`,
      okLabel: "Terminer",
      onOk: go,
    });
  };
  const activeIdx = pickedSet !== null && pickedSet < L.length ? pickedSet : j;
  const activeSet = activeIdx >= 0 ? L[activeIdx]! : null;
  const singleMode = pickedSet !== null && pickedSet < L.length;
  /** Ajuste la série sélectionnée (ou d'échauffement) seule, sinon toutes les séries de travail restantes. */
  const update = (p: Partial<SetLog>) => {
    if (singleMode || activeSet?.warmup) editWorkout(s.id, (x) => setOne(x, i, activeIdx, p));
    else editWorkout(s.id, (x) => setRemaining(x, i, p));
  };
  const restSec = restOf(e.id, rests);
  const previous = lastPerf(sessions, library, e.id, s.id);
  const before = lastSets(sessions, e.id, s.id);
  const move = (dir: -1 | 1) => {
    if (editWorkout(s.id, (x) => moveExerciseInWorkout(x, i, dir))) goTo(i + dir);
  };
  const started = L.some((z) => z.done);
  const partnerNext = it.superset && items[i + 1] ? exerciseOf(items[i + 1]!.exerciseId, library) : null;
  const partnerPrev = i > 0 && items[i - 1]?.superset ? exerciseOf(items[i - 1]!.exerciseId, library) : null;
  const canSuperset =
    e.kind !== "cardio" &&
    i < items.length - 1 &&
    !!items[i + 1] &&
    exerciseOf(items[i + 1]!.exerciseId, library).kind !== "cardio" &&
    !(i > 0 && items[i - 1]?.superset);
  const plates = e.equipment === "Barre" && activeSet?.weightKg ? platesLabel(activeSet.weightKg) : null;

  const primary = () => {
    unlockSound();
    setPickedSet(null);
    setHold(null);
    if (!q0) return last ? finish() : goTo(i + 1);
    const nav = nextAfterSet(s, i, j);
    completeSet(s.id, i, j);
    if (nav.finished) return finish();
    if (nav.nextIndex !== i) setIndex(nav.nextIndex);
    const pause = q0.warmup ? Math.min(WARM_REST, restSec) : restSec;
    setRest(nav.startRest && e.kind !== "cardio" && !correcting ? { end: Date.now() + pause * 1000, total: pause } : null);
  };
  const startHold = () => {
    unlockSound();
    setPickedSet(null);
    setRest(null);
    setHold({ start: Date.now() + PREP * 1000, seconds: q0?.seconds ?? 45 });
  };
  /** Fin d'une série chronométrée : le temps vraiment tenu est noté, puis la série se coche comme avec le bouton. */
  endHold.current = (seconds) => {
    if (seconds < 1 || !q0) return setHold(null);
    if (seconds !== q0.seconds) editWorkout(s.id, (x) => setOne(x, i, j, { seconds }));
    primary();
  };
  const heldFor = hold ? Math.floor((Date.now() - hold.start) / 1000) : 0;
  const warmLeft = L.some((q) => q.warmup && !q.done);
  const warmable = e.kind === "force" && !correcting && !!toggleWarmups(s, i, library);
  const step = activeSet && takesLoad(e) ? loadStep(e, activeSet.weightKg ?? 0) : null;
  const steps = stepChoices(e);
  const nextIfDone = q0 ? nextAfterSet(s, i, j) : null;
  const primaryLabel = q0
    ? nextIfDone?.finished
      ? e.kind === "cardio"
        ? "C'est fait, fini"
        : "Dernière série, fini"
      : it.superset && nextIfDone && nextIfDone.nextIndex === i + 1 && partnerNext
        ? `${setName(L, j)}, puis superset`
        : j === L.length - 1
          ? e.kind === "cardio"
            ? "C'est fait, suivant"
            : `${setName(L, j)}, puis suivant`
          : `${setName(L, j)} ${q0.warmup ? "fait" : "faite"}`
    : last
      ? correcting
        ? "Enregistrer la correction"
        : "Terminer la séance"
      : "Exercice suivant";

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
        <div className="flex items-center gap-1">
          <button type="button" aria-label="Coach" onClick={() => setPanel("coach")} className="flex size-11 flex-none items-center justify-center rounded-full bg-accent text-sur-accent">
            <MessageSquare size={20} aria-hidden="true" />
          </button>
          <button type="button" className="tbtn" onClick={finish}>
            {correcting ? "Enregistrer" : "Terminer"}
          </button>
        </div>
      </div>

      <div className="flex gap-1">
        {items.map((v, a) => {
          const l = s.log![a]!.filter((z) => !z.warmup);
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
          <ExerciseMedia exercise={e} width={150} animated label={`Démonstration animée : ${e.name}`} />
        </div>
        <div className="flex flex-col gap-0.5">
          <h1 className="affiche m-0 text-[40px]">{e.name}</h1>
          <span className="text-sm font-semibold text-accent">
            {e.muscle} · {e.equipment}
          </span>
          <span className="text-[13px] text-texte-2">
            {previous
              ? `La dernière fois (${formatDate(previous.date)}) : ${previous.text}.`
              : e.kind === "cardio"
                ? e.tip
                : it.why
                  ? `${it.why}.`
                  : "Première fois sur cet exercice : ce que tu saisis devient ta référence."}
          </span>
          {partnerNext && <span className="text-[13px] font-semibold text-accent">Superset avec {partnerNext.name} · sans repos entre les deux</span>}
          {partnerPrev && <span className="text-[13px] font-semibold text-accent">Superset après {partnerPrev.name}</span>}
          {before && before.sets.some((q) => setText(q, e) !== setText(before.sets[0]!, e)) && <span className="text-[13px] text-texte-2">Préc. : {before.sets.map((q) => setText(q, e)).join(" · ")}</span>}
          {before?.note && <span className="text-[13px] text-texte-2">Note de la dernière fois : {before.note}</span>}
          {it.note && <span className="text-[13px] text-tension">Note : {it.note}</span>}
        </div>
        {it.goal && it.goal.kind !== "depart" && <GoalCard item={it} exercise={e} log={L} />}
        <div className="flex flex-wrap gap-1.5">
          {L.map((q, b) => {
            const selected = pickedSet === b;
            return (
              <button
                key={b}
                type="button"
                aria-pressed={q.done}
                aria-label={`${setName(L, b)}${q.done ? `, ${q.warmup ? "fait" : "faite"}. Toucher pour modifier.` : `, à faire. Toucher pour régler ${q.warmup ? "seul" : "seule"}.`}`}
                onClick={() => setPickedSet(selected ? null : b)}
                className={cn(
                  "chip gap-1.5 border-2 font-bold",
                  selected
                    ? "border-tension bg-surface-2 text-texte"
                    : q.done
                      ? "border-accent bg-accent text-sur-accent"
                      : b === j
                        ? "border-texte"
                        : "border-contour",
                )}
              >
                <span className="affiche text-[17px]">{q.warmup ? "Éch." : setName(L, b).split(" ")[1]}</span>
                <span>{setText(q, e)}</span>
              </button>
            );
          })}
        </div>
        {singleMode && activeSet && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-bouton border border-tension/60 bg-surface-1 px-3 py-2 text-[13px]">
            <span className="font-semibold">
              {setName(L, activeIdx)} {activeSet.warmup ? "seul" : "seule"}
              {activeSet.done ? (activeSet.warmup ? " · fait" : " · faite") : ""}
            </span>
            <div className="flex items-center gap-1.5">
              {e.kind === "force" && (
                <button
                  type="button"
                  className="chip min-h-11 px-3 text-xs"
                  aria-pressed={!!activeSet.warmup}
                  aria-label={`${setName(L, activeIdx)} en échauffement`}
                  onClick={() => editWorkout(s.id, (x) => toggleWarmup(x, i, activeIdx, library))}
                >
                  Échauffement
                </button>
              )}
              {activeSet.done && (
                <button
                  type="button"
                  className="chip min-h-11 px-3 text-xs"
                  onClick={() => {
                    editWorkout(s.id, (x) => setOne(x, i, activeIdx, { done: false }));
                    setPickedSet(null);
                  }}
                >
                  Décocher
                </button>
              )}
              <button type="button" className="chip min-h-11 px-3 text-xs" onClick={() => setPickedSet(null)}>
                OK
              </button>
            </div>
          </div>
        )}
        {activeSet && (
          <div className="flex flex-col gap-1.5">
            <div className="flex gap-3">
              {e.kind === "cardio" ? (
                <div className="min-w-0 flex-1">
                  <Stepper
                    compact
                    size={22}
                    label="Durée"
                    value={`${activeSet.minutes} min`}
                    raw={activeSet.minutes ?? 15}
                    onType={(n) => update({ minutes: clampInt(n, 5, 120) })}
                    onMinus={() => update({ minutes: Math.max(5, (activeSet.minutes ?? 15) - 5) })}
                    onPlus={() => update({ minutes: Math.min(120, (activeSet.minutes ?? 15) + 5) })}
                  />
                </div>
              ) : e.kind === "temps" ? (
                <div className="min-w-0 flex-1">
                  <Stepper
                    compact
                    size={22}
                    label="Durée"
                    value={`${activeSet.seconds} s`}
                    raw={activeSet.seconds ?? 45}
                    onType={(n) => update({ seconds: clampInt(n, 10, 300) })}
                    onMinus={() => update({ seconds: Math.max(10, (activeSet.seconds ?? 45) - 5) })}
                    onPlus={() => update({ seconds: Math.min(300, (activeSet.seconds ?? 45) + 5) })}
                  />
                </div>
              ) : (
                <>
                  <div className="min-w-0 flex-1">
                    <Stepper
                    compact
                    size={22}
                    label="Répétitions"
                    value={String(activeSet.reps)}
                    raw={activeSet.reps ?? 10}
                    onType={(n) => update({ reps: clampInt(n, 1, 30) })}
                    onMinus={() => update({ reps: Math.max(1, (activeSet.reps ?? 10) - 1) })}
                    onPlus={() => update({ reps: Math.min(30, (activeSet.reps ?? 10) + 1) })}
                  />
                  </div>
                  {takesLoad(e) && (
                    <div className="min-w-0 flex-1">
                      <Stepper
                        compact
                        size={22}
                        label={e.assisted ? "Aide" : "Charge"}
                        value={activeSet.weightKg ? kg(activeSet.weightKg) : e.assisted ? "Aucune" : "Corps"}
                        raw={activeSet.weightKg ?? 0}
                        onType={(n) => update({ weightKg: typedLoad(n) })}
                        onMinus={() => update({ weightKg: bumpLoad(e, activeSet.weightKg ?? 0, -1) })}
                        onPlus={() => update({ weightKg: bumpLoad(e, activeSet.weightKg ?? 0, 1) })}
                      />
                    </div>
                  )}
                </>
              )}
            </div>
            {plates && <span className="text-[13px] text-texte-2">{plates}</span>}
          </div>
        )}
        {flash && (
          <div role="status" className="anim-in rounded-bouton bg-accent px-3.5 py-3 text-center font-bold text-sur-accent">
            Repos terminé. Série suivante.
          </div>
        )}
        {e.kind === "temps" && q0 && !singleMode && !hold && (
          <Button variant="secondary" className="min-h-14" aria-label={`Lancer le chrono, ${q0.seconds} secondes`} onClick={startHold}>
            <Timer size={20} aria-hidden="true" />
            Lancer le chrono · {q0.seconds} s
          </Button>
        )}
        {hold && (
          <div role="timer" aria-label="Chrono" className="flex items-center gap-3 rounded-bouton border border-accent bg-surface-1 px-3.5 py-3">
            <div className="flex min-w-0 flex-1 flex-col gap-1">
              <span className="libelle text-accent">{heldFor < 0 ? "En place" : "Tiens"}</span>
              <span className="affiche text-[56px]">{heldFor < 0 ? -heldFor : clock(Math.max(0, hold.seconds - heldFor))}</span>
              <div className="h-1.5 overflow-hidden rounded-[3px] bg-surface-2" aria-hidden="true">
                <div className="h-1.5 bg-accent" style={{ width: `${Math.round((Math.max(0, heldFor) / hold.seconds) * 100)}%` }} />
              </div>
            </div>
            <button type="button" className="chip min-h-14 px-5" aria-label="Arrêter le chrono" onClick={() => endHold.current(heldFor)}>
              Arrêter
            </button>
          </div>
        )}
        {left > 0 && rest && (
          <div role="timer" aria-label="Repos" className="flex items-center gap-2 rounded-bouton border border-tension bg-surface-1 px-3.5 py-3">
            <div className="flex min-w-0 flex-1 flex-col gap-1">
              <span className="libelle text-tension">Repos</span>
              <span className="affiche text-[40px]">
                {clock(left)}
              </span>
              <div
                role="progressbar"
                aria-label="Repos restant"
                aria-valuemin={0}
                aria-valuemax={rest.total}
                aria-valuenow={left}
                aria-valuetext={clock(left)}
                className="h-1.5 overflow-hidden rounded-[3px] bg-surface-2"
              >
                <div className="h-1.5 bg-tension" style={{ width: `${Math.round((left / rest.total) * 100)}%` }} />
              </div>
            </div>
            <button type="button" className="chip" aria-label="30 secondes de repos en moins" onClick={() => setRest({ end: Math.max(Date.now(), rest.end - 30000), total: rest.total })}>
              − 30 s
            </button>
            <button type="button" className="chip" aria-label="30 secondes de repos en plus" onClick={() => setRest({ end: rest.end + 30000, total: rest.total + 30 })}>
              + 30 s
            </button>
            <button type="button" className="chip" onClick={() => setRest(null)}>
              Passer
            </button>
          </div>
        )}
        <div className="flex flex-wrap gap-1.5">
          {warmable && (
            <button
              type="button"
              className="chip gap-1"
              aria-pressed={warmLeft}
              aria-label={warmLeft ? "Retirer l'échauffement restant" : "Calculer l'échauffement"}
              onClick={() => {
                setPickedSet(null);
                editWorkout(s.id, (x) => toggleWarmups(x, i, library));
              }}
            >
              <Flame size={16} aria-hidden="true" />
              <span>Échauffement</span>
            </button>
          )}
          {e.kind !== "cardio" && (
            <>
              <button type="button" className="chip gap-1" aria-label="Ajouter une série" disabled={L.filter((q) => !q.warmup).length >= 10} onClick={() => editWorkout(s.id, (x) => addSet(x, i, library))}>
                <Plus size={16} aria-hidden="true" />
                <span>Série</span>
              </button>
              <button
                type="button"
                className="chip gap-1"
                aria-label={!q0 ? "Retirer une série : toutes les séries sont faites" : L.filter((q) => !q.warmup).length <= 1 ? "Retirer une série : il en reste une seule" : "Retirer une série"}
                disabled={!q0 || L.filter((q) => !q.warmup).length <= 1}
                onClick={() => {
                  setPickedSet(null);
                  editWorkout(s.id, (x) => removeSet(x, i));
                }}
              >
                <Minus size={16} aria-hidden="true" />
                <span>Série</span>
              </button>
              <button
                type="button"
                className="chip gap-1"
                aria-label={`Repos : ${clock(restSec)}. Toucher pour changer.`}
                onClick={() => setRestOf(e.id, REST_CHOICES[(REST_CHOICES.indexOf(restSec) + 1) % REST_CHOICES.length] ?? 90)}
              >
                <Timer size={16} aria-hidden="true" />
                <span>Repos {clock(restSec)}</span>
              </button>
            </>
          )}
          {step !== null && (
            <button
              type="button"
              className="chip gap-1"
              aria-label={`Pas de charge : ${kg(step)}. Toucher pour changer.`}
              onClick={() => setStep(e.id, steps[(steps.indexOf(step) + 1) % steps.length]!)}
            >
              <Weight size={16} aria-hidden="true" />
              <span>Pas {kg(step)}</span>
            </button>
          )}
          {canSuperset && (
            <button
              type="button"
              className="chip gap-1"
              aria-pressed={!!it.superset}
              aria-label={it.superset ? "Retirer le superset" : "Enchaîner en superset avec l'exercice suivant"}
              onClick={() => editWorkout(s.id, (x) => toggleSuperset(x, i, library))}
            >
              <Link2 size={16} aria-hidden="true" />
              <span>Superset</span>
            </button>
          )}
          <button
            type="button"
            className="chip gap-1"
            disabled={started}
            aria-label={started ? "Remplacer : impossible, l'exercice est commencé" : "Remplacer"}
            onClick={() => setPanel("swap")}
          >
            <Repeat size={16} aria-hidden="true" />
            <span>Remplacer</span>
          </button>
          <button type="button" className="chip gap-1" onClick={() => setPanel("note")}>
            <NotebookPen size={16} aria-hidden="true" />
            <span>Note</span>
          </button>
          <button type="button" className="chip gap-1" aria-label="Ajouter un exercice à la séance" disabled={items.length >= 12} onClick={() => setPanel("add")}>
            <ListPlus size={16} aria-hidden="true" />
            <span>Exercice</span>
          </button>
          <button
            type="button"
            className="chip gap-1"
            aria-label={`Retirer ${e.name} de la séance`}
            disabled={started || items.length <= 1}
            onClick={() => {
              if (editWorkout(s.id, (x) => removeExerciseInWorkout(x, i))) goTo(Math.min(i, items.length - 2));
            }}
          >
            <Trash2 size={16} aria-hidden="true" />
            <span>Retirer</span>
          </button>
          <button type="button" className="chip w-11 p-0" aria-label={`Monter ${e.name}`} disabled={i === 0} onClick={() => move(-1)}>
            <ArrowUp size={16} aria-hidden="true" />
          </button>
          <button type="button" className="chip w-11 p-0" aria-label={`Descendre ${e.name}`} disabled={i === items.length - 1} onClick={() => move(1)}>
            <ArrowDown size={16} aria-hidden="true" />
          </button>
        </div>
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
            {last ? (correcting ? "Enregistrer" : "Terminer sans le faire") : "Passer cet exercice"}
          </Button>
        </div>
      </div>
      <SwapSheet open={panel === "swap"} onClose={() => setPanel(null)} session={s} index={i} />
      <NoteSheet open={panel === "note"} onClose={() => setPanel(null)} session={s} index={i} />
      <AddExerciseSheet open={panel === "add"} onClose={() => setPanel(null)} session={s} onAdded={() => goTo(items.length)} />
      <CoachSheet open={panel === "coach"} onClose={() => setPanel(null)} exerciseName={e.name} sessionId={s.id} />
    </main>
  );
}
