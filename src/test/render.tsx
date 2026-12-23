import { render } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { mockSnapshot } from "@/api";
import { AppShell } from "@/app/App";
import { preloadPages } from "@/app/pages";
import { hydrate, initialConditions, useApp } from "@/store/app";

// Les écrans chargés à la demande sont déjà là : les parcours se testent sans attente.
await preloadPages();

/** Monte l'app sur une route, avec les données fictives fraîches (lun. 9 nov., 18 h 12). */
export function renderApp(path = "/", now?: string) {
  const snap = mockSnapshot();
  if (now) snap.now = now;
  hydrate(snap);
  useApp.setState({ conditions: initialConditions, demoOpen: false, banner: null, toast: null });
  return render(
    <MemoryRouter initialEntries={[path]}>
      <AppShell />
    </MemoryRouter>,
  );
}

export const monday = () => useApp.getState().sessions.find((s) => s.id === "s-2026-11-09")!;
