// @vitest-environment jsdom
import { exercises } from "@/data/library";
import { act, fireEvent, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { openSheet, useApp } from "@/store/app";
import { proposedPlan, updateTemplate } from "@/store/planning";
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
