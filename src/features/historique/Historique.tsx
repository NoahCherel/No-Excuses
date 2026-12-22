import { ChevronLeft, ChevronRight } from "lucide-react";
import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Chips } from "@/components/Choices";
import { BodyMap, ExerciseMedia } from "@/components/exercise/ExerciseMedia";
import { StatusBadge, StatusIconGlyph } from "@/components/StatusBadge";
import { Button } from "@/components/ui/button";
import { exerciseOf, hardestOf, kg, loadText, muscleCounts, MUSCLES, SMALL_MUSCLES } from "@/domain/content";
import { addDays, instantDate, isoWeek, weekday, weekStart } from "@/domain/dates";
import { statusMeta } from "@/domain/status";
import { capitalize, DAY_LONG, endDot, formatDate, formatDayMonth, formatDecimal, formatPercent, formatTime, MONTH_LONG, plural } from "@/domain/format";
import { heldOnPlannedDay, weekSummary } from "@/domain/attendance";
import { bestEstimated1RM, loadTrend } from "@/domain/progression";
import { kpis, loadSeries, lockerVerdict, monthlyAttendance, periodLocker, periodSessions, periodWeeks, rateTone, recapWeek, rollingAttendance, sessionLine, type ListFilter, type Period } from "@/domain/history";
import type { Session } from "@/domain/types";
import { cn } from "@/lib/utils";
import { calendarOf, openSheet, setConditions, useApp } from "@/store/app";
import { useStats, weeklyLoads } from "@/store/derived";
import { Sticks } from "../coach/Coach";

const TONE_TEXT = { accent: "text-accent", tension: "text-tension", echec: "text-echec" } as const;
const TONE_FILL = { accent: "var(--accent)", tension: "var(--tension)", echec: "var(--echec)" } as const;

function Nav({ label, onPrev, onNext, read, prevOff, nextOff }: { label: string; onPrev: () => void; onNext: () => void; read: string; prevOff?: boolean; nextOff?: boolean }) {
  return (
    <div className="flex items-center gap-2">
      <button type="button" aria-label={`${label} précédent${label === "Semaine" ? "e" : ""}`} onClick={onPrev} disabled={prevOff} className="flex size-11 flex-none items-center justify-center rounded-full border border-contour disabled:opacity-35">
        <ChevronLeft size={18} aria-hidden="true" />
      </button>
      <span role="status" className="flex-1 text-center text-sm font-semibold">
        {read}
      </span>
      <button type="button" aria-label={`${label} suivant${label === "Semaine" ? "e" : ""}`} onClick={onNext} disabled={nextOff} className="flex size-11 flex-none items-center justify-center rounded-full border border-contour disabled:opacity-35">
        <ChevronRight size={18} aria-hidden="true" />
      </button>
    </div>
  );
}

const TABS = [
  ["assiduite", "Assiduité"],
  ["excuses", "Excuses"],
  ["corps", "Corps"],
  ["seances", "Séances"],
] as const;
type Tab = (typeof TABS)[number][0];

/**
 * Historique, en quatre onglets : l'assiduité (chiffre, semaines, calendrier), les excuses (casier, jours qui
 * tiennent), le corps (muscles, charges) et la liste des séances. Un onglet tient en deux écrans au plus.
 */
export function Historique() {
  const navigate = useNavigate();
  const state = useApp();
  const cond = state.conditions;
  const st = useStats();
  const [period, setPeriod] = useState<Period>("8");
  const [tab, setTab] = useState<Tab>("assiduite");
  const cal = calendarOf(state);
  const weeks = useMemo(() => periodWeeks(state.sessions, cal, state.now, period), [state.sessions, state.now, period, cal.program, cal.pauses]);

  // La même semaine que l'écran du bilan.
  const recap = weekSummary(recapWeek(instantDate(state.now), cal.signupDate), state.sessions, cal, state.now);

  if (cond.loading)
    return (
      <div aria-busy="true" aria-label="Chargement" className="flex flex-col gap-4 px-5 lg:px-0">
        <div className="sk h-11" />
        <div className="sk h-24 w-1/2" />
        <div className="sk h-32" />
        <div className="sk h-32" />
      </div>
    );

  return (
    <div className="flex flex-col gap-7 px-5 pb-7 lg:px-0">
      <h1 className="affiche m-0 text-[28px]">Historique</h1>
      {cond.error ? (
        <div role="alert" className="flex flex-col gap-2.5 rounded-carte border border-echec bg-surface-1 p-4">
          <span className="affiche text-[28px]">Ton historique ne charge pas.</span>
          <span className="text-sm text-texte-2">Graphiques et casier sont indisponibles. Série et assiduité restent sur l'accueil.</span>
          <Button variant="secondary" onClick={() => setConditions({ error: false })}>
            Réessayer
          </Button>
        </div>
      ) : !weeks.some((w) => w.held + w.failed) ? (
        <div className="flex flex-col gap-4 py-6">
          <span className="affiche text-[46px]">Rien à analyser. Reviens après ta première séance.</span>
          <span className="text-texte-2">Ici : ton assiduité, tes semaines en barres, et le casier de tes excuses.</span>
          <Button onClick={() => (st.next ? openSheet({ kind: "fiche", id: st.next.id }) : navigate("/seances"))}>Voir ma prochaine séance</Button>
        </div>
      ) : (
        <>
          <div className="flex gap-1.5" role="tablist" aria-label="Ce que tu regardes">
            {TABS.map(([k, l]) => (
              <button key={k} type="button" role="tab" aria-selected={tab === k} className="chip flex-auto px-2 text-[13px] aria-selected:border-texte aria-selected:bg-texte aria-selected:text-fond" onClick={() => setTab(k)}>
                {l}
              </button>
            ))}
          </div>
          {tab !== "corps" && (
            <Chips
              small
              items={[
                { key: "4", label: "4 sem." },
                { key: "8", label: "8 sem." },
                { key: "6m", label: "6 mois" },
                { key: "all", label: "Tout" },
              ]}
              value={period}
              onChange={(v) => setPeriod(v as Period)}
            />
          )}
          <div className="grid gap-7 lg:grid-cols-2 lg:gap-x-14">
            {tab === "assiduite" && (
              <>
                <Indicators weeks={weeks} />
                <Bars weeks={weeks} key={`b${period}`} />
                <Evolution weeks={weeks} key={`l${period}`} />
                <MonthCalendar />
                <button type="button" onClick={() => navigate("/bilan-hebdo")} className="flex w-full items-center gap-3 self-start rounded-carte border border-bordure bg-surface-1 p-4 text-left">
                  <span className="flex flex-1 flex-col gap-1">
                    <span className="libelle">Bilan du dimanche</span>
                    <span className="affiche text-[28px]">
                      Semaine {isoWeek(recap.weekStart)} : {recap.goal ? `${recap.held} sur ${recap.goal}` : "repos"}.
                    </span>
                    <span className="text-[13px] text-texte-2">Quatre panneaux, un verdict, un engagement.</span>
                  </span>
                  <ChevronRight size={20} aria-hidden="true" />
                </button>
              </>
            )}
            {tab === "excuses" && (
              <>
                <LockerCard weeks={weeks} period={period} />
                <ByWeekday weeks={weeks} />
              </>
            )}
            {tab === "corps" && (
              <>
                <Muscles />
                <Progression />
              </>
            )}
            {tab === "seances" && <SessionList weeks={weeks} key={`s${period}`} />}
          </div>
        </>
      )}
    </div>
  );
}

type Weeks = ReturnType<typeof periodWeeks>;

function Indicators({ weeks }: { weeks: Weeks }) {
  const sessions = useApp((s) => s.sessions);
  const st = useStats();
  const k = kpis(sessions, weeks);
  const all = periodWeeks(sessions, calendarOf(useApp.getState()), useApp.getState().now, "all");
  const allHeld = kpis(sessions, all).held;
  const pct = k.rate === null ? null : Math.round(k.rate);
  const rows: [string, string | number, string?][] = [
    ["Prévues", k.planned],
    ["Effectuées", k.held],
    ["Manquées", k.missed, k.missed ? "text-echec" : ""],
    ["Abandonnées", k.abandoned, k.abandoned ? "text-echec" : ""],
    ["Reportées", k.reported, k.reported ? "text-tension" : ""],
    ["Excusées", k.excused],
    ["Par semaine", formatDecimal(k.perWeek)],
    ["Meilleure série", `${st.record.weeks} sem.`],
  ];
  return (
    <section className="flex flex-col gap-2" aria-label="Indicateurs">
      <div className="flex items-end justify-between gap-3">
        <div className="flex flex-col gap-0.5">
          <span className="libelle">Assiduité</span>
          <span className={cn("affiche text-[88px]", pct === null ? "" : TONE_TEXT[rateTone(pct)])}>{pct === null ? "—" : formatPercent(pct)}</span>
        </div>
        <span className="max-w-[150px] pb-2.5 text-right text-[13px] text-texte-2">
          {plural(k.held, "tenue", "tenues")} sur {plural(k.counted, "comptabilisée", "comptabilisées")}. {k.to >= instantDate(useApp.getState().now) ? "Semaine en cours." : `Semaines complètes, jusqu'au ${endDot(formatDate(k.to))}`}
        </span>
      </div>
      <dl className="m-0 grid grid-cols-2 gap-x-5">
        {rows.map(([l, v, c]) => (
          <div key={l} className="flex items-baseline justify-between gap-2 border-b border-bordure py-[9px]">
            <dt className="text-sm text-texte-2">{l}</dt>
            <dd className={cn("affiche m-0 text-2xl whitespace-nowrap", c)}>{v}</dd>
          </div>
        ))}
      </dl>
      <span className="text-[13px] text-texte-2">
        Depuis l'inscription : {plural(allHeld, "séance", "séances")} en {plural(all.length, "semaine", "semaines")}. Meilleure série : {plural(st.record.weeks, "semaine", "semaines")}
        {st.record.from && st.record.to ? `, du ${formatDayMonth(st.record.from)} au ${endDot(formatDayMonth(st.record.to))}` : "."}
      </span>
    </section>
  );
}

function Bars({ weeks }: { weeks: Weeks }) {
  const [sel, setSel] = useState(weeks.length - 1);
  // L'objectif en vigueur sur la période, et une échelle qui tient dans la hauteur du graphique.
  const goal = Math.max(...weeks.map((w) => w.goal), 1);
  const scale = Math.min(30, Math.floor(108 / Math.max(goal, ...weeks.map((w) => w.held + w.failed + w.excused))));
  const w = weeks[sel]!;
  const read = `${w.label} · ${formatDate(w.weekStart)} : ${
    w.paused ? "pause" : `${plural(w.held, "tenue", "tenues")}, ${plural(w.failed, "ratée", "ratées")}${w.excused ? `, ${plural(w.excused, "excusée", "excusées")}` : ""}`
  }`;
  const total = weeks.reduce((n, x) => n + x.held, 0);
  return (
    <section className="flex flex-col gap-2.5">
      <h2 className="libelle m-0">Séances par semaine</h2>
      <div role="group" aria-label={`Séances par semaine, objectif ${goal}. ${total} tenues sur ${plural(weeks.length, "semaine", "semaines")}.`} className="relative h-[122px]">
        <div className="absolute inset-x-0 border-t border-dashed border-texte" style={{ bottom: goal * scale }} />
        <span className="absolute right-0 text-xs" style={{ bottom: goal * scale + 4 }}>
          objectif {goal}
        </span>
        <div className="absolute inset-0 flex items-end gap-0.5">
          {weeks.map((x, i) => (
            <button
              key={x.weekStart}
              type="button"
              onClick={() => setSel(i)}
              aria-label={`Semaine ${x.label.slice(1)}${x.paused ? ", pause" : `, ${plural(x.held, "tenue", "tenues")}, ${plural(x.failed, "ratée", "ratées")}`}`}
              aria-pressed={i === sel}
              className={cn("flex h-[122px] flex-1 flex-col-reverse gap-0.5", i === sel ? "opacity-100" : "opacity-50")}
            >
              {x.held > 0 && <span className="block rounded bg-accent" style={{ height: x.held * scale - 2 }} />}
              {x.failed > 0 && <span className="block rounded bg-echec" style={{ height: x.failed * scale - 2 }} />}
              {x.excused > 0 && <span className="hatch block rounded" style={{ height: x.excused * scale - 2 }} />}
              {x.paused && <span className="hatch block h-2.5 rounded" />}
            </button>
          ))}
        </div>
      </div>
      <div className="flex justify-between text-xs text-texte-2">
        <span>
          {weeks[0]!.label} · {formatDate(weeks[0]!.weekStart)}
        </span>
        <span>{weeks.at(-1)!.label}</span>
      </div>
      <Nav label="Semaine" read={read} onPrev={() => setSel(Math.max(0, sel - 1))} onNext={() => setSel(Math.min(weeks.length - 1, sel + 1))} prevOff={sel === 0} nextOff={sel === weeks.length - 1} />
    </section>
  );
}

function LineChart({ points, aria, height = 120, bands = true, highlight }: { points: { y: number; tone: "accent" | "tension" | "echec" | "texte" }[]; aria: string; height?: number; bands?: boolean; highlight: number }) {
  const W = 350;
  const n = points.length;
  const xy = points.map((p, i) => ({ x: n === 1 ? W / 2 : Math.round(12 + (i * (W - 24)) / (n - 1)), y: p.y }));
  /** L'étiquette d'un repère passe à gauche quand la courbe traverse sa place à droite, et pas à gauche. */
  const side = (top: number) => {
    const crossed = (list: typeof xy) => list.some((p) => p.y > top - 4 && p.y < top + 20);
    return crossed(xy.filter((p) => p.x > W * 0.68)) && !crossed(xy.filter((p) => p.x < W * 0.32)) ? "left-0" : "right-0";
  };
  return (
    <div className="relative w-full" style={{ height }}>
      {bands && (
        <>
          <div className="absolute inset-x-0 top-[31px] border-t border-bordure" />
          <span className={cn("absolute top-[14px] text-xs text-texte-2", side(14))}>85 % · régulier</span>
          <div className="absolute inset-x-0 top-[67px] border-t border-bordure" />
          <span className={cn("absolute top-[70px] text-xs text-texte-2", side(70))}>60 % · fragile</span>
        </>
      )}
      <svg width="100%" height={height} viewBox={`0 0 ${W} ${height}`} preserveAspectRatio="none" role="img" aria-label={aria} className="absolute inset-0 overflow-visible">
        <polyline points={xy.map((p) => `${p.x},${p.y}`).join(" ")} fill="none" stroke="var(--texte)" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
      </svg>
      {/* Hors du dessin, qui s'étire avec la largeur : les points restent ronds sur ordinateur. */}
      {xy.map((p, i) => {
        const d = i === highlight ? 12 : n > 14 ? 5 : 8;
        return (
          <span
            key={i}
            aria-hidden="true"
            className="absolute rounded-full outline-[1.5px] outline-fond"
            style={{ left: `${(p.x / W) * 100}%`, top: p.y, width: d, height: d, marginLeft: -d / 2, marginTop: -d / 2, background: points[i]!.tone === "texte" ? "var(--texte)" : TONE_FILL[points[i]!.tone] }}
          />
        );
      })}
    </div>
  );
}

function Evolution({ weeks }: { weeks: Weeks }) {
  const state = useApp();
  const [mode, setMode] = useState<"sem" | "mois">("sem");
  const pts =
    mode === "sem"
      ? rollingAttendance(state.sessions, calendarOf(state), state.now, weeks).map((p) => ({ label: p.label, pct: p.pct, suf: " sur 4 semaines glissantes" }))
      : monthlyAttendance(state.sessions, weeks).map((m) => ({ label: capitalize(MONTH_LONG[m.month]!), pct: m.pct, suf: " sur le mois" }));
  const [sel, setSel] = useState<number | null>(null);
  const i = sel !== null && sel < pts.length ? sel : pts.length - 1;
  if (!pts.length) return null;
  return (
    <section className="flex flex-col gap-2.5">
      <div className="flex items-center justify-between gap-2">
        <h2 className="libelle m-0">Évolution de l'assiduité</h2>
        <Chips
          small
          items={[
            { key: "sem", label: "Semaine" },
            { key: "mois", label: "Mois" },
          ]}
          value={mode}
          onChange={(v) => {
            setMode(v as "sem" | "mois");
            setSel(null);
          }}
        />
      </div>
      <LineChart
        points={pts.map((p) => ({ y: Math.round(10 + ((100 - Math.max(30, p.pct)) / 70) * 100), tone: rateTone(p.pct) }))}
        highlight={i}
        aria={`Évolution de l'assiduité, de ${pts[0]!.pct} % à ${pts.at(-1)!.pct} %.`}
      />
      <Nav label="Point" read={`${pts[i]!.label} : ${pts[i]!.pct} %${pts[i]!.suf}`} onPrev={() => setSel(Math.max(0, i - 1))} onNext={() => setSel(Math.min(pts.length - 1, i + 1))} prevOff={i === 0} nextOff={i === pts.length - 1} />
    </section>
  );
}

function ByWeekday({ weeks }: { weeks: Weeks }) {
  const sessions = useApp((s) => s.sessions);
  const program = useApp((s) => s.program);
  const from = weeks[0]!.weekStart;
  const to = addDays(weeks.at(-1)!.weekStart, 6);
  const rows = heldOnPlannedDay(sessions, from, to, program.map((p) => p.weekday)).filter((r) => r.total);
  if (!rows.length) return null;
  const worst = rows.slice().sort((a, b) => a.held / a.total - b.held / b.total)[0]!;
  return (
    <section className="flex flex-col gap-2.5">
      <h2 className="libelle m-0">Tenues le jour prévu</h2>
      {rows.map((r) => {
        const pct = Math.round((r.held / r.total) * 100);
        const tone = rateTone(pct);
        return (
          <div key={r.weekday} className="flex flex-col gap-1">
            <div className="flex items-baseline justify-between">
              <span className="font-semibold">{capitalize(DAY_LONG[r.weekday]!)}</span>
              <span className="text-sm">
                <span className={cn("affiche text-2xl", TONE_TEXT[tone])}>
                  {r.held} sur {r.total}
                </span>{" "}
                · {formatPercent(pct)}
              </span>
            </div>
            <div className="h-3.5 overflow-hidden rounded bg-surface-2" role="img" aria-label={`${DAY_LONG[r.weekday]} : ${r.held} sur ${r.total}, ${pct} %`}>
              <div className="h-3.5 rounded" style={{ width: `${pct}%`, background: TONE_FILL[tone] }} />
            </div>
          </div>
        );
      })}
      <span className="text-[13px] text-texte-2">
        Le {DAY_LONG[worst.weekday]} tient le moins bien : {worst.held} sur {worst.total} le jour prévu.
      </span>
    </section>
  );
}

function MonthCalendar() {
  const state = useApp();
  const today = instantDate(state.now);
  const [offset, setOffset] = useState(0);
  const y0 = Number(today.slice(0, 4));
  const m0 = Number(today.slice(5, 7)) - 1 + offset;
  const year = y0 + Math.floor(m0 / 12);
  const month = ((m0 % 12) + 12) % 12;
  const first = `${year}-${String(month + 1).padStart(2, "0")}-01`;
  const days = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  const signup = state.profile.signupDate;
  const minOffset = (Number(signup.slice(0, 4)) - y0) * 12 + Number(signup.slice(5, 7)) - Number(today.slice(5, 7));
  const pick = (date: string): Session | null => {
    const l = state.sessions.filter((s) => s.date === date);
    return l.find((s) => s.status !== "reportee") ?? l[0] ?? null;
  };
  return (
    <section className="flex flex-col gap-2.5">
      <div className="flex items-center gap-2">
        <h2 className="libelle m-0 flex-1">
          Calendrier · {MONTH_LONG[month]} {year}
        </h2>
        <button type="button" aria-label="Mois précédent" disabled={offset <= minOffset} onClick={() => setOffset(offset - 1)} className="flex size-11 items-center justify-center rounded-full border border-contour disabled:opacity-35">
          <ChevronLeft size={18} aria-hidden="true" />
        </button>
        <button type="button" aria-label="Mois suivant" disabled={offset >= 0} onClick={() => setOffset(offset + 1)} className="flex size-11 items-center justify-center rounded-full border border-contour disabled:opacity-35">
          <ChevronRight size={18} aria-hidden="true" />
        </button>
      </div>
      <div className="grid grid-cols-7 gap-1 text-center" aria-hidden="true">
        {["L", "M", "M", "J", "V", "S", "D"].map((d, i) => (
          <span key={i} className="libelle">
            {d}
          </span>
        ))}
      </div>
      <div className="grid grid-cols-7 gap-1">
        {Array.from({ length: weekday(first) }, (_, i) => (
          <span key={`v${i}`} />
        ))}
        {Array.from({ length: days }, (_, i) => {
          const date = addDays(first, i);
          const z = pick(date);
          const cls = !z
            ? "border-transparent text-texte-2"
            : z.status === "terminee"
              ? "border-accent bg-accent text-sur-accent"
              : z.status === "manquee" || z.status === "abandonnee"
                ? "border-echec bg-echec text-sur-accent"
                : z.status === "excusee"
                  ? "hatch border-neutre text-texte"
                  : z.status === "reportee"
                    ? "border-dashed border-tension text-texte-2"
                    : "border-neutre text-texte";
          return (
            <button
              key={date}
              type="button"
              disabled={!z}
              onClick={() => z && openSheet({ kind: "fiche", id: z.id })}
              aria-label={`${formatDate(date)}, ${z ? statusMeta(z.status).label : "aucune séance"}`}
              className={cn("flex h-[46px] flex-col items-center justify-center gap-px rounded-[10px] border-2", cls)}
            >
              <span className="affiche text-[17px]">{i + 1}</span>
              {z && <StatusIconGlyph status={z.status} size={12} />}
            </button>
          );
        })}
      </div>
    </section>
  );
}

function LockerCard({ weeks, period }: { weeks: Weeks; period: Period }) {
  const sessions = useApp((s) => s.sessions);
  const locker = periodLocker(sessions, weeks, period);
  const verdict = lockerVerdict(locker);
  return (
    <section className="flex flex-col gap-1 rounded-[4px] bg-surface-2 px-4 py-[18px]">
      <span className="libelle">Relevé · {period === "4" ? "4 dernières semaines" : period === "8" ? "8 dernières semaines" : "depuis l'inscription"}</span>
      <h2 className="affiche m-0 mb-1.5 text-[40px]">Mes excuses récurrentes</h2>
      {!locker.total && <span className="py-2.5">Aucune excuse au casier. On verra combien de temps ça dure.</span>}
      {locker.rows.map((r, i) => (
        <button
          key={r.reason}
          type="button"
          className="row flex w-full flex-col gap-1 border-t border-dashed border-contour py-3 text-left"
          onClick={() => openSheet({ kind: "casier", reason: r.reason, from: weeks[0]!.weekStart, period })}
          aria-label={`${r.reason} : ${r.count} fois. Voir les séances.`}
        >
          <span className="flex w-full items-center gap-2.5">
            <span className="flex-1 font-semibold">{r.reason}</span>
            <Sticks n={r.count} tall />
            <span className={cn("affiche w-[30px] text-right text-[40px]", i === 0 ? "text-tension" : "text-texte")}>{r.count}</span>
          </span>
          <span className="text-[13px] text-texte-2">
            Dernière : {formatDate(r.lastDate)}
            {r.worstWeekday !== null ? ` · surtout le ${DAY_LONG[r.worstWeekday]}` : ""}
          </span>
        </button>
      ))}
      {verdict && (
        <div className="mt-1 flex flex-col gap-1 border-t-2 border-texte pt-3">
          <span className="libelle">Lecture du coach</span>
          <span className="affiche text-[28px] text-tension">{verdict}</span>
        </div>
      )}
    </section>
  );
}

function Muscles() {
  const state = useApp();
  const today = instantDate(state.now);
  const monday = weekStart(today);
  const thisWeek = state.sessions.filter((s) => s.status === "terminee" && s.date >= monday);
  const [mode, setMode] = useState<"cur" | "prev">(thisWeek.length ? "cur" : "prev");
  const prevMonday = addDays(monday, -7);
  const list = mode === "cur" ? thisWeek : state.sessions.filter((s) => s.status === "terminee" && s.date >= prevMonday && s.date < monday);
  const counts: Record<string, number> = {};
  for (const s of list) {
    const items = s.plan?.items ?? state.templates.find((t) => t.id === s.templateId)?.items ?? [];
    const c = muscleCounts(items, state.exercises, s.plan ? s.log : undefined);
    for (const [k, v] of Object.entries(c)) counts[k] = (counts[k] ?? 0) + v;
  }
  const max = Math.max(1, ...Object.values(counts));
  const rows = MUSCLES.filter((m) => m !== "Cardio")
    .map((m) => ({ m, n: counts[m] ?? 0 }))
    .sort((a, b) => b.n - a.n);
  const forgot = rows.filter((r) => !r.n && !SMALL_MUSCLES.includes(r.m)).map((r) => r.m.toLowerCase());
  const line =
    mode === "cur" && !thisWeek.length
      ? "Rien encore cette semaine. Ta prochaine séance ouvre le compteur."
      : forgot.length
        ? `Rien pour : ${forgot.slice(0, 4).join(", ")}${forgot.length > 4 ? ", et le reste" : ""}.`
        : "Rien d'oublié. Tout le corps y est passé.";
  const label = (n: number) => (n ? `${Math.max(1, Math.round(n))} ${Math.round(n) > 1 ? "séries" : "série"}` : "rien");
  return (
    <section className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-2">
        <h2 className="libelle m-0">Muscles travaillés</h2>
        <Chips
          small
          items={[
            { key: "cur", label: "Cette semaine" },
            { key: "prev", label: `S${isoWeek(prevMonday)}` },
          ]}
          value={mode}
          onChange={(v) => setMode(v as "cur" | "prev")}
        />
      </div>
      <div className="flex items-start gap-3.5">
        <BodyMap counts={counts} width={150} label={`Carte du corps : ${rows.filter((r) => r.n).map((r) => `${r.m} ${label(r.n)}`).join(", ") || "rien"}.`} />
        <div className="flex min-w-0 flex-1 flex-col gap-1.5">
          {rows.slice(0, 6).map((r) => (
            <div key={r.m} className="flex flex-col gap-0.5">
              <div className="flex justify-between gap-1.5 text-[13px]">
                <span className="font-semibold">{r.m}</span>
                <span className="text-texte-2">{label(r.n)}</span>
              </div>
              <div className="h-1.5 overflow-hidden rounded-[3px] bg-surface-2">
                <div className="h-1.5 rounded-[3px] bg-accent" style={{ width: `${Math.round((r.n / max) * 100)}%` }} />
              </div>
            </div>
          ))}
        </div>
      </div>
      <span className="affiche text-2xl">{line}</span>
    </section>
  );
}

const OTHERS = "autres";

function Progression() {
  const state = useApp();
  const [tpl, setTpl] = useState(state.templates[0]?.id ?? "");
  const [ex, setEx] = useState<string | null>(null);
  const [sel, setSel] = useState<number | null>(null);
  const monday = weekStart(instantDate(state.now));
  const loads = weeklyLoads(state);
  // Les exercices joués hors de toute séance type (ajoutés, remplacés) ont leur propre choix : « Autres ».
  const inTemplates = new Set(state.templates.flatMap((x) => x.items.map((i) => i.exerciseId)));
  const others = Object.keys(loads).filter((x) => !inTemplates.has(x) && loads[x]!.some((w) => w > 0));
  // Au poids du corps, il n'y a pas de charge à suivre : pas de courbe plate à zéro.
  const hasLoad = (x: string) => !!loads[x] && loadSeries(x, loads, state.sessions, monday, exerciseOf(x, state.exercises).assisted).some((w) => w > 0);
  const t = tpl === OTHERS ? null : (state.templates.find((x) => x.id === tpl) ?? state.templates[0]);
  const ids = (t ? t.items.map((i) => i.exerciseId) : others).filter((id, k, a) => a.indexOf(id) === k && hasLoad(id));
  const id = ex && ids.includes(ex) ? ex : ids[0];
  const e = id ? exerciseOf(id, state.exercises) : null;
  const series = id ? loadSeries(id, loads, state.sessions, monday, e?.assisted) : [];
  const trend = e ? loadTrend(e, series) : null;
  const oneRm = id ? bestEstimated1RM(state.sessions, state.exercises, id) : null;
  const min = Math.min(...series);
  const max = Math.max(...series);
  const i = sel !== null && sel < series.length ? sel : series.length - 1;
  const first = isoWeek(addDays(monday, -7 * (loads[id ?? ""]?.length ?? 8)));
  return (
    <section className="flex flex-col gap-3">
      <h2 className="libelle m-0">Progression · 8 semaines</h2>
      <Chips
        small
        items={[...state.templates.map((x) => ({ key: x.id, label: x.name })), ...(others.length ? [{ key: OTHERS, label: "Autres" }] : [])]}
        value={t?.id ?? OTHERS}
        onChange={(v) => {
          setTpl(v);
          setEx(null);
          setSel(null);
        }}
      />
      {!ids.length || !e ? (
        <span className="text-sm text-texte-2">Aucune charge suivie dans cette séance type. Tiens-la une fois, et la courbe démarre.</span>
      ) : (
        <div className="flex flex-col gap-2.5">
          <div className="flex items-center gap-3">
            <ExerciseMedia exercise={e} width={84} />
            <div className="flex min-w-0 flex-1 flex-col gap-0.5">
              <span className="font-semibold">{e.name}</span>
              <span className="affiche text-[40px] text-accent">{loadText(e, series.at(-1)!)}</span>
              <span className="text-[13px] text-texte-2">
                {capitalize(trend!.text)} depuis S{first} · {e.assisted ? "le moins d'aide" : "meilleure charge"} : <span className="whitespace-nowrap">{loadText(e, hardestOf(e, series))}</span>
                {oneRm ? ` · 1RM estimé : ${kg(oneRm)}` : ""}
              </span>
            </div>
          </div>
          <LineChart
            height={100}
            bands={false}
            highlight={i}
            points={series.map((v, k) => ({ y: Math.round(88 - ((v - min) / Math.max(1, max - min)) * 76), tone: k === series.length - 1 ? "accent" : "texte" }))}
            aria={`Charge sur ${e.name} : de ${loadText(e, series[0]!)} à ${loadText(e, series.at(-1)!)}.`}
          />
          <Nav
            label="Semaine"
            read={`S${first + i} : ${loadText(e, series[i]!)}${i === (loads[id!]?.length ?? 8) ? " · cette semaine" : ""}`}
            onPrev={() => setSel(Math.max(0, i - 1))}
            onNext={() => setSel(Math.min(series.length - 1, i + 1))}
            prevOff={i === 0}
            nextOff={i === series.length - 1}
          />
          <Button variant="secondary" onClick={() => openSheet({ kind: "exo", exerciseId: e.id })}>
            Records et séances
          </Button>
          <div className="flex flex-col">
            {ids.map((x) => {
              const xe = exerciseOf(x, state.exercises);
              const s = loadSeries(x, loads, state.sessions, monday, xe.assisted);
              const d = loadTrend(xe, s);
              return (
                <button
                  key={x}
                  type="button"
                  aria-pressed={x === id}
                  onClick={() => {
                    setEx(x);
                    setSel(null);
                  }}
                  className={cn("row flex min-h-14 w-full items-center gap-2.5 rounded-bouton px-2 py-1.5 text-left", x === id ? "bg-surface-2" : "")}
                >
                  <ExerciseMedia exercise={xe} width={46} />
                  <span className="min-w-0 flex-1 text-[15px] font-semibold">{xe.name}</span>
                  <span className="affiche text-xl whitespace-nowrap">{s.at(-1) ? kg(s.at(-1)!) : loadText(xe, 0)}</span>
                  <span className={cn("w-[62px] text-right text-[13px] whitespace-nowrap", d.better ? "text-accent" : "text-texte-2")}>{d.text}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
}

function SessionList({ weeks }: { weeks: Weeks }) {
  const sessions = useApp((s) => s.sessions);
  const now = useApp((s) => s.now);
  const [filter, setFilter] = useState<ListFilter>("all");
  const [more, setMore] = useState(12);
  const from = weeks[0]!.weekStart;
  const all = periodSessions(sessions, from, instantDate(now), filter).filter((s) => s.date < instantDate(now) || s.status !== "prevue");
  return (
    <section className="flex flex-col gap-2.5">
      <h2 className="libelle m-0">Séances · {all.length} sur la période</h2>
      <Chips
        small
        items={[
          { key: "all", label: "Toutes" },
          { key: "terminee", label: "Terminées" },
          { key: "manquee", label: "Manquées" },
          { key: "abandonnee", label: "Abandonnées" },
          { key: "reportee", label: "Reportées" },
          { key: "excusee", label: "Excusées" },
        ]}
        value={filter}
        onChange={(v) => {
          setFilter(v as ListFilter);
          setMore(12);
        }}
      />
      {!all.length && <span className="py-2 text-sm text-texte-2">Aucune séance avec ce statut sur la période.</span>}
      <div className="flex flex-col">
        {all.slice(0, more).map((s) => (
          <button key={s.id} type="button" className="row flex min-h-[60px] w-full items-center gap-2.5 border-b border-bordure py-2 text-left" onClick={() => openSheet({ kind: "fiche", id: s.id })}>
            <span className="flex min-w-0 flex-1 flex-col gap-px">
              <span className="font-semibold">
                {capitalize(formatDate(s.date))} · {formatTime(s.time)}
              </span>
              <span className="text-[13px] text-texte-2">{sessionLine(s, sessions)}</span>
            </span>
            <StatusBadge status={s.status} />
          </button>
        ))}
      </div>
      {all.length > more && (
        <Button variant="secondary" onClick={() => setMore(more + 12)}>
          Afficher {Math.min(12, all.length - more)} de plus
        </Button>
      )}
    </section>
  );
}
