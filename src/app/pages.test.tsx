// @vitest-environment jsdom
import { act, fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { lazyPage } from "./pages";

const Hello = ({ name }: { name: string }) => <p>Bonjour {name}</p>;

describe("écrans chargés à la demande", () => {
  it("attend son code, puis s'affiche ; déjà chargé, il est là tout de suite", async () => {
    const load = vi.fn(async () => Hello);
    const Page = lazyPage(load);
    const { unmount } = render(<Page name="Léo" />);
    expect(screen.queryByText("Bonjour Léo")).toBeNull();
    await act(async () => {});
    expect(screen.getByText("Bonjour Léo")).toBeInTheDocument();
    unmount();
    render(<Page name="Ana" />);
    expect(screen.getByText("Bonjour Ana")).toBeInTheDocument();
    expect(load).toHaveBeenCalledTimes(1);
  });

  it("chargé d'avance : aucune attente", async () => {
    const Page = lazyPage(async () => Hello);
    await Page.preload();
    render(<Page name="Léo" />);
    expect(screen.getByText("Bonjour Léo")).toBeInTheDocument();
  });

  it("réseau coupé : le dit, et « Réessayer » suffit une fois revenu", async () => {
    let down = true;
    const Page = lazyPage(async () => {
      if (down) throw new Error("réseau");
      return Hello;
    });
    render(<Page name="Léo" />);
    await act(async () => {});
    expect(screen.getByRole("alert")).toHaveTextContent("Cet écran n'a pas pu se charger.");
    down = false;
    fireEvent.click(screen.getByRole("button", { name: "Réessayer" }));
    await act(async () => {});
    expect(screen.getByText("Bonjour Léo")).toBeInTheDocument();
  });
});
