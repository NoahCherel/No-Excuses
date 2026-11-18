import { Check, X } from "lucide-react";
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Options, Rows } from "@/components/Choices";
import { Button } from "@/components/ui/button";
import { Sheet } from "@/components/ui/sheet";
import { WeekCases } from "@/components/WeekCases";
import { weekSummary } from "@/domain/attendance";
import { addDays, instantDate, isoWeek, weekday, weekStart } from "@/domain/dates";
import { excuseEntries } from "@/domain/excuses";
import { capitalize, DAY_LONG, formatDate, formatDayMonth } from "@/domain/format";
import { excuseQuote } from "@/domain/history";
import { weekdayReports } from "@/domain/reports";
import { cn } from "@/lib/utils";
import { calendarOf, closeSheet, newId, toast, useApp, type SheetState } from "@/store/app";
import { useStats } from "@/store/derived";
import { weeksWord } from "@/coach/lines";
import { Sticks } from "../coach/Coach";

/** Verdict du coach sur une semaine, en une phrase. */
export function weeklyVerdict(held: number, goal: number, slipped: string | null): string {
  if (held >= goal) return slipped ? `${capitalize(weeksWord(held).toLowerCase())} sur ${weeksWord(goal).toLowerCase()}, mais le ${slipped} a encore glissé. Cette semaine, tu le tiens à l'heure ?` : `${held} sur ${goal}. Rien à redire. Cette semaine, même chose ?`;
  return `${held} sur ${goal}. Ce qui a manqué, tu le sais. Lequel tu tiens d'abord cette semaine ?`;
}

/**
 * Bilan du dimanche (V2), plein écran en quatre panneaux : la semaine en cases, la série,
 * l'excuse de la semaine, puis le verdict du coach et un engagement pour la semaine suivante.
 */
export function BilanHebdo() {
  const navigate = useNavigate();
  const state = useApp();
  const st = useStats();
  const [step, setStep] = useState(0);
  const [pick, setPick] = useState<number | null>(null);
  const cal = calendarOf(state);
  const today = instantDate(state.now);
  // Le dimanche, le bilan porte sur la semaine qui s'achève ; du lundi au samedi, sur la précédente.
  const monday = weekday(today) === 6 ? weekStart(today) : addDays(weekStart(today), -7);
  const sunday = addDays(monday, 6);
  const num = isoWeek(monday);
  const week = state.sessions.filter((s) => s.date >= monday && s.date <= sunday).sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
  const sum = weekSummary(monday, state.sessions, cal, state.now);
  const last8 = Array.from({ length: 8 }, (_, i) => {
    const w = addDays(monday, -7 * (7 - i));
    const x = weekSummary(w, state.sessions, cal, state.now);
    return { label: `S${isoWeek(w)}`, ok: x.achieved || x.state === "pause" };
  });
  const excuse = excuseEntries(state.sessions).find((e) => e.date >= monday && e.date <= sunday);
  const exSession = excuse ? state.sessions.find((s) => s.id === excuse.sessionId) : null;
  const target = exSession ? state.sessions.find((s) => s.reportedFrom === exSession.id) : null;
  const dayStat = excuse ? weekdayReports(state.sessions, weekday(excuse.date), 6) : null;
  const slipped = week.find((s) => s.status === "reportee");
  const verdict = weeklyVerdict(sum.held, sum.goal, slipped ? DAY_LONG[weekday(slipped.date)]! : null);
  const options = ["Lundi à l'heure, sans report", `${sum.goal} sur ${sum.goal}, comme prévu`, "Sac prêt la veille, chaque fois"];
  const close = () => navigate("/historique");
  const done = () => {
    const text = `Engagement pour la semaine ${num + 1} : ${options[pick!]!.toLowerCase()}`;
    useApp.setState((s) => ({ memories: [...s.memories, { id: newId("m"), category: "Ce qui marche", text, origin: "Déclarée", date: instantDate(s.now) }] }));
    toast(`Engagement noté pour la semaine ${num + 1}.`);
    close();
  };
  const recordGap = st.record.weeks - st.streak;

  return (
    <main className="anim-in mx-auto flex h-dvh max-w-[430px] flex-col gap-4 px-5 pt-[max(54px,env(safe-area-inset-top))] pb-[max(34px,env(safe-area-inset-bottom))] lg:my-6 lg:h-[820px] lg:rounded-[24px] lg:border lg:border-bordure lg:pt-6">
      <div aria-hidden="true" className="flex gap-1">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className={cn("h-[3px] flex-1 rounded-sm", i <= step ? "bg-texte" : "bg-contour")} />
        ))}
      </div>
      <div className="flex items-center justify-between">
        <span className="libelle">
          Bilan · semaine {num} · {step + 1} sur 4
        </span>
        <button type="button" aria-label="Fermer le bilan" onClick={close} className="flex size-11 items-center justify-center rounded-full border border-contour">
          <X size={20} aria-hidden="true" />
        </button>
      </div>
      <div className="scroll flex flex-1 flex-col justify-center gap-4 overflow-y-auto" aria-live="polite">
        {step === 0 && (
          <div className="anim-in flex flex-col gap-4">
            <span className="libelle">Ta semaine</span>
            <span className={cn("affiche text-[120px]", sum.achieved ? "text-accent" : "text-texte")}>
              {sum.held} sur {sum.goal}
            </span>
            <WeekCases sessions={week} today="" onOpen={() => {}} />
            <p className="m-0 text-texte-2">
              Du {formatDate(monday)} au {formatDate(sunday)}. {capitalize(weeksWord(sum.held).toLowerCase())} séance{sum.held > 1 ? "s" : ""} tenue{sum.held > 1 ? "s" : ""}
              {slipped && target ? `, dont une déplacée du ${DAY_LONG[weekday(slipped.date)]} au ${DAY_LONG[weekday(target.date)]}` : ""}.
            </p>
          </div>
        )}
        {step === 1 && (
          <div className="anim-in flex flex-col gap-4">
            <span className="libelle">Ta série</span>
            <div className="flex items-baseline gap-3">
              <span className="affiche text-[160px] text-accent">{st.streak}</span>
              <span className="affiche text-[28px]">semaine{st.streak > 1 ? "s" : ""} à l'objectif</span>
            </div>
            <div className="flex gap-1.5">
              {last8.map((w) => (
                <div key={w.label} className="flex flex-1 flex-col items-center gap-1">
                  <div
                    role="img"
                    aria-label={`${w.label} : ${w.ok ? "objectif atteint" : "objectif manqué"}`}
                    className={cn("flex h-9 w-full items-center justify-center rounded-lg border-2", w.ok ? "border-accent bg-accent text-sur-accent" : "border-contour text-texte-2")}
                  >
                    {w.ok ? <Check size={16} aria-hidden="true" /> : <X size={16} aria-hidden="true" />}
                  </div>
                  <span className="text-xs text-texte-2">{w.label}</span>
                </div>
              ))}
            </div>
            <p className="m-0 text-texte-2">
              Record : {st.record.weeks} semaines{st.record.from && st.record.to ? `, du ${formatDayMonth(st.record.from)} au ${formatDayMonth(st.record.to)}` : ""}.
              {recordGap > 0 ? ` Encore ${weeksWord(recordGap).toLowerCase()} pour l'égaler.` : " Tu l'as égalé."}
            </p>
          </div>
        )}
        {step === 2 && (
          <div className="anim-in flex flex-col gap-4">
            <span className="libelle">L'excuse de la semaine</span>
            {excuse ? (
              <>
                <span className="affiche text-[72px] text-tension">« {excuseQuote(excuse.reason, excuse.text)} »</span>
                {dayStat && dayStat.reported >= 2 && (
                  <div className="flex items-center gap-3">
                    <Sticks n={dayStat.reported} tall />
                    <span className="affiche text-[28px]">
                      {dayStat.reported} {DAY_LONG[weekday(excuse.date)]}s reportés sur {dayStat.total}
                    </span>
                  </div>
                )}
                <p className="m-0 text-texte-2">
                  {capitalize(formatDate(excuse.date))}, raison donnée : {excuse.reason.toLowerCase()}.
                  {target?.status === "terminee" ? ` Tu l'as tenue le ${DAY_LONG[weekday(target.date)]}${target.proof === "apres" ? ", déclarée après coup" : ""}.` : ""}
                </p>
              </>
            ) : (
              <span className="affiche text-[56px]">Aucune excuse cette semaine.</span>
            )}
          </div>
        )}
        {step === 3 && (
          <div className="anim-in flex flex-col gap-3.5">
            <span className="libelle">Verdict du coach</span>
            <span className="affiche text-[40px]">{verdict}</span>
            <Options
              label={`Ton engagement pour la semaine ${num + 1}`}
              items={options.map((t, i) => ({ key: t, title: t, selected: pick === i, onSelect: () => setPick(i) }))}
            />
          </div>
        )}
      </div>
      <div className="flex gap-2">
        {step > 0 && (
          <Button variant="secondary" className="min-h-14 w-[120px] flex-none" onClick={() => setStep(step - 1)}>
            Retour
          </Button>
        )}
        <Button disabled={step === 3 && pick === null} onClick={step < 3 ? () => setStep(step + 1) : done}>
          {step < 3 ? "Suivant" : "Je m'engage"}
        </Button>
      </div>
    </main>
  );
}

/** Un toucher sur une raison du casier liste les séances concernées. */
export function CasierSheet({ sheet }: { sheet: SheetState }) {
  const sessions = useApp((s) => s.sessions);
  const reason = sheet.reason as string;
  const from = sheet.period === "6m" || sheet.period === "all" ? "" : (sheet.from as string);
  const list = excuseEntries(sessions).filter((e) => e.reason === reason && e.date >= from);
  return (
    <Sheet open onClose={closeSheet} title={reason}>
      <p className="m-0 text-[15px] text-texte-2">
        {list.length} séance{list.length > 1 ? "s concernées" : " concernée"}. Tes mots, pas les miens.
      </p>
      <Rows rows={list.map((e) => ({ k: capitalize(formatDate(e.date)), v: e.kind, tone: e.kind === "Reportée" ? "text-tension" : "text-echec" }))} />
      <Button variant="tertiary" onClick={closeSheet}>
        Fermer
      </Button>
    </Sheet>
  );
}
