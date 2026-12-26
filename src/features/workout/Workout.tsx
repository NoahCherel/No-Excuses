import { ArrowDown, ArrowUp, Check, ChevronDown, ChevronLeft, ChevronRight, Flag, Flame, Info, Link2, ListPlus, MessageSquare, Minus, NotebookPen, Plus, Repeat, Timer, Trash2, Weight } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Navigate, useNavigate, useParams } from "react-router-dom";
import { DemoMini } from "@/components/exercise/Demo";
import { Stepper } from "@/components/Stepper";
import { Button } from "@/components/ui/button";
import { bumpLoad, exerciseOf, goalReached, kg, loadStep, stepChoices, takesLoad, typedLoad } from "@/domain/content";
import { minutesBetween } from "@/domain/dates";
import { goalNext, goalTag, goalText } from "@/domain/goals";
import type { Exercise, PlanItem, SetLog } from "@/domain/types";
import { cn } from "@/lib/utils";
import { askConfirm, openSheet, sessionById, toast, useApp } from "@/store/app";
import { isLocked } from "@/domain/transitions";
import { capitalize, formatDate } from "@/domain/format";
import { lastSets, platesLabel } from "@/domain/progression";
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

/** L'objectif du jour, sur une ligne : quoi viser, ce qui change depuis la dernière fois. Dessous : pourquoi, et la suite. */
function GoalLine({ item, exercise, log }: { item: PlanItem; exercise: Exercise; log: SetLog[] }) {
  const tag = goalTag(exercise, item);
  const next = goalNext(item);
  const reached = goalReached(exercise, item, log);
  return (
    <div role="group" aria-label="Objectif du jour" className="flex flex-col gap-0.5">
      <span className="flex flex-wrap items-baseline gap-x-2.5">
        <span className="affiche text-[26px]">{goalText(exercise, item)}</span>
        {reached ? (
          <span role="status" className="flex items-center gap-1 self-center text-sm font-bold text-accent">
            <Check size={17} strokeWidth={3} aria-hidden="true" />
            Atteint
          </span>
        ) : (
          tag && <span className="text-[15px] font-bold whitespace-nowrap text-accent">{tag}</span>
        )}
      </span>
      {!reached && (item.why || next) && <span className="text-[13px] text-texte-2">{[item.why && `${item.why}.`, next].filter(Boolean).join(" ")}</span>}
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
  // « Série faite », dit au coach : la série se coche comme avec le bouton, repos et enchaînement compris.
  const check = useWorkoutUi((u) => u.check);
  const seenCheck = useRef(check);
  const checkSet = useRef<() => void>(() => {});
  useEffect(() => {
    if (check === seenCheck.current) return;
    seenCheck.current = check;
    checkSet.current();
  }, [check]);
  const stop = useWorkoutUi((u) => u.finish);
  const seenStop = useRef(stop);
  const endWorkout = useRef<() => void>(() => {});
  useEffect(() => {
    if (stop === seenStop.current) return;
    seenStop.current = stop;
    setPanel(null);
    endWorkout.current();
  }, [stop]);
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
  // Un nouvel exercice s'ouvre sur sa démonstration entière ; déjà commencé, `SetTable` descend ensuite à la série du moment.
  const page = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (page.current) page.current.scrollTop = 0;
  }, [index]);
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
  const hasGoal = !!it.goal && it.goal.kind !== "depart";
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
  checkSet.current = primary;
  endWorkout.current = finish;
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

  const single = singleMode && activeSet && (
    <div className="flex items-center justify-between gap-2 text-sm">
      <span className="font-semibold">
        {setName(L, activeIdx)} {activeSet.warmup ? "seul" : "seule"}
        {activeSet.done ? (activeSet.warmup ? " · fait" : " · faite") : ""}
      </span>
      <div className="flex items-center gap-1.5">
        {e.kind === "force" && (
          <button
            type="button"
            className="chip px-3 text-[13px]"
            aria-pressed={!!activeSet.warmup}
            aria-label={`${setName(L, activeIdx)} en échauffement`}
            onClick={() => editWorkout(s.id, (x) => toggleWarmup(x, i, activeIdx, library))}
          >
            Échauf.
          </button>
        )}
        {activeSet.done && (
          <button
            type="button"
            className="chip px-3 text-[13px]"
            onClick={() => {
              editWorkout(s.id, (x) => setOne(x, i, activeIdx, { done: false }));
              setPickedSet(null);
            }}
          >
            Décocher
          </button>
        )}
        <button type="button" className="chip px-3 text-[13px]" onClick={() => setPickedSet(null)}>
          OK
        </button>
      </div>
    </div>
  );

  return (
    <main className="anim-in mx-auto flex h-dvh max-w-[430px] flex-col px-5 pt-[max(54px,env(safe-area-inset-top))] lg:my-6 lg:h-[860px] lg:overflow-hidden lg:rounded-[24px] lg:bg-surface-1/40 lg:pt-5">
      <div className="flex items-center justify-between gap-2">
        <button type="button" aria-label="Réduire la séance et rejoindre l'accueil" onClick={() => navigate("/")} className="icone">
          <ChevronDown size={20} aria-hidden="true" />
        </button>
        <div className="flex flex-1 flex-col gap-0.5 pl-1">
          <span className="affiche text-[26px]" role="timer" aria-label="Durée de la séance">
            {pad(Math.floor(elapsed / 3600))}:{pad(Math.floor(elapsed / 60) % 60)}:{pad(elapsed % 60)}
          </span>
          <span className="text-[13px] font-semibold text-texte-2">
            Exercice {i + 1} sur {items.length}
          </span>
        </div>
        <button type="button" aria-label="Coach" onClick={() => setPanel("coach")} className="icone text-accent">
          <MessageSquare size={20} aria-hidden="true" />
        </button>
        <button type="button" className="chip rounded-bouton px-3 text-sm" onClick={finish}>
          {correcting ? "Enregistrer" : "Terminer"}
        </button>
      </div>

      <div className="-mx-3 flex items-center">
        <button type="button" className="flex size-11 flex-none items-center justify-center disabled:opacity-25" aria-label="Exercice précédent" disabled={i === 0} onClick={() => goTo(Math.max(0, i - 1))}>
          <ChevronLeft size={22} aria-hidden="true" />
        </button>
        <div className="flex min-w-0 flex-1 gap-1.5">
        {items.map((v, a) => {
          const l = s.log![a]!.filter((z) => !z.warmup);
          const d = l.filter((z) => z.done).length;
          return (
            <button key={a} type="button" aria-label={`${exerciseOf(v.exerciseId, library).name}, ${d} sur ${l.length}${a === i ? ", en cours" : ""}`} onClick={() => goTo(a)} className="flex h-11 flex-1 items-center">
              <span className={cn("block w-full overflow-hidden rounded-full bg-surface-2", a === i ? "h-2.5 ring-2 ring-texte ring-offset-2 ring-offset-fond" : "h-2")}>
                <span className="block h-full rounded-full bg-accent transition-[width] duration-200" style={{ width: `${(d / l.length) * 100}%` }} />
              </span>
            </button>
          );
        })}
        </div>
        <button type="button" className="flex size-11 flex-none items-center justify-center" aria-label={last ? (correcting ? "Enregistrer la correction" : "Terminer sans le faire") : "Passer cet exercice"} onClick={last ? finish : () => goTo(i + 1)}>
          {last ? <Flag size={18} aria-hidden="true" /> : <ChevronRight size={22} aria-hidden="true" />}
        </button>
      </div>

      <div ref={page} className="scroll -mx-5 flex flex-1 flex-col gap-3 overflow-y-auto px-5 pb-5">
        <DemoMini exercise={e} className="-mx-5 petit:h-[196px] h-[clamp(220px,34dvh,330px)] flex-none rounded-none">
          <button type="button" className="absolute right-3 bottom-2 flex h-11 items-center gap-1.5 rounded-full bg-fond/70 px-3.5 text-[13px] font-semibold" aria-label={`Fiche de ${e.name} : muscles, erreurs, records`} onClick={() => openSheet({ kind: "exo", exerciseId: e.id, look: true })}>
            <Info size={16} aria-hidden="true" />
            Fiche
          </button>
        </DemoMini>
        <div className="flex flex-col gap-1">
          <h1 className="affiche m-0 text-[34px] [text-wrap:balance]">{e.name}</h1>
          {hasGoal ? (
            <GoalLine item={it} exercise={e} log={L} />
          ) : (
            <span className="text-[13px] text-texte-2">
              {e.kind === "cardio" ? e.tip : before ? `${e.muscle} · ${e.equipment}` : it.why ? `${it.why}.` : "Première fois sur cet exercice : ce que tu saisis devient ta référence."}
            </span>
          )}
          {partnerNext && <span className="text-[13px] font-semibold text-accent">Superset avec {partnerNext.name} · sans repos entre les deux</span>}
          {partnerPrev && <span className="text-[13px] font-semibold text-accent">Superset après {partnerPrev.name}</span>}
          {before?.note && <span className="text-[13px] text-texte-2">Note de la dernière fois : {before.note}</span>}
          {it.note && <span className="text-[13px] text-tension">Note : {it.note}</span>}
        </div>
        <SetTable key={i} exercise={e} log={L} before={before} current={j} picked={singleMode ? pickedSet : null} onPick={(b) => setPickedSet(pickedSet === b ? null : b)} />
        {plates && <span className="-mt-1 text-[13px] text-texte-2">{plates}</span>}

        <div className="grid grid-cols-4 gap-1.5" role="group" aria-label="Régler l'exercice">
          {e.kind !== "cardio" && (
            <>
              <button type="button" className="tuile" aria-label="Ajouter une série" disabled={L.filter((q) => !q.warmup).length >= 10} onClick={() => editWorkout(s.id, (x) => addSet(x, i, library))}>
                <Plus size={18} aria-hidden="true" />
                Série
              </button>
              <button
                type="button"
                className="tuile"
                aria-label={!q0 ? "Retirer une série : toutes les séries sont faites" : L.filter((q) => !q.warmup).length <= 1 ? "Retirer une série : il en reste une seule" : "Retirer une série"}
                disabled={!q0 || L.filter((q) => !q.warmup).length <= 1}
                onClick={() => {
                  setPickedSet(null);
                  editWorkout(s.id, (x) => removeSet(x, i));
                }}
              >
                <Minus size={18} aria-hidden="true" />
                Série
              </button>
              <button
                type="button"
                className="tuile"
                aria-label={`Repos : ${clock(restSec)}. Toucher pour changer.`}
                onClick={() => setRestOf(e.id, REST_CHOICES[(REST_CHOICES.indexOf(restSec) + 1) % REST_CHOICES.length] ?? 90)}
              >
                <Timer size={18} aria-hidden="true" />
                Repos {clock(restSec)}
              </button>
            </>
          )}
          {warmable && (
            <button
              type="button"
              className="tuile"
              aria-pressed={warmLeft}
              aria-label={warmLeft ? "Retirer l'échauffement restant" : "Calculer l'échauffement"}
              onClick={() => {
                setPickedSet(null);
                editWorkout(s.id, (x) => toggleWarmups(x, i, library));
              }}
            >
              <Flame size={18} aria-hidden="true" />
              Chauffe
            </button>
          )}
          <button type="button" className="tuile" disabled={started} aria-label={started ? "Remplacer : impossible, l'exercice est commencé" : "Remplacer"} onClick={() => setPanel("swap")}>
            <Repeat size={18} aria-hidden="true" />
            Remplacer
          </button>
          <button type="button" className="tuile" onClick={() => setPanel("note")}>
            <NotebookPen size={18} aria-hidden="true" />
            Note
          </button>
          {step !== null && (
            <button type="button" className="tuile" aria-label={`Pas de charge : ${kg(step)}. Toucher pour changer.`} onClick={() => setStep(e.id, steps[(steps.indexOf(step) + 1) % steps.length]!)}>
              <Weight size={18} aria-hidden="true" />
              Pas {kg(step)}
            </button>
          )}
          {canSuperset && (
            <button
              type="button"
              className="tuile"
              aria-pressed={!!it.superset}
              aria-label={it.superset ? "Retirer le superset" : "Enchaîner en superset avec l'exercice suivant"}
              onClick={() => editWorkout(s.id, (x) => toggleSuperset(x, i, library))}
            >
              <Link2 size={18} aria-hidden="true" />
              Superset
            </button>
          )}
        </div>
        <div className="flex items-center gap-1.5" role="group" aria-label="Régler la séance">
          <button type="button" className="chip flex-1 gap-1.5 px-3 text-sm" aria-label="Ajouter un exercice à la séance" disabled={items.length >= 12} onClick={() => setPanel("add")}>
            <ListPlus size={17} aria-hidden="true" />
            Ajouter un exercice
          </button>
          <button type="button" className="icone rounded-full" aria-label={`Monter ${e.name}`} disabled={i === 0} onClick={() => move(-1)}>
            <ArrowUp size={17} aria-hidden="true" />
          </button>
          <button type="button" className="icone rounded-full" aria-label={`Descendre ${e.name}`} disabled={i === items.length - 1} onClick={() => move(1)}>
            <ArrowDown size={17} aria-hidden="true" />
          </button>
          <button
            type="button"
            className="icone rounded-full"
            aria-label={`Retirer ${e.name} de la séance`}
            disabled={started || items.length <= 1}
            onClick={() => {
              if (editWorkout(s.id, (x) => removeExerciseInWorkout(x, i))) goTo(Math.min(i, items.length - 2));
            }}
          >
            <Trash2 size={17} aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Tout ce qui se touche entre deux séries reste sous le pouce. */}
      <div className="relative -mx-5 flex flex-none flex-col gap-2.5 rounded-t-carte bg-surface-1 px-4 pt-3 pb-[max(26px,env(safe-area-inset-bottom))] lg:pb-5">
        {flash && (
          <div role="status" className="anim-in rounded-bouton bg-accent px-3.5 py-3 text-center font-bold text-sur-accent">
            Repos terminé. Série suivante.
          </div>
        )}
        {left > 0 && rest && (
          <div role="timer" aria-label="Repos" className="relative flex items-center gap-1.5 overflow-hidden rounded-bouton bg-surface-2 py-1.5 pr-1.5 pl-3.5">
            <div
              role="progressbar"
              aria-label="Repos restant"
              aria-valuemin={0}
              aria-valuemax={rest.total}
              aria-valuenow={left}
              aria-valuetext={clock(left)}
              className="absolute inset-y-0 left-0 bg-repos/25 transition-[width] duration-500 ease-linear"
              style={{ width: `${Math.round((left / rest.total) * 100)}%` }}
            />
            <span className="relative flex min-w-0 flex-1 items-baseline gap-2">
              <span className="affiche text-[38px]">{clock(left)}</span>
              <span className="text-[13px] font-semibold text-repos">Repos</span>
            </span>
            <button type="button" className="chip relative bg-fond/60 px-3 text-[13px]" aria-label="30 secondes de repos en moins" onClick={() => setRest({ end: Math.max(Date.now(), rest.end - 30000), total: rest.total })}>
              − 30 s
            </button>
            <button type="button" className="chip relative bg-fond/60 px-3 text-[13px]" aria-label="30 secondes de repos en plus" onClick={() => setRest({ end: rest.end + 30000, total: rest.total + 30 })}>
              + 30 s
            </button>
            <button type="button" className="chip relative bg-fond/60 px-3 text-[13px]" onClick={() => setRest(null)}>
              Passer
            </button>
          </div>
        )}
        {hold && (
          <div role="timer" aria-label="Chrono" className="relative flex items-center gap-3 overflow-hidden rounded-bouton bg-surface-2 py-2 pr-2 pl-3.5">
            <div className="absolute inset-y-0 left-0 bg-accent/25" aria-hidden="true" style={{ width: `${Math.round((Math.max(0, heldFor) / hold.seconds) * 100)}%` }} />
            <span className="relative flex min-w-0 flex-1 items-baseline gap-2">
              <span className="affiche text-[56px]">{heldFor < 0 ? -heldFor : clock(Math.max(0, hold.seconds - heldFor))}</span>
              <span className="text-sm font-semibold text-accent">{heldFor < 0 ? "En place" : "Tiens"}</span>
            </span>
            <button type="button" className="chip relative min-h-14 bg-fond/60 px-5" aria-label="Arrêter le chrono" onClick={() => endHold.current(heldFor)}>
              Arrêter
            </button>
          </div>
        )}
        {single}
        {activeSet && !hold && (
          <div className="flex gap-2">
            {e.kind === "cardio" ? (
              <Stepper
                compact
                label="Durée"
                value={`${activeSet.minutes} min`}
                raw={activeSet.minutes ?? 15}
                onType={(n) => update({ minutes: clampInt(n, 5, 120) })}
                onMinus={() => update({ minutes: Math.max(5, (activeSet.minutes ?? 15) - 5) })}
                onPlus={() => update({ minutes: Math.min(120, (activeSet.minutes ?? 15) + 5) })}
              />
            ) : e.kind === "temps" ? (
              <Stepper
                compact
                label="Durée"
                value={`${activeSet.seconds} s`}
                raw={activeSet.seconds ?? 45}
                onType={(n) => update({ seconds: clampInt(n, 10, 300) })}
                onMinus={() => update({ seconds: Math.max(10, (activeSet.seconds ?? 45) - 5) })}
                onPlus={() => update({ seconds: Math.min(300, (activeSet.seconds ?? 45) + 5) })}
              />
            ) : (
              <>
                {takesLoad(e) && (
                  <Stepper
                    compact
                    wide
                    label={e.assisted ? "Aide" : "Charge"}
                    value={activeSet.weightKg ? kg(activeSet.weightKg) : e.assisted ? "Aucune" : "Corps"}
                    raw={activeSet.weightKg ?? 0}
                    onType={(n) => update({ weightKg: typedLoad(n) })}
                    onMinus={() => update({ weightKg: bumpLoad(e, activeSet.weightKg ?? 0, -1) })}
                    onPlus={() => update({ weightKg: bumpLoad(e, activeSet.weightKg ?? 0, 1) })}
                  />
                )}
                <Stepper
                  compact
                  label="Répétitions"
                  value={String(activeSet.reps)}
                  raw={activeSet.reps ?? 10}
                  onType={(n) => update({ reps: clampInt(n, 1, 30) })}
                  onMinus={() => update({ reps: Math.max(1, (activeSet.reps ?? 10) - 1) })}
                  onPlus={() => update({ reps: Math.min(30, (activeSet.reps ?? 10) + 1) })}
                />
              </>
            )}
          </div>
        )}
        {e.kind === "temps" && q0 && !singleMode && !hold && (
          <Button variant="secondary" className="min-h-14" aria-label={`Lancer le chrono, ${q0.seconds} secondes`} onClick={startHold}>
            <Timer size={20} aria-hidden="true" />
            Lancer le chrono · {q0.seconds} s
          </Button>
        )}
        <Button className="affiche min-h-[64px] text-[26px]" onClick={primary}>
          {primaryLabel}
        </Button>
      </div>
      <SwapSheet open={panel === "swap"} onClose={() => setPanel(null)} session={s} index={i} />
      <NoteSheet open={panel === "note"} onClose={() => setPanel(null)} session={s} index={i} />
      <AddExerciseSheet open={panel === "add"} onClose={() => setPanel(null)} session={s} onAdded={() => goTo(items.length)} />
      <CoachSheet open={panel === "coach"} onClose={() => setPanel(null)} exerciseName={e.name} sessionId={s.id} />
    </main>
  );
}

/** Les séries, une ligne chacune : la dernière fois à gauche, aujourd'hui à droite. Toucher une ligne la règle seule. */
function SetTable({ exercise: e, log, before, current, picked, onPick }: { exercise: Exercise; log: SetLog[]; before: ReturnType<typeof lastSets>; current: number; picked: number | null; onPick: (b: number) => void }) {
  const past = before?.sets.filter((q) => !q.warmup) ?? [];
  const row = useRef<HTMLButtonElement>(null);
  // Série cochée ou réglée : la ligne du moment reste visible au-dessus du repos. À l'ouverture d'un exercice, seulement si des séries sont déjà faites.
  const at = picked ?? current;
  const seen = useRef<number | null>(at ? null : at);
  useEffect(() => {
    if (seen.current === at) return;
    const t = setTimeout(() => {
      seen.current = at;
      row.current?.scrollIntoView?.({ block: "nearest", behavior: "smooth" });
    }, 60);
    return () => clearTimeout(t);
  }, [at]);
  let work = -1;
  return (
    <div role="group" aria-label="Séries">
      <div className="flex gap-3 px-3 pb-1.5 text-[13px] text-texte-2" aria-hidden="true">
        <span className="w-9">Série</span>
        <span className="flex-1">{before ? capitalize(formatDate(before.date)) : "Avant"}</span>
        <span className="flex-1">Aujourd'hui</span>
        <span className="w-7" />
      </div>
      <div className="flex flex-col gap-1">
        {log.map((q, b) => {
          if (!q.warmup) work++;
          const old = q.warmup ? undefined : past[work];
          const now = b === current && picked === null;
          return (
            <button
              key={b}
              ref={b === at ? row : undefined}
              type="button"
              aria-pressed={q.done}
              aria-label={`${setName(log, b)}${q.done ? `, ${q.warmup ? "fait" : "faite"}. Toucher pour modifier.` : `, à faire. Toucher pour régler ${q.warmup ? "seul" : "seule"}.`}`}
              onClick={() => onPick(b)}
              className={cn(
                "flex min-h-11 w-full scroll-my-2 items-center gap-3 rounded-bouton px-3 text-left transition-colors duration-150",
                picked === b ? "bg-surface-2 ring-2 ring-texte ring-inset" : now ? "bg-surface-2" : q.done ? "bg-accent/10" : "bg-surface-1",
              )}
            >
              <span className={cn("affiche w-9 text-[22px]", q.warmup ? "text-texte-2" : now || q.done ? "text-texte" : "text-texte-2")}>{q.warmup ? "Éch." : work + 1}</span>
              <span className="flex-1 text-[15px] whitespace-nowrap text-texte-2 tabular-nums">{old ? setText(old, e) : "—"}</span>
              <span className={cn("flex-1 text-[15px] font-bold whitespace-nowrap tabular-nums", !now && !q.done && picked !== b && "text-texte-2")}>{setText(q, e)}</span>
              <span className={cn("flex size-7 flex-none items-center justify-center rounded-full", q.done ? "bg-accent text-sur-accent" : now ? "ring-2 ring-texte ring-inset" : "ring-2 ring-contour ring-inset")} aria-hidden="true">
                {q.done && <Check size={17} strokeWidth={3} />}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
