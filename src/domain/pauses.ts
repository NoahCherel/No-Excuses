import { addDays, instant, isBefore } from "./dates";
import type { Instant, IsoDate, PausePeriod, Session } from "./types";

/**
 * Pauses : une période de dates où rien n'est dû. Une pause prévue (« du 20 au 30 ») attend son jour ;
 * l'app ou le serveur la lance alors, et la reprise est la même que pour une pause immédiate.
 */

/** La pause en cours dans le calendrier. */
export const runningPause = (pauses: PausePeriod[], day: IsoDate): PausePeriod | null => pauses.filter((p) => !p.planned && p.from <= day && p.to >= day).at(-1) ?? null;

/** Une pause prévue dont le jour est venu. */
export const startingPause = (pauses: PausePeriod[], day: IsoDate): PausePeriod | null => pauses.find((p) => p.planned && p.from <= day && p.to >= day) ?? null;

/** Les pauses prévues, de la plus proche à la plus lointaine. */
export const plannedPauses = (pauses: PausePeriod[], day: IsoDate): PausePeriod[] => pauses.filter((p) => p.planned && p.from > day).sort((a, b) => a.from.localeCompare(b.from));

/** Une séance à venir que la pause met de côté : prévue ou confirmée, dans ses dates. */
export const stoppedBy = (x: Session, from: IsoDate, to: IsoDate, now: Instant): boolean =>
  (x.status === "prevue" || x.status === "confirmee") && x.date >= from && x.date <= to && isBefore(now, instant(x.date, x.time));

/** Jour de reprise : le lendemain du dernier jour de pause. */
export const resumeDay = (p: Pick<PausePeriod, "to">): IsoDate => addDays(p.to, 1);

const overlaps = (a: Pick<PausePeriod, "from" | "to">, b: Pick<PausePeriod, "from" | "to">) => a.from <= b.to && b.from <= a.to;

/** Séances déjà mises de côté par les pauses prévues que cette période remplace. */
export const replacedBy = (pauses: PausePeriod[], period: Pick<PausePeriod, "from" | "to">): PausePeriod[] => pauses.filter((p) => p.planned && overlaps(p, period));
