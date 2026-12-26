import { ChevronRight } from "lucide-react";
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Chips, Note, Options, Rows } from "@/components/Choices";
import { PlanStrip } from "@/components/exercise/PlanStrip";
import { PhotoProofBlock } from "@/components/PhotoProofBlock";
import { brand } from "@/config/brand";
import { Field } from "@/components/Field";
import { StatusBadge } from "@/components/StatusBadge";
import { Stepper } from "@/components/Stepper";
import { Button } from "@/components/ui/button";
import { Sheet } from "@/components/ui/sheet";
import { addDays, instantDate, instantTime, minutesBetween, weekday } from "@/domain/dates";
import { CONSTRAINT_MOTIVES, EXCUSE_REASONS } from "@/domain/excuses";
import { capitalize, DAY_LONG, DAY_SHORT, formatDate, formatDuration, formatTime, plural } from "@/domain/format";
import { statusMeta } from "@/domain/status";
import { addOptions, correctionDeadline, currentSession, reportedTarget, sortSessions } from "@/domain/today";
import { isLocked } from "@/domain/transitions";
import { gpsProofLabel, photoProofLabel } from "@/domain/verification";
import type { ConstraintMotive, ExcuseReason, Feel, Session } from "@/domain/types";
import {
  abandon,
  addExtra,
  arrive,
  canRemoveExtra,
  closeSheet,
  confirmGo,
  excuse,
  giveReason,
  markNotDone,
  openSheet,
  removeExtra,
  saveBilan,
  sessionById,
  startFreeSession,
  submitReport,
  timing,
  useApp,
} from "@/store/app";
import { useStats } from "@/store/derived";
import { extraSheets } from "./registry";
import { estimatedDuration, exercisesLabel, planState } from "@/domain/content";
import { proposedPlan, reportChoices } from "@/store/planning";
import { canPlan, prepareWorkout } from "@/store/workout";

/** Hôte des feuilles modales liées aux séances. Une feuille à la fois, ouverte depuis n'importe quel écran. */
export function SheetHost() {
  const sheet = useApp((s) => s.sheet);
  if (!sheet) return null;
  const Extra = extraSheets[sheet.kind];
  if (Extra) return <Extra sheet={sheet} />;
  switch (sheet.kind) {
    case "report":
      return <ReportSheet id={sheet.id as string} />;
    case "reportMax":
      return <ReportMaxSheet id={sheet.id as string} />;
    case "changement":
      return <ChangeSheet id={sheet.id as string} />;
    case "nope":
      return <NopeSheet id={sheet.id as string} />;
    case "abandon":
      return <AbandonSheet id={sheet.id as string} />;
    case "contrainte":
      return <ConstraintSheet id={sheet.id as string} />;
    case "excuse":
      return <LateReasonSheet id={sheet.id as string} />;
    case "corriger":
      return <CorrectSheet id={sheet.id as string} />;
    case "ajout":
      return <AddSheet />;
    case "bilan":
      return <BilanSheet id={sheet.id as string} proof={sheet.proof ?? "apres"} />;
    case "fiche":
      return <FicheSheet id={sheet.id as string} />;
    case "semaine":
      return <WeekSheet />;
    case "notifHelp":
      return <NotifHelpSheet />;
    default:
      return null;
  }
}

const REASON_ITEMS = EXCUSE_REASONS.map((r) => ({ key: r, label: r }));
const MOTIVE_ITEMS = CONSTRAINT_MOTIVES.map((r) => ({ key: r, label: r }));

function ReasonPicker({ reason, setReason, text, setText }: { reason?: ExcuseReason; setReason: (r: ExcuseReason) => void; text: string; setText: (t: string) => void }) {
  return (
    <>
      <Chips label="Raison" items={REASON_ITEMS} value={reason} onChange={setReason} />
      {reason === "Autre" && <Field label="Dis-le avec tes mots" placeholder="Ta raison" value={text} onChange={setText} />}
    </>
  );
}

const reasonOk = (r: ExcuseReason | undefined, text: string) => !!r && (r !== "Autre" || !!text.trim());

function ReportSheet({ id }: { id: string }) {
  const s = useApp((st) => sessionById(id, st));
  const [pick, setPick] = useState<number | null>(null);
  const [reason, setReason] = useState<ExcuseReason>();
  const [text, setText] = useState("");
  if (!s) return null;
  const opts = reportChoices(s);
  const title = `Reporter ${DAY_LONG[weekday(s.date)]} ${formatTime(s.time)}`;
  if (!opts.length) {
    return (
      <Sheet open onClose={closeSheet} title="Plus de jour libre.">
        <p className="m-0 text-[15px] text-texte-2">Ta semaine est pleine. Cette séance, tu la tiens ou tu l'abandonnes.</p>
        <StayOrDrop s={s} />
      </Sheet>
    );
  }
  return (
    <Sheet open onClose={closeSheet} title={title}>
      <p className="m-0 text-[15px] text-texte-2">
        Un report demande une date et une raison. Report {(s.reportCount ?? 0) + 1} sur 2 pour cette séance.
      </p>
      <Options
        label="Nouvelle date"
        items={opts.map((o, i) => ({
          key: o.date,
          title: `${i === 0 && o.date === addDays(s.date, 1) ? "Demain" : capitalize(DAY_LONG[weekday(o.date)]!)} ${formatTime(o.time)}`,
          detail: capitalize(formatDate(o.date)),
          selected: pick === i,
          onSelect: () => setPick(i),
        }))}
      />
      <ReasonPicker reason={reason} setReason={setReason} text={text} setText={setText} />
      <Button
        disabled={pick === null || !reasonOk(reason, text)}
        onClick={() => submitReport(s.id, { to: opts[pick!]!, reason, reasonText: reason === "Autre" ? text.trim() : undefined })}
      >
        Valider le report
      </Button>
    </Sheet>
  );
}

function StayOrDrop({ s }: { s: Session }) {
  return (
    <Options
      label="Ce qui reste"
      items={[
        { key: "go", title: "J'y vais", detail: `Confirmer pour ${formatTime(s.time)}`, onSelect: () => confirmGo(s.id) },
        { key: "nope", title: "Je n'irai pas", detail: "Abandon ou vraie contrainte", onSelect: () => openSheet({ kind: "nope", id: s.id }) },
      ]}
    />
  );
}

function ReportMaxSheet({ id }: { id: string }) {
  const s = useApp((st) => sessionById(id, st));
  if (!s) return null;
  return (
    <Sheet open onClose={closeSheet} title="Deux reports déjà.">
      <p className="m-0 text-[15px] text-texte-2">Cette séance ne se déplace plus. Tu la tiens ou tu l'abandonnes.</p>
      <StayOrDrop s={s} />
    </Sheet>
  );
}

function ChangeSheet({ id }: { id: string }) {
  const s = useApp((st) => sessionById(id, st));
  if (!s) return null;
  return (
    <Sheet open onClose={closeSheet} title="Changement de plan">
      <p className="m-0 text-[15px] text-texte-2">Tu avais dit « J'y vais ». Qu'est-ce qui change ?</p>
      <Options
        label="Ta décision"
        items={[
          {
            key: "report",
            title: "Je reporte",
            detail: "Nouvelle date et raison obligatoires",
            onSelect: () => openSheet({ kind: (s.reportCount ?? 0) >= 2 ? "reportMax" : "report", id }),
          },
          { key: "nope", title: "Je n'irai pas", detail: "Abandon ou vraie contrainte", onSelect: () => openSheet({ kind: "nope", id }) },
        ]}
      />
    </Sheet>
  );
}

function NopeSheet({ id }: { id: string }) {
  return (
    <Sheet open onClose={closeSheet} title="Tu n'iras pas.">
      <p className="m-0 text-[15px] text-texte-2">Dis-moi pourquoi. La réponse change la suite.</p>
      <Options
        label="Deux cas, pas un de plus"
        items={[
          { key: "a", title: "J'abandonne cette séance", detail: "Elle compte comme ratée. Une raison est demandée.", onSelect: () => openSheet({ kind: "abandon", id }) },
          {
            key: "c",
            title: "J'ai une vraie contrainte",
            detail: "Maladie, blessure, déplacement, imprévu sérieux. Sans pénalité.",
            onSelect: () => openSheet({ kind: "contrainte", id }),
          },
        ]}
      />
    </Sheet>
  );
}

function AbandonSheet({ id }: { id: string }) {
  const [reason, setReason] = useState<ExcuseReason>();
  const [text, setText] = useState("");
  return (
    <Sheet open onClose={closeSheet} title="Abandonner la séance">
      <p className="m-0 text-[15px] text-texte-2">Elle comptera comme ratée. Ta raison va au casier des excuses.</p>
      <ReasonPicker reason={reason} setReason={setReason} text={text} setText={setText} />
      <Button variant="danger" disabled={!reasonOk(reason, text)} onClick={() => abandon(id, reason!, reason === "Autre" ? text.trim() : undefined)}>
        Abandonner la séance
      </Button>
      <Button variant="tertiary" onClick={closeSheet}>
        Annuler
      </Button>
    </Sheet>
  );
}

function ConstraintSheet({ id }: { id: string }) {
  const [motive, setMotive] = useState<ConstraintMotive>();
  return (
    <Sheet open onClose={closeSheet} title="Vraie contrainte">
      <p className="m-0 text-[15px] text-texte-2">Sans pénalité. Ta série ne bouge pas.</p>
      <Chips label="Motif" items={MOTIVE_ITEMS} value={motive} onChange={setMotive} />
      <Note>Santé d'abord. Douleur ou blessure : repos, et un professionnel de santé si ça dure. Je ne te pousserai pas.</Note>
      <Button disabled={!motive} onClick={() => excuse(id, motive!)}>
        Marquer comme excusée
      </Button>
      <Button variant="tertiary" onClick={closeSheet}>
        Annuler
      </Button>
    </Sheet>
  );
}

function LateReasonSheet({ id }: { id: string }) {
  const [reason, setReason] = useState<ExcuseReason>();
  const [text, setText] = useState("");
  return (
    <Sheet open onClose={closeSheet} title="Ta raison">
      <p className="m-0 text-[15px] text-texte-2">Après coup, ça compte quand même. La séance reste manquée.</p>
      <ReasonPicker reason={reason} setReason={setReason} text={text} setText={setText} />
      <Button disabled={!reasonOk(reason, text)} onClick={() => giveReason(id, reason!, reason === "Autre" ? text.trim() : undefined)}>
        Enregistrer la raison
      </Button>
    </Sheet>
  );
}

function CorrectSheet({ id }: { id: string }) {
  const s = useApp((st) => sessionById(id, st));
  const duration = useApp((st) => st.profile.durationMin);
  if (!s) return null;
  const lim = correctionDeadline(s, duration);
  return (
    <Sheet open onClose={closeSheet} title={`Corriger ${DAY_LONG[weekday(s.date)]}`}>
      <p className="m-0 text-[15px] text-texte-2">
        Possible jusqu'à {DAY_SHORT[weekday(instantDate(lim))]} {formatTime(instantTime(lim))}. Ensuite, c'est verrouillé.
      </p>
      <Options
        label="Ce qui s'est vraiment passé"
        items={[
          { key: "did", title: "Je l'ai faite", detail: "Elle sera marquée « déclarée après coup ».", onSelect: () => openSheet({ kind: "bilan", id, proof: "apres" }) },
          { key: "ctr", title: "J'avais une vraie contrainte", detail: "Elle passe en Excusée, sans pénalité.", onSelect: () => openSheet({ kind: "contrainte", id }) },
          { key: "why", title: "Donner ma raison", detail: "La séance reste manquée. La raison va au casier.", onSelect: () => openSheet({ kind: "excuse", id }) },
        ]}
      />
    </Sheet>
  );
}

function AddSheet() {
  const sessions = useApp((s) => s.sessions);
  const now = useApp((s) => s.now);
  const gym = useApp((s) => s.profile.gym);
  const opts = addOptions(sessions, now);
  const st = useStats();
  const today = instantDate(now);
  const [pick, setPick] = useState<number | null>(opts[0]?.date === today ? 0 : null);
  const cur = currentSession(sessions, today);
  const busyToday = !!cur && ["prevue", "confirmee", "en_cours"].includes(cur.status);
  return (
    <Sheet open onClose={closeSheet} title="Ajouter une séance">
      {!busyToday && (
        <Button
          variant="secondary"
          onClick={() => {
            const s = startFreeSession();
            if (s) openSheet({ kind: "exoPick", target: { kind: "session", id: s.id } });
          }}
        >
          Séance libre, maintenant
        </Button>
      )}
      <p className="m-0 text-[15px] text-texte-2">
        {opts.length ? "Elle compte comme une séance prévue. Tu l'ajoutes, tu la tiens." : `Plus un seul jour libre cette semaine.${st.nextLong ? ` Prochaine séance : ${st.nextLong.toLowerCase()}.` : ""}`}
      </p>
      {opts.length > 0 && (
        <>
          <Options
            label="Quand"
            items={opts.map((o, i) => ({
              key: o.date,
              title: `${o.date === today ? "Aujourd'hui" : o.date === addDays(today, 1) ? "Demain" : capitalize(DAY_LONG[weekday(o.date)]!)} ${formatTime(o.time)}`,
              detail: `${capitalize(formatDate(o.date))} · ${gym}`,
              selected: pick === i,
              onSelect: () => setPick(i),
            }))}
          />
          <Button
            disabled={pick === null}
            onClick={() => {
              const o = opts[pick!]!;
              addExtra(o.date, o.time);
            }}
          >
            Ajouter la séance
          </Button>
        </>
      )}
    </Sheet>
  );
}

function BilanSheet({ id, proof }: { id: string; proof: "direct" | "apres" }) {
  const s = useApp((st) => sessionById(id, st));
  const now = useApp((st) => st.now);
  const usual = useApp((st) => timing(st).durationMin);
  const initial = proof === "direct" && s?.arrivedAt ? Math.max(1, minutesBetween(s.arrivedAt, now)) : usual;
  const [dur, setDur] = useState(initial);
  const [feel, setFeel] = useState<Feel>();
  const [note, setNote] = useState("");
  if (!s) return null;
  return (
    <Sheet open onClose={closeSheet} title="Bilan rapide">
      <p className="m-0 text-[15px] text-texte-2">10 secondes. Tu peux passer.</p>
      <div className="flex flex-col gap-2">
        <Stepper
          label="Durée"
          value={formatDuration(dur)}
          minusText="− 5"
          plusText="+ 5"
          minusLabel="Retirer 5 minutes"
          plusLabel="Ajouter 5 minutes"
          onMinus={() => setDur(Math.max(5, dur - 5))}
          onPlus={() => setDur(Math.min(240, dur + 5))}
        />
        <span className="text-[13px] text-texte-2">{proof === "direct" ? "Préremplie par le chronomètre." : "Durée habituelle. Ajuste si besoin."}</span>
      </div>
      <FeelPicker value={feel} onChange={setFeel} />
      <Field label="Note libre, facultative" placeholder="Un mot sur la séance" multiline value={note} onChange={setNote} />
      <Button onClick={() => saveBilan(s.id, proof, { durationMin: dur, feel, note: note.trim() || undefined })}>Valider le bilan</Button>
      <Button variant="tertiary" onClick={() => saveBilan(s.id, proof, { durationMin: dur })}>
        Passer
      </Button>
    </Sheet>
  );
}

export function FeelPicker({ value, onChange, label = "Ressenti sur 5" }: { value?: Feel; onChange: (f: Feel) => void; label?: string }) {
  return (
    <div className="flex flex-col gap-2">
      <span className="libelle">{label}</span>
      <div className="flex gap-2" role="group" aria-label={label}>
        {([1, 2, 3, 4, 5] as Feel[]).map((n) => (
          <button
            key={n}
            type="button"
            className="chip affiche min-h-14 flex-1 rounded-bouton p-0 text-[28px]"
            aria-pressed={value === n}
            aria-label={`Ressenti ${n} sur 5`}
            onClick={() => onChange(n)}
          >
            {n}
          </button>
        ))}
      </div>
      <span className="text-[13px] text-texte-2">1 : très dur · 5 : très facile. Tenue et facile, la charge monte plus vite.</span>
    </div>
  );
}

/** Lignes de la fiche d'une séance (date, heure, statut, preuve, reports, raisons). */
export function ficheRows(s: Session, all: Session[], gym: string): { k: string; v: string }[] {
  const rows: { k: string; v: string }[] = [];
  const origin = s.reportedFrom ? all.find((x) => x.id === s.reportedFrom) : null;
  if (s.status === "terminee") {
    if (s.arrivedAt && s.endedAt) rows.push({ k: "Horaire", v: `${formatTime(instantTime(s.arrivedAt))} à ${formatTime(instantTime(s.endedAt))}` });
    else rows.push({ k: "Heure prévue", v: formatTime(s.time) });
    if (s.durationMin) rows.push({ k: "Durée", v: formatDuration(s.durationMin) });
    rows.push({ k: "Preuve", v: s.proof === "apres" ? "déclarée après coup" : "validée en direct" });
    const gps = gpsProofLabel(s.gpsStatus);
    if (gps) rows.push({ k: "Présence GPS", v: gps });
    const photo = photoProofLabel(s.photoProof);
    if (photo) rows.push({ k: "Preuve photo", v: photo });
    rows.push({ k: "Ressenti", v: s.feel ? `${s.feel} sur 5` : "non renseigné" });
    if (s.note) rows.push({ k: "Note", v: s.note });
  } else rows.push({ k: "Heure prévue", v: formatTime(s.time) });
  if (s.status === "reportee" && s.reportedTo) {
    rows.push({ k: "Nouvelle date", v: `${formatDate(s.reportedTo.date)}, ${formatTime(s.reportedTo.time)}` });
    if (s.reason) rows.push({ k: "Raison", v: s.reasonText ?? s.reason });
  }
  if (origin) {
    rows.push({ k: "Reportée depuis", v: formatDate(origin.date) });
    if (s.reason) rows.push({ k: "Raison du report", v: s.reasonText ?? s.reason });
    rows.push({ k: "Reports de cette séance", v: `${s.reportCount ?? 1} sur 2` });
  }
  if (s.status === "abandonnee") rows.push({ k: "Raison", v: s.reasonText ?? s.reason ?? "non donnée" });
  if (s.status === "excusee") {
    rows.push({ k: "Motif", v: s.motive ? s.motive + (s.motiveDetail ? ` (${s.motiveDetail})` : "") : "non relevé" });
    rows.push({ k: "Effet", v: "retirée du calcul" });
  }
  if (s.status === "manquee") rows.push({ k: "Constat", v: s.autoMissed ? "sans réponse aux relances" : "ratée déclarée" });
  if (s.lateExcuse) rows.push({ k: "Raison donnée après coup", v: s.lateExcuseText ?? s.lateExcuse });
  if (s.extra) rows.push({ k: "Type", v: "séance exceptionnelle" });
  if (s.moved) rows.push({ k: "Modification", v: "séance déplacée" });
  if (s.flagged) rows.push({ k: "Signalement", v: "troisième excusée en 30 jours" });
  if (s.memo) rows.push({ k: "Pense-bête", v: capitalize(s.memo) });
  if (s.pendingSync) rows.push({ k: "Synchronisation", v: "à synchroniser" });
  rows.push({ k: "Salle", v: gym });
  return rows;
}

function FicheSheet({ id }: { id: string }) {
  const s = useApp((st) => sessionById(id, st));
  const all = useApp((st) => st.sessions);
  const now = useApp((st) => st.now);
  const gym = useApp((st) => st.profile.gym);
  const dur = useApp((st) => st.profile.durationMin);
  const library = useApp((st) => st.exercises);
  const navigate = useNavigate();
  if (!s) return null;
  const locked = isLocked(s, now, { durationMin: dur }) && !["prevue", "confirmee", "en_cours", "a_valider"].includes(s.status);
  const isToday = s.date === instantDate(now);
  const acts: { label: string; variant: "primary" | "secondary" | "tertiary"; run: () => void }[] = [];
  const hasLog = !!s.log && s.status === "terminee";
  if (hasLog) acts.push({ label: "Voir le récapitulatif", variant: "primary", run: () => { closeSheet(); navigate(`/recap/${s.id}`); } });
  if (hasLog && !locked) acts.push({ label: "Corriger la saisie", variant: "secondary", run: () => { closeSheet(); navigate(`/seance/${s.id}`); } });
  if (!locked) {
    if (s.status === "prevue") {
      if (isToday) acts.push({ label: "J'y vais", variant: "primary", run: () => confirmGo(s.id) });
      acts.push({ label: "Déplacer", variant: "secondary", run: () => openSheet({ kind: "move", id }) });
      acts.push({ label: "Je n'irai pas", variant: "tertiary", run: () => openSheet({ kind: "nope", id }) });
    }
    if (s.status === "confirmee") {
      if (isToday) acts.push({ label: "J'arrive à la salle", variant: "primary", run: () => { arrive(s.id); closeSheet(); if (prepareWorkout(s.id)) navigate(`/seance/${s.id}`); } });
      acts.push({ label: "Déplacer", variant: "secondary", run: () => openSheet({ kind: "move", id }) });
      acts.push({ label: "Je n'irai pas", variant: "tertiary", run: () => openSheet({ kind: "nope", id }) });
    }
    if (s.status === "en_cours") acts.push({ label: "Séance terminée", variant: "primary", run: () => openSheet({ kind: "bilan", id, proof: "direct" }) });
    if (s.status === "a_valider") {
      acts.push({ label: "Je l'ai faite", variant: "primary", run: () => openSheet({ kind: "bilan", id, proof: "apres" }) });
      acts.push({ label: "Je n'y suis pas allé", variant: "secondary", run: () => markNotDone(s.id) });
    }
    if (s.status === "reportee") {
      const t = reportedTarget(all, s);
      if (t) acts.push({ label: "Voir la nouvelle séance", variant: "secondary", run: () => openSheet({ kind: "fiche", id: t.id }) });
    }
    if (s.status === "abandonnee") acts.push({ label: "Ajouter une séance de rattrapage", variant: "secondary", run: () => openSheet({ kind: "ajout" }) });
    if (s.status === "manquee") {
      acts.push({ label: "En parler au coach", variant: "primary", run: () => { closeSheet(); navigate("/coach"); } });
      acts.push({ label: "Corriger", variant: "secondary", run: () => openSheet({ kind: "corriger", id }) });
    }
  }
  const plan = proposedPlan(s);
  if (!plan && canPlan(s.status, !!s.log)) acts.push({ label: "Voir le contenu", variant: "secondary", run: () => openSheet({ kind: "contenu", id }) });
  if (canRemoveExtra(s)) acts.push({ label: "Retirer cette séance en plus", variant: "tertiary", run: () => removeExtra(s.id) });
  const rows = ficheRows(s, all, gym);
  return (
    <Sheet open onClose={closeSheet} title={`${capitalize(formatDate(s.date))} · ${formatTime(s.time)}`} side>
      <StatusBadge status={s.status} />
      {plan && (
        <button type="button" className="row flex w-full flex-col gap-3 rounded-carte bg-surface-2 p-4 text-left" onClick={() => openSheet({ kind: "contenu", id })}>
          <span className="flex w-full items-center gap-3">
            <span className="flex min-w-0 flex-1 flex-col gap-1">
              <span className="affiche text-[24px]">{plan.items.length ? plan.name : "Séance libre"}</span>
              <span className="text-[13px] text-texte-2">
                {exercisesLabel(plan.items.length)}
                {plan.items.length ? ` · ${estimatedDuration(plan.items, library)}` : ""} · {planState(plan)}
              </span>
            </span>
            <ChevronRight size={20} aria-hidden="true" className="flex-none text-texte-2" />
          </span>
          {plan.items.length > 0 && <PlanStrip items={plan.items} library={library} className="w-full" />}
        </button>
      )}
      <Rows rows={rows} />
      {s.status === "terminee" && <PhotoProofBlock session={s} />}
      {locked && <Note>Séance verrouillée : plus de 24 h. Elle ne se modifie plus.</Note>}
      {acts.length > 0 && (
        <div className="flex flex-col gap-2">
          {acts.map((a) => (
            <Button key={a.label} variant={a.variant} onClick={a.run}>
              {a.label}
            </Button>
          ))}
        </div>
      )}
      <Button variant="tertiary" onClick={closeSheet}>
        Fermer
      </Button>
    </Sheet>
  );
}

function WeekSheet() {
  const st = useStats();
  return (
    <Sheet open onClose={closeSheet} title={`Semaine ${st.weekNumber}`}>
      <p className="m-0 text-[15px] text-texte-2">
        {st.held} sur {st.goal}. {st.held >= st.goal ? "Objectif atteint." : `Objectif : ${plural(st.goal, "séance", "séances")}.`}
      </p>
      <Rows
        rows={sortSessions(st.week).map((s) => ({
          k: `${capitalize(formatDate(s.date))} · ${formatTime(s.time)}`,
          v: statusMeta(s.status).label,
          tone: { neutre: "text-neutre", accent: "text-accent", tension: "text-tension", echec: "text-echec" }[statusMeta(s.status).tone],
        }))}
      />
      <Button variant="tertiary" onClick={closeSheet}>
        Fermer
      </Button>
    </Sheet>
  );
}

function NotifHelpSheet() {
  return (
    <Sheet open onClose={closeSheet} title="Réactiver les relances">
      <p className="m-0 text-[15px] text-texte-2">Sans notifications, je ne peux pas te relancer. L'app marche quand même.</p>
      <Rows
        rows={[
          { k: "1", v: "Ouvre Réglages sur ton iPhone" },
          { k: "2", v: `Notifications, puis ${brand.name}` },
          { k: "3", v: "Active « Autoriser les notifications »" },
        ]}
      />
      <Button variant="secondary" onClick={closeSheet}>
        Compris
      </Button>
    </Sheet>
  );
}
