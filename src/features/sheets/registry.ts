import type { ComponentType } from "react";
import { DatesSheet, MemoryFixSheet } from "@/features/coach/CoachSheets";
import {
  AddDaySheet,
  AddDoneSheet,
  DaySheet,
  ExercisePickSheet,
  ExerciseSheet,
  ExerciseToTemplateSheet,
  ItemEditSheet,
  MismatchSheet,
  MoveAllSheet,
  MoveDateSheet,
  MoveSheet,
  NewExerciseSheet,
  ProgramSheet,
} from "@/features/seances/SeancesSheets";
import { ContentSheet, PickTemplateSheet } from "@/features/workout/ContentSheets";
import { CasierSheet } from "@/features/historique/BilanHebdo";
import { MeasureSheet, MeasuresSheet, PhotoAddSheet, PhotosCompareSheet, PhotoSheet, PhotosSheet } from "@/features/historique/PhysiqueSheets";
import { EngageSheet, MemoryEditSheet, PauseSheet } from "@/features/parametres/ParametresSheets";
import type { SheetState } from "@/store/app";

/** Feuilles propres à un onglet (Séances, Coach, Paramètres…). */
export const extraSheets: Record<string, ComponentType<{ sheet: SheetState }>> = {
  dates: DatesSheet,
  memfix: MemoryFixSheet,
  move: MoveSheet,
  moveDate: MoveDateSheet,
  moveAll: MoveAllSheet,
  addDay: AddDaySheet,
  addDone: AddDoneSheet,
  jour: DaySheet,
  programme: ProgramSheet,
  mismatch: MismatchSheet,
  itemEdit: ItemEditSheet,
  exoPick: ExercisePickSheet,
  exo: ExerciseSheet,
  exoToTpl: ExerciseToTemplateSheet,
  exoNew: NewExerciseSheet,
  contenu: ContentSheet,
  pickTpl: PickTemplateSheet,
  casier: CasierSheet,
  memEdit: MemoryEditSheet,
  engage: EngageSheet,
  pause: PauseSheet,
  mesure: MeasureSheet,
  mesures: MeasuresSheet,
  photo: PhotoAddSheet,
  photos: PhotosSheet,
  photoVue: PhotoSheet,
  photosCompare: PhotosCompareSheet,
};
