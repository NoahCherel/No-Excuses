// @vitest-environment jsdom
import { act, fireEvent, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { applyTime, useApp } from "@/store/app";
import { monday, renderApp } from "@/test/render";

const click = (name: string | RegExp) => fireEvent.click(screen.getAllByRole("button", { name })[0]!);

describe("contenu de la séance du jour", () => {
  it("« Ce soir : Haut du corps · 6 exercices, proposée par le coach » ouvre le contenu, qui s'accepte", () => {
    renderApp("/");
    click(/Ce soir : Haut du corps/);
    expect(screen.getByRole("dialog", { name: "Haut du corps" })).toHaveTextContent("Proposée par le coach · 6 exercices · environ 1 h");
    expect(screen.getByText(/Développé couché : 62,5 kg au lieu de 60 kg/)).toBeInTheDocument();
    click("Accepter la séance");
    expect(monday().plan).toMatchObject({ accepted: true, name: "Haut du corps" });
  });
});

describe("parcours 2 avec mode séance", () => {
  it("J'arrive à la salle ouvre le mode séance ; un toucher par série, repos de 90 s ; Terminer ouvre le récapitulatif", () => {
    renderApp("/");
    click("J'y vais");
    act(() => applyTime("2026-11-09T19:32"));
    click("J'arrive à la salle");
    expect(monday().status).toBe("en_cours");
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Développé couché");
    expect(screen.getByText("Exercice 1 sur 6")).toBeInTheDocument();
    click("Série 1 faite");
    expect(monday().log![0]![0]!.done).toBe(true);
    expect(screen.getByRole("timer", { name: "Repos" })).toHaveTextContent("1:30");
    expect(screen.getByRole("status")).toHaveTextContent("Développé couché : 62,5 kg. Jamais autant avant.");
    click("Série 2 faite");
    click("Série 3 faite");
    click("Série 4, puis suivant");
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Rowing barre");
    act(() => applyTime("2026-11-09T20:40"));
    click("Terminer");
    // Il reste des séries : confirmation d'abord.
    const ask = screen.getByRole("alertdialog");
    expect(ask).toHaveTextContent("Il reste 16 séries.");
    fireEvent.click(within(ask).getByRole("button", { name: "Terminer" }));
    expect(monday()).toMatchObject({ status: "terminee", proof: "direct", durationMin: 68 });
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Développé couché : 62,5 kg. Tu n'avais jamais mis autant.");
    expect(screen.getByText("4 sur 20")).toBeInTheDocument();
    click("Ressenti 4 sur 5");
    expect(monday().feel).toBe(4);
    const thread = useApp.getState().thread;
    expect(thread.at(-2)).toMatchObject({ kind: "action", title: "Séance terminée", detail: "Haut du corps · 4 séries sur 20 · validée en direct" });
  });
});

describe("corriger une séance finie", () => {
  function finished() {
    renderApp("/");
    click("J'y vais");
    act(() => applyTime("2026-11-09T19:32"));
    click("J'arrive à la salle");
    click("Série 1 faite");
    act(() => applyTime("2026-11-09T20:40"));
    click("Terminer");
    fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Terminer" }));
  }

  it("dans les 24 h : la saisie se corrige depuis le récapitulatif, la séance reste terminée", () => {
    finished();
    click("Corriger la saisie");
    expect(screen.getByRole("button", { name: "Enregistrer" })).toBeInTheDocument();
    click("Série 1, faite. Toucher pour modifier.");
    click("Décocher");
    click("Enregistrer");
    expect(monday()).toMatchObject({ status: "terminee", proof: "direct" });
    expect(monday().log![0]![0]!.done).toBe(false);
    expect(screen.getByRole("status")).toHaveTextContent("Correction enregistrée.");
  });

  it("au-delà de 24 h : plus de correction, ni de ressenti", () => {
    finished();
    act(() => applyTime("2026-11-10T21:00"));
    expect(screen.queryByRole("button", { name: "Corriger la saisie" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Ressenti 4 sur 5" })).not.toBeInTheDocument();
  });
});
