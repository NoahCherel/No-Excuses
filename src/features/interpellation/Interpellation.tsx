import { CircleCheck, Minus, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { confirmedLine, notificationFor, notificationForPhase } from "@/coach/lines";
import { Badge } from "@/components/Badge";
import { StatusBadge, statusIcon } from "@/components/StatusBadge";
import { Button } from "@/components/ui/button";
import { instant, instantDate, minutesBetween } from "@/domain/dates";
import { formatDate, formatDuration, formatTime } from "@/domain/format";
import { statusMeta } from "@/domain/status";
import { currentSession, reminderPhase } from "@/domain/today";
import { cn } from "@/lib/utils";
import { confirmGo, markNotDone, openSheet, useApp } from "@/store/app";

/**
 * Écran d'interpellation, ouvert depuis une notification : plein écran, sans barre, une croix pour l'accueil.
 * La réponse tient en un geste (les notifications iOS ne portent pas de boutons).
 */
export function Interpellation() {
  const navigate = useNavigate();
  const now = useApp((s) => s.now);
  const sessions = useApp((s) => s.sessions);
  const duration = useApp((s) => s.profile.durationMin);
  const tone = useApp((s) => s.notifications.tone ?? s.coach.tone);
  const [done, setDone] = useState(false);
  const c = currentSession(sessions, instantDate(now));
  const home = () => navigate("/");

  // Une réponse donnée par une feuille (report, abandon, excuse, bilan) ramène à l'accueil.
  const opened = useRef(c?.status);
  useEffect(() => {
    if (!done && c && opened.current && c.status !== opened.current && c.status !== "confirmee") navigate("/");
  }, [c, done, navigate]);

  useEffect(() => {
    if (!done) return;
    const t = setTimeout(() => navigate("/"), 1900);
    return () => clearTimeout(t);
  }, [done, navigate]);

  const when = c ? `${formatDate(c.date)} · ${formatTime(c.time)}` : formatDate(instantDate(now));
  let view: {
    badge: React.ReactNode;
    title: string;
    sub: string;
    tone: string;
    fig: string;
    cap: string;
    actions?: { primary: [string, () => void]; s1: [string, () => void]; s2?: [string, () => void] };
    stale?: boolean;
  };

  if (done && c) {
    view = {
      badge: <Badge icon={CircleCheck} label="Confirmée" tone="accent" />,
      title: "Noté.",
      sub: confirmedLine(c, duration).replace(/^Noté\. /, ""),
      tone: "text-accent",
      fig: formatTime(c.time),
      cap: "Confirmée · retour à l'accueil",
    };
  } else if (c && c.status === "prevue") {
    const start = instant(c.date, c.time);
    const started = now >= start;
    const n = notificationForPhase(Math.max(1, reminderPhase(c, now, duration)) as 1, c, now, tone, duration);
    view = {
      badge: <Badge icon={statusIcon("prevue")} label={started ? "Séance commencée" : "Prévue · relance"} tone="tension" />,
      title: n.title,
      sub: n.body,
      tone: "text-tension",
      fig: formatDuration(Math.abs(minutesBetween(now, start))),
      cap: started ? "depuis le début de ta séance" : "avant ta séance",
      actions: {
        primary: [
          started ? "J'y vais maintenant" : "J'y vais",
          () => {
            confirmGo(c.id);
            setDone(true);
          },
        ],
        s1: ["Je reporte", () => openSheet({ kind: (c.reportCount ?? 0) >= 2 ? "reportMax" : "report", id: c.id })],
        s2: ["Je n'irai pas", () => openSheet({ kind: "nope", id: c.id })],
      },
    };
  } else if (c && c.status === "a_valider") {
    const bilan = notificationFor("bilan", c, now, tone);
    view = {
      badge: <StatusBadge status="a_valider" />,
      title: bilan.title,
      sub: bilan.body,
      tone: "text-tension",
      fig: formatTime(c.time),
      cap: "créneau passé, pas de bilan",
      actions: {
        primary: ["Je l'ai faite", () => openSheet({ kind: "bilan", id: c.id, proof: "apres" })],
        s1: ["Je n'y suis pas allé", () => markNotDone(c.id)],
      },
    };
  } else {
    view = {
      badge: c ? <StatusBadge status={c.status} /> : <Badge icon={Minus} label="Rien à traiter" tone="neutre" />,
      title: "Déjà réglé.",
      sub: c ? `Cette séance est ${statusMeta(c.status).label.toLowerCase()}. Rien à faire ici.` : "Aucune séance n'attend ta réponse.",
      tone: "text-texte",
      fig: c ? formatTime(c.time) : "",
      cap: c ? "notification périmée" : "",
      stale: true,
    };
  }

  return (
    <main className="anim-in mx-auto flex min-h-dvh max-w-[430px] flex-col gap-4 px-5 pt-[max(54px,env(safe-area-inset-top))] pb-[max(34px,env(safe-area-inset-bottom))] lg:my-6 lg:min-h-0 lg:rounded-[24px] lg:border lg:border-bordure lg:pt-8">
      <div className="flex items-center justify-between">
        <span className="libelle">{when}</span>
        <button type="button" aria-label="Fermer et rejoindre l'accueil" onClick={home} className="flex size-11 items-center justify-center rounded-full border border-contour">
          <X size={20} aria-hidden="true" />
        </button>
      </div>
      {view.badge}
      <h1 className={cn("affiche m-0 text-[56px] [text-wrap:balance]", view.tone)} aria-live="polite">
        {view.title}
      </h1>
      <p className="m-0 text-[17px] text-texte">{view.sub}</p>
      <div className="flex flex-1 flex-col justify-center gap-1 py-6">
        <span className="affiche text-[88px] text-texte">{view.fig}</span>
        <span className="libelle">{view.cap}</span>
      </div>
      {view.actions && (
        <div className="flex flex-col gap-2">
          <Button size="xl" onClick={view.actions.primary[1]}>
            {view.actions.primary[0]}
          </Button>
          <div className="flex gap-2">
            <Button variant="secondary" onClick={view.actions.s1[1]}>
              {view.actions.s1[0]}
            </Button>
            {view.actions.s2 && (
              <Button variant="tertiary" onClick={view.actions.s2[1]}>
                {view.actions.s2[0]}
              </Button>
            )}
          </div>
        </div>
      )}
      {view.stale && (
        <Button variant="secondary" onClick={home}>
          Retour à l'accueil
        </Button>
      )}
    </main>
  );
}
