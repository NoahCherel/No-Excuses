import { useEffect, useMemo, useState } from "react";
import { warmBody, warmUp } from "@/components/exercise/3d/files";
import { useSex } from "@/components/exercise/useSex";
import { addDays, instantDate } from "@/domain/dates";
import { useApp } from "@/store/app";
import { proposedPlan } from "@/store/planning";

/** Déjà gardés sur le téléphone depuis l'ouverture. */
const done = new Set<string>();

/** Le service worker tient-il la page ? À la première ouverture, il prend la main après quelques secondes. */
function useControlled() {
  const read = () => "serviceWorker" in navigator && !!navigator.serviceWorker.controller;
  const [on, setOn] = useState(read);
  useEffect(() => {
    if (on || !("serviceWorker" in navigator)) return;
    const check = () => setOn(read());
    navigator.serviceWorker.addEventListener("controllerchange", check);
    return () => navigator.serviceWorker.removeEventListener("controllerchange", check);
  }, [on]);
  return on;
}

/**
 * À la salle, le réseau est souvent mauvais : les démonstrations des séances de la semaine et des séances types se chargent
 * d'avance, une par une, quand l'app ne fait rien. Le service worker les garde.
 */
export function useWarmMedia(ready: boolean) {
  const sex = useSex();
  const on = useApp((s) => ready && (s.account === "ok" || s.account === "demo"));
  const cached = useControlled();
  const today = useApp((s) => instantDate(s.now));
  const sessions = useApp((s) => s.sessions);
  const templates = useApp((s) => s.templates);
  const plan = useMemo(() => {
    if (!on) return "";
    const items = [...sessions.filter((x) => x.date >= today && x.date <= addDays(today, 7)).flatMap((x) => proposedPlan(x)?.items ?? []), ...templates.flatMap((t) => t.items)];
    return [...new Set(items.map((i) => i.exerciseId))].join();
  }, [on, today, sessions, templates]);
  useEffect(() => {
    if (!plan || !cached) return;
    if ((navigator as { connection?: { saveData?: boolean } }).connection?.saveData) return;
    let alive = true;
    const motions = plan.split(",").map((id) => useApp.getState().exercises.find((e) => e.id === id)?.motion);
    const t = setTimeout(async () => {
      if (!done.has(sex))
        await warmBody(sex).then(
          () => done.add(sex),
          () => {},
        );
      for (const m of motions) {
        if (!alive || !navigator.onLine) return;
        const key = `${m} ${sex}`;
        if (!m || done.has(key)) continue;
        await warmUp(m, sex).then(
          () => done.add(key),
          () => {},
        );
      }
    }, 4000);
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [plan, sex, cached]);
}
