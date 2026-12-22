import { ChevronLeft, ChevronRight, Plus } from "lucide-react";
import { useEffect, type ReactNode } from "react";
import { create } from "zustand";
import { ExerciseMedia } from "@/components/exercise/ExerciseMedia";
import { StatusBadge, StatusIconGlyph, statusText } from "@/components/StatusBadge";
import { Button } from "@/components/ui/button";
import { estimatedDuration, exerciseOf, exercisesLabel } from "@/domain/content";
import { addDays, daysBetween, instantDate, isoWeek, weekday, weekStart } from "@/domain/dates";
import { DAY_SHORT, MONTH_LONG, MONTH_SHORT, capitalize, formatDate, formatTime } from "@/domain/format";
import { statusMeta } from "@/domain/status";
import { doneDays } from "@/domain/today";
import type { Muscle, Session } from "@/domain/types";
import { cn } from "@/lib/utils";
import { openSheet, setConditions, useApp } from "@/store/app";
import { useStats } from "@/store/derived";
import { openFiche, proposedPlan, weekView } from "@/store/planning";
import { TemplateDetail, TemplatesList } from "./Templates";
import { ExerciseLibrary } from "./Exercises";

const DAY_CAPS = ["LUN", "MAR", "MER", "JEU", "VEN", "SAM", "DIM"];

/** État d'affichage de l'onglet (vue, semaine, séance type ouverte), gardé entre deux visites. */
export const useSeancesUi = create<{
  tab: "cal" | "types" | "exos";
  view: "semaine" | "mois" | null;
  week: number;
  month: number;
  template: string | null;
  /** Muscle demandé depuis un autre écran : la bibliothèque s'ouvre filtrée dessus, une fois. */
  muscle: Muscle | null;
}>(() => ({ tab: "cal", view: null, week: 0, month: 0, template: null, muscle: null }));

const isDesktop = () => typeof window !== "undefined" && !!window.matchMedia?.("(min-width: 1024px)").matches;

export function Seances() {
  const ui = useSeancesUi();
  const cond = useApp((s) => s.conditions);
  const program = useApp((s) => s.program);
  const sessions = useApp((s) => s.sessions);
  const view = ui.view ?? (isDesktop() ? "mois" : "semaine");
  useEffect(() => () => useSeancesUi.setState({ template: null }), []);

  const empty = !program.length && !sessions.some((s) => s.date >= weekStart(instantDate(useApp.getState().now)));

  return (
    <div className="flex flex-col gap-4 px-5 pb-7 lg:px-0">
      <div className="flex items-center gap-2">
        <h1 className="affiche m-0 flex-1 text-[28px]">Séances</h1>
        <Button variant="secondary" size="sm" className="w-auto" onClick={() => openSheet({ kind: "programme" })}>
          Programme
        </Button>
        <button
          type="button"
          aria-label="Ajouter une séance cette semaine"
          onClick={() => openSheet({ kind: "ajout" })}
          className="flex size-11 items-center justify-center rounded-bouton border border-contour"
        >
          <Plus size={20} aria-hidden="true" />
        </button>
      </div>

      {!ui.template && (
        <div className="flex gap-1.5" role="tablist" aria-label="Vues">
          {/* Un seul niveau : la semaine et le mois sont deux vues du même calendrier. */}
          {(
            [
              ["cal", "semaine", "Semaine"],
              ["cal", "mois", "Mois"],
              ["types", null, "Séances types"],
              ["exos", null, "Exercices"],
            ] as const
          ).map(([k, v, l]) => (
            <button
              key={l}
              type="button"
              role="tab"
              aria-selected={ui.tab === k && (!v || view === v)}
              className="chip flex-auto px-2 text-[13px] aria-selected:border-texte aria-selected:bg-texte aria-selected:text-fond"
              onClick={() => useSeancesUi.setState(v ? { tab: k, view: v } : { tab: k })}
            >
              {l}
            </button>
          ))}
        </div>
      )}

      {cond.loading ? (
        <PlanningSkeleton />
      ) : cond.error ? (
        <div role="alert" className="flex flex-col gap-2.5 rounded-carte border border-echec bg-surface-1 p-4">
          <span className="affiche text-[28px]">Ton planning ne charge pas.</span>
          <span className="text-sm text-texte-2">Les autres semaines sont indisponibles. La séance du jour se règle toujours depuis l'accueil.</span>
          <Button variant="secondary" onClick={() => setConditions({ error: false })}>
            Réessayer
          </Button>
        </div>
      ) : ui.template ? (
        <TemplateDetail id={ui.template} />
      ) : ui.tab === "types" ? (
        <TemplatesList />
      ) : ui.tab === "exos" ? (
        <ExerciseLibrary />
      ) : empty ? (
        <div className="flex flex-col gap-4 py-10">
          <span className="affiche text-[46px]">Aucune séance. Difficile d'en rater une, remarque.</span>
          <Button onClick={() => openSheet({ kind: "programme" })}>Créer mon programme</Button>
        </div>
      ) : (
        <>{view === "semaine" ? <WeekView /> : <MonthView />}</>
      )}
    </div>
  );
}

function PeriodNav({ title, sub, prev, next, canPrev, canNext, notNow, today }: { title: string; sub: string; prev: () => void; next: () => void; canPrev: boolean; canNext: boolean; notNow: boolean; today: () => void }) {
  return (
    <>
      <div className="flex items-center gap-2">
        <button type="button" aria-label="Période précédente" disabled={!canPrev} onClick={prev} className="flex size-11 items-center justify-center rounded-full border border-contour disabled:opacity-35">
          <ChevronLeft size={20} aria-hidden="true" />
        </button>
        <div className="flex flex-1 flex-col items-center gap-0.5" aria-live="polite">
          <span className="affiche text-[28px]">{title}</span>
          <span className="text-[13px] text-texte-2">{sub}</span>
        </div>
        <button type="button" aria-label="Période suivante" disabled={!canNext} onClick={next} className="flex size-11 items-center justify-center rounded-full border border-contour disabled:opacity-35">
          <ChevronRight size={20} aria-hidden="true" />
        </button>
      </div>
      {notNow && (
        <Button variant="tertiary" className="min-h-11" onClick={today}>
          Aujourd'hui
        </Button>
      )}
    </>
  );
}

function itemLabel(s: Session) {
  return s.status === "reportee" && s.reportedTo ? `Reportée → ${DAY_SHORT[weekday(s.reportedTo.date)]}` : statusMeta(s.status).label;
}

function WeekView() {
  const ui = useSeancesUi();
  const st = useStats();
  const now = useApp((s) => s.now);
  useApp((s) => s.sessions);
  useApp((s) => s.program);
  const signup = useApp((s) => s.profile.signupDate);
  const today = instantDate(now);
  const loggable = doneDays(useApp.getState().sessions, today, signup);
  const current = weekStart(today);
  const monday = addDays(current, 7 * ui.week);
  const sunday = addDays(monday, 6);
  const list = weekView(monday);
  const minWeek = -daysBetween(weekStart(signup), current) / 7;
  const range =
    monday.slice(5, 7) === sunday.slice(5, 7)
      ? `${Number(monday.slice(8))} – ${Number(sunday.slice(8))} ${MONTH_SHORT[Number(sunday.slice(5, 7)) - 1]}`
      : `${Number(monday.slice(8))} ${MONTH_SHORT[Number(monday.slice(5, 7)) - 1]} – ${Number(sunday.slice(8))} ${MONTH_SHORT[Number(sunday.slice(5, 7)) - 1]}`;
  return (
    <div className="flex flex-col gap-3">
      <PeriodNav
        title={`Semaine ${isoWeek(monday)}`}
        sub={range + (ui.week === 0 ? ` · ${st.held} sur ${st.goal}` : "")}
        prev={() => useSeancesUi.setState({ week: ui.week - 1 })}
        next={() => useSeancesUi.setState({ week: ui.week + 1 })}
        canPrev={ui.week > minWeek}
        canNext={ui.week < 7}
        notNow={ui.week !== 0}
        today={() => useSeancesUi.setState({ week: 0, month: 0 })}
      />
      <div className="flex flex-col">
        {Array.from({ length: 7 }, (_, d) => {
          const date = addDays(monday, d);
          const items = list.filter((s) => s.date === date).sort((a, b) => a.time.localeCompare(b.time));
          const isToday = date === today;
          const future = date >= today;
          return (
            <div key={date} className="flex items-start gap-3 border-t border-bordure py-2.5">
              <div className={cn("flex w-[52px] flex-none flex-col gap-0.5 pt-1", isToday ? "text-texte" : "text-texte-2")}>
                <span className="affiche text-[15px]">{DAY_CAPS[d]}</span>
                <span className="affiche text-[30px]">{Number(date.slice(8))}</span>
                <div className={cn("h-[3px] w-7 rounded-sm", isToday ? "bg-texte" : "bg-transparent")} />
              </div>
              <div className="flex min-w-0 flex-1 flex-col gap-2">
                {items.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    className="row flex min-h-14 w-full items-center gap-2.5 rounded-bouton border border-bordure bg-surface-1 px-3 py-2"
                    onClick={() => openFiche(s)}
                    aria-label={`${capitalize(formatDate(s.date))}, ${formatTime(s.time)}, ${itemLabel(s)}`}
                  >
                    <SessionSummary session={s}>
                    {s.status === "reportee" ? (
                      <span className={cn("inline-flex h-7 items-center gap-1.5 rounded-full border border-current px-2.5 text-[13px] font-semibold", statusText("reportee"))}>
                        <StatusIconGlyph status="reportee" />
                        {itemLabel(s)}
                      </span>
                    ) : (
                      <StatusBadge status={s.status} />
                    )}
                    </SessionSummary>
                  </button>
                ))}
                {items.filter((s) => s.status !== "reportee").length > 1 && <span className="text-[13px] text-tension">Deux séances le même jour. Si c'est voulu, tiens les deux.</span>}
                {!items.length && (
                  <div className="flex min-h-11 items-center justify-between gap-2 text-sm text-texte-2">
                    <span>{future ? "Repos" : "Rien ce jour-là."}</span>
                    {future && (
                      <button type="button" aria-label={`Ajouter une séance ${formatDate(date)}`} onClick={() => openSheet({ kind: "addDay", date })} className="flex size-11 items-center justify-center rounded-full text-texte-2">
                        <Plus size={18} aria-hidden="true" />
                      </button>
                    )}
                    {!future && loggable.includes(date) && (
                      <button type="button" className="chip min-h-11 px-3 text-xs" aria-label={`Ajouter une séance faite ${formatDate(date)}`} onClick={() => openSheet({ kind: "addDone", date })}>
                        Je l'ai faite
                      </button>
                    )}
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/** Ce qu'on fait ce jour-là : vignette du premier exercice, nom de la séance, heure, nombre d'exercices et durée ; le statut à droite. */
function SessionSummary({ session, children }: { session: Session; children: ReactNode }) {
  const library = useApp((s) => s.exercises);
  useApp((s) => s.templates);
  const plan = proposedPlan(session);
  const first = plan?.items[0] && exerciseOf(plan.items[0].exerciseId, library);
  return (
    <span className="flex min-w-0 flex-1 items-center gap-2.5 text-left">
      {first && <ExerciseMedia exercise={first} width={44} />}
      <span className="flex min-w-0 flex-1 flex-col gap-1">
        <span className="affiche text-[20px] leading-tight">{plan?.items.length ? plan.name : "Séance libre"}</span>
        <span className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
          <span className="text-[13px] text-texte-2">
            {formatTime(session.time)}
            {plan?.items.length ? ` · ${exercisesLabel(plan.items.length)} · ${estimatedDuration(plan.items, library)}` : ""}
          </span>
          {children}
        </span>
      </span>
    </span>
  );
}

function MonthView() {
  const ui = useSeancesUi();
  const now = useApp((s) => s.now);
  useApp((s) => s.sessions);
  useApp((s) => s.program);
  const signup = useApp((s) => s.profile.signupDate);
  const today = instantDate(now);
  const y0 = Number(today.slice(0, 4));
  const m0 = Number(today.slice(5, 7)) - 1 + ui.month;
  const year = y0 + Math.floor(m0 / 12);
  const month = ((m0 % 12) + 12) % 12;
  const first = `${year}-${String(month + 1).padStart(2, "0")}-01`;
  const days = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  const lead = weekday(first);
  const minMonth = (Number(signup.slice(0, 4)) - y0) * 12 + Number(signup.slice(5, 7)) - 1 - (Number(today.slice(5, 7)) - 1);
  const byWeek = new Map<string, Session[]>();
  const sessionsOn = (date: string) => {
    const mon = weekStart(date);
    if (!byWeek.has(mon)) byWeek.set(mon, weekView(mon));
    return byWeek.get(mon)!.filter((s) => s.date === date);
  };
  return (
    <div className="flex flex-col gap-3">
      <PeriodNav
        title={`${capitalize(MONTH_LONG[month]!)} ${year}`}
        sub="Une marque par séance"
        prev={() => useSeancesUi.setState({ month: ui.month - 1 })}
        next={() => useSeancesUi.setState({ month: ui.month + 1 })}
        canPrev={ui.month > minMonth}
        canNext={ui.month < 1}
        notNow={ui.month !== 0}
        today={() => useSeancesUi.setState({ week: 0, month: 0 })}
      />
      <div className="grid grid-cols-7 gap-1 text-center" aria-hidden="true">
        {["L", "M", "M", "J", "V", "S", "D"].map((d, i) => (
          <span key={i} className="libelle">
            {d}
          </span>
        ))}
      </div>
      <div className="grid grid-cols-7 gap-1">
        {Array.from({ length: lead }, (_, i) => (
          <span key={`v${i}`} />
        ))}
        {Array.from({ length: days }, (_, i) => {
          const date = addDays(first, i);
          const its = sessionsOn(date);
          const future = date >= today;
          const off = !its.length && !future;
          return (
            <button
              key={date}
              type="button"
              disabled={off}
              aria-label={`${formatDate(date)}, ${its.length ? its.map(itemLabel).join(", ") : "aucune séance"}`}
              onClick={() => (its.length === 1 ? openFiche(its[0]!) : its.length ? openSheet({ kind: "jour", date }) : openSheet({ kind: "addDay", date }))}
              className={cn(
                "flex h-14 flex-col items-center justify-center gap-[3px] rounded-[10px] border disabled:opacity-45 lg:h-20",
                date === today ? "border-texte" : "border-bordure",
              )}
            >
              <span className="text-sm font-semibold">{i + 1}</span>
              <span className="flex h-3.5 gap-0.5">
                {its.slice(0, 2).map((s) => (
                  <StatusIconGlyph key={s.id} status={s.status} className={statusText(s.status)} />
                ))}
              </span>
            </button>
          );
        })}
      </div>
      <span className="pt-1.5 text-[13px] text-texte-2">Touche un jour : sa fiche s'ouvre, ou tu y ajoutes une séance.</span>
    </div>
  );
}

function PlanningSkeleton() {
  return (
    <div aria-busy="true" aria-label="Chargement" className="flex flex-col gap-2.5">
      <div className="sk h-11" />
      {[56, 48, 56, 48].map((h, i) => (
        <div key={i} className="flex gap-3">
          <div className="sk h-16 w-[52px]" />
          <div className="sk flex-1 rounded-bouton" style={{ height: h }} />
        </div>
      ))}
    </div>
  );
}

