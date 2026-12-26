import { useEffect, useRef, useState } from "react";
import { weekday } from "@/domain/dates";
import { capitalize, DAY_SHORT, formatDate, formatTime } from "@/domain/format";
import { statusMeta } from "@/domain/status";
import type { Session } from "@/domain/types";
import { cn } from "@/lib/utils";
import { StatusIconGlyph } from "./StatusBadge";

const DAY_CAPS = ["LUN", "MAR", "MER", "JEU", "VEN", "SAM", "DIM"];

/** Apparence de chaque case : couleur, icône et libellé du statut, plus une forme propre (pleine, pointillés, hachures). */
function caseStyle(s: Session) {
  const m = statusMeta(s.status);
  const border = { neutre: "border-neutre", accent: "border-accent", tension: "border-tension", echec: "border-echec" }[m.tone];
  const icon = { neutre: "text-neutre", accent: "text-accent", tension: "text-tension", echec: "text-echec" }[m.tone];
  switch (m.weekCase) {
    case "pleine":
      return s.status === "terminee"
        ? { box: "border-accent bg-accent text-sur-accent bg-[linear-gradient(var(--accent),var(--accent))] bg-bottom bg-no-repeat", icon: "text-sur-accent" }
        : { box: "border-echec bg-echec text-sur-accent", icon: "text-sur-accent" };
    case "pointilles":
      return { box: `${border} border-dashed text-texte-2`, icon };
    case "hachuree":
      return { box: `${border} hatch text-texte`, icon };
    case "contour-anime":
      return { box: `${border} case-pulse text-texte`, icon };
    default:
      return { box: `${m.tone === "neutre" ? "border-transparent bg-surface-1" : `${border} bg-surface-1`} text-texte`, icon };
  }
}

/**
 * La semaine en cases : chaque séance est une case physique. Une case tenue se remplit de bleu,
 * avec une animation brève la première fois qu'elle passe en Terminée.
 */
/** Sans `onOpen`, les cases ne se touchent pas : ce ne sont pas des boutons (bilan de la semaine). */
export function WeekCases({ sessions, today, onOpen }: { sessions: Session[]; today: string; onOpen?: (s: Session) => void }) {
  const showLabel = sessions.length <= 4;
  const seen = useRef<Map<string, string>>(new Map());
  const [filling, setFilling] = useState<Set<string>>(new Set());

  useEffect(() => {
    const next = new Set<string>();
    for (const s of sessions) {
      const prev = seen.current.get(s.id);
      if (prev && prev !== "terminee" && s.status === "terminee") next.add(s.id);
      seen.current.set(s.id, s.status);
    }
    if (next.size) setFilling(next);
  }, [sessions]);

  return (
    <div className="flex gap-2">
      {sessions.map((s) => {
        const st = caseStyle(s);
        const isToday = s.date === today;
        const label = s.status === "reportee" && s.reportedTo ? `→ ${DAY_SHORT[weekday(s.reportedTo.date)]}` : statusMeta(s.status).label;
        const Case = onOpen ? "button" : "div";
        return (
          <div key={s.id} className="flex min-w-0 flex-1 flex-col gap-[5px]">
            <Case
              {...(onOpen ? { type: "button" as const, onClick: () => onOpen(s) } : { role: "img" })}
              aria-label={`${capitalize(formatDate(s.date))}, ${formatTime(s.time)}, ${statusMeta(s.status).label}${isToday ? ", aujourd'hui" : ""}`}
              className={cn(
                "flex h-[84px] flex-col justify-between rounded-bouton border-2 px-[9px] py-2 text-left",
                st.box,
                filling.has(s.id) && "case-fill",
              )}
            >
              <span className="flex items-center justify-between">
                <span className="affiche text-[17px]">{DAY_CAPS[weekday(s.date)]}</span>
                <StatusIconGlyph status={s.status} size={17} className={st.icon} />
              </span>
              <span className="affiche text-[30px]">{Number(s.date.slice(8))}</span>
              <span className="truncate text-xs font-semibold">{showLabel ? label : ""}</span>
            </Case>
            <div className={cn("h-[3px] rounded-sm", isToday ? "bg-texte" : "bg-transparent")} />
          </div>
        );
      })}
    </div>
  );
}
