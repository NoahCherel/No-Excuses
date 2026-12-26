import { LinkCard } from "@/features/coach/LinkCard";
import { ArrowUp } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { CoachText } from "@/components/CoachText";
import { ExerciseMedia } from "@/components/exercise/ExerciseMedia";
import { Field } from "@/components/Field";
import { Button } from "@/components/ui/button";
import { Sheet } from "@/components/ui/sheet";
import { exerciseOf, searchExercises } from "@/domain/content";
import { typo } from "@/domain/format";
import type { Exercise, Session } from "@/domain/types";
import { loadFactor } from "@/domain/progression";
import { addExerciseInWorkout, setNote, swapChoices, swapInWorkout } from "@/domain/workout";
import { cn } from "@/lib/utils";
import { toast, useApp } from "@/store/app";
import type { Intent } from "@/coach/intents";
import { threadOf, workoutConv } from "@/domain/conversations";
import { canUndo, chat, openConversation, sendDraft, undoCard } from "@/store/coach";
import { editWorkout } from "@/store/workout";

/** Liste d'exercices à toucher, avec une recherche par nom (sans recherche : les suggestions). */
function ExerciseList({ suggestions, exclude, onPick }: { suggestions: Exercise[]; exclude: string[]; onPick: (e: Exercise) => void }) {
  const library = useApp((s) => s.exercises);
  const [q, setQ] = useState("");
  const query = q.trim();
  const list = (query ? searchExercises(library, query) : suggestions).filter((e) => !exclude.includes(e.id));
  return (
    <>
      <input className="field" type="search" aria-label="Chercher un exercice" placeholder="Chercher un exercice" value={q} onChange={(e) => setQ(e.target.value)} />
      {!list.length && <span className="text-sm">{query ? "Rien à ce nom. Crée-le dans Séances, ou demande-le au coach." : "Aucune suggestion : cherche par nom."}</span>}
      <div className="flex flex-col gap-2">
        {list.slice(0, 40).map((e) => (
          <button key={e.id} type="button" onClick={() => onPick(e)} className="flex min-h-[64px] items-center gap-3 rounded-bouton bg-surface-2 px-3 py-2 text-left">
            <ExerciseMedia exercise={e} width={56} />
            <span className="flex min-w-0 flex-col">
              <span className="font-semibold">{e.name}</span>
              <span className="text-[13px] text-texte-2">
                {e.muscle} · {e.equipment}
              </span>
            </span>
          </button>
        ))}
      </div>
    </>
  );
}

/** Remplacer l'exercice en cours : le même muscle d'abord, ou n'importe lequel par son nom. */
export function SwapSheet({ open, onClose, session, index }: { open: boolean; onClose: () => void; session: Session; index: number }) {
  const library = useApp((s) => s.exercises);
  const current = exerciseOf(session.plan!.items[index]!.exerciseId, library);
  const choices = open ? swapChoices(session, index, library) : [];
  const pick = (e: Exercise) => {
    if (editWorkout(session.id, (s) => swapInWorkout(s, index, e.id, library, loadFactor(useApp.getState().templates, library)))) toast(`${current.name} remplacé par ${e.name}.`);
    onClose();
  };
  return (
    <Sheet open={open} onClose={onClose} title={`Remplacer ${current.name}`}>
      <span className="text-sm text-texte-2">Même muscle d'abord : {current.muscle.toLowerCase()}. Séries et répétitions gardées, la charge part de ton niveau.</span>
      {open && <ExerciseList suggestions={choices} exclude={session.plan!.items.map((x) => x.exerciseId)} onPick={pick} />}
    </Sheet>
  );
}

/** Ajouter un exercice à la séance en cours : il arrive en dernier, avec une charge partie de ton niveau. */
export function AddExerciseSheet({ open, onClose, session, onAdded }: { open: boolean; onClose: () => void; session: Session; onAdded: () => void }) {
  const library = useApp((s) => s.exercises);
  const inSession = session.plan!.items.map((x) => x.exerciseId);
  const muscles = new Set(inSession.map((id) => exerciseOf(id, library).muscle));
  const pick = (e: Exercise) => {
    if (editWorkout(session.id, (s) => addExerciseInWorkout(s, e.id, library, loadFactor(useApp.getState().templates, library)))) {
      toast(`${e.name} : ajouté en fin de séance.`);
      onAdded();
    }
    onClose();
  };
  return (
    <Sheet open={open} onClose={onClose} title="Ajouter un exercice">
      <span className="text-sm text-texte-2">Les muscles de ta séance d'abord. Il arrive en dernier.</span>
      {open && <ExerciseList suggestions={library.filter((e) => muscles.has(e.muscle))} exclude={inSession} onPick={pick} />}
    </Sheet>
  );
}

/** Note sur l'exercice (« épaule qui tire ») : gardée avec la séance, relue par le coach. */
export function NoteSheet({ open, onClose, session, index }: { open: boolean; onClose: () => void; session: Session; index: number }) {
  const item = session.plan!.items[index]!;
  const [text, setText] = useState(item.note ?? "");
  useEffect(() => {
    if (open) setText(item.note ?? "");
  }, [open, item.note]);
  const save = () => {
    editWorkout(session.id, (s) => setNote(s, index, text));
    toast(text.trim() ? "Noté. Le coach le lira." : "Note retirée.");
    onClose();
  };
  return (
    <Sheet open={open} onClose={onClose} title="Une note sur cet exercice">
      <Field label="Note" placeholder="Épaule qui tire, machine prise…" value={text} onChange={setText} onEnter={save} maxLength={140} />
      <Button onClick={save}>Enregistrer</Button>
    </Sheet>
  );
}

const ASKS: [string, Intent][] = [
  ["Explique cet exercice", "explain"],
  ["Trop lourd", "lighten"],
  ["Trop facile", "harder"],
  ["Remplace-le", "edit_plan"],
];

/** Le coach pendant la séance : il sait quel exercice et quelle série sont en cours, et peut régler la suite. */
export function CoachSheet({ open, onClose, exerciseName, sessionId }: { open: boolean; onClose: () => void; exerciseName: string; sessionId: string }) {
  const all = useApp((s) => s.thread);
  const typing = useApp((s) => s.typing);
  const draft = useApp((s) => s.coachDraft);
  const blocked = useApp((s) => !s.conditions.ia || s.conditions.offline || s.conditions.limit);
  // Une conversation par séance, à part du suivi : elle se retrouve ensuite dans l'onglet Coach.
  const conv = workoutConv(sessionId);
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    openConversation(conv);
    return () => openConversation(null);
  }, [open, conv]);
  useEffect(() => {
    end.current?.scrollIntoView?.({ block: "end" });
  }, [all, typing]);
  // Avec le coach, la demande part en texte libre (il explique mieux) ; sans lui, la réponse rapide agit seule.
  const ask = (text: string, intent: Intent) => {
    if (blocked) return chat(text, intent);
    useApp.setState({ coachDraft: text });
    sendDraft();
  };
  const items = threadOf(all, conv)
    .slice(-12)
    .filter((x) => x.kind === "coach" || x.kind === "me" || x.kind === "action" || x.kind === "sys" || (x.kind === "link" && x.screen === "exercice"));
  return (
    <Sheet open={open} onClose={onClose} title="Coach">
      <span className="text-sm text-texte-2">En cours : {exerciseName}. Demande, je règle la suite.</span>
      {/* La conversation défile ; les demandes toutes prêtes et le champ restent sous le pouce. */}
      <div className="scroll -mx-5 flex min-h-[120px] flex-1 flex-col gap-2 overflow-y-auto px-5" aria-live="polite">
        {items.map((it) =>
          it.kind === "me" ? (
            <span key={it.id} className={cn("max-w-[85%] flex-none self-end rounded-bouton bg-surface-2 px-3.5 py-2.5", it.failed && "text-texte-2")}>
              {typo(it.text)}
              {it.failed && " · non envoyé"}
            </span>
          ) : it.kind === "coach" ? (
            <div key={it.id} className="max-w-[92%] flex-none self-start rounded-bouton border border-bordure px-3.5 py-2.5">
              <CoachText text={it.shown !== undefined ? it.text.slice(0, it.shown) : it.text} />
            </div>
          ) : it.kind === "action" ? (
            <div key={it.id} className="flex flex-none flex-col gap-1 rounded-bouton border border-accent py-1.5 pr-1.5 pl-3.5">
              <div className="flex min-h-11 items-center gap-2">
                <span className={cn("flex-1 font-semibold", it.undone && "line-through")}>{it.title}</span>
                {canUndo(it.id) && !it.undone && (
                  <button type="button" className="tbtn" onClick={() => undoCard(it.id)}>
                    Annuler
                  </button>
                )}
              </div>
              {(it.lines ?? [it.detail]).map((l, k) => (
                <span key={k} className={cn("pr-2 text-sm last:pb-1.5", it.undone && "text-texte-2 line-through")}>
                  {typo(l)}
                </span>
              ))}
            </div>
          ) : it.kind === "link" ? (
            <LinkCard key={it.id} link={it} onOpen={onClose} />
          ) : (
            <span key={it.id} className="text-[13px] text-texte-2">
              {it.kind === "sys" && it.text}
            </span>
          ),
        )}
        {typing && <span className="text-sm text-texte-2">Le coach écrit…</span>}
        <div ref={end} />
      </div>
      <div className="une-ligne flex flex-none gap-2 lg:flex-wrap">
        {ASKS.map(([a, intent]) => (
          <button key={a} type="button" className="chip flex-none border-contour" onClick={() => ask(a, intent)}>
            {a}
          </button>
        ))}
      </div>
      {blocked && <span className="text-[13px] text-texte-2">Coach indisponible : ces quatre demandes marchent quand même.</span>}
      <form
        className="flex items-center gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          sendDraft();
        }}
      >
        <input className="field min-w-0 flex-1" aria-label="Message au coach" placeholder="Écris au coach" value={draft} onChange={(e) => useApp.setState({ coachDraft: e.target.value })} />
        <button type="submit" aria-label="Envoyer" disabled={!draft.trim()} className="flex size-12 flex-none items-center justify-center rounded-full bg-accent text-sur-accent disabled:opacity-40">
          <ArrowUp size={20} aria-hidden="true" />
        </button>
      </form>
    </Sheet>
  );
}
