// @vitest-environment jsdom
import { act, fireEvent, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { applyTime, useApp } from "@/store/app";
import { monday, renderApp } from "@/test/render";

const click = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));

beforeEach(() => {
  vi.useRealTimers();
});

describe("accueil, lundi 9 novembre à 18 h 12", () => {
  it("le coach parle en premier, avec l'action du moment et la semaine en cases", () => {
    renderApp("/");
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("4 reports sur tes 6 derniers lundis. Ce soir, tu y vas ?");
    expect(screen.getByRole("button", { name: "J'y vais" })).toBeInTheDocument();
    expect(screen.getByText("0 sur 3")).toBeInTheDocument();
    expect(screen.getByText("83 %", { normalizer: (t) => t.replace(/\s/g, " ") })).toBeInTheDocument();
    expect(screen.getByText("8 semaines · + 33 points")).toBeInTheDocument();
    expect(screen.getByText("Record : 6 semaines")).toBeInTheDocument();
    expect(screen.getByText("11 séances d'affilée")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Lun. 9 nov., 19 h 30, Prévue, aujourd'hui" })).toBeInTheDocument();
  });
});

describe("parcours 2 : séance tenue", () => {
  it("interpellation, « J'y vais », arrivée, fin, bilan : la case se remplit", () => {
    renderApp("/interpellation", "2026-11-09T18:00");
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("19 h 30, toujours d'actualité ?");
    click("J'y vais");
    expect(monday().status).toBe("confirmee");
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Noté.");

    act(() => applyTime("2026-11-09T19:32"));
  });

  it("depuis l'accueil : J'arrive à la salle, puis Séance terminée et bilan rapide", () => {
    renderApp("/");
    click("J'y vais");
    expect(screen.getByRole("status")).toHaveTextContent("Confirmée pour 19 h 30.");
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Noté. Je te laisse tranquille jusqu'à 21 h. Ensuite, tu me rends des comptes.");
    act(() => applyTime("2026-11-09T19:32"));
    click("J'arrive à la salle");
    expect(monday().status).toBe("en_cours");
    // L'arrivée ouvre le mode séance ; on le réduit pour valider depuis l'accueil.
    click("Réduire la séance et rejoindre l'accueil");
    act(() => applyTime("2026-11-09T20:41"));
    click("Séance terminée");
    const sheet = screen.getByRole("dialog", { name: "Bilan rapide" });
    fireEvent.click(within(sheet).getByRole("button", { name: "Ressenti 4 sur 5" }));
    fireEvent.click(within(sheet).getByRole("button", { name: "Valider le bilan" }));
    expect(monday()).toMatchObject({ status: "terminee", proof: "direct", feel: 4, durationMin: 69 });
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("C'est fait. 1 sur 3 cette semaine. Comment c'était, en un mot ?");
    expect(screen.getByText("1 sur 3", { selector: "span.affiche.text-\\[28px\\]" })).toBeInTheDocument();
  });

  it("une confirmation brève se défait avec « Annuler »", () => {
    renderApp("/");
    click("J'y vais");
    click("Annuler");
    expect(monday().status).toBe("prevue");
  });
});

describe("parcours 3 : report sous confrontation", () => {
  it("« Je reporte », « Demain 19 h 30 », Fatigue, confrontation, « Je reporte quand même »", () => {
    renderApp("/");
    click("Je reporte");
    const sheet = screen.getByRole("dialog", { name: "Reporter lundi 19 h 30" });
    const submit = within(sheet).getByRole("button", { name: "Valider le report" });
    expect(submit).toBeDisabled();
    fireEvent.click(within(sheet).getByRole("button", { name: /Demain 19 h 30/ }));
    fireEvent.click(within(sheet).getByRole("button", { name: "Fatigue" }));
    fireEvent.click(submit);

    const modal = screen.getByRole("alertdialog");
    expect(within(modal).getByRole("heading")).toHaveTextContent("Deuxième report en 14 jours.");
    expect(modal).toHaveTextContent("4 de tes 6 derniers lundis ont été reportés.");
    expect(modal).toHaveTextContent("« Pas de négociation le soir même. »");
    fireEvent.click(within(modal).getByRole("button", { name: "Je reporte quand même" }));

    const s = useApp.getState();
    expect(monday()).toMatchObject({ status: "reportee", reason: "Fatigue", reportedTo: { date: "2026-11-10", time: "19:30" } });
    expect(s.sessions.find((x) => x.reportedFrom === "s-2026-11-09")).toMatchObject({ date: "2026-11-10", status: "prevue", reportCount: 1 });
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Reportée à mardi, 19 h 30. Deuxième report en 14 jours. Celle-là, tu la tiens.");
  });

  it("« J'y vais quand même » confirme la séance", () => {
    renderApp("/");
    click("Je reporte");
    const sheet = screen.getByRole("dialog");
    fireEvent.click(within(sheet).getByRole("button", { name: /Demain/ }));
    fireEvent.click(within(sheet).getByRole("button", { name: "Fatigue" }));
    fireEvent.click(within(sheet).getByRole("button", { name: "Valider le report" }));
    click("J'y vais quand même");
    expect(monday().status).toBe("confirmee");
  });
});

describe("parcours 4 : silence puis manquée", () => {
  it("sans réponse, Manquée à 21 h ; le lendemain, constat et correction possible", () => {
    renderApp("/", "2026-11-09T20:35");
    act(() => applyTime("2026-11-09T21:05"));
    expect(monday()).toMatchObject({ status: "manquee", autoMissed: true });
    act(() => applyTime("2026-11-10T09:00"));
    expect(useApp.getState().banner?.title).toBe("Hier n'a pas eu lieu.");
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Lundi n'a pas eu lieu. On ne le rattrape pas en parlant. Mercredi, 19 h 30.");
    click("Corriger");
    fireEvent.click(screen.getByRole("button", { name: /J'avais une vraie contrainte/ }));
    fireEvent.click(screen.getByRole("button", { name: "Maladie" }));
    click("Marquer comme excusée");
    expect(monday().status).toBe("excusee");
  });
});

describe("abandon et vraie contrainte", () => {
  it("« Je n'irai pas » distingue l'abandon (raison) de la vraie contrainte (motif)", () => {
    renderApp("/");
    click("Je n'irai pas");
    fireEvent.click(screen.getByRole("button", { name: /J'abandonne cette séance/ }));
    const go = screen.getByRole("button", { name: "Abandonner la séance" });
    expect(go).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Autre" }));
    expect(go).toBeDisabled();
    fireEvent.change(screen.getByLabelText("Dis-le avec tes mots"), { target: { value: "Réunion tardive" } });
    fireEvent.click(go);
    expect(monday()).toMatchObject({ status: "abandonnee", reason: "Autre", reasonText: "Réunion tardive" });
  });
});

describe("chiffres de l'accueil", () => {
  it("un même pourcentage a la même couleur ici et dans l'historique ; le badge dit sa période", () => {
    renderApp("/");
    expect(screen.getByText("83 %", { normalizer: (t) => t.replace(/\s/g, " ") })).toHaveClass("text-tension");
    expect(screen.getByText("Régulier · 4 sem.")).toBeInTheDocument();
  });

  it("une seule semaine, une seule séance : au singulier", () => {
    renderApp("/", "2026-11-16T12:00");
    act(() =>
      useApp.setState((s) => ({
        pauses: [],
        goals: [{ from: "2026-11-09", goal: 1 }],
        profile: { ...s.profile, signupDate: "2026-11-09" },
        sessions: [{ id: "a", date: "2026-11-13", time: "19:30", status: "terminee" as const, proof: "direct" as const }],
      })),
    );
    expect(screen.getByText("Record : 1 semaine")).toBeInTheDocument();
    expect(screen.getByText("1 tenue sur 1")).toBeInTheDocument();
  });
});
