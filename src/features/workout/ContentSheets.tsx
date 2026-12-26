import { recordLoads } from "@/store/derived";
import { useNavigate } from "react-router-dom";
import { Note, Options, Rows } from "@/components/Choices";
import { ExerciseMedia } from "@/components/exercise/ExerciseMedia";
import { Button } from "@/components/ui/button";
import { Sheet } from "@/components/ui/sheet";
import { adjustmentNotes, dose, estimatedDuration, exerciseOf, exercisesLabel, planState, recap } from "@/domain/content";
import { plural } from "@/domain/format";
import { goalTag, stalledText } from "@/domain/goals";
import { closeSheet, openSheet, sessionById, useApp, type SheetState } from "@/store/app";
import { lightenSession, proposedPlan, renameSession, stalledIn, templateFromSession } from "@/store/planning";
import { lastPerf } from "@/domain/progression";
import { acceptPlan, canPlan, prepareWorkout, useTemplate } from "@/store/workout";
import { templateSummary } from "../seances/Templates";

/** Contenu de la séance : proposée par le coach (ou séance type), à accepter, ajuster ou remplacer. */
export function ContentSheet({ sheet }: { sheet: SheetState }) {
  const s = useApp((st) => sessionById(sheet.id as string, st));
  const library = useApp((st) => st.exercises);
  const templates = useApp((st) => st.templates);
  const sessions = useApp((st) => st.sessions);
  useApp((st) => st.conditions);
  const navigate = useNavigate();
  if (!s) return null;
  const p = proposedPlan(s);
  const editable = canPlan(s.status, !!s.log);
  if (!p) {
    return (
      <Sheet open onClose={closeSheet} title="Pas de contenu prévu">
        <p className="m-0 text-[15px] text-texte-2">Aucune séance type pour ce jour. Choisis-en une, compose la tienne, ou viens comme tu es : la séance comptera quand même.</p>
        {editable && templates.length > 0 && <Button onClick={() => openSheet({ kind: "pickTpl", id: s.id })}>Choisir une séance type</Button>}
        {editable && (
          <Button variant="secondary" onClick={() => openSheet({ kind: "exoPick", target: { kind: "session", id: s.id } })}>
            Composer la séance
          </Button>
        )}
        <Button variant="tertiary" onClick={closeSheet}>
          Fermer
        </Button>
      </Sheet>
    );
  }
  if (s.log && s.plan) {
    const r = recap(s.plan, s.log, library, recordLoads(useApp.getState(), s.id));
    return (
      <Sheet open onClose={closeSheet} title={p.name}>
        <p className="m-0 text-[15px] text-texte-2">
          {plural(r.done, "série faite", "séries faites")} sur {r.total}
        </p>
        <Rows rows={r.items.map((x) => ({ k: x.exercise.name, v: x.summary }))} />
        <Button variant="tertiary" onClick={() => templateFromSession(s.id)}>
          Enregistrer comme séance type
        </Button>
        {s.status === "terminee" ? (
          <Button
            onClick={() => {
              closeSheet();
              navigate(`/recap/${s.id}`);
            }}
          >
            Voir le récapitulatif
          </Button>
        ) : (
          <Button
            onClick={() => {
              closeSheet();
              navigate(`/seance/${s.id}`);
            }}
          >
            Reprendre la séance
          </Button>
        )}
        <Button variant="tertiary" onClick={closeSheet}>
          Fermer
        </Button>
      </Sheet>
    );
  }
  const notes = adjustmentNotes(p, library);
  const stalled = stalledIn(s);
  return (
    <Sheet open onClose={closeSheet} title={p.name}>
      <p className="m-0 text-[15px] text-texte-2">
        {planState(p)}{p.light ? " · allégée" : ""} · {exercisesLabel(p.items.length)} · environ {estimatedDuration(p.items, library)}
      </p>
      {editable && (
        <div className="flex flex-col gap-1.5">
          <label htmlFor="seance-nom" className="libelle">
            Nom de la séance
          </label>
          <input
            id="seance-nom"
            className="field"
            value={p.name}
            maxLength={40}
            onChange={(e) => renameSession(s.id, e.target.value)}
            onBlur={() => !p.name.trim() && renameSession(s.id, "Séance sans nom")}
          />
        </div>
      )}
      {editable ? (
        <Options
          label="Touche un exercice pour l'ajuster"
          items={p.items.map((i, k) => {
            const e = exerciseOf(i.exerciseId, library);
            const last = lastPerf(sessions, library, i.exerciseId, s.id);
            return {
              key: `${i.exerciseId}-${k}`,
              title: e.name,
              detail: `${dose(i, e)}${goalTag(e, i) ? ` · ${goalTag(e, i)}` : ""}${last ? `\nDernière fois : ${last.text}` : ""}`,
              media: <ExerciseMedia exercise={e} width={84} />,
              onSelect: () => openSheet({ kind: "itemEdit", target: { kind: "session", id: s.id }, index: k }),
            };
          })}
        />
      ) : (
        <Rows rows={p.items.map((i) => ({ k: exerciseOf(i.exerciseId, library).name, v: dose(i, exerciseOf(i.exerciseId, library)) }))} />
      )}
      {notes.length > 0 && <Note>{notes.join(" ")}</Note>}
      {stalled.length > 0 && (
        <div className="flex flex-col gap-2.5 rounded-carte border border-tension p-4">
          <p className="m-0 text-[15px]">
            {stalledText(stalled)} Une séance plus légère aide à repartir. Tu décides.
          </p>
          <Button variant="secondary" onClick={() => lightenSession(s.id)}>
            Alléger cette séance
          </Button>
        </div>
      )}
      {editable && (
        <div className="flex flex-col gap-2">
          {s.status === "en_cours" && p.items.length > 0 && (
            <Button
              onClick={() => {
                if (!prepareWorkout(s.id)) return;
                closeSheet();
                navigate(`/seance/${s.id}`);
              }}
            >
              Ouvrir la séance
            </Button>
          )}
          {!p.accepted && s.status !== "en_cours" && <Button onClick={() => acceptPlan(s.id)}>Accepter la séance</Button>}
          <Button variant="secondary" onClick={() => openSheet({ kind: "exoPick", target: { kind: "session", id: s.id } })}>
            Ajouter un exercice
          </Button>
          <Button variant="tertiary" onClick={() => openSheet({ kind: "pickTpl", id: s.id })}>
            Choisir une autre séance
          </Button>
          {p.items.length > 0 && (
            <Button variant="tertiary" onClick={() => templateFromSession(s.id)}>
              Enregistrer comme séance type
            </Button>
          )}
        </div>
      )}
      <Button variant="tertiary" onClick={closeSheet}>
        Fermer
      </Button>
    </Sheet>
  );
}

export function PickTemplateSheet({ sheet }: { sheet: SheetState }) {
  const templates = useApp((s) => s.templates);
  const library = useApp((s) => s.exercises);
  const id = sheet.id as string;
  return (
    <Sheet open onClose={closeSheet} title="Choisir une séance">
      <p className="m-0 text-[15px] text-texte-2">
        {templates.length ? "Elle remplace le contenu de cette séance, pas ton programme." : "Aucune séance type. Compose celle-ci exercice par exercice."}
      </p>
      {!templates.length && (
        <Button onClick={() => openSheet({ kind: "exoPick", target: { kind: "session", id } })}>Composer la séance</Button>
      )}
      <Options
        label="Tes séances types"
        items={templates.map((t) => ({
          key: t.id,
          title: t.name,
          detail: templateSummary(t, library),
          onSelect: () => {
            useTemplate(id, t.id);
            openSheet({ kind: "contenu", id });
          },
        }))}
      />
      <Button variant="tertiary" onClick={() => openSheet({ kind: "contenu", id })}>
        Retour
      </Button>
    </Sheet>
  );
}
