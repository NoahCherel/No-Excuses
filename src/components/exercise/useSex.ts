import { useApp } from "@/store/app";

/** Corps choisi pour les démonstrations et la carte des muscles (Paramètres). */
export const useSex = () => useApp((s) => (s.coach.body === "femme" ? "female" : "male"));
