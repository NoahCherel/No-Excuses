import type { ComponentType } from "react";
import type { SheetState } from "@/store/app";

/** Feuilles propres à un onglet (Séances, Coach, Paramètres…), branchées ici au fil des étapes. */
export const extraSheets: Record<string, ComponentType<{ sheet: SheetState }>> = {};
