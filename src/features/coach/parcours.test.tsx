// @vitest-environment jsdom
import { act, fireEvent, screen, within } from "@testing-library/react";
import { beforeAll, describe, expect, it } from "vitest";
import { setConditions, useApp } from "@/store/app";
import { coachTiming } from "@/store/coach";
import { monday, renderApp } from "@/test/render";

beforeAll(() => {
  coachTiming.typing = 0;
  Element.prototype.scrollIntoView = () => {};
});

/** Une réponse rapide ou une suggestion (le panneau de contexte, masqué sur iPhone, a aussi ses boutons). */
const chip = (name: string | RegExp) => {
  const all = screen.getAllByRole("button", { name });
  fireEvent.click(all.find((b) => b.classList.contains("chip")) ?? all[0]!);
};
const lastCoach = () => [...useApp.getState().thread].reverse().find((x) => x.kind === "coach")!;

describe("fil du coach", () => {
  it("montre les échanges du 2, du 6 et du 9 novembre, groupés par jour", () => {
    renderApp("/coach");
    expect(screen.getByText("Lun. 2 nov.")).toBeInTheDocument();
    expect(screen.getByText("Ven. 6 nov.")).toBeInTheDocument();
    expect(screen.getByText("Lun. 9 nov.")).toBeInTheDocument();
    expect(screen.getByText("Lundi, 19 h 30. 4 reports sur tes 6 derniers lundis. Ce soir, tu y vas ou on en reparle ?")).toBeInTheDocument();
    expect(screen.getByText("Le Lucide · Direct")).toBeInTheDocument();
  });
});

describe("parcours 5 : vraie contrainte", () => {
  it("« Je suis malade » : changement de ton, proposition, confirmation, série conservée", () => {
    renderApp("/coach");
    act(() => useApp.setState({ coachDraft: "Je suis malade" }));
    fireEvent.click(screen.getByRole("button", { name: "Envoyer" }));
    expect(lastCoach()).toMatchObject({
      text: "Malade, ça ne se discute pas. Tu ne t'entraînes pas ce soir. Je marque la séance comme excusée, ta série ne bouge pas. D'accord ?",
    });
    chip("Oui, marque-la excusée");
    expect(monday()).toMatchObject({ status: "excusee", motive: "Maladie" });
    expect(screen.getByText("Séance excusée")).toBeInTheDocument();
    expect(lastCoach().kind === "coach" && lastCoach().text).toBe("C'est fait. Repos. Ta série reste à 4 semaines. On reprend mercredi, 19 h 30, si ça va.");
  });

  it("la carte d'action s'annule", () => {
    renderApp("/coach");
    chip("Je n'irai pas");
    chip("J'abandonne, pas envie");
    expect(monday().status).toBe("abandonnee");
    fireEvent.click(screen.getByRole("button", { name: "Annuler" }));
    expect(monday().status).toBe("prevue");
    expect(screen.getByText("Action annulée. On en reste où on était.")).toBeInTheDocument();
  });
});

describe("report par la conversation : la confrontation est le message du coach", () => {
  it("« Je suis crevé, j'irai demain. » puis « Reporter à mardi 19 h 30 »", () => {
    renderApp("/coach");
    act(() => useApp.setState({ coachDraft: "Je suis crevé, j'irai demain." }));
    fireEvent.click(screen.getByRole("button", { name: "Envoyer" }));
    expect(lastCoach()).toMatchObject({
      text: "Crevé, c'est 3 de tes 8 dernières excuses. Tu as vraiment besoin de repos, ou c'est le lundi qui coince encore ? Si tu reportes, c'est mardi 19 h 30, et je te relance à 18 h.",
    });
    expect(screen.getByText("Ton engagement")).toBeInTheDocument();
    expect(screen.getByText("Tes excuses · 8 dernières semaines")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "J'y vais quand même" })).toBeInTheDocument();
    chip("Reporter à mardi 19 h 30");
    expect(monday()).toMatchObject({ status: "reportee", reason: "Fatigue" });
    expect(screen.getByText("lun. 9 nov. vers mar. 10 nov., 19 h 30 · Raison : Fatigue")).toBeInTheDocument();
  });
});

describe("sans IA", () => {
  it("le texte libre n'est pas envoyé, mais les réponses rapides marchent", () => {
    renderApp("/coach");
    act(() => setConditions({ ia: false }));
    expect(screen.getByText(/Coach indisponible. Répliques de secours actives/)).toBeInTheDocument();
    act(() => useApp.setState({ coachDraft: "Salut" }));
    fireEvent.click(screen.getByRole("button", { name: "Envoyer" }));
    expect(screen.getByText("Non envoyé")).toBeInTheDocument();
    chip("J'y vais");
    expect(monday().status).toBe("confirmee");
  });
});

describe("proposition du coach", () => {
  it("lendemain d'une manquée un lundi : la proposition acceptée change le programme", () => {
    renderApp("/coach", "2026-11-09T21:05");
    act(() => {
      useApp.setState((s) => ({
        sessions: s.sessions.map((x) => (x.id === "s-2026-11-09" ? { ...x, status: "manquee", autoMissed: true, missedAt: "2026-11-09T21:00" } : x)),
        now: "2026-11-10T09:00",
      }));
    });
    chip("J'étais crevé");
    const card = screen.getByText("Déplacer le lundi au mardi").closest("div")!;
    fireEvent.click(within(card).getByRole("button", { name: "Accepter" }));
    expect(useApp.getState().program.map((p) => p.weekday)).toEqual([1, 2, 4]);
    expect(screen.getByText("Programme modifié")).toBeInTheDocument();
  });
});
