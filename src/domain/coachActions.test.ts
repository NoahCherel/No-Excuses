import { describe, expect, it } from "vitest";
import { exercises, templates } from "@/data/mock";
import { mk } from "./__fixtures__/session";
import { lighten, parseActions, planActions, type ActionState, type CoachAction } from "./coachActions";
import type { Session } from "./types";

const t1 = templates[0]!;
const planFor = (s: Session) => s.plan ?? { templateId: "t1", name: t1.name, items: t1.items.map((i) => ({ ...i })) };
const soir = mk({ id: "soir", date: "2026-11-09" });
const mercredi = mk({ id: "mer", date: "2026-11-11" });
const state = (p: Partial<ActionState> = {}): ActionState => ({
  now: "2026-11-09T18:12",
  sessions: [soir, mercredi],
  templates,
  exercises,
  program: [
    { weekday: 0, time: "19:30" },
    { weekday: 2, time: "19:30" },
    { weekday: 4, time: "19:30" },
  ],
  ...p,
});
const run = (actions: CoachAction[], p: Partial<ActionState> = {}) => planActions(actions, state(p), planFor);

describe("actions du coach", () => {
  it("ne garde que des actions connues, cinq au plus", () => {
    expect(parseActions("non")).toEqual([]);
    expect(parseActions([{ type: "finish_session" }, null, { type: "lighten", session: "soir" }])).toEqual([{ type: "lighten", session: "soir" }]);
    expect(parseActions(Array.from({ length: 9 }, () => ({ type: "lighten", session: "soir" })))).toHaveLength(5);
  });

  it("change séries, répétitions et charge d'un exercice, avec l'avant et l'après", () => {
    const r = run([{ type: "set_item", session: "soir", exercise: "dc", sets: 3, reps: 10, weightKg: 52.4 }]);
    expect(r.rejected).toEqual([]);
    expect(r.changes[0]!.lines).toEqual(["Développé couché : 4 × 8 · 60 kg → 3 × 10 · 52,5 kg"]);
    expect(r.changes[0]!.session.plan).toMatchObject({ accepted: true, source: "coach+" });
    expect(r.changes[0]!.session.plan!.items[0]).toMatchObject({ exerciseId: "dc", sets: 3, reps: 10, weightKg: 52.5 });
    expect(r.changes[0]!.session.plan!.items).toHaveLength(6);
  });

  it("la séance se retrouve aussi par sa date", () => {
    expect(run([{ type: "lighten", session: "2026-11-11" }]).changes[0]!.session.id).toBe("mer");
  });

  it("refuse ce qui sort des bornes, sans rien changer", () => {
    const r = run([
      { type: "set_item", session: "soir", exercise: "dc", sets: 40 },
      { type: "set_item", session: "soir", exercise: "dc", weightKg: 900 },
      { type: "set_item", session: "soir", exercise: "inconnu", sets: 3 },
      { type: "set_item", session: "soir", exercise: "sq", sets: 3 },
    ]);
    expect(r.changes).toEqual([]);
    expect(r.rejected).toEqual([
      "Hors limites : il faut entre 1 et 10 séries.",
      "Hors limites : il faut une charge entre 0 et 400 kg.",
      "Je ne connais pas cet exercice. Ajoute-le dans Séances, puis redemande.",
      "Squat n'est pas dans cette séance.",
    ]);
  });

  it("ne touche pas à une séance jouée, close ou inconnue", () => {
    const done = mk({ id: "faite", date: "2026-11-09", status: "terminee" });
    expect(run([{ type: "lighten", session: "faite" }], { sessions: [done] }).rejected[0]).toMatch(/déjà jouée ou close/);
    expect(run([{ type: "lighten", session: "nulle-part" }]).rejected[0]).toMatch(/Je ne trouve pas cette séance/);
    const hier = mk({ id: "hier", date: "2026-11-08" });
    expect(run([{ type: "lighten", session: "hier" }], { sessions: [hier] }).rejected).toHaveLength(1);
  });

  it("ajoute, retire et remplace un exercice", () => {
    const r = run([
      { type: "add_exercise", session: "soir", exercise: "sq", sets: 3, reps: 8, weightKg: 50 },
      { type: "remove_exercise", session: "soir", exercise: "et" },
      { type: "swap_exercise", session: "soir", exercise: "dc", with: "dih" },
    ]);
    expect(r.rejected).toEqual([]);
    expect(r.changes).toHaveLength(1);
    expect(r.changes[0]!.session.plan!.items.map((i) => i.exerciseId)).toEqual(["dih", "rb", "dm", "tv", "el", "sq"]);
    expect(r.changes[0]!.session.plan!.items[0]).toMatchObject({ sets: 4, reps: 8, weightKg: 20 });
    expect(r.changes[0]!.lines[0]).toBe("Ajouté : Squat, 3 × 8 · 50 kg");
  });

  it("ne vide pas une séance et n'ajoute pas un doublon", () => {
    const one = mk({ id: "une", plan: { name: "Mini", items: [{ exerciseId: "dc", sets: 3, reps: 8, weightKg: 40 }] } });
    expect(run([{ type: "remove_exercise", session: "une", exercise: "dc" }], { sessions: [one] }).rejected[0]).toMatch(/Je ne vide pas une séance/);
    expect(run([{ type: "add_exercise", session: "soir", exercise: "dc" }]).rejected).toEqual(["Développé couché est déjà dans la séance."]);
  });

  it("allège : une série de moins au-dessus de trois, sinon 10 % de charge en moins", () => {
    const out = lighten(t1.items, exercises);
    expect(out[0]).toMatchObject({ sets: 3, weightKg: 60 });
    expect(out[2]).toMatchObject({ sets: 3, weightKg: 32.5 });
    expect(lighten([{ exerciseId: "ra", minutes: 15 }], exercises)[0]!.minutes).toBe(10);
    expect(run([{ type: "lighten", session: "soir" }]).changes[0]!.lines).toHaveLength(6);
  });

  it("change de séance type pour un jour", () => {
    const r = run([{ type: "use_template", session: "soir", template: "t2" }]);
    expect(r.changes[0]!.lines).toEqual(["Haut du corps → Jambes"]);
    expect(r.changes[0]!.session).toMatchObject({ templateId: "t2", plan: { name: "Jambes" } });
  });

  it("déplace une séance à plus de 24 h ; à moins, c'est un report", () => {
    const r = run([{ type: "move_session", session: "mer", date: "2026-11-12", time: "18:00" }]);
    expect(r.changes[0]!.session).toMatchObject({ date: "2026-11-12", time: "18:00", moved: true });
    expect(r.changes[0]!.session.plan).toBeUndefined();
    expect(r.changes[0]!.lines).toEqual(["mer. 11 nov., 19 h 30 → jeu. 12 nov., 18 h"]);
    expect(run([{ type: "move_session", session: "soir", date: "2026-11-10" }]).rejected[0]).toMatch(/c'est un report/);
    expect(run([{ type: "move_session", session: "mer", date: "2026-11-08" }]).rejected[0]).toMatch(/passé/);
    const jeudi = mk({ id: "jeu", date: "2026-11-12" });
    expect(run([{ type: "move_session", session: "mer", date: "2026-11-12" }], { sessions: [mercredi, jeudi] }).rejected[0]).toMatch(/déjà une séance/);
  });

  it("un changement durable ne s'applique pas : il se propose", () => {
    const r = run([
      { type: "update_template", template: "t1", exercise: "dc", weightKg: 50 },
      { type: "update_template", template: "t1", exercise: "rb", sets: 3 },
      { type: "move_program_day", from: 0, to: 1 },
      { type: "move_program_day", from: 0, to: 2 },
    ]);
    expect(r.changes).toEqual([]);
    expect(r.durable).toHaveLength(2);
    expect(r.durable[0]).toMatchObject({ kind: "template", templateId: "t1", lines: ["Développé couché : 4 × 8 · 60 kg → 4 × 8 · 50 kg", "Rowing barre : 4 × 8 · 50 kg → 3 × 8 · 50 kg"] });
    expect(r.durable[1]).toEqual({ kind: "program", from: 0, to: 1 });
    expect(r.rejected).toEqual(["Tu as déjà une séance ce jour-là dans ton programme."]);
  });

  it("retient une observation", () => {
    expect(run([{ type: "remember", text: "  Épaule droite fragile  " }]).memories).toEqual(["Épaule droite fragile"]);
  });
});
