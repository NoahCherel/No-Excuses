import { useNavigate } from "react-router-dom";
import { MISSED_NEXT_DAY, notificationFor } from "@/coach/lines";
import { Monogram } from "@/components/Monogram";
import { Button } from "@/components/ui/button";
import { brand } from "@/config/brand";
import { instantDate, instantTime, minutesBetween, timeToMinutes } from "@/domain/dates";
import { formatDateLong, formatDuration } from "@/domain/format";
import { sentReminders } from "@/domain/reminders";
import { currentSession, yesterdayMissed } from "@/domain/today";
import { useApp } from "@/store/app";

/** Maquette d'écran verrouillé iOS : les relances déjà parties, sans aucun bouton (limite iOS). */
export function LockScreen() {
  const navigate = useNavigate();
  const now = useApp((s) => s.now);
  const sessions = useApp((s) => s.sessions);
  const settings = useApp((s) => s.notifications);
  const pause = useApp((s) => s.pause);
  const firstDay = useApp((s) => s.firstDay);
  const day = instantDate(now);
  const c = currentSession(sessions, day);
  const ago = (at: string) => {
    const d = minutesBetween(at, now);
    return d < 1 ? "maintenant" : `il y a ${formatDuration(d)}`;
  };
  const list: { title: string; body: string; ago: string; to: string; key: string }[] = [];
  if (!pause && settings.permission === "granted" && !firstDay) {
    if (c) {
      for (const r of sentReminders(c, now, { settings, paused: false })) {
        const n = notificationFor(r.key, c, r.at);
        list.unshift({ ...n, ago: ago(r.at), to: "/interpellation", key: r.key });
      }
    }
    if (yesterdayMissed(sessions, day) && timeToMinutes(instantTime(now)) >= 540) {
      list.unshift({ ...MISSED_NEXT_DAY, ago: ago(`${day}T09:00`), to: "/coach", key: "hier" });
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
