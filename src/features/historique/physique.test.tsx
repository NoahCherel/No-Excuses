// @vitest-environment jsdom
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { mk } from "@/domain/__fixtures__/session";
import type { PlanItem } from "@/domain/types";
import { useApp } from "@/store/app";
import { actionContext } from "@/store/coach";
import { deleteAccount, logout } from "@/store/settings";
import { renderApp } from "@/test/render";

/** Faux stockage des photos (IndexedDB n'existe pas ici) : le vrai est contrôlé dans le navigateur. */
const disk = vi.hoisted(() => ({ photos: [] as { owner: string; id: string; date: string; pose: "face" | "profil" | "dos"; thumb: string }[], full: true }));
vi.mock("@/api/physiquePhotos", () => ({
  listPhotos: async (owner: string) => disk.photos.filter((p) => p.owner === owner),
  readPhoto: async (_o: string, id: string) => `data:image/jpeg;base64,${id}`,
  preparePhoto: async (f: File) => (f.name === "abimee.heic" ? null : { full: "data:image/jpeg;base64,g", thumb: "data:image/jpeg;base64,p" }),
  savePhoto: async (owner: string, p: { date: string; pose: "face" }, img: { thumb: string }) => {
    if (!disk.full) return null;
    const x = { owner, id: `ph${disk.photos.length}`, ...p, thumb: img.thumb };
    disk.photos.push(x);
    return x;
  },
  deletePhoto: async (_o: string, id: string) => {
    disk.photos = disk.photos.filter((p) => p.id !== id);
    return true;
  },
  clearPhotos: async (owner: string) => {
    disk.photos = disk.photos.filter((p) => p.owner !== owner);
  },
  exportPhoto: vi.fn(async () => "partage"),
}));

const nbsp = (t: string) => t.replace(/\s/g, " ");
const click = (name: string | RegExp) => fireEvent.click(screen.getAllByRole("button", { name })[0]!);
const type = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const measures = () => useApp.getState().measures;

async function open(physique = true) {
  renderApp("/historique");
  fireEvent.click(screen.getByRole("tab", { name: "Corps" }));
  if (physique) await act(async () => click("Mesures et photos"));
}

beforeEach(() => {
  disk.photos = [];
  disk.full = true;
});

describe("volume par muscle", () => {
  const bench: PlanItem[] = [{ exerciseId: "dc", sets: 12, reps: 10, weightKg: 60 }];

  it("montre le repère de 10 séries, et ce qu'il y a à renforcer mène aux exercices", async () => {
    await open(false);
    act(() => useApp.setState({ sessions: [mk({ id: "a", date: "2026-11-04", status: "terminee", plan: { name: "Pecs", items: bench } })] }));
    expect(screen.getByText(/environ 10 séries par semaine et par muscle/)).toBeInTheDocument();
    const list = screen.getByRole("group", { name: "À renforcer" });
    expect(within(list).getAllByRole("button")).toHaveLength(3);
    fireEvent.click(within(list).getByRole("button", { name: /^Dos/ }));
    expect(screen.getByRole("tab", { name: "Exercices", selected: true })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Dos. Revenir à tous les muscles." })).toBeInTheDocument();
    // Le filtre ne reste pas collé à la visite suivante.
    fireEvent.click(screen.getByRole("tab", { name: "Semaine" }));
    fireEvent.click(screen.getByRole("tab", { name: "Exercices" }));
    expect(screen.queryByRole("button", { name: "Dos. Revenir à tous les muscles." })).toBeNull();
  });

  it("la barre suit le chiffre affiché : « 10 séries » touche le trait", async () => {
    await open(false);
    // 9 séries de rowing et 1 de face pull (une demi pour le dos) : 9,5 séries de dos, affichées « 10 séries ».
    const items: PlanItem[] = [{ exerciseId: "rb", sets: 9, reps: 10, weightKg: 50 }, { exerciseId: "ois", sets: 1, reps: 15, weightKg: 6 }];
    act(() => useApp.setState({ sessions: [mk({ id: "a", date: "2026-11-04", status: "terminee", plan: { name: "Dos", items } })] }));
    const row = screen.getByText("10 séries").closest("div")!.parentElement!;
    expect(row).toHaveTextContent("Dos");
    expect(row.querySelector<HTMLElement>(".bg-muscle")!.style.width).toBe("100%");
  });

  it("sans semaine complète entraînée, rien n'est à renforcer", async () => {
    await open(false);
    act(() => useApp.setState({ sessions: [mk({ id: "a", date: "2026-11-09", status: "terminee", plan: { name: "Pecs", items: bench } }), mk({ id: "b", date: "2026-11-04", status: "manquee" })] }));
    expect(screen.queryByRole("group", { name: "À renforcer" })).toBeNull();
  });
});

describe("mesures", () => {
  it("se notent en une feuille : seulement ce qu'on remplit, et la courbe suit", async () => {
    await open();
    act(() => useApp.setState({ measures: [{ id: "m-2026-10-12", date: "2026-10-12", values: { poids: 76.4 } }] }));
    expect(screen.getByText(/Encore une, et la courbe démarre/)).toBeInTheDocument();
    click("Ajouter une mesure");
    expect(screen.getByRole("button", { name: "Enregistrer" })).toBeDisabled();
    type("Poids (kg)", "7,7");
    expect(screen.getByRole("alert")).toHaveTextContent("Entre 30 et 300 kg.");
    expect(screen.getByRole("button", { name: "Enregistrer" })).toBeDisabled();
    type("Poids (kg)", "77,2");
    type("Bras (cm)", "35");
    click("Enregistrer");
    expect(measures().at(-1)).toEqual({ id: "m-2026-11-09", date: "2026-11-09", values: { poids: 77.2, bras: 35 } });
    expect(screen.getByText("+ 0,8 kg depuis le 12 oct.", { normalizer: nbsp })).toBeInTheDocument();
    expect(screen.getByRole("img", { name: /^Poids : de 76,4 kg/ })).toBeInTheDocument();
  });

  it("une date à venir est refusée", async () => {
    await open();
    click("Ajouter une mesure");
    type("Poids (kg)", "77");
    type("Date", "2026-11-10");
    expect(screen.getByRole("button", { name: "Enregistrer" })).toBeDisabled();
    type("Date", "2026-11-08");
    expect(screen.getByRole("button", { name: "Enregistrer" })).toBeEnabled();
  });

  it("se corrigent et se suppriment, avec Annuler", async () => {
    await open();
    act(() => useApp.setState({ measures: [{ id: "m-2026-10-12", date: "2026-10-12", values: { poids: 76.4, taille: 84 } }, { id: "m-2026-11-02", date: "2026-11-02", values: { poids: 77 } }] }));
    click(/^Toutes mes mesures/);
    click(/12 oct/);
    expect(screen.getByLabelText("Tour de taille (cm)")).toHaveValue("84");
    type("Tour de taille (cm)", "");
    click("Enregistrer");
    expect(measures()[0]!.values).toEqual({ poids: 76.4 });
    click(/^Toutes mes mesures/);
    click(/12 oct/);
    click("Supprimer cette mesure");
    expect(measures()).toHaveLength(1);
    click("Annuler");
    expect(measures()).toHaveLength(2);
  });

  it("le point de départ se note avant la première séance", async () => {
    renderApp("/historique");
    await act(async () => useApp.setState({ sessions: [], measures: [] }));
    expect(screen.getByText(/Rien à analyser/)).toBeInTheDocument();
    expect(screen.getByText("Ton point de départ")).toBeInTheDocument();
    click("Ajouter une mesure");
    type("Poids (kg)", "80");
    click("Enregistrer");
    expect(measures()).toHaveLength(1);
  });

  it("rien n'en part à l'IA", async () => {
    await open();
    act(() => useApp.setState({ measures: [{ id: "m-2026-11-02", date: "2026-11-02", values: { poids: 123.7, taille: 98.3 } }] }));
    expect(JSON.stringify(actionContext("Combien je pèse ?"))).not.toMatch(/123[.,]7|98[.,]3/);
  });
});

describe("photos", () => {
  const photo = (id: string, date: string, pose: "face" | "dos" = "face", owner = "demo") => ({ owner, id, date, pose, thumb: `data:image/jpeg;base64,${id}` });
  const pick = async (name = "moi.jpg") => {
    const input = document.querySelector<HTMLInputElement>('[role="dialog"] input[type="file"]')!;
    await act(async () => fireEvent.change(input, { target: { files: [new File(["x"], name, { type: "image/jpeg" })] } }));
  };

  it("la première et la dernière côte à côte, et le temps entre les deux", async () => {
    disk.photos = [photo("a", "2026-03-02"), photo("b", "2026-07-06"), photo("c", "2026-11-02"), photo("z", "2026-01-01", "face", "un-autre-compte")];
    await open();
    expect(await screen.findByRole("img", { name: /^Face, lun\. 2 mars/ })).toHaveAttribute("src", expect.stringMatching(/,a$/));
    expect(screen.getByRole("img", { name: /^Face, lun\. 2 nov\./ })).toBeInTheDocument();
    expect(screen.getByText("8 mois d'écart")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Toutes mes photos/ })).toHaveTextContent("3");
  });

  it("comparer : « avant » reste avant « après », jamais deux fois la même", async () => {
    disk.photos = [photo("a", "2026-03-02"), photo("b", "2026-07-06"), photo("c", "2026-11-02")];
    await open();
    await act(async () => click("Comparer les photos : Face"));
    const before = () => within(screen.getByRole("group", { name: "Avant" })).getAllByRole("button").map((b) => b.textContent);
    const after = () => within(screen.getByRole("group", { name: "Après" })).getAllByRole("button").map((b) => b.textContent);
    expect([before(), after()]).toEqual([["2 mars", "6 juil."], ["6 juil.", "2 nov."]]);
    await act(async () => fireEvent.click(within(screen.getByRole("group", { name: "Avant" })).getByRole("button", { name: "6 juil." })));
    expect(after()).toEqual(["2 nov."]);
    expect(screen.getByRole("dialog", { name: /^Face · 4 mois/ })).toBeInTheDocument();
  });

  it("s'ajoute avec sa pose et sa date, sans quitter l'appareil", async () => {
    await open();
    click("Ajouter une photo");
    expect(screen.getByRole("dialog")).toHaveTextContent(/Ni serveur, ni IA/);
    expect(screen.getByRole("button", { name: "Garder cette photo" })).toBeDisabled();
    await pick();
    click("Dos");
    await act(async () => click("Garder cette photo"));
    expect(disk.photos).toMatchObject([{ owner: "demo", pose: "dos", date: "2026-11-09" }]);
    expect(screen.getByText("Photo gardée sur cet appareil.")).toBeInTheDocument();
    expect(JSON.stringify(useApp.getState())).not.toContain("data:image");
  });

  it("une image illisible ou un stockage plein : dit tel quel, rien n'est annoncé gardé", async () => {
    await open();
    click("Ajouter une photo");
    await pick("abimee.heic");
    expect(screen.getByRole("alert")).toHaveTextContent("Cette image ne s'ouvre pas ici. Essaie une autre photo.");
    disk.full = false;
    await pick();
    await act(async () => click("Garder cette photo"));
    expect(screen.getByRole("alert")).toHaveTextContent("Pas assez de place sur cet appareil. La photo n'est pas gardée.");
    expect(screen.queryByText("Photo gardée sur cet appareil.")).toBeNull();
  });

  it("s'efface après confirmation, et s'enregistre ailleurs", async () => {
    disk.photos = [photo("a", "2026-03-02")];
    await open();
    await waitFor(() => screen.getByRole("button", { name: /^Toutes mes photos/ }));
    click(/^Toutes mes photos/);
    await act(async () => click(/^Face, lun\. 2 mars/));
    expect(screen.getByRole("button", { name: "Enregistrer ailleurs" })).toBeEnabled();
    click("Effacer cette photo");
    await act(async () => click("Effacer"));
    expect(disk.photos).toEqual([]);
  });
});

describe("photos du physique et compte", () => {
  const two = () => {
    const p = (id: string, owner: string) => ({ owner, id, date: "2026-03-02", pose: "face" as const, thumb: `data:image/jpeg;base64,${id}` });
    disk.photos = [p("a", "demo"), p("b", "un-autre-compte")];
  };

  it("Confidentialité les efface, celles de ce compte seulement", async () => {
    two();
    renderApp("/parametres/confidentialite");
    await act(async () => {});
    click("Effacer les photos du physique · 1");
    await act(async () => click("Tout effacer"));
    expect(disk.photos.map((p) => p.id)).toEqual(["b"]);
    expect(screen.queryByRole("button", { name: /Effacer les photos du physique/ })).toBeNull();
  });

  it("supprimer le compte les efface aussi", async () => {
    two();
    renderApp("/parametres");
    await act(async () => deleteAccount());
    await waitFor(() => expect(disk.photos.map((p) => p.id)).toEqual(["b"]));
  });

  it("se déconnecter les garde, pour le retour du même compte", async () => {
    two();
    renderApp("/parametres");
    await act(async () => logout());
    expect(disk.photos).toHaveLength(2);
  });
});
