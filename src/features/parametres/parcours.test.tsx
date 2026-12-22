// @vitest-environment jsdom
import { act, fireEvent, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { applyTime, useApp } from "@/store/app";
import { exportData } from "@/store/settings";
import { renderApp } from "@/test/render";

const click = (name: string | RegExp) => fireEvent.click(screen.getAllByRole("button", { name })[0]!);

function reportTomorrowFatigue() {
  click("Je reporte");
  const sheet = screen.getByRole("dialog");
  fireEvent.click(within(sheet).getByRole("button", { name: /Demain/ }));
  fireEvent.click(within(sheet).getByRole("button", { name: "Fatigue" }));
  fireEvent.click(within(sheet).getByRole("button", { name: "Valider le report" }));
}

describe("réglages du coach", () => {
  it("l'aperçu suit la personnalité et le ton", () => {
    renderApp("/parametres/coach");
    expect(screen.getByText("19 h 30. Tu y vas, oui ou non ?")).toBeInTheDocument();
    click(/Le Sergent/);
    expect(screen.getByText("19 h 30. Tu te lèves. Tu y vas.")).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("Enregistré.");
  });

  it("l'exigence pilote vraiment le seuil de la confrontation", () => {
    renderApp("/parametres/coach");
    click(/Souple/);
    expect(useApp.getState().coach.demand).toBe("souple");
    fireEvent.click(screen.getAllByRole("link", { name: "Accueil" })[0]!);
    reportTomorrowFatigue();
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(useApp.getState().sessions.find((s) => s.id === "s-2026-11-09")?.status).toBe("reportee");
  });
});

describe("relances", () => {
  it("une relance tombée dans la plage silencieuse ne part pas", () => {
    renderApp("/", "2026-11-09T17:55");
    act(() => useApp.setState((s) => ({ notifications: { ...s.notifications, quietFrom: "17:30" } })));
    act(() => applyTime("2026-11-09T18:00"));
    expect(useApp.getState().banner).toBeNull();
  });

  it("une relance coupée sur la frise ne part pas", () => {
    renderApp("/parametres/notifications", "2026-11-09T17:55");
    click("Rappel, 18 h");
    act(() => applyTime("2026-11-09T18:00"));
    expect(useApp.getState().banner).toBeNull();
    act(() => applyTime("2026-11-09T19:00"));
    expect(useApp.getState().banner?.title).toBe("Tu pars quand ?");
  });
});

describe("profil", () => {
  it("changer l'objectif passe par une nouvelle signature, appliquée le lundi suivant", () => {
    vi.useFakeTimers();
    renderApp("/parametres/profil");
    click("Une séance de moins");
    click("Signer pour 2 séances");
    const sign = screen.getByRole("button", { name: /Maintenir 2 secondes pour signer/ });
    fireEvent.pointerDown(sign);
    act(() => vi.advanceTimersByTime(2000));
    vi.useRealTimers();
    const s = useApp.getState();
    expect(s.goals.at(-1)).toEqual({ from: "2026-11-16", goal: 2 });
    expect(s.commitment.text).toBe("Je m'engage à 2 séances par semaine. Pas de négociation le soir même.");
  });

  it("le prénom ne peut pas être vide", () => {
    renderApp("/parametres/profil");
    const input = screen.getByLabelText("Prénom");
    fireEvent.change(input, { target: { value: "" } });
    fireEvent.blur(input);
    expect(screen.getByText("Il me faut un prénom. Même un surnom.")).toBeInTheDocument();
  });
});

describe("mode pause", () => {
  it("suspend les séances et les relances, puis reprend", () => {
    renderApp("/parametres/pause");
    click("Vacances");
    click("Mettre en pause");
    const s = useApp.getState();
    expect(s.pause).toMatchObject({ motive: "Vacances", until: "2026-11-23" });
    expect(s.sessions.filter((x) => x.date >= "2026-11-09" && x.status === "prevue")).toHaveLength(0);
    click("Reprendre maintenant");
    expect(useApp.getState().pause).toBeNull();
  });
});

describe("mesures et photos du physique", () => {
  it("Confidentialité dit où elles sont, et l'export contient les mesures", async () => {
    renderApp("/parametres/confidentialite");
    expect(screen.getByText("Poids et mensurations (optionnel)").parentElement).toHaveTextContent("Sur ton compte, tant qu'il existe. Jamais envoyés à l'IA.");
    expect(screen.getByText("Photos du physique (optionnel)").parentElement).toHaveTextContent(/Sur cet appareil seulement/);
    let file: Blob | null = null;
    URL.createObjectURL = (b: Blob | MediaSource) => {
      file = b as Blob;
      return "blob:x";
    };
    exportData();
    const text = await new Promise<string>((ok) => {
      const r = new FileReader();
      r.onload = () => ok(String(r.result));
      r.readAsText(file!);
    });
    expect(JSON.parse(text).mesures).toEqual(useApp.getState().measures);
  });
});

describe("compte", () => {
  it("la suppression demande de taper SUPPRIMER", () => {
    renderApp("/parametres");
    click("Supprimer mon compte et mes données");
    const ok = screen.getByRole("button", { name: "Supprimer définitivement" });
    expect(ok).toBeDisabled();
    fireEvent.change(screen.getByLabelText("Tape SUPPRIMER pour confirmer"), { target: { value: "supprimer" } });
    fireEvent.click(ok);
    expect(screen.getByText("C'est effacé. Tout.")).toBeInTheDocument();
  });

  it("déconnexion puis reconnexion par code", async () => {
    renderApp("/parametres/compte");
    click("Me déconnecter");
    fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Me déconnecter" }));
    expect(screen.getByText("Reviens quand tu veux. Je t'attends.")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Code"), { target: { value: "123456" } });
    await act(async () => click("Valider le code"));
    expect(useApp.getState().conditions.expired).toBe(false);
  });
});

describe("frise des relances", () => {
  it("suit la vraie heure de séance, et dit que le rappel du matin part la veille", () => {
    renderApp("/parametres/notifications");
    act(() => useApp.setState((s) => ({ program: s.program.map((p) => ({ ...p, time: "07:00" })) })));
    expect(screen.getByRole("heading", { name: "Scénario · séance à 7 h" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Rappel, 5 h 30" })).toHaveTextContent("plage silencieuse : envoyé la veille à 20 h");
    expect(screen.queryByText("19 h 30")).not.toBeInTheDocument();
  });

  it("deux heures dans la semaine : on choisit laquelle regarder", () => {
    renderApp("/parametres/notifications");
    act(() => useApp.setState((s) => ({ program: s.program.map((p, i) => (i === 2 ? { ...p, time: "12:00" } : p)) })));
    fireEvent.click(screen.getByRole("button", { name: "12 h" }));
    expect(screen.getByRole("heading", { name: "Scénario · séance à 12 h" })).toBeInTheDocument();
  });
});
