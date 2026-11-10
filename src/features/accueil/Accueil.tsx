import { Check, ChevronDown, CircleAlert, WifiOff } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { Badge } from "@/components/Badge";
import { Button } from "@/components/ui/button";
import { WeekCases } from "@/components/WeekCases";
import { instantTime } from "@/domain/dates";
import { capitalize, DAY_LONG, formatDate, formatPercent, formatPoints, formatTime } from "@/domain/format";
import { instant, minutesBetween, weekday } from "@/domain/dates";
import type { Session } from "@/domain/types";
import { countdown } from "@/coach/lines";
import { cn } from "@/lib/utils";
import { openSheet, setConditions, useApp } from "@/store/app";
import { useStats } from "@/store/derived";
import { PlanRow } from "./PlanRow";
import { useHomeTop } from "./useHomeTop";

const TONE_LINE = { accent: "text-accent", tension: "text-tension", echec: "text-echec", neutre: "text-neutre", texte: "text-texte" } as const;

/** Accueil : réplique du coach et action du moment, semaine en cases, série et assiduité ; plus bas, le reste. */
export function Accueil() {
  const st = useStats();
  const top = useHomeTop(st);
  const navigate = useNavigate();
  const now = useApp((s) => s.now);
  const cond = useApp((s) => s.conditions);
  const perm = useApp((s) => s.notifications.permission);
  const firstDay = useApp((s) => s.firstDay);
  const pause = useApp((s) => s.pause);
  const memories = useApp((s) => s.memories);
  const commitment = useApp((s) => s.commitment);
  const firstName = useApp((s) => s.profile.firstName);
  const sessions = useApp((s) => s.sessions);

  if (cond.loading) return <HomeSkeleton />;

  const reg = st.regularity;
  const obs = memories[0];
  const regIcon = reg?.key === "regulier" ? Check : reg?.key === "fragile" ? CircleAlert : ChevronDown;
  const regTone = reg?.key === "regulier" ? "accent" : reg?.key === "fragile" ? "tension" : "echec";

  return (
    <div className="flex flex-col gap-4 px-5 pb-7 lg:grid lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] lg:items-start lg:gap-x-14 lg:px-0">
      <div className="flex min-w-0 flex-col gap-4">
        {cond.offline && (
          <div role="status" className="flex items-center gap-2.5 rounded-bouton border border-bordure bg-surface-1 px-3.5 py-2.5 text-[13px] text-texte-2">
            <WifiOff size={16} aria-hidden="true" />
            <span>Hors ligne. Tes actions partent au retour du réseau. Le coach attend aussi.</span>
          </div>
        )}
        {perm === "denied" && (
          <div role="status" className="flex flex-col gap-2 rounded-bouton border border-tension bg-surface-1 px-3.5 py-3">
            <span className="text-sm">Notifications refusées. Je ne peux pas te relancer : tout repose sur toi.</span>
            <Button variant="secondary" size="sm" onClick={() => openSheet({ kind: "notifHelp" })}>
              Réactiver dans Réglages
            </Button>
          </div>
        )}

        <div className="flex min-h-7 items-center justify-between gap-2">
          <span className="libelle">
            {formatDate(st.today)} · {formatTime(instantTime(now))}
          </span>
          <Badge {...top.badge} />
        </div>

        <h1
          className={cn("affiche m-0 transition-colors duration-[var(--duree-longue)] [text-wrap:balance]", TONE_LINE[top.tone])}
          style={{ fontSize: top.size }}
          aria-live="polite"
        >
          {top.line}
        </h1>

        <div className="flex flex-wrap items-baseline gap-3">
          <span className="affiche text-[40px] text-texte">{top.figure}</span>
          <span className="min-w-[150px] flex-1 text-[13px] text-texte-2">{top.caption}</span>
        </div>

        {!pause && <PlanRow session={st.current} />}

        <div className="flex flex-col gap-2">
          <Button onClick={top.primary.run}>{top.primary.label}</Button>
          {top.secondary && (
            <div className="flex gap-2">
              <Button variant="secondary" onClick={top.secondary.run}>
                {top.secondary.label}
              </Button>
              {top.tertiary && (
                <Button variant="tertiary" onClick={top.tertiary.run}>
                  {top.tertiary.label}
                </Button>
              )}
            </div>
          )}
        </div>

        <section aria-label={`Semaine ${st.weekNumber}`} className="mt-1 flex flex-col gap-2">
          <div className="flex items-baseline justify-between">
            <span className="libelle">Semaine {st.weekNumber}</span>
            <span className="affiche text-[28px]">
              {st.held} sur {st.goal}
            </span>
          </div>
          <WeekCases sessions={st.week} today={st.today} onOpen={(s) => openSheet({ kind: "fiche", id: s.id })} />
        </section>
      </div>

      <div className="flex min-w-0 flex-col gap-4">
        {cond.error ? (
          <div role="alert" className="flex flex-col gap-2.5 rounded-carte border border-echec bg-surface-1 p-4">
            <span className="affiche text-[28px]">Tes chiffres ne chargent pas.</span>
            <span className="text-sm text-texte-2">Série, assiduité et activités sont indisponibles. Tes boutons de séance marchent toujours.</span>
            <Button variant="secondary" onClick={() => setConditions({ error: false })}>
              Réessayer
            </Button>
          </div>
        ) : (
          <>
            <div className="flex border-y border-bordure py-3">
              <div className="flex flex-1 flex-col gap-0.5">
                <span className="libelle">Série</span>
                <span className="flex items-baseline gap-1.5">
                  <span className="affiche text-[40px]">{firstDay ? 0 : st.streak}</span>
                  <span className="text-[13px] text-texte-2">{st.streak > 1 ? "semaines" : "semaine"}</span>
                </span>
                <span className="text-[13px] text-texte-2">{firstDay ? "Elle commence cette semaine." : `Record : ${Math.max(st.record.weeks, st.streak)} semaines`}</span>
                <span className="text-xs text-texte-2">
                  {firstDay || !st.consecutive.count
                    ? "Aucune séance tenue pour l'instant"
                    : `${st.consecutive.count} séance${st.consecutive.count > 1 ? "s" : ""} d'affilée`}
                </span>
              </div>
              <div className="w-px bg-bordure" />
              <div className="flex flex-1 flex-col gap-0.5 pl-4">
                <span className="libelle">Assiduité</span>
                <span className="affiche text-[40px]">{firstDay || st.attendance8.rate === null ? "—" : formatPercent(st.attendance8.rate)}</span>
                <span className="text-[13px] text-texte-2">
                  {firstDay || st.attendance8.rate === null ? "Rien à mesurer encore." : `8 semaines${st.trend !== null ? ` · ${formatPoints(st.trend)}` : ""}`}
                </span>
                {!firstDay && reg && <Badge icon={regIcon} label={reg.label} tone={regTone} small className="mt-1" />}
              </div>
            </div>

            {st.next && !pause && (
              <button type="button" className="row flex min-h-14 items-center justify-between gap-3 py-1" onClick={() => openSheet({ kind: "fiche", id: st.next!.id })}>
                <span className="flex flex-col gap-0.5">
                  <span className="libelle">Prochaine séance</span>
                  <span className="font-semibold">
                    {capitalize(formatDate(st.next.date))} · {formatTime(st.next.time)}
                  </span>
                </span>
                <span className="text-[13px] whitespace-nowrap text-texte-2">{countdown(minutesBetween(now, instant(st.next.date, st.next.time)))}</span>
              </button>
            )}

            {!firstDay && (
              <button
                type="button"
                onClick={() => navigate("/historique")}
                aria-label={`Évolution sur 8 semaines : ${st.attendance8.held} séances tenues sur ${st.attendance8.counted} comptabilisées. Ouvrir l'historique.`}
                className="flex w-full flex-col gap-3 rounded-carte border border-bordure bg-surface-1 p-4"
              >
                <span className="flex items-baseline justify-between">
                  <span className="libelle">8 dernières semaines</span>
                  <span className="text-[13px] text-texte-2">
                    {st.attendance8.held} tenues sur {st.attendance8.counted}
                  </span>
                </span>
                <span className="flex gap-2" aria-hidden="true">
                  {st.last8.map((w) => (
                    <span key={w.label} className="flex flex-1 flex-col items-stretch gap-1">
                      <span className="flex flex-col-reverse gap-1">
                        {Array.from({ length: w.held }, (_, i) => <span key={`t${i}`} className="block h-[18px] rounded-[5px] bg-accent" />)}
                        {Array.from({ length: w.excused }, (_, i) => <span key={`e${i}`} className="hatch block h-[18px] rounded-[5px]" />)}
                        {Array.from({ length: w.failed }, (_, i) => <span key={`r${i}`} className="block h-[18px] rounded-[5px] bg-echec" />)}
                      </span>
                      <span className="mt-0.5 text-center text-xs text-texte-2">{w.label}</span>
                    </span>
                  ))}
                </span>
              </button>
            )}

            <section className="flex flex-col gap-1">
              <h2 className="libelle m-0">Activités récentes</h2>
              {!st.recent.length && <span className="py-2 text-sm text-texte-2">Aucune séance tenue. La première est ce soir.</span>}
              {st.recent.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  className="row flex min-h-[60px] w-full items-center gap-3 border-b border-bordure"
                  onClick={() => openSheet({ kind: "fiche", id: s.id })}
                >
                  <Check size={20} className="text-accent" aria-hidden="true" />
                  <span className="flex min-w-0 flex-1 flex-col gap-px">
                    <span className="font-semibold">{capitalize(formatDate(s.date))}</span>
                    <span className="text-[13px] text-texte-2">{activityLine(s, sessions)}</span>
                  </span>
                  <span className="text-[13px] whitespace-nowrap text-texte-2">{s.feel ? `${s.feel} sur 5` : ""}</span>
                </button>
              ))}
            </section>

            <div className="flex flex-col gap-2.5 rounded-carte bg-surface-2 p-4">
              <span className="libelle">Le coach a noté</span>
              <span className="affiche text-[28px]">{obs ? `${obs.text}.` : "Je ne sais encore rien de toi. Ça viendra vite."}</span>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[13px] text-texte-2">{obs ? `${obs.origin} · ${obs.category.toLowerCase()}` : "Mémoire vide"}</span>
                <Button variant="secondary" size="sm" className="w-auto" onClick={() => navigate("/coach")}>
                  En parler
                </Button>
              </div>
            </div>

            {firstDay && (
              <div className="contract flex flex-col gap-3">
                <span className="libelle">Engagement</span>
                <span className="affiche text-[28px]">« {commitment.text} »</span>
                <div className="flex items-end justify-between border-t border-bordure pt-2.5">
                  <span className="text-[13px] text-texte-2">Signé le {formatDate(commitment.signedAt)} 2026</span>
                  <span className="signature">{firstName}</span>
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}

function activityLine(s: Session, all: Session[]): string {
  const origin = s.reportedFrom ? all.find((x) => x.id === s.reportedFrom) : null;
  if (s.proof === "apres") return origin ? `Reportée depuis ${DAY_LONG[weekday(origin.date)]} · déclarée après coup` : "déclarée après coup";
  if (s.arrivedAt && s.endedAt) return `${formatTime(instantTime(s.arrivedAt))} à ${formatTime(instantTime(s.endedAt))} · validée en direct`;
  return `${formatTime(s.time)} · validée en direct`;
}

function HomeSkeleton() {
  return (
    <div aria-busy="true" aria-label="Chargement" className="flex flex-col gap-4 px-5">
      <div className="flex justify-between">
        <div className="sk h-5 w-[150px]" />
        <div className="sk h-7 w-[90px] rounded-full" />
      </div>
      <div className="sk h-[42px] w-full" />
      <div className="sk h-[42px] w-[86%]" />
      <div className="sk h-[42px] w-[60%]" />
      <div className="sk h-9 w-[46%]" />
      <div className="sk h-14 rounded-bouton" />
      <div className="flex gap-2">
        <div className="sk h-12 flex-1 rounded-bouton" />
        <div className="sk h-12 flex-1 rounded-bouton" />
      </div>
      <div className="mt-3 flex gap-2">
        <div className="sk h-[84px] flex-1 rounded-bouton" />
        <div className="sk h-[84px] flex-1 rounded-bouton" />
        <div className="sk h-[84px] flex-1 rounded-bouton" />
      </div>
    </div>
  );
}
