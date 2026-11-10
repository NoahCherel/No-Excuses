import { initialLog } from "@/domain/content";
import { freshOnboarding, useEntree } from "@/features/entree/state";
import { useApp } from "@/store/app";
import { demoStatus } from "@/store/demo";
import { proposedPlan } from "@/store/planning";

/** Écrans hors navigation atteignables depuis le panneau de démo : chaque entrée prépare l'état et renvoie la route. */
export const demoScreens: { label: string; prepare: () => string }[] = [
  { label: "Installation", prepare: () => "/entree/installation" },
  {
    label: "Onboarding",
    prepare: () => {
      useEntree.setState({ ...freshOnboarding(), step: 1 });
      return "/entree/inscription";
    },
  },
  { label: "Bilan hebdomadaire", prepare: () => "/bilan-hebdo" },
  {
    label: "Mode séance",
    prepare: () => {
      demoStatus("en_cours");
      const s = useApp.getState();
      const mon = s.sessions.find((x) => x.id === "s-2026-11-09")!;
      const plan = { ...proposedPlan(mon)!, accepted: true };
      const log = initialLog(plan, s.exercises);
      log[0]!.forEach((q, j) => (q.done = j < 2));
      useApp.setState({ now: "2026-11-09T19:44", sessions: s.sessions.map((x) => (x.id === mon.id ? { ...x, plan, log } : x)) });
      return `/seance/${mon.id}`;
    },
  },
  {
    label: "Récapitulatif",
    prepare: () => {
      demoStatus("terminee");
      const s = useApp.getState();
      const mon = s.sessions.find((x) => x.id === "s-2026-11-09")!;
      const plan = { ...proposedPlan(mon)!, accepted: true };
      useApp.setState({ sessions: s.sessions.map((x) => (x.id === mon.id ? { ...x, plan, log: initialLog(plan, s.exercises, true) } : x)) });
      return `/recap/${mon.id}`;
    },
  },
];
