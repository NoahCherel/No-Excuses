import type { CalendarContext, Session } from "../types";

let n = 0;

/** Séance de test : lundi 9 novembre 2026, 19 h 30, Prévue, sauf précision. */
export function mk(p: Partial<Session> = {}): Session {
  n++;
  return { id: `t${n}`, date: "2026-11-09", time: "19:30", status: "prevue", ...p };
}

/** Programme lundi, mercredi, vendredi, objectif 3, inscription le lundi 2 mars 2026. */
export const ctx = (p: Partial<CalendarContext> = {}): CalendarContext => ({
  signupDate: "2026-03-02",
  program: [
    { weekday: 0, time: "19:30" },
    { weekday: 2, time: "19:30" },
    { weekday: 4, time: "19:30" },
  ],
  goals: [{ from: "2026-03-02", goal: 3 }],
  pauses: [],
  ...p,
});

/** Une semaine lun./mer./ven. à partir d'un lundi, avec les statuts donnés. */
export function week(monday: string, statuses: Session["status"][]): Session[] {
  const offsets = [0, 2, 4];
  return statuses.map((status, i) => {
    const d = new Date(`${monday}T12:00:00Z`);
    d.setUTCDate(d.getUTCDate() + offsets[i]!);
    return mk({ date: d.toISOString().slice(0, 10), status });
  });
}
