// @vitest-environment jsdom
import { act, fireEvent, screen, within } from "@testing-library/react";
import { beforeAll, describe, expect, it } from "vitest";
import { warmMotions } from "@/api/motions";
import { applyTime, setConditions, toast } from "@/store/app";
import { coachTiming } from "@/store/coach";
import { useWorkoutUi } from "@/store/workout";
import { monday, renderApp } from "@/test/render";

beforeAll(() => {
  coachTiming.typing = 0;
  Element.prototype.scrollIntoView = () => {};
});

const click = (name: string | RegExp) => fireEvent.click(screen.getAllByRole("button", { name })[0]!);
const title = () => screen.getByRole("heading", { level: 1 });

/** Ouvre le mode séance du lundi, premier exercice : développé couché, 4 séries. */
function enter() {
  renderApp("/");
  click("J'y vais");
  act(() => applyTime("2026-11-09T19:32"));
  click("J'arrive à la salle");
}

// La liste des mouvements 3D, déjà là comme après la première question.
beforeAll(warmMotions);

describe("mode séance : régler en cours de route", () => {
  it("ajoute et retire une série ; le contenu et la saisie suivent", () => {
    enter();
    click("Ajouter une série");
    expect(monday().log![0]).toHaveLength(5);
    expect(monday().plan!.items[0]!.sets).toBe(5);
    click("Retirer une série");
    click("Retirer une série");
    expect(monday().log![0]).toHaveLength(3);
  });

  it("le repos se règle par exercice, et la série suivante le prend", () => {
    enter();
    click(/^Repos : 1:30/);
    click("Série 1 faite");
    expect(screen.getByRole("timer", { name: "Repos" })).toHaveTextContent("2:00");
  });

  it("remplace un exercice pas commencé par un autre du même muscle", () => {
    enter();
    click("Remplacer");
    click(/Développé incliné haltères/);
    expect(title()).toHaveTextContent("Développé incliné haltères");
    expect(monday().plan!.items[0]).toMatchObject({ exerciseId: "dih", sets: 4, reps: 8 });
    expect(monday().log![0]).toHaveLength(4);
    click("Série 1 faite");
    expect(screen.getByRole("button", { name: "Remplacer : impossible, l'exercice est commencé" })).toBeDisabled();
  });

  it("garde une note sur l'exercice", () => {
    enter();
    click("Note");
    fireEvent.change(screen.getByLabelText("Note"), { target: { value: "Épaule qui tire" } });
    click("Enregistrer");
    expect(monday().plan!.items[0]!.note).toBe("Épaule qui tire");
    expect(screen.getByText("Note : Épaule qui tire")).toBeInTheDocument();
  });

  it("dit que c'est la première fois quand rien n'a encore été saisi sur l'exercice", () => {
    enter();
    click("Remplacer");
    click(/Développé incliné barre/);
    expect(screen.getByText(/Première fois sur cet exercice/)).toBeInTheDocument();
  });

  it("met chaque série en face de la dernière fois", () => {
    enter();
    const sets = within(screen.getByRole("group", { name: "Séries" }));
    expect(sets.getByText("Mar. 3 nov.")).toBeInTheDocument();
    const first = sets.getByRole("button", { name: /^Série 1, à faire/ });
    expect(first).toHaveTextContent("10 × 60 kg");
    expect(first).toHaveTextContent("8 × 62,5 kg");
  });

  it("la fiche s'ouvre pendant la séance sans rien pouvoir y changer", () => {
    enter();
    click(/^Fiche de Développé couché/);
    const sheet = within(screen.getByRole("dialog", { name: "Développé couché" }));
    expect(sheet.getByRole("group", { name: "Exercices qui font le même travail" })).toBeInTheDocument();
    expect(sheet.queryByRole("button", { name: "Ajouter à une séance type" })).toBeNull();
    fireEvent.click(sheet.getByRole("button", { name: "Revenir à la séance" }));
    expect(title()).toHaveTextContent("Développé couché");
  });

  it("affiche les disques par côté sur une barre, modifie une série seule et enchaîne un superset", () => {
    enter();
    expect(screen.getByText("Par côté (barre 20 kg) : 20 + 1,25 kg")).toBeInTheDocument();
    click("Série 1 faite");
    // Sélectionner la série 1 déjà faite et monter sa charge seule sans toucher aux séries 2-4
    click(/^Série 1, faite/);
    click("Charge : plus");
    expect(monday().log![0]!.map((q) => q.weightKg)).toEqual([65, 62.5, 62.5, 62.5]);
    click("OK");
    // Activer le superset avec Rowing barre et valider la série 2 -> passe à Rowing barre sans repos
    click("Enchaîner en superset avec l'exercice suivant");
    expect(screen.getByText(/Superset avec Rowing barre/)).toBeInTheDocument();
    click(/Série 2, puis superset/);
    expect(title()).toHaveTextContent("Rowing barre");
    expect(screen.queryByRole("timer", { name: "Repos" })).not.toBeInTheDocument();
  });
});

describe("mode séance : passer d'un exercice à l'autre", () => {
  it("le message qui couvre l'en-tête se ferme d'un toucher", () => {
    enter();
    act(() => toast("Développé couché : 62,5 kg. Jamais autant avant."));
    fireEvent.click(screen.getByText(/Jamais autant avant/));
    expect(screen.queryByText(/Jamais autant avant/)).not.toBeInTheDocument();
  });

  it("le nouvel exercice s'ouvre en haut, sur sa démonstration entière", () => {
    enter();
    const page = document.querySelector<HTMLElement>("main .scroll")!;
    page.scrollTop = 180;
    click("Passer cet exercice");
    expect(page.scrollTop).toBe(0);
  });
});

describe("mode séance : le coach", () => {
  it("« Trop lourd » baisse les séries restantes de l'exercice à l'écran, et s'annule", () => {
    enter();
    click("Série 1 faite");
    click("Coach");
    act(() => setConditions({ ia: false }));
    click("Trop lourd");
    expect(monday().log![0]!.map((q) => q.weightKg)).toEqual([62.5, 57.5, 57.5, 57.5]);
    expect(screen.getByText("Séance en cours modifiée")).toBeInTheDocument();
    click("Annuler");
    expect(monday().log![0]!.map((q) => q.weightKg)).toEqual([62.5, 62.5, 62.5, 62.5]);
  });

  it("« Trop facile » monte d'un cran, « Explique cet exercice » donne le conseil et les muscles", () => {
    enter();
    click("Coach");
    act(() => setConditions({ ia: false }));
    click("Trop facile");
    expect(monday().log![0]![0]!.weightKg).toBe(65);
    click("Explique cet exercice");
    expect(screen.getAllByText("Développé couché").some((el) => el.tagName === "STRONG")).toBe(true);
    expect(screen.getByText("Omoplates serrées, pieds au sol.")).toBeInTheDocument();
    expect(screen.getByText(": pectoraux, avant d'épaule, triceps.", { exact: false })).toBeInTheDocument();
  });
});

describe("mode séance : l'exercice et la saisie à la main", () => {
  it("ajoute un exercice par sa recherche, le monte, puis le retire tant qu'il n'est pas commencé", () => {
    enter();
    const n = monday().plan!.items.length;
    click("Ajouter un exercice à la séance");
    fireEvent.change(screen.getAllByLabelText("Chercher un exercice").at(-1)!, { target: { value: "hip thrust" } });
    fireEvent.click(screen.getByText("Hip thrust").closest("button")!);
    expect(monday().plan!.items.at(-1)!.exerciseId).toBe("ht");
    expect(monday().log).toHaveLength(n + 1);
    expect(title()).toHaveTextContent("Hip thrust");
    click("Monter Hip thrust");
    expect(monday().plan!.items[n - 1]!.exerciseId).toBe("ht");
    expect(title()).toHaveTextContent("Hip thrust");
    click("Retirer Hip thrust de la séance");
    expect(monday().plan!.items.some((x) => x.exerciseId === "ht")).toBe(false);
  });

  it("la charge se tape au clavier, et le repos continue quand on change d'exercice", () => {
    enter();
    act(() => useWorkoutUi.setState({ rest: {}, timer: null })); // repos par défaut : 1:30
    const charge = screen.getByLabelText("Charge : saisir");
    fireEvent.focus(charge);
    fireEvent.change(charge, { target: { value: "57,5" } });
    fireEvent.blur(charge);
    expect(monday().log![0]!.every((q) => q.weightKg === 57.5)).toBe(true);
    click("Série 1 faite");
    expect(screen.getByRole("timer", { name: "Repos" })).toBeInTheDocument();
    click("Passer cet exercice");
    expect(screen.getByRole("timer", { name: "Repos" })).toBeInTheDocument();
    click("30 secondes de repos en moins");
    expect(screen.getByRole("timer", { name: "Repos" })).toHaveTextContent("1:00");
  });
});
