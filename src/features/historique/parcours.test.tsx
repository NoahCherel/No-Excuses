// @vitest-environment jsdom
import { fireEvent, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { useApp } from "@/store/app";
import { firstDayPreset } from "@/store/demo";
import { renderApp } from "@/test/render";

const nbsp = (t: string) => t.replace(/\s/g, " ");
const click = (name: string | RegExp) => fireEvent.click(screen.getAllByRole("button", { name })[0]!);

describe("historique, 8 semaines", () => {
  it("assiduité, indicateurs et rappel depuis l'inscription", () => {
    renderApp("/historique");
    expect(screen.getByText("83 %", { normalizer: nbsp })).toBeInTheDocument();
    expect(screen.getByText(/19 tenues sur 23 comptabilisées/)).toHaveTextContent("19 tenues sur 23 comptabilisées. Semaines complètes, jusqu'au dim. 8 nov.");
    expect(screen.getByText("Depuis l'inscription : 78 séances en 36 semaines. Meilleure série : 6 semaines, du 13 avr. au 24 mai.")).toBeInTheDocument();
  });

  it("les graphiques affichent leurs valeurs au toucher", () => {
    renderApp("/historique");
    expect(screen.getByText("S45 · lun. 2 nov. : 3 tenues, 0 ratée")).toBeInTheDocument();
    click("Semaine 40, 1 tenue, 2 ratées");
    expect(screen.getByText("S40 · lun. 28 sept. : 1 tenue, 2 ratées")).toBeInTheDocument();
    expect(screen.getByText("S45 : 100 % sur 4 semaines glissantes")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("tab", { name: "Excuses" }));
    expect(screen.getByText("Le lundi tient le moins bien : 4 sur 8 le jour prévu.")).toBeInTheDocument();
  });

  it("le casier : relevé, lecture du coach, séances concernées", () => {
    renderApp("/historique");
    fireEvent.click(screen.getByRole("tab", { name: "Excuses" }));
    expect(screen.getByText("Ton problème n'est pas la fatigue. C'est le lundi.")).toBeInTheDocument();
    click("Fatigue : 3 fois. Voir les séances.");
    const sheet = screen.getByRole("dialog", { name: "Fatigue" });
    expect(sheet).toHaveTextContent("3 séances concernées. Tes mots, pas les miens.");
    expect(within(sheet).getByText("Lun. 12 oct.")).toBeInTheDocument();
  });

  it("la liste se filtre par statut", () => {
    renderApp("/historique");
    fireEvent.click(screen.getByRole("tab", { name: "Séances" }));
    fireEvent.click(within(screen.getByText(/^Séances · /).parentElement!).getByRole("button", { name: "Reportées" }));
    expect(screen.getByText("Séances · 5 sur la période")).toBeInTheDocument();
  });

  it("vide avant la première séance", () => {
    renderApp("/historique");
    firstDayPreset();
    expect(useApp.getState().firstDay).toBe(true);
  });
});

describe("bilan du dimanche", () => {
  it("quatre panneaux, un verdict, un engagement", () => {
    renderApp("/bilan-hebdo");
    expect(screen.getByText("3 sur 3")).toBeInTheDocument();
    click("Suivant");
    expect(screen.getByText("Record : 6 semaines, du 13 avr. au 24 mai. Encore deux pour l'égaler.")).toBeInTheDocument();
    click("Suivant");
    expect(screen.getByText("« J'irai demain. »")).toBeInTheDocument();
    expect(screen.getByText("4 lundis reportés sur 6")).toBeInTheDocument();
    click("Suivant");
    expect(screen.getByText("Trois sur trois, mais le lundi a encore glissé. Cette semaine, tu le tiens à l'heure ?")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Je m'engage" })).toBeDisabled();
    click("Lundi à l'heure, sans report");
    click("Je m'engage");
    expect(useApp.getState().memories.at(-1)?.text).toBe("Engagement pour la semaine 46 : lundi à l'heure, sans report");
  });
});
