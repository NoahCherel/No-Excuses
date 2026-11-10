import { useEffect, useState } from "react";
import { sessionsApi } from "@/api";
import { brand } from "@/config/brand";
import { StatusBadge } from "@/components/StatusBadge";
import { WeekCase } from "@/components/WeekCase";
import {
  attendanceTrend,
  attendanceWindow,
  bestStreak,
  consecutiveSessions,
  currentStreak,
  formatDate,
  formatDayMonth,
  formatPercent,
  formatPoints,
  regularityNow,
  STATUS_ORDER,
  weekSummary,
  weekStart,
  type CalendarContext,
  type Session,
} from "@/domain";

const SWATCHES = [
  ["fond", "bg-fond"], ["surface-1", "bg-surface-1"], ["surface-2", "bg-surface-2"], ["bordure", "bg-bordure"],
  ["contour", "bg-contour"], ["texte", "bg-texte"], ["texte-2", "bg-texte-2"], ["accent", "bg-accent"],
  ["tension", "bg-tension"], ["echec", "bg-echec"],
] as const;

/** Planche de contrôle de l'étape 1 : tokens, polices, neuf statuts et chiffres calculés depuis le domaine. */
export function App() {
  const [data, setData] = useState<{ sessions: Session[]; calendar: CalendarContext } | null>(null);
  const now = sessionsApi.now();

  useEffect(() => {
    Promise.all([sessionsApi.list(), sessionsApi.calendar()]).then(([sessions, calendar]) => setData({ sessions, calendar }));
  }, []);

  return (
    <main className="mx-auto flex max-w-[430px] flex-col gap-8 px-5 py-10">
      <header className="flex items-center gap-3">
        <svg width="36" height="36" viewBox="0 0 100 100" aria-hidden="true">
          <rect width="100" height="100" rx="22" className="fill-accent" />
          <path d="M20 78V22h16l22 31V22h14v56H57L34 46v32z" className="fill-sur-accent" />
          <rect x="76" y="64" width="14" height="14" className="fill-sur-accent" />
        </svg>
        <span className="libelle">{brand.name} · étape 1</span>
      </header>

      <h1 className="affiche m-0 text-[56px] text-accent">Tu y vas ou tu m'expliques.</h1>

      <section aria-labelledby="couleurs" className="flex flex-col gap-3">
        <h2 id="couleurs" className="libelle m-0">Couleurs par rôle</h2>
        <div className="grid grid-cols-5 gap-2">
          {SWATCHES.map(([name, cls]) => (
            <div key={name} className="flex flex-col gap-1">
              <div className={`h-12 rounded-bouton border border-bordure ${cls}`} />
              <span className="text-xs text-texte-2">{name}</span>
            </div>
          ))}
        </div>
      </section>

      <section aria-labelledby="statuts" className="flex flex-col gap-3">
        <h2 id="statuts" className="libelle m-0">Les neuf statuts</h2>
        <div className="flex flex-wrap gap-2">
          {STATUS_ORDER.map((s) => <StatusBadge key={s} status={s} />)}
        </div>
        <div className="grid grid-cols-3 gap-3">
          {STATUS_ORDER.map((s) => (
            <WeekCase key={s} status={s} day="Lun" note={s === "reportee" ? "→ mar." : undefined} />
          ))}
        </div>
      </section>

      <section aria-labelledby="chiffres" className="flex flex-col gap-3 rounded-carte bg-surface-1 p-5">
        <h2 id="chiffres" className="libelle m-0">Chiffres calculés · {formatDate(now.slice(0, 10))}</h2>
        {data ? <Figures {...data} now={now} /> : <p className="m-0 text-texte-2">Chargement des données.</p>}
      </section>
    </main>
  );
}

function Figures({ sessions, calendar, now }: { sessions: Session[]; calendar: CalendarContext; now: string }) {
  const week = weekSummary(weekStart(now.slice(0, 10)), sessions, calendar, now);
  const att = attendanceWindow(sessions, now, 8);
  const trend = attendanceTrend(sessions, now, 4);
  const streak = currentStreak(sessions, calendar, now);
  const best = bestStreak(sessions, calendar, now);
  const row = consecutiveSessions(sessions);
  const reg = regularityNow(sessions, now);

  const items: [string, string, string][] = [
    ["Semaine", `${week.held} sur ${week.goal}`, ""],
    ["Assiduité, 8 semaines", formatPercent(att.rate ?? 0), `${att.held} sur ${att.counted} · ${formatPoints(trend.delta ?? 0)}`],
    ["Série", `${streak.weeks} sem.`, `record ${best.weeks}, du ${formatDayMonth(best.from!)} au ${formatDayMonth(best.to!)}`],
    ["Séances d'affilée", String(row.count), row.since ? `depuis le ${formatDayMonth(row.since)}` : ""],
    ["Régularité", reg?.label ?? "—", ""],
  ];

  return (
    <dl className="m-0 grid grid-cols-2 gap-4">
      {items.map(([label, value, sub]) => (
        <div key={label} className="flex flex-col gap-1">
          <dt className="text-[13px] text-texte-2">{label}</dt>
          <dd className="affiche m-0 text-[40px]">{value}</dd>
          {sub && <dd className="m-0 text-[13px] text-texte-2">{sub}</dd>}
        </div>
      ))}
    </dl>
  );
}
