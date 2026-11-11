// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { blocksOf, CoachText } from "./CoachText";

describe("texte du coach", () => {
  it("une phrase simple reste une phrase", () => {
    expect(blocksOf("Lundi, 19 h 30. Tu y vas ?")).toEqual([{ kind: "p", text: "Lundi, 19 h 30. Tu y vas ?" }]);
  });

  it("regroupe les puces et les étapes numérotées en listes", () => {
    expect(blocksOf("Voilà.\n- Un\n• Deux\n1. Premier\n2) Second\nFin ?")).toEqual([
      { kind: "p", text: "Voilà." },
      { kind: "ul", items: ["Un", "Deux"] },
      { kind: "ol", items: ["Premier", "Second"] },
      { kind: "p", text: "Fin ?" },
    ]);
  });

  it("affiche le gras, et laisse une étoile seule en texte", () => {
    render(<CoachText text={"- **Placement** : dos plat.\n- 3 * 10 répétitions."} />);
    expect(screen.getByText("Placement").tagName).toBe("STRONG");
    expect(screen.getByText("3 * 10 répétitions.")).toBeInTheDocument();
    expect(screen.getAllByRole("listitem")).toHaveLength(2);
  });

  it("pendant l'affichage progressif, un gras pas encore fermé ne casse rien", () => {
    render(<CoachText text="**Placem" />);
    expect(screen.getByText("**Placem")).toBeInTheDocument();
  });
});
