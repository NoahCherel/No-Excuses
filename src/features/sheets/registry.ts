import type { ComponentType } from "react";
import { DatesSheet, MemoryFixSheet } from "@/features/coach/CoachSheets";
import type { SheetState } from "@/store/app";

/** Feuilles propres à un onglet (Séances, Coach, Paramètres…). */
export const extraSheets: Record<string, ComponentType<{ sheet: SheetState }>> = {
  dates: DatesSheet,
  memfix: MemoryFixSheet,
};
