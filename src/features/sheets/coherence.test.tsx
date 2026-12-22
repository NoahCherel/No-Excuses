// @vitest-environment jsdom
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { mk } from "@/domain/__fixtures__/session";
import { excuse, hydrate, openSheet, useApp } from "@/store/app";
import { mockSnapshot } from "@/api";
import { chat } from "@/store/coach";
import { monday, renderApp } from "@/test/render";

const click = (name: string | RegExp) => fireEvent.click(screen.getAllByRole("button", { name })[0]!);
const patchMonday = (p: Partial<ReturnType<typeof monday>>) => act(() => useApp.setState((s) => ({ sessions: s.sessions.map((x) => (x.id === "s-2026-11-09" ? { ...x, ...p } : x)) })));

describe("mêmes gestes, mêmes effets", () => {
  it("« J'arrive à la salle » depuis la fiche ouvre le mode séance, comme depuis l'accueil", () => {
    renderApp("/seances", "2026-11-09T19:25");
    patchMonday({ status: "confirmee", confirmedAt: "2026-11-09T18:12" });
    act(() => openSheet({ kind: "fiche", id: "s-2026-11-09" }));
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "J'arrive à la salle" }));
    expect(monday().status).toBe("en_cours");
    expect(screen.getByRole("button", { name: "Série 1 faite" })).toBeInTheDocument();
  });

  it("troisième excusée en 30 jours : signalée aussi depuis les boutons, sans pression", () => {
    renderApp("/");
    act(() => useApp.setState((s) => ({ sessions: [...s.sessions.filter((x) => x.status !== "excusee"), mk({ id: "e1", date: "2026-10-28", status: "excusee", motive: "Maladie" }), mk({ id: "e2", date: "2026-11-04", status: "excusee", motive: "Maladie" })] })));
    act(() => excuse("s-2026-11-09", "Maladie"));
    expect(monday()).toMatchObject({ status: "excusee", flagged: true });
    expect(useApp.getState().toast?.message).toBe("Séance excusée, la troisième en 30 jours. Si ça dure, la pause est faite pour ça.");
  });

  it("le même exercice ne s'ajoute pas deux fois", () => {
    renderApp("/seances");
    const target = { kind: "tpl" as const, id: useApp.getState().templates[0]!.id };
    const before = useApp.getState().templates[0]!.items.map((i) => i.exerciseId);
    act(() => openSheet({ kind: "exoPick", target }));
    fireEvent.change(screen.getByLabelText("Chercher un exercice"), { target: { value: "développé couché" } });
    expect(within(screen.getByRole("dialog")).getByRole("button", { name: /^Développé couché\b.*Déjà dans la séance/ })).toBeDisabled();
    expect(useApp.getState().templates[0]!.items.map((i) => i.exerciseId)).toEqual(before);
  });

  it("aux haltères, le pas est d'un kilo aussi pendant la préparation", () => {
    renderApp("/seances");
    const t = useApp.getState().templates[0]!;
    const index = t.items.findIndex((i) => i.exerciseId === "el");
    const w = t.items[index]!.weightKg!;
    act(() => openSheet({ kind: "itemEdit", target: { kind: "tpl", id: t.id }, index }));
    click("Charge : plus");
    expect(useApp.getState().templates[0]!.items[index]!.weightKg).toBe(w + 1);
  });

  it("plus de jour libre : annonce la vraie prochaine séance, pas « lundi, 19 h 30 »", () => {
    renderApp("/seances", "2026-11-15T21:00");
    act(() =>
      useApp.setState((s) => ({
        program: [{ weekday: 1, time: "07:00" }],
        sessions: s.sessions.map((x) => (x.date >= "2026-11-09" ? { ...x, status: "terminee" as const } : x)).concat(mk({ id: "dim", date: "2026-11-15", status: "terminee" })),
      })),
    );
    act(() => openSheet({ kind: "ajout" }));
    expect(screen.getByRole("dialog")).toHaveTextContent("Plus un seul jour libre cette semaine. Prochaine séance : mardi prochain, 7 h.");
  });
});

describe("pastille « non lu »", () => {
  it("n'apparaît que s'il y a du nouveau depuis la dernière lecture", () => {
    localStorage.clear();
    const { unmount } = renderApp("/coach");
    const read = useApp.getState().thread;
    unmount();
    act(() => hydrate(mockSnapshot(), false));
    expect(useApp.getState().unread).toBe(false);
    act(() => hydrate({ ...mockSnapshot(), thread: [...read, { kind: "coach", id: "neuf", at: "2026-11-09T20:00", text: "Alors ?" }] }, false));
    expect(useApp.getState().unread).toBe(true);
  });
});

describe("le coach ne parle pas d'un jour que tu n'as plus", () => {
  it("sans lundi au programme, il ne propose pas de déplacer le lundi", async () => {
    renderApp("/coach");
    act(() => useApp.setState({ program: [{ weekday: 2, time: "19:30" }, { weekday: 4, time: "19:30" }] }));
    act(() => chat("Changer un jour", "plan"));
    await waitFor(() => expect(useApp.getState().thread.at(-1)).toMatchObject({ kind: "coach" }));
    expect(useApp.getState().thread.at(-1)).toMatchObject({ text: "Ton programme tient. Tu veux changer un jour ? Ça se fait dans Séances, avec ou sans moi." });
  });
});
