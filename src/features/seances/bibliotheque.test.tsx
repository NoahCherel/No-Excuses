// @vitest-environment jsdom
import { act, fireEvent, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { openSheet, useApp } from "@/store/app";
import { renderApp } from "@/test/render";

afterEach(() => vi.unstubAllGlobals());
const click = (name: string | RegExp) => fireEvent.click(screen.getAllByRole("button", { name })[0]!);
const pictures = (el: ParentNode = document) => el.querySelectorAll("[data-exercise-image]").length;

describe("bibliothèque : une longue liste, affichée par morceaux", () => {
  it("compte tout, n'en dessine que le début, et déroule la suite", () => {
    renderApp("/seances");
    fireEvent.click(screen.getByRole("tab", { name: "Exercices" }));
    const total = useApp.getState().exercises.length;
    expect(screen.getByText(`${total} exercices`)).toBeInTheDocument();
    expect(pictures()).toBeLessThanOrEqual(30);
    const before = pictures();
    click(/^Afficher la suite/);
    expect(pictures()).toBeGreaterThan(before);
    // Un nouveau filtre repart du début, sans rien cacher.
    click("Avant-bras");
    expect(screen.queryByRole("button", { name: /^Afficher la suite/ })).toBeNull();
    expect(screen.getByText("Rouleau de poignets")).toBeInTheDocument();
  });

  it("entre par le muscle, les étirements à part ; une recherche vide propose de chercher partout", () => {
    renderApp("/seances");
    fireEvent.click(screen.getByRole("tab", { name: "Exercices" }));
    click("Étirements");
    expect(screen.getByRole("button", { name: /^Étirement de l'épaule au mur/ })).toBeInTheDocument();
    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "développé couché" } });
    click("Chercher partout");
    expect(screen.getByRole("button", { name: /^Développé couché haltères/ })).toBeInTheDocument();
    click("Effacer la recherche");
    click("Mollets");
    // Le renforcement seul, et seulement le matériel qui existe pour ce muscle.
    expect(screen.queryByRole("button", { name: /^Cercles de cheville/ })).toBeNull();
    expect(within(screen.getByRole("group", { name: "Matériel" })).queryByRole("button", { name: "Sangles" })).toBeNull();
  });

  it("la fiche propose des remplaçants, et on revient à l'exercice de départ", () => {
    renderApp("/seances");
    act(() => openSheet({ kind: "exo", exerciseId: "dc" }));
    fireEvent.click(within(screen.getByRole("group", { name: "Exercices qui font le même travail" })).getAllByRole("button")[0]!);
    expect(screen.queryByRole("dialog", { name: "Développé couché" })).toBeNull();
    click("Revenir à Développé couché");
    expect(screen.getByRole("dialog", { name: "Développé couché" })).toBeInTheDocument();
  });

  it("la suite arrive seule en défilant", () => {
    let fire: (() => void) | null = null;
    vi.stubGlobal(
      "IntersectionObserver",
      class {
        constructor(cb: (e: { isIntersecting: boolean }[]) => void) {
          fire = () => cb([{ isIntersecting: true }]);
        }
        observe() {}
        disconnect() {}
      },
    );
    renderApp("/seances");
    fireEvent.click(screen.getByRole("tab", { name: "Exercices" }));
    const before = pictures();
    act(() => fire!());
    expect(pictures()).toBeGreaterThan(before);
  });

  it("ajouter un exercice : même règle, et la recherche trouve tout de suite le dernier de la liste", () => {
    renderApp("/seances");
    act(() => openSheet({ kind: "exoPick", target: { kind: "session", id: "s-2026-11-09" } }));
    const sheet = screen.getByRole("dialog");
    expect(pictures(sheet)).toBeLessThanOrEqual(30);
    fireEvent.change(within(sheet).getByRole("searchbox"), { target: { value: "patineur" } });
    expect(within(sheet).getByRole("button", { name: /Sauts de patineur/ })).toBeInTheDocument();
  });
});

describe("carte du corps", () => {
  it("un petit groupe oublié n'est pas reproché", () => {
    renderApp("/historique");
    fireEvent.click(screen.getByRole("tab", { name: "Corps" }));
    const line = screen.getByText(/^(Rien pour|Rien d'oublié|Rien encore)/).textContent!;
    expect(line).not.toMatch(/avant-bras|adducteurs|lombaires|trapèzes/i);
  });
});
