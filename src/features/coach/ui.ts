import { create } from "zustand";

/** État d'affichage du fil (recherche), partagé avec la feuille « Aller à une date ». */
export const useCoachUi = create<{ search: boolean; query: string; setSearch: (v: boolean) => void; setQuery: (v: string) => void }>((set) => ({
  search: false,
  query: "",
  setSearch: (search) => set({ search }),
  setQuery: (query) => set({ query }),
}));
