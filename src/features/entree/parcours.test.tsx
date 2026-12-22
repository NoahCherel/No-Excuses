// @vitest-environment jsdom
import { act, fireEvent, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { useApp } from "@/store/app";
import { coachTiming } from "@/store/coach";
import { renderApp } from "@/test/render";

const click = (name: string | RegExp) => fireEvent.click(screen.getAllByRole("button", { name })[0]!);
const type = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });

describe("parcours 1 : premier lancement", () => {
  it("installation, connexion par code, onboarding, signature, permission, premier message du coach", async () => {
    coachTiming.typing = 0;
    Element.prototype.scrollIntoView = () => {};
    vi.useFakeTimers({ shouldAdvanceTime: true });
    renderApp("/entree/installation");
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Installe-moi d'abord.");
    click("Je suis sur ordinateur");

    click("Recevoir le code");
    expect(screen.getByText("Il me faut ton e-mail.")).toBeInTheDocument();
    type("E-mail", "sam@exemple");
    click("Recevoir le code");
    expect(screen.getByText("Ça ne ressemble pas à un e-mail. Vérifie l'arobase et le point.")).toBeInTheDocument();
    type("E-mail", "sam@exemple.fr");
    click("Recevoir le code");
    await act(async () => vi.advanceTimersByTime(1000));
    expect(screen.getByText("Six chiffres. Dans ta boîte mail.")).toBeInTheDocument();
    expect(screen.getByText(/Renvoyer le code dans 0:/)).toBeInTheDocument();
    type("Code", "000000");
    await act(async () => click("Valider le code"));
    expect(screen.getByText("Ce code a expiré. Demande-en un autre.")).toBeInTheDocument();
    type("Code", "123456");
    await act(async () => click("Valider le code"));

    expect(screen.getByText("1 sur 7")).toBeInTheDocument();
    click("Commencer");
    click("Continuer");
    expect(screen.getByText("Il me faut un prénom. Même un surnom.")).toBeInTheDocument();
    type("Prénom", "Sam");
    click("Continuer");
    click("Garder la forme");
    await act(async () => vi.advanceTimersByTime(300));
    expect(screen.getByText("4 sur 7")).toBeInTheDocument();
    click("Vendredi");
    expect(screen.getByText("2 séances par semaine")).toBeInTheDocument();
    click("Continuer");
    click("Heure : plus");
    click("Continuer");
    type("Nom de la salle", "Club Bastille");
    click("Continuer");
    click(/Le Mentor/);
    // Il n'a encore tenu aucune séance : l'aperçu ne lui invente pas de lundis.
    expect(screen.getByText(/Pars à .*, ça règle la moitié du problème/)).toBeInTheDocument();
    expect(screen.queryByText(/lundis/)).not.toBeInTheDocument();
    click("Voir mon engagement");

    expect(screen.getByText("« Je m'engage à 2 séances par semaine. Pas de négociation le soir même. »")).toBeInTheDocument();
    fireEvent.pointerDown(screen.getByRole("button", { name: /Maintenir 2 secondes/ }));
    await act(async () => vi.advanceTimersByTime(2000));

    expect(screen.getByText("Je t'écris avant chaque séance. Rien d'autre.")).toBeInTheDocument();
    click("Activer les relances");
    click("Autoriser");
    vi.useRealTimers();

    const s = useApp.getState();
    expect(s.firstDay).toBe(true);
    expect(s.profile).toMatchObject({ firstName: "Sam", email: "sam@exemple.fr", gym: "Club Bastille", sportGoal: "Garder la forme" });
    expect(s.program.map((p) => [p.weekday, p.time])).toEqual([
      [0, "20:00"],
      [2, "20:00"],
    ]);
    expect(s.coach.personality).toBe("mentor");
    expect(s.measures).toEqual([]);
    expect(screen.getByText(/Sam\. 2 séances par semaine : lundi, mercredi, 20 h\. C'est toi qui l'as signé\./)).toBeInTheDocument();
    click("Pas de routine");
    expect(useApp.getState().memories[0]?.text).toBe("A lâché ses abonnements précédents au bout d'un mois, faute de routine");
  });
});
