// @vitest-environment jsdom
import { exercises } from "@/data/library";
import { act, fireEvent, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { openSheet, useApp } from "@/store/app";
import { deleteExercise, deleteTemplate, proposedPlan, updateTemplate } from "@/store/planning";
import { acceptPlan } from "@/store/workout";
import { renderApp } from "@/test/render";
import { useSeancesUi } from "./Seances";

beforeEach(() => {
  useSeancesUi.setState({ tab: "cal", view: "semaine", week: 0, month: 0, template: null });
});

const click = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));

describe("parcours 6 : changement de planning sans le coach", () => {
  it("lundi → « Déplacer » → « Toutes les suivantes » → mardi : programme et calendrier mis à jour", () => {
    renderApp("/seances");
    expect(screen.getByText("Semaine 46")).toBeInTheDocument();
    click("Lun. 9 nov., 19 h 30, Prévue");
    click("Déplacer");
    fireEvent.click(screen.getByRole("button", { name: /Toutes les suivantes/ }));
    fireEvent.click(screen.getByRole("button", { name: /Mardi 19 h 30/ }));
    click("Modifier le programme");
    expect(useApp.getState().program.map((p) => p.weekday)).toEqual([1, 2, 4]);
    expect(screen.getByRole("status")).toHaveTextContent("Programme modifié : le lundi passe au mardi.");
    click("Période suivante");
    expect(screen.getByText("Semaine 47")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Mar. 17 nov., 19 h 30, Prévue" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Lun. 16 nov., 19 h 30, Prévue" })).not.toBeInTheDocument();
  });

  it("à plus de 24 h, « Cette séance seulement » est une simple modification", () => {
    renderApp("/seances");
    click("Mer. 11 nov., 19 h 30, Prévue");
    click("Déplacer");
    fireEvent.click(screen.getByRole("button", { name: /Cette séance seulement/ }));
    const sheet = screen.getByRole("dialog", { name: "Nouvelle date" });
    fireEvent.click(within(sheet).getByRole("button", { name: /Jeudi 19 h 30/ }));
    fireEvent.click(within(sheet).getByRole("button", { name: "Déplacer la séance" }));
    expect(useApp.getState().sessions.find((s) => s.id === "s-2026-11-11")).toMatchObject({ date: "2026-11-12", moved: true, status: "prevue" });
  });

  it("à moins de 24 h, « Cette séance seulement » lance le parcours de report", () => {
    renderApp("/seances");
    click("Lun. 9 nov., 19 h 30, Prévue");
    click("Déplacer");
    fireEvent.click(screen.getByRole("button", { name: /Cette séance seulement/ }));
    expect(screen.getByRole("dialog", { name: "Reporter lundi 19 h 30" })).toBeInTheDocument();
  });

  it("un jour vide se touche pour ajouter une séance exceptionnelle", () => {
    renderApp("/seances");
    click("Ajouter une séance sam. 14 nov.");
    click("Ajouter la séance");
    expect(useApp.getState().sessions.find((s) => s.date === "2026-11-14")).toMatchObject({ extra: true, time: "10:00" });
  });

  it("aujourd'hui, l'heure proposée est à venir ; une heure passée ne s'ajoute pas", () => {
    renderApp("/seances");
    act(() => useApp.setState({ now: "2026-11-10T19:40" }));
    act(() => openSheet({ kind: "addDay", date: "2026-11-10" }));
    const sheet = screen.getByRole("dialog", { name: "Séance exceptionnelle" });
    expect(within(sheet).getByText("20 h 30")).toBeInTheDocument();
    for (let i = 0; i < 2; i++) fireEvent.click(within(sheet).getByRole("button", { name: "30 minutes plus tôt" }));
    expect(within(sheet).getByRole("button", { name: "Ajouter la séance" })).toBeDisabled();
    expect(within(sheet).getByText("Cette heure est déjà passée. Choisis plus tard.")).toBeInTheDocument();
  });
});

describe("séances types et bibliothèque", () => {
  it("une séance type se rattache aux jours du programme et s'édite", () => {
    renderApp("/seances");
    fireEvent.click(screen.getByRole("tab", { name: "Séances types" }));
    fireEvent.click(screen.getByText("Haut du corps"));
    expect(screen.getByRole("button", { name: "Lundi" })).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(screen.getByText("Développé couché"));
    click("Charge : plus");
    expect(useApp.getState().templates[0]!.items[0]!.weightKg).toBe(62.5);
  });

  it("la bibliothèque se filtre et accepte un exercice perso", () => {
    renderApp("/seances");
    fireEvent.click(screen.getByRole("tab", { name: "Exercices" }));
    expect(screen.getByText(`${exercises.length} exercices`)).toBeInTheDocument();
    fireEvent.click(within(screen.getByRole("group", { name: "Muscle" })).getByRole("button", { name: "Cardio" }));
    expect(screen.getByText(`${exercises.filter((e) => e.muscle === "Cardio").length} exercices`)).toBeInTheDocument();
    click("Créer un exercice");
    click("Créer l'exercice");
    expect(screen.getByText("Il lui faut un nom.")).toBeInTheDocument();
  });
});

describe("programmes prêts", () => {
  it("un programme se met en place : séances types ajoutées, jours servis, séances à venir suivies", () => {
    renderApp("/seances");
    fireEvent.click(screen.getByRole("tab", { name: "Séances types" }));
    click(/Programmes prêts/);
    expect(screen.getByRole("dialog", { name: "Programmes prêts" })).toHaveTextContent("Tu as 3 séances par semaine.");
    click("Utiliser le programme Pousser, tirer, jambes");
    click("Utiliser ce programme");
    const s = useApp.getState();
    expect(s.program.map((p) => p.templateId)).toEqual(["ptj-a", "ptj-b", "ptj-c"]);
    expect(s.templates.map((t) => t.id)).toEqual(["t1", "t2", "t3", "ptj-a", "ptj-b", "ptj-c"]);
    expect(s.sessions.find((x) => x.id === "s-2026-11-11")!.templateId).toBe("ptj-b");
    // Les charges suivent celles du compte (ici, la référence) ; les séances passées ne bougent pas.
    expect(s.templates.find((t) => t.id === "ptj-a")!.items[0]).toMatchObject({ exerciseId: "dc", sets: 4, reps: 8, weightKg: 60 });
    expect(s.sessions.find((x) => x.id === "s-2026-11-06")!.templateId).toBe("t3");
  });
});

describe("planning : renommer, changer l'heure, composer", () => {
  const wed = () => useApp.getState().sessions.find((s) => s.id === "s-2026-11-11")!;
  const content = (id: string) => act(() => openSheet({ kind: "contenu", id }));

  it("une séance se renomme depuis son contenu ; renommer la séance type suit sur les séances qui portaient son nom", () => {
    renderApp("/seances");
    content("s-2026-11-11");
    fireEvent.change(screen.getByLabelText("Nom de la séance"), { target: { value: "Jambes lourdes" } });
    expect(wed().plan).toMatchObject({ name: "Jambes lourdes", accepted: true });
    // Vendredi garde le nom de sa séance type : il suit le renommage, mercredi non.
    act(() => acceptPlan("s-2026-11-13"));
    const tpl = useApp.getState().sessions.find((s) => s.id === "s-2026-11-13")!.plan!;
    act(() => updateTemplate(tpl.templateId!, { name: "Complet" }));
    expect(useApp.getState().sessions.find((s) => s.id === "s-2026-11-13")!.plan!.name).toBe("Complet");
    expect(wed().plan!.name).toBe("Jambes lourdes");
  });

  it("« Nouvelle date » : le même jour, seulement l'heure", () => {
    renderApp("/seances");
    click("Mer. 11 nov., 19 h 30, Prévue");
    click("Déplacer");
    fireEvent.click(screen.getByRole("button", { name: /Cette séance seulement/ }));
    const sheet = screen.getByRole("dialog", { name: "Nouvelle date" });
    const go = within(sheet).getByRole("button", { name: "Déplacer la séance" });
    expect(go).toBeDisabled();
    fireEvent.click(within(sheet).getByRole("button", { name: "30 minutes plus tard" }));
    fireEvent.click(go);
    expect(wed()).toMatchObject({ date: "2026-11-11", time: "20:00" });
  });

  it("« Toutes les suivantes » : même jour, nouvelle heure", () => {
    renderApp("/seances");
    click("Mer. 11 nov., 19 h 30, Prévue");
    click("Déplacer");
    fireEvent.click(screen.getByRole("button", { name: /Toutes les suivantes/ }));
    fireEvent.click(screen.getByRole("button", { name: "30 minutes plus tard" }));
    click("Modifier le programme");
    expect(useApp.getState().program.find((p) => p.weekday === 2)!.time).toBe("20:00");
    expect(screen.getByRole("status")).toHaveTextContent("Programme modifié : le mercredi passe à 20 h.");
  });

  it("un exercice se monte, se descend, et sa charge se tape au clavier", () => {
    renderApp("/seances");
    act(() => openSheet({ kind: "itemEdit", target: { kind: "session", id: "s-2026-11-11" }, index: 1 }));
    const [first, second] = proposedPlan(wed())!.items.map((i) => i.exerciseId);
    click("Monter");
    expect(wed().plan!.items.slice(0, 2).map((i) => i.exerciseId)).toEqual([second, first]);
    const charge = screen.getByLabelText("Charge : saisir");
    fireEvent.focus(charge);
    fireEvent.change(charge, { target: { value: "62,5" } });
    fireEvent.blur(charge);
    expect(wed().plan!.items[0]!.weightKg).toBe(62.5);
  });

  it("une séance en plus sans contenu se compose, avec la recherche d'exercice", () => {
    renderApp("/seances");
    click("Ajouter une séance sam. 14 nov.");
    click("Ajouter la séance");
    const extra = () => useApp.getState().sessions.find((s) => s.date === "2026-11-14")!;
    content(extra().id);
    click("Composer la séance");
    fireEvent.change(screen.getByLabelText("Chercher un exercice"), { target: { value: "hip thrust" } });
    fireEvent.click(screen.getByText("Hip thrust").closest("button")!);
    expect(extra().plan).toMatchObject({ name: "Séance libre", items: [{ exerciseId: "ht" }] });
  });
});

describe("séances en plus et hors planning", () => {
  it("un jour passé sans séance : « Je l'ai faite » ajoute une séance tenue, déclarée après coup", () => {
    renderApp("/seances");
    click("Période précédente");
    click("Ajouter une séance faite sam. 7 nov.");
    click("Ajouter la séance faite");
    expect(useApp.getState().sessions.find((s) => s.date === "2026-11-07")).toMatchObject({ extra: true, status: "terminee", proof: "apres", durationMin: 60 });
  });

  it("une séance en plus pas commencée se retire, et l'annulation la rend", () => {
    renderApp("/seances");
    click("Ajouter une séance sam. 14 nov.");
    click("Ajouter la séance");
    const id = useApp.getState().sessions.find((s) => s.date === "2026-11-14")!.id;
    act(() => openSheet({ kind: "fiche", id }));
    click("Retirer cette séance en plus");
    expect(useApp.getState().sessions.some((s) => s.id === id)).toBe(false);
    click("Annuler");
    expect(useApp.getState().sessions.some((s) => s.id === id)).toBe(true);
  });

  it("une séance du programme ne se retire pas comme une séance en plus", () => {
    renderApp("/seances");
    act(() => openSheet({ kind: "fiche", id: "s-2026-11-11" }));
    expect(screen.queryByRole("button", { name: "Retirer cette séance en plus" })).not.toBeInTheDocument();
  });

  it("« Séance libre, maintenant » : commencée tout de suite, composée, puis ouverte en mode séance", () => {
    renderApp("/seances");
    act(() => useApp.setState((s) => ({ sessions: s.sessions.filter((x) => x.date !== "2026-11-09") })));
    click("Ajouter une séance cette semaine");
    click("Séance libre, maintenant");
    const free = () => useApp.getState().sessions.find((s) => s.date === "2026-11-09" && s.extra)!;
    expect(free()).toMatchObject({ status: "en_cours", arrivedAt: "2026-11-09T18:12", time: "18:10" });
    fireEvent.change(screen.getByLabelText("Chercher un exercice"), { target: { value: "squat goblet" } });
    fireEvent.click(screen.getByText("Squat goblet").closest("button")!);
    click("Ouvrir la séance");
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Squat goblet");
  });
});

describe("séances types : dupliquer, enregistrer, choisir par jour", () => {
  const tpls = () => useApp.getState().templates;

  it("dupliquer une séance type ouvre sa copie", () => {
    renderApp("/seances");
    fireEvent.click(screen.getByRole("tab", { name: "Séances types" }));
    fireEvent.click(screen.getByText("Haut du corps"));
    click("Dupliquer");
    expect(tpls().at(-1)).toMatchObject({ name: "Haut du corps (copie)", items: tpls()[0]!.items });
    expect(screen.getByLabelText("Nom")).toHaveValue("Haut du corps (copie)");
  });

  it("une séance type créée puis laissée vide ne reste pas dans la liste", () => {
    renderApp("/seances");
    fireEvent.click(screen.getByRole("tab", { name: "Séances types" }));
    const n = tpls().length;
    click("Nouvelle séance type");
    expect(tpls()).toHaveLength(n + 1);
    click("Séances types");
    expect(tpls()).toHaveLength(n);
  });

  it("une séance type supprimée pendant qu'elle est ouverte : retour à la liste", () => {
    renderApp("/seances");
    fireEvent.click(screen.getByRole("tab", { name: "Séances types" }));
    fireEvent.click(screen.getByText("Haut du corps"));
    act(() => useApp.setState((s) => ({ templates: s.templates.slice(1) })));
    expect(screen.getByRole("button", { name: "Nouvelle séance type" })).toBeInTheDocument();
  });

  it("le contenu d'une séance s'enregistre comme séance type", () => {
    renderApp("/seances");
    act(() => openSheet({ kind: "contenu", id: "s-2026-11-11" }));
    const n = tpls().length;
    click("Enregistrer comme séance type");
    expect(tpls()).toHaveLength(n + 1);
    expect(tpls().at(-1)!.items.map((i) => i.exerciseId)).toEqual(proposedPlan(wedSession())!.items.map((i) => i.exerciseId));
  });

  it("la feuille Programme choisit la séance type d'un jour ; ses séances à venir suivent", () => {
    renderApp("/seances");
    click("Programme");
    const pick = screen.getByLabelText("Vendredi : séance type") as HTMLSelectElement;
    const other = tpls()[0]!.id;
    fireEvent.change(pick, { target: { value: other } });
    click("Enregistrer le programme");
    expect(useApp.getState().program.find((p) => p.weekday === 4)!.templateId).toBe(other);
    expect(useApp.getState().sessions.find((s) => s.id === "s-2026-11-13")!.templateId).toBe(other);
  });
});

const wedSession = () => useApp.getState().sessions.find((s) => s.id === "s-2026-11-11")!;

describe("zones grises du planning", () => {
  const exo = (name: string) => useApp.getState().exercises.find((e) => e.name === name);

  it("exercice perso : type en secondes, nom unique, modifiable, et retiré des séances à venir une fois supprimé", () => {
    renderApp("/seances");
    act(() => openSheet({ kind: "exoNew" }));
    fireEvent.change(screen.getByLabelText("Nom de l'exercice"), { target: { value: "Squat" } });
    click("Créer l'exercice");
    expect(screen.getByText("Ce nom existe déjà dans ta bibliothèque.")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Nom de l'exercice"), { target: { value: "Planche lestée" } });
    click("Secondes");
    click("Créer l'exercice");
    expect(exo("Planche lestée")).toMatchObject({ kind: "temps", own: true });
    const id = exo("Planche lestée")!.id;

    act(() => openSheet({ kind: "exoNew", editId: id }));
    fireEvent.change(screen.getByLabelText("Nom de l'exercice"), { target: { value: "Planche lourde" } });
    click("Enregistrer");
    expect(exo("Planche lourde")).toMatchObject({ id, kind: "temps" });

    act(() => openSheet({ kind: "exoPick", target: { kind: "session", id: "s-2026-11-11" } }));
    fireEvent.change(screen.getByLabelText("Chercher un exercice"), { target: { value: "planche lourde" } });
    fireEvent.click(screen.getByText("Planche lourde").closest("button")!);
    expect(useApp.getState().sessions.find((s) => s.id === "s-2026-11-11")!.plan!.items.some((i) => i.exerciseId === id)).toBe(true);
    act(() => deleteExercise(id));
    expect(useApp.getState().sessions.find((s) => s.id === "s-2026-11-11")!.plan!.items.some((i) => i.exerciseId === id)).toBe(false);
  });

  it("séance type supprimée : les séances à venir sans contenu choisi ne pointent plus vers elle", () => {
    renderApp("/seances");
    const tplId = useApp.getState().sessions.find((s) => s.id === "s-2026-11-13")!.templateId!;
    expect(tplId).toBeTruthy();
    act(() => deleteTemplate(tplId));
    expect(useApp.getState().sessions.find((s) => s.id === "s-2026-11-13")!.templateId).toBeUndefined();
  });

  it("sans séance type : on en crée une avec l'exercice, ou on compose la séance", () => {
    renderApp("/seances");
    act(() => useApp.setState({ templates: [] }));
    act(() => openSheet({ kind: "exoToTpl", exerciseId: "sq" }));
    click("Créer une séance type avec Squat");
    expect(useApp.getState().templates).toHaveLength(1);
    expect(useApp.getState().templates[0]!.items.map((i) => i.exerciseId)).toEqual(["sq"]);
    act(() => useApp.setState({ templates: [] }));
    act(() => openSheet({ kind: "pickTpl", id: "s-2026-11-11" }));
    click("Composer la séance");
    expect(screen.getByRole("dialog", { name: "Ajouter un exercice" })).toBeInTheDocument();
  });
});
