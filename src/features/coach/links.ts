import type { NavigateFunction } from "react-router-dom";
import type { CoachLink, Muscle } from "@/domain/types";
import { openSheet, sessionById, toast, useApp } from "@/store/app";
import { useSeancesUi } from "@/features/seances/Seances";
import { prepareWorkout } from "@/store/workout";

/** Où mène un bouton posé par le coach : un écran, une feuille, ou une séance. */
export function openLink(l: CoachLink, navigate: NavigateFunction) {
  const session = l.target ? sessionById(l.target) : null;
  const gone = () => toast("Cet élément n'existe plus.");
  switch (l.screen) {
    case "exercice":
      return useApp.getState().exercises.some((e) => e.id === l.target) ? openSheet({ kind: "exo", exerciseId: l.target }) : gone();
    case "seance":
      return session ? openSheet({ kind: session.status === "prevue" || session.status === "confirmee" ? "fiche" : "contenu", id: session.id }) : gone();
    case "entrainement":
      if (!session || session.status !== "en_cours") return gone();
      return prepareWorkout(session.id) ? navigate(`/seance/${session.id}`) : openSheet({ kind: "contenu", id: session.id });
    case "recap":
      return session ? navigate(`/recap/${session.id}`) : gone();
    case "seance_type":
      if (!useApp.getState().templates.some((t) => t.id === l.target)) return gone();
      useSeancesUi.setState({ tab: "types", template: l.target });
      return navigate("/seances");
    case "seances":
      useSeancesUi.setState({ tab: "cal", template: null, week: 0, month: 0 });
      return navigate("/seances");
    case "programmes_prets":
      useSeancesUi.setState({ tab: "types", template: null });
      return navigate("/seances");
    case "bibliotheque":
      useSeancesUi.setState({ tab: "exos", template: null, muscle: (l.target as Muscle | undefined) ?? null });
      return navigate("/seances");
    case "programme":
      return openSheet({ kind: "programme" });
    case "historique":
      return navigate("/historique");
    case "mesures":
      return navigate("/historique", { state: { body: "physique" } });
    case "photos":
      return openSheet({ kind: "photo" });
    case "bilan":
      return navigate("/bilan-hebdo");
    case "objectif":
      return l.goal ? openSheet({ kind: "engage", goal: l.goal }) : navigate("/parametres/profil");
    default:
      return navigate(`/parametres/${{ relances: "notifications", coach: "coach", memoire: "memoire", profil: "profil", pause: "pause", confidentialite: "confidentialite", compte: "compte" }[l.screen]}`);
  }
}
