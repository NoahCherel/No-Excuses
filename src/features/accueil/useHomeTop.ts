import { Check, Circle, Minus, Pause, X, type LucideIcon } from "lucide-react";
import { useNavigate } from "react-router-dom";
import {
  abandonedLine,
  compromisedLine,
  confirmedLine,
  countdown,
  doneLine,
  excusedLine,
  firstDayLine,
  goalReachedLine,
  IN_PROGRESS_LINE,
  lineSize,
  missedLine,
  PAUSE_LINE,
  plannedLine,
  reportedLine,
  restLine,
  TO_VALIDATE_LINE,
} from "@/coach/lines";
import type { Tone } from "@/components/Badge";
import { statusIcon } from "@/components/StatusBadge";
import { instant, instantTime, minutesBetween, weekday } from "@/domain/dates";
import { DAY_SHORT, formatDate, formatTime } from "@/domain/format";
import { reportsInWindow } from "@/domain/reports";
import { statusMeta } from "@/domain/status";
import { correctionDeadline, homeMode, reminderPhase, reportedTarget, type HomeMode } from "@/domain/today";
import type { Session } from "@/domain/types";
import { arrive, confirmGo, markNotDone, openSheet, useApp } from "@/store/app";
import { resumeNow } from "@/store/settings";
import type { Stats } from "@/store/derived";
import { proposedPlan } from "@/store/planning";
import { prepareWorkout } from "@/store/workout";

/** Haut de l'accueil : réplique, chiffre, légende et action du moment, selon la situation. */

export interface Action {
  label: string;
  run: () => void;
}

export interface HomeTop {
  mode: HomeMode;
  badge: { icon: LucideIcon; label: string; tone: Tone };
  line: string;
  size: number;
  /** Couleur de la réplique : la tension du jour (vert, orange quand une relance attend, vert dès la réponse). */
  tone: Tone;
  figure: string;
  caption: string;
  primary: Action;
  secondary?: Action;
  tertiary?: Action;
  session: Session | null;
}

const shortNext = (s: Session | null, fallback: string) => (s ? `${DAY_SHORT[weekday(s.date)]} ${formatTime(s.time)}` : fallback);

export function useHomeTop(st: Stats): HomeTop {
  const navigate = useNavigate();
  const now = useApp((s) => s.now);
  const seconds = useApp((s) => s.seconds);
  const pause = useApp((s) => s.pause);
  const firstDay = useApp((s) => s.firstDay);
  const sessions = useApp((s) => s.sessions);
  const profile = useApp((s) => s.profile);
  const program = useApp((s) => s.program);

  const c = st.current;
  const x = c ?? st.missedYesterday;
  const mode = homeMode({
    week: st.week,
    current: c,
    missedYesterday: st.missedYesterday,
    paused: !!pause,
    firstDay,
    held: st.held,
    goal: st.goal,
  });
  const gym = profile.gym;
  const nextFig = shortNext(st.next, program[0] ? `${DAY_SHORT[program[0].weekday]} ${formatTime(program[0].time)}` : "—");
  const nextIn = st.next ? countdown(minutesBetween(now, instant(st.next.date, st.next.time))) : "la semaine prochaine";
  const nextLong = st.nextLong ?? "Rien de prévu";
  const nextDay = st.nextDay ?? "lundi";
  const add = { label: "Ajouter une séance de rattrapage", run: () => openSheet({ kind: "ajout" }) };
  const statusBadge = (s: Session) => {
    const m = statusMeta(s.status);
    return { icon: statusIcon(s.status), label: m.label + (s.pendingSync ? " · à synchroniser" : ""), tone: m.tone };
  };

  let top: Omit<HomeTop, "size" | "mode" | "session">;
  switch (mode) {
    case "prevue": {
      const s = c!;
      const phase = reminderPhase(s, now);
      const calm = phase === 0 || (!!s.extra && phase <= 1);
      const diff = minutesBetween(now, instant(s.date, s.time));
      top = {
        badge: calm ? statusBadge(s) : { icon: Circle, label: `Prévue · relance${s.pendingSync ? " · à synchroniser" : ""}`, tone: "tension" },
        line: plannedLine(s, phase, now, st.mondays),
        tone: calm ? "accent" : "tension",
        figure: formatTime(s.time),
        caption: `${countdown(diff)} · ${gym}`,
        primary: { label: phase >= 3 ? "J'y vais maintenant" : "J'y vais", run: () => goConfirm(s) },
        secondary: { label: "Je reporte", run: () => openReport(s) },
        tertiary: { label: "Je n'irai pas", run: () => openSheet({ kind: "nope", id: s.id }) },
      };
      break;
    }
    case "confirmee": {
      const s = c!;
      top = {
        badge: statusBadge(s),
        line: confirmedLine(s, profile.durationMin),
        tone: "accent",
        figure: formatTime(s.time),
        caption: `Confirmée pour ${formatTime(s.time)} · ${countdown(minutesBetween(now, instant(s.date, s.time)))}`,
        primary: {
          label: "J'arrive à la salle",
          run: () => {
            arrive(s.id);
            if (prepareWorkout(s.id)) navigate(`/seance/${s.id}`);
          },
        },
        secondary: { label: "Changement de plan", run: () => openSheet({ kind: "changement", id: s.id }) },
      };
      break;
    }
    case "en_cours": {
      const s = c!;
      const el = Math.max(0, (s.arrivedAt ? minutesBetween(s.arrivedAt, now) : 0) * 60 + seconds);
      const pad = (n: number) => String(n).padStart(2, "0");
      top = {
        badge: statusBadge(s),
        line: IN_PROGRESS_LINE,
        tone: "accent",
        figure: `${pad(Math.floor(el / 3600))}:${pad(Math.floor(el / 60) % 60)}:${pad(el % 60)}`,
        caption: `depuis ton arrivée à ${formatTime(s.arrivedAt ? instantTime(s.arrivedAt) : s.time)}`,
        primary: { label: "Séance terminée", run: () => openSheet({ kind: "bilan", id: s.id, proof: "direct" }) },
      };
      if (proposedPlan(s)?.items.length) {
        const started = !!s.log?.some((l) => l.some((q) => q.done));
        top.secondary = top.primary;
        top.primary = {
          label: started ? "Reprendre la séance" : "Ouvrir la séance",
          run: () => prepareWorkout(s.id) && navigate(`/seance/${s.id}`),
        };
      }
      break;
    }
    case "a_valider": {
      const s = c!;
      top = {
        badge: statusBadge(s),
        line: TO_VALIDATE_LINE,
        tone: "tension",
        figure: formatTime(s.time),
        caption: "Créneau passé, pas de bilan. Sans réponse sous 24 h : manquée.",
        primary: { label: "Je l'ai faite", run: () => openSheet({ kind: "bilan", id: s.id, proof: "apres" }) },
        secondary: { label: "Je n'y suis pas allé", run: () => markNotDone(s.id) },
      };
      break;
    }
    case "terminee": {
      const s = c!;
      const h = s.arrivedAt && s.endedAt ? `${formatTime(instantTime(s.arrivedAt))} à ${formatTime(instantTime(s.endedAt))}` : formatTime(s.time);
      top = {
        badge: statusBadge(s),
        line: doneLine(s, st.held, st.goal),
        tone: "accent",
        figure: `${st.held} sur ${st.goal}`,
        caption: `${h} · ${s.proof === "apres" ? "déclarée après coup" : "validée en direct"}`,
        primary: { label: "Voir le bilan", run: () => openSheet({ kind: "fiche", id: s.id }) },
      };
      break;
    }
    case "objectif":
      top = {
        badge: { icon: Check, label: "Objectif atteint", tone: "accent" },
        line: goalReachedLine(st.held, st.goal, st.streak),
        tone: "accent",
        figure: `${st.held} sur ${st.goal}`,
        caption: `Série : ${st.streak} semaine${st.streak > 1 ? "s" : ""} · record à ${Math.max(st.record.weeks, st.streak)}`,
        primary: { label: "Voir ma semaine", run: () => openSheet({ kind: "semaine" }) },
      };
      break;
    case "manquee": {
      const s = x!;
      const limit = correctionDeadline(s, profile.durationMin);
      const can = now < limit;
      top = {
        badge: statusBadge(s),
        line: missedLine(s, nextLong),
        tone: "echec",
        figure: nextFig,
        caption: `Prochaine séance · ${can ? `correction possible jusqu'à ${DAY_SHORT[weekday(limit.slice(0, 10))]} ${formatTime(instantTime(limit))}` : "séance verrouillée"}`,
        primary: { label: "En parler au coach", run: () => navigate("/coach") },
        secondary: can ? { label: "Corriger", run: () => openSheet({ kind: "corriger", id: s.id }) } : undefined,
      };
      break;
    }
    case "reportee": {
      const s = c!;
      const target = reportedTarget(sessions, s);
      const to = s.reportedTo ?? { date: s.date, time: s.time };
      top = {
        badge: statusBadge(s),
        line: reportedLine(to, reportsInWindow(sessions, now)),
        tone: "tension",
        figure: `${DAY_SHORT[weekday(to.date)]} ${formatTime(to.time)}`,
        caption: `Nouvelle date · raison : ${(s.reason ?? "").toLowerCase()}`,
        primary: { label: "Voir la nouvelle séance", run: () => target && openSheet({ kind: "fiche", id: target.id }) },
      };
      break;
    }
    case "abandonnee":
      top = {
        badge: statusBadge(c!),
        line: abandonedLine(c!, nextLong),
        tone: "echec",
        figure: nextFig,
        caption: `Prochaine séance · ${nextIn}`,
        primary: add,
      };
      break;
    case "excusee":
      top = {
        badge: statusBadge(c!),
        line: excusedLine(c!.motive, nextDay),
        tone: "texte",
        figure: nextFig,
        caption: `Prochaine séance, si ça va · ${nextIn}`,
        primary: add,
      };
      break;
    case "compromise": {
      const open = st.week.filter((s) => ["prevue", "confirmee", "en_cours", "a_valider"].includes(s.status)).length;
      top = {
        badge: { icon: X, label: "Semaine compromise", tone: "echec" },
        line: compromisedLine(st.goal, st.next ? nextDay : null),
        tone: "echec",
        figure: `${st.held + open} sur ${st.goal}`,
        caption: "Encore possible sans rattrapage. Chaque séance ajoutée compte.",
        primary: add,
      };
      break;
    }
    case "pause":
      top = {
        badge: { icon: Pause, label: "En pause", tone: "neutre" },
        line: PAUSE_LINE,
        tone: "texte",
        figure: pause ? formatDate(pause.until) : "",
        caption: `Reprise prévue · motif : ${pause?.motive.toLowerCase() ?? ""}`,
        primary: { label: "Reprendre maintenant", run: resumeNow },
      };
      break;
    case "premier": {
      const first = st.week.find((s) => s.status === "prevue") ?? null;
      top = {
        badge: { icon: Circle, label: "Premier jour", tone: "accent" },
        line: firstDayLine(profile.firstName, first, st.today),
        tone: "accent",
        figure: first ? formatTime(first.time) : "—",
        caption: `Première séance · ${first ? formatDate(first.date) : "aucune"} · ${gym}`,
        primary: { label: "Voir mon planning", run: () => navigate("/seances") },
      };
      break;
    }
    default:
      top = {
        badge: { icon: Minus, label: "Jour de repos", tone: "neutre" },
        line: restLine(st.next || program.length ? nextLong : null),
        tone: "texte",
        figure: nextFig,
        caption: `Prochaine séance · ${nextIn}`,
        primary: { label: "Ajouter une séance aujourd'hui", run: () => openSheet({ kind: "ajout" }) },
      };
  }
  return { ...top, mode, size: lineSize(top.line), session: x };
}

export function goConfirm(s: Session) {
  confirmGo(s.id);
}

export function openReport(s: Session) {
  openSheet({ kind: (s.reportCount ?? 0) >= 2 ? "reportMax" : "report", id: s.id });
}
