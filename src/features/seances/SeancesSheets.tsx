import { useState } from "react";
import { Chips, Note, Options, Rows } from "@/components/Choices";
import { Demo, DemoMini } from "@/components/exercise/Demo";
import { ExerciseMedia } from "@/components/exercise/ExerciseMedia";
import { Field } from "@/components/Field";
import { useChunks } from "@/components/MoreList";
import { Stepper } from "@/components/Stepper";
import { Button } from "@/components/ui/button";
import { Sheet } from "@/components/ui/sheet";
import { bumpLoad, EQUIPMENTS, exerciseOf, exercisesLabel, isMobility, kg, loadText, moveItem, MUSCLES, searchExercises, takesLoad, typedLoad } from "@/domain/content";
import { addDays, instant, instantDate, minutesBetween, minutesToTime, timeToMinutes, weekday, weekStart } from "@/domain/dates";
import { capitalize, DAY_LONG, endDot, formatDate, formatDuration, formatTime, plural } from "@/domain/format";
import { goalNext, goalText, redose } from "@/domain/goals";
import { lastPerf } from "@/domain/progression";
import { alternatives } from "@/domain/similar";
import { statusMeta } from "@/domain/status";
import { suggestedTime } from "@/domain/today";
import type { Exercise, HourMinute, Intensity, PlanItem, Weekday } from "@/domain/types";
import { addExtra, askConfirm, closeSheet, logDoneExtra, openSheet, sessionById, toast, useApp, type SheetState } from "@/store/app";
import {
  addExerciseTo,
  createExercise,
  createTemplate,
  nameTaken,
  updateExercise,
  currentGoal,
  deleteExercise,
  itemsOf,
  moveAll,
  moveOne,
  openFiche,
  putItems,
  saveProgram,
  setNextGoal,
  weekView,
  type ItemsTarget,
} from "@/store/planning";
import { libraryOf } from "@/store/derived";
import { ExerciseProgress, StepChips } from "./ExerciseProgress";
import { templateSummary } from "./Templates";

const step30 = (t: HourMinute, d: number) => minutesToTime(Math.max(360, Math.min(1380, timeToMinutes(t) + d)));
/** Saisie au clavier : un nombre entier dans ses bornes. */
const clampInt = (n: number, min: number, max: number) => Math.min(max, Math.max(min, Math.round(n)));

/** « Déplacer » : cette séance seulement, ou toutes les suivantes (le programme change). */
export function MoveSheet({ sheet }: { sheet: SheetState }) {
  const s = useApp((st) => sessionById(sheet.id as string, st));
  const now = useApp((st) => st.now);
  const program = useApp((st) => st.program);
  if (!s) return null;
  const soon = minutesBetween(now, instant(s.date, s.time)) < 1440;
  const inProgram = !s.extra && !s.reportedFrom && program.some((p) => p.weekday === weekday(s.date));
  const day = DAY_LONG[weekday(s.date)]!;
  const items = [
    {
      key: "one",
      title: "Cette séance seulement",
      detail: soon ? "À moins de 24 h : c'est un report, avec nouvelle date et raison." : "Simple modification, sans raison à donner.",
      onSelect: () => openSheet(soon ? { kind: (s.reportCount ?? 0) >= 2 ? "reportMax" : "report", id: s.id } : { kind: "moveDate", id: s.id }),
    },
  ];
  if (inProgram)
    items.push({
      key: "all",
      title: "Toutes les suivantes",
      detail: `Le programme change : tous les ${day}s à venir.${soon ? " Celle-ci ne bouge pas." : ""}`,
      onSelect: () => openSheet({ kind: "moveAll", id: s.id }),
    });
  return (
    <Sheet open onClose={closeSheet} title={`Déplacer ${day} ${formatTime(s.time)}`}>
      <p className="m-0 text-[15px] text-texte-2">{capitalize(formatDate(s.date))}. Dis-moi ce qui bouge.</p>
      <Options label="Portée" items={items} />
    </Sheet>
  );
}

export function MoveDateSheet({ sheet }: { sheet: SheetState }) {
  const s = useApp((st) => sessionById(sheet.id as string, st));
  const now = useApp((st) => st.now);
  // Choix gardé par date : la liste change avec l'heure (aujourd'hui peut apparaître ou disparaître).
  const [pick, setPick] = useState<string | null>(s?.date ?? null);
  const [time, setTime] = useState<HourMinute>(s?.time ?? "19:30");
  if (!s) return null;
  const monday = weekStart(s.date);
  const today = instantDate(now);
  // Le jour même reste proposé : on peut ne changer que l'heure.
  const days = Array.from({ length: 7 }, (_, d) => addDays(monday, d)).filter((d) => d > today || (d === today && instant(d, time) > now));
  const target = pick && days.includes(pick) ? pick : null;
  const unchanged = target === s.date && time === s.time;
  const week = weekView(monday);
  const busy = (d: string) => week.some((x) => x.date === d && x.status !== "reportee" && x.id !== s.id);
  return (
    <Sheet open onClose={closeSheet} title="Nouvelle date">
      <p className="m-0 text-[15px] text-texte-2">Cette séance seulement. Le programme ne change pas.</p>
      <Options
        label="Jour"
        items={days.map((d) => ({
          key: d,
          title: `${capitalize(DAY_LONG[weekday(d)]!)} ${formatTime(time)}`,
          detail: `${capitalize(formatDate(d))}${d === s.date ? " · même jour, autre heure" : busy(d) ? " · déjà une séance ce jour-là" : ""}`,
          selected: target === d,
          onSelect: () => setPick(d),
        }))}
      />
      <Stepper label="Heure" value={formatTime(time)} onMinus={() => setTime(step30(time, -30))} onPlus={() => setTime(step30(time, 30))} minusLabel="30 minutes plus tôt" plusLabel="30 minutes plus tard" />
      {target && target !== s.date && busy(target) && <Note>Deux séances le même jour. Si c'est voulu, valide.</Note>}
      <Button disabled={!target || unchanged} onClick={() => moveOne(s.id, target!, time)}>
        Déplacer la séance
      </Button>
    </Sheet>
  );
}

export function MoveAllSheet({ sheet }: { sheet: SheetState }) {
  const s = useApp((st) => sessionById(sheet.id as string, st));
  const program = useApp((st) => st.program);
  const [pick, setPick] = useState<Weekday | null>(s ? weekday(s.date) : null);
  const [time, setTime] = useState<HourMinute>(s?.time ?? "19:30");
  if (!s) return null;
  const from = weekday(s.date);
  // Le même jour d'abord (nouvelle heure), puis les jours libres du programme.
  const free = ([0, 1, 2, 3, 4, 5, 6] as Weekday[]).filter((d) => d === from || !program.some((p) => p.weekday === d));
  const unchanged = pick === from && time === s.time;
  return (
    <Sheet open onClose={closeSheet} title={`Changer le ${DAY_LONG[from]}`}>
      <p className="m-0 text-[15px] text-texte-2">Toutes les séances à venir. Objectif inchangé : {currentGoal()} par semaine.</p>
      <Options
        label="Nouveau jour"
        items={free.map((d) => ({
          key: String(d),
          title: `${capitalize(DAY_LONG[d]!)} ${formatTime(time)}`,
          detail: d === from ? "Même jour, nouvelle heure" : `Tous les ${DAY_LONG[d]}s`,
          selected: pick === d,
          onSelect: () => setPick(d),
        }))}
      />
      <Stepper label="Heure" value={formatTime(time)} onMinus={() => setTime(step30(time, -30))} onPlus={() => setTime(step30(time, 30))} minusLabel="30 minutes plus tôt" plusLabel="30 minutes plus tard" />
      <Button disabled={pick === null || unchanged} onClick={() => moveAll(from, pick!, time)}>
        Modifier le programme
      </Button>
    </Sheet>
  );
}

/** Séance exceptionnelle sur un jour précis (depuis le calendrier). */
export function AddDaySheet({ sheet }: { sheet: SheetState }) {
  const date = sheet.date as string;
  const now = useApp((s) => s.now);
  const [time, setTime] = useState<HourMinute>(() => suggestedTime(date, now) ?? "23:00");
  const past = instant(date, time) <= now;
  return (
    <Sheet open onClose={closeSheet} title="Séance exceptionnelle">
      <p className="m-0 text-[15px] text-texte-2">{capitalize(formatDate(date))}. Elle compte comme une séance prévue.</p>
      <Stepper label="Heure" value={formatTime(time)} onMinus={() => setTime(step30(time, -30))} onPlus={() => setTime(step30(time, 30))} minusLabel="30 minutes plus tôt" plusLabel="30 minutes plus tard" />
      {past && <Note>Cette heure est déjà passée. Choisis plus tard.</Note>}
      <Button disabled={past} onClick={() => addExtra(date, time)}>
        Ajouter la séance
      </Button>
    </Sheet>
  );
}

/** Séance faite hors planning, un jour passé : elle compte dans l'assiduité, déclarée après coup. */
export function AddDoneSheet({ sheet }: { sheet: SheetState }) {
  const date = sheet.date as string;
  const usual = useApp((s) => s.profile.durationMin);
  const [time, setTime] = useState<HourMinute>(weekday(date) >= 5 ? "10:00" : "19:30");
  const [dur, setDur] = useState(usual);
  return (
    <Sheet open onClose={closeSheet} title="Séance faite">
      <p className="m-0 text-[15px] text-texte-2">{capitalize(formatDate(date))}. Faite hors planning : elle compte, déclarée après coup.</p>
      <Stepper label="Heure" value={formatTime(time)} onMinus={() => setTime(step30(time, -30))} onPlus={() => setTime(step30(time, 30))} minusLabel="30 minutes plus tôt" plusLabel="30 minutes plus tard" />
      <Stepper label="Durée" value={formatDuration(dur)} onMinus={() => setDur(Math.max(15, dur - 15))} onPlus={() => setDur(Math.min(240, dur + 15))} minusLabel="15 minutes de moins" plusLabel="15 minutes de plus" />
      <Button onClick={() => logDoneExtra(date, time, dur)}>Ajouter la séance faite</Button>
    </Sheet>
  );
}

/** Deux séances le même jour : choisir laquelle ouvrir. */
export function DaySheet({ sheet }: { sheet: SheetState }) {
  const date = sheet.date as string;
  const list = weekView(weekStart(date)).filter((s) => s.date === date);
  return (
    <Sheet open onClose={closeSheet} title={capitalize(formatDate(date))}>
      <p className="m-0 text-[15px] text-texte-2">Deux séances ce jour-là.</p>
      <Options label="Séances" items={list.map((s) => ({ key: s.id, title: formatTime(s.time), detail: statusMeta(s.status).label, onSelect: () => openFiche(s) }))} />
    </Sheet>
  );
}

/** Programme habituel : jours, heures et durée. */
export function ProgramSheet() {
  const program = useApp((s) => s.program);
  const duration = useApp((s) => s.profile.durationMin);
  const [days, setDays] = useState<Partial<Record<Weekday, HourMinute>>>(() => Object.fromEntries(program.map((p) => [p.weekday, p.time])));
  const [dur, setDur] = useState(duration);
  const templates = useApp((s) => s.templates);
  const [tpls, setTpls] = useState<Partial<Record<Weekday, string>>>(() => Object.fromEntries(program.filter((p) => p.templateId).map((p) => [p.weekday, p.templateId])));
  const n = Object.keys(days).length;
  const goal = currentGoal();
  return (
    <Sheet open onClose={closeSheet} title="Programme habituel">
      <p className="m-0 text-[15px] text-texte-2">Une modification vaut pour toutes les séances à venir. Celles à moins de 24 h ne bougent pas.</p>
      <div className="flex flex-col gap-1.5">
        <span className="libelle">Jours et heures</span>
        {([0, 1, 2, 3, 4, 5, 6] as Weekday[]).map((d) => {
          const t = days[d];
          return (
            <div key={d} className="flex flex-col gap-1.5">
            <div className="flex min-h-12 items-center gap-2">
              <button
                type="button"
                className="chip w-[116px]"
                aria-pressed={!!t}
                onClick={() => {
                  const next = { ...days };
                  if (t) delete next[d];
                  else next[d] = d >= 5 ? "10:00" : "19:30";
                  setDays(next);
                }}
              >
                {capitalize(DAY_LONG[d]!)}
              </button>
              {t && (
                <div className="flex flex-1 items-center justify-end gap-1.5">
                  <button type="button" className="chip w-11 p-0" aria-label={`${DAY_LONG[d]} : 30 minutes plus tôt`} onClick={() => setDays({ ...days, [d]: step30(t, -30) })}>
                    −
                  </button>
                  <span className="affiche w-[88px] text-center text-2xl">{formatTime(t)}</span>
                  <button type="button" className="chip w-11 p-0" aria-label={`${DAY_LONG[d]} : 30 minutes plus tard`} onClick={() => setDays({ ...days, [d]: step30(t, 30) })}>
                    +
                  </button>
                </div>
              )}
            </div>
            {t && templates.length > 0 && (
              <select
                className="field min-h-11 py-0 text-sm"
                aria-label={`${capitalize(DAY_LONG[d]!)} : séance type`}
                value={tpls[d] ?? ""}
                onChange={(e) => setTpls({ ...tpls, [d]: e.target.value || undefined })}
              >
                <option value="">Sans séance type</option>
                {templates.map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.name}
                  </option>
                ))}
              </select>
            )}
            </div>
          );
        })}
      </div>
      <Stepper label="Durée habituelle" value={formatDuration(dur)} onMinus={() => setDur(Math.max(30, dur - 15))} onPlus={() => setDur(Math.min(180, dur + 15))} />
      {!n ? (
        <Note>Aucun jour coché : plus de programme, plus de séances.</Note>
      ) : n !== goal ? (
        <Note>
          Programme : {plural(n, "jour", "jours")}. Objectif : {plural(goal, "séance", "séances")}. Je te demanderai lequel ajuster.
        </Note>
      ) : null}
      <Button onClick={() => saveProgram(days, dur, tpls)}>Enregistrer le programme</Button>
      <Button variant="tertiary" onClick={closeSheet}>
        Annuler
      </Button>
    </Sheet>
  );
}

/** Programme et objectif ne collent plus : lequel ajuster ? */
export function MismatchSheet() {
  const n = useApp((s) => s.program.length);
  const g = currentGoal();
  return (
    <Sheet open onClose={closeSheet} title="Programme et objectif ne collent plus.">
      <p className="m-0 text-[15px] text-texte-2">
        Programme : {plural(n, "jour", "jours")}. Objectif : {plural(g, "séance", "séances")} par semaine. Lequel j'ajuste ?
      </p>
      <Options
        label="Ton choix"
        items={[
          {
            key: "goal",
            title: `Passer l'objectif à ${n}`,
            detail: "Dès la semaine prochaine. Nouvel engagement à signer.",
            onSelect: () => {
              setNextGoal(n);
              toast(`Objectif : ${n} dès lundi prochain. Engagement à signer.`);
            },
          },
          {
            key: "keep",
            title: `Garder l'objectif à ${g}`,
            detail: n > g ? "Une séance du programme devient un bonus." : "Il faudra ajouter des séances pour l'atteindre.",
            onSelect: () => {
              closeSheet();
              toast(`Objectif inchangé : ${g} par semaine.`);
            },
          },
        ]}
      />
    </Sheet>
  );
}

/* ---------- Exercices ---------- */

/** Ajuster un exercice d'une séance type ou d'une séance : séries, répétitions, charge, durée, intensité. */
export function ItemEditSheet({ sheet }: { sheet: SheetState }) {
  const target = sheet.target as ItemsTarget;
  const index = sheet.index as number;
  const library = useApp(libraryOf);
  useApp((s) => s.templates);
  const sessions = useApp((s) => s.sessions);
  const items = itemsOf(target);
  const it = items[index];
  if (!it) return null;
  const e = exerciseOf(it.exerciseId, library);
  const back = () => (target.kind === "session" ? openSheet({ kind: "contenu", id: target.id }) : closeSheet());
  const up = (p: Partial<PlanItem>) =>
    putItems(
      target,
      items.map((v, j) => (j === index ? redose(v, p) : v)),
    );
  const reorder = (dir: -1 | 1) => {
    putItems(target, moveItem(items, index, dir));
    openSheet({ ...sheet, index: index + dir });
  };
  const last = lastPerf(sessions, library, it.exerciseId, target.kind === "session" ? target.id : undefined);
  return (
    <Sheet open onClose={closeSheet} title={e.name}>
      <p className="m-0 text-[15px] text-texte-2">
        {e.muscle} · {e.equipment}
      </p>
      <DemoMini exercise={e} className="h-[clamp(240px,36dvh,320px)]" />
      <div className="flex flex-col gap-3.5">
        {e.kind === "cardio" ? (
          <Stepper
            label="Durée"
            value={`${it.minutes ?? 15} min`}
            raw={it.minutes ?? 15}
            onType={(n) => up({ minutes: clampInt(n, 5, 120) })}
            onMinus={() => up({ minutes: Math.max(5, (it.minutes ?? 15) - 5) })}
            onPlus={() => up({ minutes: Math.min(120, (it.minutes ?? 15) + 5) })}
          />
        ) : (
          <>
            <Stepper
              label="Séries"
              value={it.sets ?? 3}
              raw={it.sets ?? 3}
              onType={(n) => up({ sets: clampInt(n, 1, 8) })}
              onMinus={() => up({ sets: Math.max(1, (it.sets ?? 3) - 1) })}
              onPlus={() => up({ sets: Math.min(8, (it.sets ?? 3) + 1) })}
            />
            {e.kind === "temps" ? (
              <Stepper
                label="Durée par série"
                value={`${it.seconds ?? 45} s`}
                raw={it.seconds ?? 45}
                onType={(n) => up({ seconds: clampInt(n, 10, 300) })}
                onMinus={() => up({ seconds: Math.max(10, (it.seconds ?? 45) - 5) })}
                onPlus={() => up({ seconds: Math.min(300, (it.seconds ?? 45) + 5) })}
              />
            ) : (
              <>
                <Stepper
                  label="Répétitions"
                  value={it.reps ?? 10}
                  raw={it.reps ?? 10}
                  onType={(n) => up({ reps: clampInt(n, 1, 30) })}
                  onMinus={() => up({ reps: Math.max(1, (it.reps ?? 10) - 1) })}
                  onPlus={() => up({ reps: Math.min(30, (it.reps ?? 10) + 1) })}
                />
                {takesLoad(e) && (
                  <Stepper
                    label={e.assisted ? "Aide" : "Charge"}
                    value={it.weightKg ? kg(it.weightKg) : capitalize(loadText(e, 0))}
                    raw={it.weightKg ?? 0}
                    onType={(n) => up({ weightKg: typedLoad(n) })}
                    onMinus={() => up({ weightKg: bumpLoad(e, it.weightKg ?? 0, -1) })}
                    onPlus={() => up({ weightKg: bumpLoad(e, it.weightKg ?? 0, 1) })}
                  />
                )}
              </>
            )}
          </>
        )}
        {e.kind === "cardio" && (
          <Chips
            label="Intensité"
            items={(["Léger", "Modéré", "Soutenu"] as Intensity[]).map((l) => ({ key: l, label: l }))}
            value={it.intensity ?? "Modéré"}
            onChange={(v) => up({ intensity: v })}
          />
        )}
      </div>
      {takesLoad(e) && <StepChips exercise={e} weightKg={it.weightKg ?? 0} />}
      {it.goal && it.why && (
        <Note>
          Objectif : {goalText(e, it)}. {it.why}. {goalNext(it)}
        </Note>
      )}
      {last && <Note>Dernière fois : {last.text}, {endDot(formatDate(last.date))}</Note>}
      <Note>{e.tip}</Note>
      {items.length > 1 && (
        <div className="flex gap-2">
          <Button variant="secondary" disabled={index === 0} onClick={() => reorder(-1)}>
            Monter
          </Button>
          <Button variant="secondary" disabled={index === items.length - 1} onClick={() => reorder(1)}>
            Descendre
          </Button>
        </div>
      )}
      <Button onClick={back}>Terminé</Button>
      <Button
        variant="tertiary"
        onClick={() => {
          putItems(
            target,
            items.filter((_, j) => j !== index),
          );
          back();
        }}
      >
        Retirer de la séance
      </Button>
    </Sheet>
  );
}

export function ExercisePickSheet({ sheet }: { sheet: SheetState }) {
  const target = sheet.target as ItemsTarget;
  const library = useApp((s) => s.exercises);
  const [muscle, setMuscle] = useState<Exercise["muscle"] | null>(null);
  const [q, setQ] = useState("");
  const list = searchExercises(library, q).filter((e) => !muscle || e.muscle === muscle);
  const { shown, more } = useChunks(list, `${q}|${muscle}`);
  const inIt = new Set(itemsOf(target).map((i) => i.exerciseId));
  const back = () => (target.kind === "session" ? openSheet({ kind: "contenu", id: target.id }) : closeSheet());
  return (
    <Sheet open onClose={closeSheet} title="Ajouter un exercice">
      <input className="field" type="search" aria-label="Chercher un exercice" placeholder="Chercher un exercice" value={q} onChange={(e) => setQ(e.target.value)} />
      <Chips small line label="Muscle" items={[{ key: null, label: "Tous" }, ...MUSCLES.map((m) => ({ key: m, label: m }))]} value={muscle} onChange={(v) => setMuscle(v as Exercise["muscle"] | null)} />
      <Options
        label={exercisesLabel(list.length)}
        items={shown.map((e) => ({
          key: e.id,
          title: e.name,
          detail: `${e.muscle} · ${e.equipment}${inIt.has(e.id) ? " · Déjà dans la séance" : ""}`,
          disabled: inIt.has(e.id),
          media: <ExerciseMedia exercise={e} width={84} />,
          onSelect: () => {
            addExerciseTo(target, e);
            back();
          },
        }))}
      />
      {more}
      {!list.length && <span className="py-2">Rien à ce nom. Crée-le : il sera à toi.</span>}
      <Button variant="secondary" onClick={() => openSheet({ kind: "exoNew", name: q.trim(), muscle: muscle ?? "Pectoraux", equipment: "Haltères" })}>
        Créer un exercice
      </Button>
      <Button variant="tertiary" onClick={back}>
        Annuler
      </Button>
    </Sheet>
  );
}

/** Fiche d'un exercice : démonstration, carte du corps, consigne en étapes, records et séances. */
const LEVEL_TEXT = { 1: "Accessible", 2: "Un peu de technique", 3: "Technique ou exigeant" } as const;

/** Fiche d'un exercice. Ouverte pendant une séance (`look`), elle ne propose rien qui en change le contenu. */
export function ExerciseSheet({ sheet }: { sheet: SheetState }) {
  const library = useApp(libraryOf);
  const templates = useApp((s) => s.templates);
  const e = exerciseOf(sheet.exerciseId as string, library);
  const from = sheet.from ? exerciseOf(sheet.from as string, library) : null;
  const look = !!sheet.look;
  const inTemplates = templates.filter((t) => t.items.some((i) => i.exerciseId === e.id)).map((t) => t.name);
  const tips = e.tip.split(/\. /).filter(Boolean).map((x) => x.replace(/\.$/, "") + ".");
  const others = alternatives(e, library);
  return (
    <Sheet key={e.id} open onClose={closeSheet} title={e.name}>
      <p className="m-0 -mt-2 text-[15px] text-texte-2">
        {e.muscle}
        {e.secondary.length ? `, avec ${e.secondary.join(", ").toLowerCase()}` : ""} · {e.equipment}
        {e.own ? " · perso" : ` · ${LEVEL_TEXT[e.level]}`}
      </p>
      {from && (
        <button type="button" className="tbtn -my-2 self-start px-0" onClick={() => openSheet({ kind: "exo", exerciseId: from.id, look })}>
          Revenir à {from.name}
        </button>
      )}
      <Demo exercise={e} />
      <section className="mt-1 flex flex-col gap-2.5">
        <h3 className="m-0 text-lg font-bold">Comment faire</h3>
        <ol className="m-0 flex list-none flex-col gap-2 p-0">
          {tips.map((t, i) => (
            <li key={i} className="flex items-start gap-3">
              <span className="affiche w-5 flex-none text-center text-[22px] leading-[1.1] text-accent" aria-hidden="true">
                {i + 1}
              </span>
              <span>{t}</span>
            </li>
          ))}
        </ol>
      </section>
      {others.length > 0 && (
        <section className="mt-2 flex flex-col gap-2.5">
          <h3 className="m-0 text-lg font-bold">{e.equipment === "Poids du corps" || isMobility(e) ? "À la place" : "Matériel pris ?"}</h3>
          <div className="une-ligne flex gap-2 lg:flex-wrap" role="group" aria-label="Exercices qui font le même travail">
            {others.map((x) => (
              <button key={x.id} type="button" className="row flex w-[132px] flex-none flex-col overflow-hidden rounded-bouton bg-surface-2 text-left" onClick={() => openSheet({ kind: "exo", exerciseId: x.id, from: from?.id ?? e.id, look })}>
                <span className="flex justify-center pt-1.5">
                  <ExerciseMedia exercise={x} width={116} />
                </span>
                <span className="flex flex-col gap-0.5 px-2.5 pt-1 pb-2.5">
                  <span className="text-sm leading-tight font-semibold">{x.name}</span>
                  <span className="text-xs text-texte-2">{x.equipment}</span>
                </span>
              </button>
            ))}
          </div>
        </section>
      )}
      <ExerciseProgress exercise={e} />
      {takesLoad(e) && <StepChips exercise={e} weightKg={Infinity} />}
      {!look && (
        <>
          <Rows rows={[{ k: "Dans tes séances types", v: inTemplates.length ? inTemplates.join(", ") : "Aucune" }]} />
          <Button onClick={() => openSheet({ kind: "exoToTpl", exerciseId: e.id })}>Ajouter à une séance type</Button>
        </>
      )}
      {e.own && !look && (
        <>
          <Button variant="secondary" onClick={() => openSheet({ kind: "exoNew", editId: e.id })}>
            Modifier cet exercice
          </Button>
          <Button
            variant="tertiary"
            onClick={() =>
              askConfirm({
                title: `Supprimer « ${e.name} » ?`,
                body: "Il sort de ta bibliothèque et de tes séances types.",
                okLabel: "Supprimer",
                danger: true,
                onOk: () => deleteExercise(e.id),
              })
            }
          >
            Supprimer cet exercice
          </Button>
        </>
      )}
      <Button variant={look ? "secondary" : "tertiary"} onClick={closeSheet}>
        {look ? "Revenir à la séance" : "Fermer"}
      </Button>
    </Sheet>
  );
}

export function ExerciseToTemplateSheet({ sheet }: { sheet: SheetState }) {
  const library = useApp((s) => s.exercises);
  const templates = useApp((s) => s.templates);
  const e = exerciseOf(sheet.exerciseId as string, library);
  return (
    <Sheet open onClose={closeSheet} title="Ajouter à…">
      <p className="m-0 text-[15px] text-texte-2">{templates.length ? `${e.name}, à la fin de la séance choisie.` : "Aucune séance type pour l'instant."}</p>
      {!templates.length && (
        <Button
          onClick={() => {
            addExerciseTo({ kind: "tpl", id: createTemplate() }, e);
            closeSheet();
          }}
        >
          Créer une séance type avec {e.name}
        </Button>
      )}
      <Options
        label="Tes séances types"
        items={templates.map((t) => ({
          key: t.id,
          title: t.name,
          detail: templateSummary(t, library),
          onSelect: () => {
            addExerciseTo({ kind: "tpl", id: t.id }, e);
            closeSheet();
          },
        }))}
      />
      <Button variant="tertiary" onClick={() => openSheet({ kind: "exo", exerciseId: e.id })}>
        Retour
      </Button>
    </Sheet>
  );
}

export function NewExerciseSheet({ sheet }: { sheet: SheetState }) {
  const library = useApp((s) => s.exercises);
  const editing = sheet.editId ? library.find((e) => e.id === sheet.editId && e.own) : undefined;
  const [name, setName] = useState(editing?.name ?? (sheet.name as string) ?? "");
  const [muscle, setMuscle] = useState<Exercise["muscle"]>(editing?.muscle ?? (sheet.muscle as Exercise["muscle"]) ?? "Pectoraux");
  const [equipment, setEquipment] = useState<Exercise["equipment"]>(editing?.equipment ?? (sheet.equipment as Exercise["equipment"]) ?? "Haltères");
  const [kind, setKind] = useState<Exercise["kind"] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const autoKind: Exercise["kind"] = muscle === "Cardio" ? "cardio" : "force";
  const save = () => {
    const n = name.trim();
    if (!n) return setErr("Il lui faut un nom.");
    if (nameTaken(n, editing?.id)) return setErr("Ce nom existe déjà dans ta bibliothèque.");
    if (editing) updateExercise(editing.id, n, muscle, equipment);
    else createExercise(n, muscle, equipment, kind ?? autoKind);
  };
  return (
    <Sheet open onClose={closeSheet} title={editing ? "Modifier l'exercice" : "Créer un exercice"}>
      <p className="m-0 text-[15px] text-texte-2">{editing ? "Tes séances suivent le nouveau nom." : "Il rejoint ta bibliothèque, marqué « perso »."}</p>
      <Field
        label="Nom de l'exercice"
        value={name}
        onChange={(v) => {
          setName(v);
          setErr(null);
        }}
        error={err}
      />
      <Chips small label="Muscle principal" items={MUSCLES.map((m) => ({ key: m, label: m }))} value={muscle} onChange={setMuscle} />
      <Chips label="Matériel" items={EQUIPMENTS.map((m) => ({ key: m, label: m }))} value={equipment} onChange={setEquipment} />
      {!editing && (
        <Chips
          label="Se compte en"
          items={[
            { key: "force", label: "Répétitions" },
            { key: "temps", label: "Secondes" },
            { key: "cardio", label: "Minutes" },
          ]}
          value={kind ?? autoKind}
          onChange={(v) => setKind(v as Exercise["kind"])}
        />
      )}
      <Button onClick={save}>{editing ? "Enregistrer" : "Créer l'exercice"}</Button>
      <Button variant="tertiary" onClick={closeSheet}>
        Annuler
      </Button>
    </Sheet>
  );
}

