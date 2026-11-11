import { describe, expect, it } from "vitest";
import { conversations, threadOf, withoutConversation, workoutConv } from "./conversations";
import type { ThreadItem } from "./types";

const thread: ThreadItem[] = [
  { kind: "coach", id: "c1", at: "2026-11-09T18:00", text: "Lundi, 19 h 30. Tu y vas ?", tag: "Relance" },
  { kind: "me", id: "m1", at: "2026-11-09T18:05", text: "Comment on fait un squat sans se faire mal aux genoux, concrètement ?", conv: "v1" },
  { kind: "coach", id: "c2", at: "2026-11-09T18:06", text: "**Squat**\n- Pieds largeur d'épaules.", conv: "v1" },
  { kind: "me", id: "m2", at: "2026-11-09T18:10", text: "J'y vais" },
  { kind: "me", id: "m3", at: "2026-11-09T19:40", text: "Trop lourd", conv: workoutConv("s-2026-11-09") },
  { kind: "action", id: "a1", at: "2026-11-09T19:40", status: "en_cours", title: "Séance en cours modifiée", detail: "", conv: workoutConv("s-2026-11-09") },
];

describe("conversations avec le coach", () => {
  it("le suivi garde ce qui n'appartient à aucune conversation", () => {
    expect(threadOf(thread, null).map((x) => x.id)).toEqual(["c1", "m2"]);
    expect(threadOf(thread, "v1").map((x) => x.id)).toEqual(["m1", "c2"]);
  });

  it("liste le suivi d'abord, puis les conversations de la plus récente à la plus ancienne", () => {
    const list = conversations(thread);
    expect(list.map((c) => c.id)).toEqual([null, "w-s-2026-11-09", "v1"]);
    expect(list[0]).toMatchObject({ title: "Suivi", preview: "J'y vais", count: 2 });
    expect(list[1]!.title).toBe("Pendant la séance · lun. 9 nov.");
    expect(list[2]).toMatchObject({ title: "Comment on fait un squat sans se faire mal…", preview: "Squat - Pieds largeur d'épaules." });
  });

  it("un compte neuf n'a que le suivi, vide", () => {
    expect(conversations([])).toEqual([{ id: null, title: "Suivi", preview: "", at: "", count: 0 }]);
  });

  it("supprimer une conversation ne touche ni au suivi ni aux autres", () => {
    expect(withoutConversation(thread, "v1").map((x) => x.id)).toEqual(["c1", "m2", "m3", "a1"]);
  });
});
