import { ArrowUp, Check, ChevronLeft, ChevronRight } from "lucide-react";
import { useEffect, useState } from "react";
import { Chips } from "@/components/Choices";
import { ExerciseMedia } from "@/components/exercise/ExerciseMedia";
import { Badge } from "@/components/Badge";
import { Button } from "@/components/ui/button";
import { Sheet } from "@/components/ui/sheet";
import { PROGRAMS } from "@/data/programs";
import { dose, estimatedDuration, exerciseOf, exercisesLabel, musclesOf } from "@/domain/content";
import { capitalize, DAY_LONG } from "@/domain/format";
import type { Template } from "@/domain/types";
import { askConfirm, openSheet, useApp } from "@/store/app";
import { createTemplate, deleteTemplate, dropIfUntouched, duplicateTemplate, installReadyProgram, putItems, recommendedProgram, toggleTemplateDay, updateTemplate } from "@/store/planning";
import { useSeancesUi } from "./Seances";

export const templateSummary = (t: Template, library: import("@/domain/types").Exercise[]) =>
  `${exercisesLabel(t.items.length)} · environ ${estimatedDuration(t.items, library)}`;

/** Séances types : le coach en part pour préparer celle du jour ; sans lui, elles se prennent telles quelles. */
export function TemplatesList() {
  const templates = useApp((s) => s.templates);
  const program = useApp((s) => s.program);
  const library = useApp((s) => s.exercises);
  const [browsing, setBrowsing] = useState(false);
  return (
    <div className="flex flex-col gap-3">
      <button type="button" className="row flex w-full items-center gap-3 rounded-carte border border-accent bg-surface-1 p-4 text-left" onClick={() => setBrowsing(true)}>
        <span className="flex min-w-0 flex-1 flex-col gap-1">
          <span className="libelle text-accent">Programmes prêts</span>
          <span className="affiche text-[22px]">Corps entier, recomposition, haut et bas…</span>
          <span className="text-[13px] text-texte-2">{PROGRAMS.length} programmes complets, réglés sur tes charges et placés sur tes jours.</span>
        </span>
        <ChevronRight size={20} aria-hidden="true" className="text-accent" />
      </button>
      <ProgramsSheet open={browsing} onClose={() => setBrowsing(false)} />
      {!templates.length && <span className="affiche py-6 text-[40px]">Aucune séance type. Tu improvises à chaque fois ?</span>}
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
        {templates.map((t) => {
          const days = program.filter((p) => p.templateId === t.id).map((p) => capitalize(DAY_LONG[p.weekday]!));
          return (
            <button
              key={t.id}
              type="button"
              className="row flex w-full items-center gap-3 rounded-carte border border-bordure bg-surface-1 p-4 text-left"
              onClick={() => useSeancesUi.setState({ template: t.id })}
            >
              <span className="flex min-w-0 flex-1 flex-col gap-1">
                <span className="libelle">{days.length ? days.join(", ") : "Aucun jour"}</span>
                <span className="affiche text-[28px]">{t.name}</span>
                <span className="text-[13px] text-texte-2">{templateSummary(t, library)}</span>
                <span className="my-1 flex gap-1">
                  {t.items.slice(0, 6).map((i, k) => (
                    <ExerciseMedia key={k} exercise={exerciseOf(i.exerciseId, library)} width={38} />
                  ))}
                </span>
                <span className="text-[13px]">{musclesOf(t.items, library)}</span>
              </span>
              <ChevronRight size={20} aria-hidden="true" className="text-texte-2" />
            </button>
          );
        })}
      </div>
      <Button variant="secondary" onClick={() => useSeancesUi.setState({ template: createTemplate() })}>
        Nouvelle séance type
      </Button>
      <span className="text-[13px] text-texte-2">Le coach part de ces séances pour préparer celle du jour. Sans lui, tu les prends telles quelles.</span>
    </div>
  );
}

/** Programmes prêts : celui conseillé d'abord (objectif, nombre de séances, niveau), puis les autres. */
function ProgramsSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const days = useApp((s) => s.program.length);
  const library = useApp((s) => s.exercises);
  const best = open ? recommendedProgram() : "";
  // Le conseillé, puis ceux pensés pour son nombre de séances, puis les autres.
  const rank = (p: (typeof PROGRAMS)[number]) => (p.id === best ? 0 : p.days.includes(days) ? 1 : 2);
  const list = [...PROGRAMS].sort((a, b) => rank(a) - rank(b));
  return (
    <Sheet open={open} onClose={onClose} title="Programmes prêts">
      <span className="text-sm text-texte-2">
        {days ? `Tu as ${days} séance${days > 1 ? "s" : ""} par semaine. ` : ""}Un programme ajoute ses séances types et les place sur tes jours. Tes heures et ton objectif ne changent pas.
      </span>
      <div className="flex flex-col gap-3">
        {list.map((p) => {
          const fits = !days || p.days.includes(days);
          return (
            <div key={p.id} className="flex flex-col gap-2.5 rounded-carte border border-bordure bg-surface-1 p-4">
              <div className="flex items-start justify-between gap-2">
                <span className="affiche text-[26px] leading-tight">{p.name}</span>
                {p.id === best && <Badge icon={Check} label="Conseillé" tone="accent" small />}
              </div>
              <span className="text-sm">{p.pitch}</span>
              <span className="text-[13px] text-texte-2">
                {p.templates.length} séances · pour {p.days.join(", ").replace(/, (\d)$/, " ou $1")} séances par semaine
                {fits ? "" : ` · tu en as ${days} : elles tourneront`}
              </span>
              <ul className="m-0 flex list-none flex-col gap-1 p-0 text-[13px]">
                {p.templates.map((t) => (
                  <li key={t.id} className="flex justify-between gap-2 border-t border-bordure pt-1">
                    <span className="font-semibold">{t.name}</span>
                    <span className="text-right text-texte-2">{templateSummary(t, library)}</span>
                  </li>
                ))}
              </ul>
              <Button
                variant={p.id === best ? "primary" : "secondary"}
                aria-label={`Utiliser le programme ${p.name}`}
                onClick={() =>
                  askConfirm({
                    title: `Passer à « ${p.name} » ?`,
                    body: days ? "Ses séances remplacent celles de tes jours de programme. Tes séances types actuelles restent dans la liste, et tes séances déjà préparées ne bougent pas." : "Ses séances s'ajoutent à tes séances types.",
                    okLabel: "Utiliser ce programme",
                    onOk: () => {
                      installReadyProgram(p.id);
                      onClose();
                    },
                  })
                }
              >
                Utiliser ce programme
              </Button>
            </div>
          );
        })}
      </div>
    </Sheet>
  );
}

export function TemplateDetail({ id }: { id: string }) {
  const t = useApp((s) => s.templates.find((x) => x.id === id));
  const program = useApp((s) => s.program);
  const library = useApp((s) => s.exercises);
  const gone = !t;
  // Supprimée ailleurs (autre appareil, coach) : retour à la liste plutôt qu'un écran vide.
  useEffect(() => {
    if (gone) useSeancesUi.setState({ template: null, tab: "types" });
  }, [gone]);
  // Créée puis laissée telle quelle : elle ne reste pas dans la liste.
  useEffect(() => () => dropIfUntouched(id), [id]);
  if (!t) return null;
  const back = () => useSeancesUi.setState({ template: null, tab: "types" });
  const linked = program.filter((p) => p.templateId === t.id).length;
  return (
    <div className="flex flex-col gap-5">
      <button type="button" onClick={back} className="-ml-2.5 flex min-h-11 items-center gap-0.5 self-start pr-2.5 pl-1 text-[15px] font-semibold">
        <ChevronLeft size={22} aria-hidden="true" />
        <span>Séances types</span>
      </button>
      <div className="flex flex-col gap-1.5">
        <label htmlFor="tpl-name" className="libelle">
          Nom
        </label>
        <input
          id="tpl-name"
          className="field affiche min-h-[60px] text-[28px]"
          aria-invalid={!t.name.trim()}
          aria-describedby={!t.name.trim() ? "tpl-name-err" : undefined}
          value={t.name}
          onChange={(e) => updateTemplate(t.id, { name: e.target.value })}
          onBlur={() => !t.name.trim() && updateTemplate(t.id, { name: "Séance sans nom" })}
        />
        {!t.name.trim() && (
          <span id="tpl-name-err" role="alert" className="text-[13px] text-echec">
            Une séance sans nom, c'est une séance qu'on oublie.
          </span>
        )}
      </div>
      <div className="flex flex-col gap-2">
        <Chips
          label="Jours du programme"
          multi
          items={program.map((p) => ({ key: p.weekday, label: capitalize(DAY_LONG[p.weekday]!) }))}
          value={program.filter((p) => p.templateId === t.id).map((p) => p.weekday)}
          onChange={(d) => toggleTemplateDay(d, t.id)}
        />
        <span className="text-[13px] text-texte-2">
          {!program.length
            ? "Pas de programme : crée-le d'abord, depuis le bouton Programme."
            : linked
              ? "Le coach part de cette séance ces jours-là."
              : "Rattachée à aucun jour : tu la choisis à la main."}
        </span>
      </div>
      <div className="flex flex-col gap-1">
        <span className="libelle">Exercices</span>
        <span className="text-[13px] text-texte-2">
          {templateSummary(t, library)} · {musclesOf(t.items, library)}
        </span>
        {!t.items.length && <span className="py-4">Aucun exercice. Une séance vide, ça se tient facilement.</span>}
        {t.items.map((it, i) => {
          const e = exerciseOf(it.exerciseId, library);
          return (
            <div key={`${it.exerciseId}-${i}`} className="flex items-center gap-1 border-b border-bordure">
              <button
                type="button"
                className="row flex min-h-16 min-w-0 flex-1 items-center gap-2.5 py-2 text-left"
                onClick={() => openSheet({ kind: "itemEdit", target: { kind: "tpl", id: t.id }, index: i })}
              >
                <ExerciseMedia exercise={e} width={56} />
                <span className="flex min-w-0 flex-1 flex-col gap-px">
                  <span className="font-semibold">{e.name}</span>
                  <span className="text-[13px] text-texte-2">
                    {e.muscle} · {e.equipment}
                  </span>
                </span>
                <span className="affiche text-[17px] whitespace-nowrap">{dose(it, e)}</span>
              </button>
              <button
                type="button"
                aria-label={`Monter ${e.name}`}
                disabled={i === 0}
                onClick={() => {
                  const a = t.items.slice();
                  a.splice(i - 1, 0, a.splice(i, 1)[0]!);
                  putItems({ kind: "tpl", id: t.id }, a);
                }}
                className="flex size-11 flex-none items-center justify-center rounded-full disabled:opacity-30"
              >
                <ArrowUp size={18} aria-hidden="true" />
              </button>
            </div>
          );
        })}
      </div>
      <Button variant="secondary" onClick={() => openSheet({ kind: "exoPick", target: { kind: "tpl", id: t.id } })}>
        Ajouter un exercice
      </Button>
      <Button
        variant="tertiary"
        onClick={() => {
          const copy = duplicateTemplate(t.id);
          if (copy) useSeancesUi.setState({ template: copy });
        }}
      >
        Dupliquer
      </Button>
      <Button
        variant="tertiary"
        className="text-echec decoration-echec"
        onClick={() =>
          askConfirm({
            title: `Supprimer « ${t.name} » ?`,
            body: "Les jours rattachés n'auront plus de séance type. Les séances déjà acceptées gardent leur contenu.",
            okLabel: "Supprimer",
            danger: true,
            onOk: () => {
              deleteTemplate(t.id);
              back();
            },
          })
        }
      >
        Supprimer cette séance type
      </Button>
    </div>
  );
}
