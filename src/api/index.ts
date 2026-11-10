import * as mock from "@/data/mock";
import type { CalendarContext, Session } from "@/domain/types";

/** Point d'accès aux données. L'adaptateur mock sera remplacé par l'API ; les interfaces s'étofferont aux étapes suivantes. */
export interface SessionsApi {
  list(): Promise<Session[]>;
  calendar(): Promise<CalendarContext>;
  now(): string;
}

export const sessionsApi: SessionsApi = {
  list: async () => structuredClone(mock.sessions),
  calendar: async () => structuredClone(mock.calendar),
  now: () => mock.DEMO_NOW,
};
