import { describe, expect, it } from "vitest";
import { loadMotion, warmMotions } from "@/api/motions";
import { exercises } from "@/data/library";
import { jointsText, movers } from "./joints";
import type { Exercise } from "./types";

const joints = (...list: [string, string, number][]) => list.map(([id, name, degrees]) => ({ id, name, degrees }));
const of = (id: string) => exercises.find((e) => e.id === id)!;
const like = (id: string, over: Partial<Exercise>) => ({ ...of(id), ...over });

describe("ce que disent les articulations", () => {
  it("nomme celles qui font le mouvement, pas celles qui suivent", () => {
    const squat = joints(["hanche", "Hanche", 118], ["genou", "Genou", 111], ["epaule", "Épaule", 31], ["cheville", "Cheville", 30]);
    expect(movers(squat, of("sq")).map((j) => j.id)).toEqual(["hanche", "genou"]);
    expect(jointsText(squat, of("sq"))).toBe("Hanche et genou travaillent ensemble. Beaucoup de muscle d'un coup : à placer en début de séance.");
  });

  it("isolation, charnière, mollets, gainage, étirement : chacun sa phrase", () => {
    const hinge = joints(["hanche", "Hanche", 80], ["epaule", "Épaule", 60], ["genou", "Genou", 12]);
    // Un soulevé roumain ne bouge que la hanche, mais ce n'est pas un exercice d'isolation.
    expect(jointsText(hinge, like("sq", { move: "Charnière", muscle: "Ischios", secondary: ["Dos"] }))).toBe("Hanche : presque tout le mouvement vient de là. Le reste du corps tient la position.");
    expect(jointsText(joints(["coude", "Coude", 40], ["cheville", "Cheville", 35]), like("sq", { move: "Isolation", muscle: "Mollets", secondary: [] }))).toContain("Cheville : une seule articulation");
    expect(jointsText([], like("sq", { move: "Gainage", kind: "temps" }))).toContain("tenir la position");
    expect(jointsText(joints(["dos", "Colonne", 90]), like("sq", { move: "Mobilité", muscle: "Abdos" }))).not.toContain("séance");
  });

  it("toute la bibliothèque : l'isolation reste aux exercices d'isolation, et rien n'est dit immobile à tort", async () => {
    await warmMotions();
    const wrong: string[] = [];
    for (const e of exercises) {
      const text = jointsText((await loadMotion(e.motion!))!.joints, e);
      if (e.move !== "Isolation" && text.includes("isolation")) wrong.push(`${e.id} : isolation`);
      if (e.kind === "force" && e.move !== "Mobilité" && e.move !== "Porter" && e.move !== "Gainage" && text.includes("tenir la position")) wrong.push(`${e.id} : immobile`);
    }
    expect(wrong).toEqual([]);
  });
});
