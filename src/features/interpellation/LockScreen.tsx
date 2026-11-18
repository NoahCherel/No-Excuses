import { useNavigate } from "react-router-dom";
import { eveSessionNotification, MISSED_NEXT_DAY, notificationFor, pauseResumeEveNotification, sundayNotification } from "@/coach/lines";
import { Monogram } from "@/components/Monogram";
import { Button } from "@/components/ui/button";
import { brand } from "@/config/brand";
import { weekSummary } from "@/domain/attendance";
import { addDays, instantDate, instantTime, minutesBetween, timeToMinutes, weekday, weekStart } from "@/domain/dates";
import { formatDateLong, formatDuration } from "@/domain/format";
import { plannedWeek } from "@/domain/program";
import { canSendAt, canSendPauseEve, canSendSunday, sentReminders } from "@/domain/reminders";
import { currentStreak } from "@/domain/streak";
import { currentSession, yesterdayMissed } from "@/domain/today";
import { calendarOf, useApp } from "@/store/app";

/** Maquette d'écran verrouillé iOS : les relances déjà parties, sans aucun bouton (limite iOS). */
export function LockScreen() {
  const navigate = useNavigate();
  const state = useApp();
  const { now, sessions, notifications: settings, pause, firstDay, coach } = state;
  const day = instantDate(now);
  const c = currentSession(sessions, day);
  const tone = settings.tone ?? coach.tone;
  const ago = (at: string) => {
    const d = minutesBetween(at, now);
    return d < 1 ? "maintenant" : `il y a ${formatDuration(d)}`;
  };
  const list: { title: string; body: string; ago: string; to: string; key: string }[] = [];
  if (settings.permission === "granted" && !firstDay) {
    const nowMin = timeToMinutes(instantTime(now));
    if (pause) {
      if (day === addDays(pause.until, -1) && nowMin >= 1140 && canSendPauseEve(`${day}T19:00`, { settings, paused: true })) {
        list.unshift({ ...pauseResumeEveNotification(pause.until), ago: ago(`${day}T19:00`), to: "/", key: "pause-veille" });
      }
    } else {
      const ctx = { settings, paused: false };
      if (c) {
        for (const r of sentReminders(c, now, ctx)) {
          const n = notificationFor(r.key, c, r.at, tone);
          list.unshift({ ...n, ago: ago(r.at), to: "/interpellation", key: r.key });
        }
      }
      if (yesterdayMissed(sessions, day) && nowMin >= 540) {
        list.unshift({ ...MISSED_NEXT_DAY, ago: ago(`${day}T09:00`), to: "/coach", key: "hier" });
      }
      if (weekday(day) === 6 && coach.frequency !== "min" && nowMin >= 1140 && canSendSunday(`${day}T19:00`, ctx)) {
        const cal = calendarOf(state);
        const sum = weekSummary(weekStart(day), sessions, cal, now);
        const st = currentStreak(sessions, cal, now).weeks;
        list.unshift({ ...sundayNotification(sum.held, sum.goal, st), ago: ago(`${day}T19:00`), to: "/bilan-hebdo", key: "dimanche" });
      }
      if (coach.frequency === "soutenue" && nowMin >= 1200 && canSendAt(`${day}T20:00`, ctx)) {
        const tomorrow = addDays(day, 1);
        const nextSession =
          sessions.find((s) => s.date === tomorrow && s.status === "prevue") ??
          (state.program.length
            ? plannedWeek(state.program, weekStart(tomorrow), state.pauses)
                .map((s) => ({ ...s, id: `s-${s.date}` }))
                .find((s) => s.date === tomorrow)
            : undefined);
        if (nextSession) list.unshift({ ...eveSessionNotification(nextSession, tone), ago: ago(`${day}T20:00`), to: "/seances", key: "veille" });
      }
    }
  }
  return (
    <main className="anim-in mx-auto flex min-h-dvh max-w-[430px] flex-col gap-2.5 bg-black px-3 pt-[84px] pb-[34px]">
      <div className="mb-[18px] flex flex-col gap-0.5 text-center">
        <span className="text-lg font-medium">{formatDateLong(day)}</span>
        <span className="text-[92px] leading-none font-semibold tracking-[-.02em] tabular-nums">{instantTime(now).replace(":", ":")}</span>
      </div>
      <div className="scroll flex flex-1 flex-col gap-2 overflow-y-auto">
        {!list.length && <span className="p-6 text-center text-sm text-texte-2">Aucune relance sur cet écran.</span>}
        {list.slice(0, 5).map((n) => (
          <button key={n.key} type="button" onClick={() => navigate(n.to)} className="flex w-full items-center gap-3 rounded-[22px] bg-surface-2 p-3.5 text-left">
            <Monogram size={40} />
            <span className="flex min-w-0 flex-1 flex-col gap-0.5">
              <span className="flex items-baseline justify-between gap-2">
                <span className="text-[15px] font-semibold">{n.title}</span>
                <span className="text-xs whitespace-nowrap text-texte-2">{n.ago}</span>
              </span>
              <span className="text-sm text-texte/85">{n.body}</span>
            </span>
          </button>
        ))}
      </div>
      <Button variant="tertiary" onClick={() => navigate("/")}>
        Ouvrir {brand.name}
      </Button>
    </main>
  );
}
