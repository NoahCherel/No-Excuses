import { describe, expect, it } from "vitest";
import { exercises, templates } from "@/data/mock";
import { initialLog } from "./content";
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
  it("ne garde que des actions connues, vingt au plus", () => {
    expect(parseActions("non")).toEqual([]);
    expect(parseActions([{ type: "finish_session" }, null, { type: "lighten", session: "soir" }])).toEqual([{ type: "lighten", session: "soir" }]);
    expect(parseActions(Array.from({ length: 29 }, () => ({ type: "lighten", session: "soir" })))).toHaveLength(20);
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
    // La charge du remplaçant part de sa référence, au niveau du compte (ici : intermédiaire).
    expect(r.changes[0]!.session.plan!.items[0]).toMatchObject({ sets: 4, reps: 8, weightKg: 22.5 });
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

  it("un statut de séance ne se règle pas : il lance le parcours des boutons", () => {
    const r = run([{ type: "intent", name: "report" }, { type: "intent", name: "done" }, { type: "intent", name: "excuse_force" }]);
    expect(r.intent).toBe("report");
    expect(r.changes).toEqual([]);
    expect(r.rejected).toEqual(["Ça, je ne peux pas le lancer d'ici. Passe par les boutons."]);
  });

  it("recale toutes les séances types à partir d'une seule charge", () => {
    const r = run([{ type: "calibrate", exercise: "dc", weightKg: 30 }]);
    expect(r.durable).toHaveLength(1);
    const d = r.durable[0]!;
    expect(d).toMatchObject({ kind: "templates", title: "Recaler sur Développé couché à 30 kg" });
    if (d.kind !== "templates") throw new Error("recalage attendu");
    expect(d.templates.map((t) => t.id)).toEqual(["t1", "t2", "t3"]);
    expect(d.templates[0]!.items.map((i) => i.weightKg)).toEqual([30, 25, 17.5, 22.5, 4, 10]);
    expect(d.lines[0]).toBe("Développé couché : 60 kg → 30 kg");
    expect(d.templates[1]!.items[0]).toMatchObject({ exerciseId: "sq", sets: 4, reps: 8, weightKg: 35 });
  });

  it("pas de recalage sans repère, ni hors bornes", () => {
    expect(run([{ type: "calibrate", exercise: "ga", weightKg: 30 }]).rejected[0]).toMatch(/pas de repère/);
    expect(run([{ type: "calibrate", exercise: "dc", weightKg: 900 }]).rejected[0]).toMatch(/entre 1 et 400 kg/);
  });

  it("crée un exercice et l'utilise dans le même message", () => {
    const r = run([
      { type: "create_exercise", id: "n1", name: "Curl araignée", muscle: "Biceps", equipment: "Haltères" },
      { type: "add_exercise", session: "soir", exercise: "n1", sets: 3, reps: 15, weightKg: 15 },
      { type: "create_exercise", id: "n2", name: "Truc", muscle: "Genou", equipment: "Poulie" },
    ]);
    expect(r.exercises).toHaveLength(1);
    expect(r.exercises[0]).toMatchObject({ name: "Curl araignée", muscle: "Biceps", equipment: "Haltères", own: true, kind: "force" });
    expect(r.changes[0]!.session.plan!.items.at(-1)).toMatchObject({ exerciseId: r.exercises[0]!.id, sets: 3, reps: 15, weightKg: 15 });
    expect(r.changes[0]!.lines).toEqual(["Ajouté : Curl araignée, 3 × 15 · 15 kg"]);
    expect(r.rejected).toEqual(["Truc : il me faut son muscle principal et son matériel."]);
  });

  it("un exercice déjà connu n'est pas créé deux fois", () => {
    const r = run([
      { type: "create_exercise", id: "n1", name: "squat", muscle: "Quadriceps", equipment: "Barre" },
      { type: "add_exercise", session: "soir", exercise: "n1" },
    ]);
    expect(r.exercises).toEqual([]);
    expect(r.changes[0]!.session.plan!.items.at(-1)!.exerciseId).toBe("sq");
  });

  it("compose le contenu d'une séance, ou propose une nouvelle séance type", () => {
    const items = [
      { exercise: "sq", sets: 5, reps: 5, weightKg: 80 },
      { exercise: "ga", sets: 3, seconds: 60 },
    ];
    const r = run([
      { type: "build_session", session: "mer", name: "Force", items },
      { type: "create_template", name: "Force", items },
      { type: "build_session", session: "soir", items: [{ exercise: "inconnu" }] },
    ]);
    expect(r.changes[0]!.session.plan).toMatchObject({ name: "Force", accepted: true, items: [{ exerciseId: "sq", sets: 5, reps: 5, weightKg: 80 }, { exerciseId: "ga", sets: 3, seconds: 60 }] });
    expect(r.changes[0]!.lines).toEqual(["Nouveau contenu : Force", "Squat : 5 × 5 · 80 kg", "Gainage : 3 × 60 s"]);
    expect(r.durable[0]).toMatchObject({ kind: "newTemplate", name: "Force" });
    expect(r.rejected).toEqual(["Je ne connais pas un des exercices. Demande-moi de le créer d'abord."]);
  });

  it("règle le ton, le silence et la durée ; l'objectif hebdomadaire se signe", () => {
    const r = run([
      { type: "set_setting", key: "tone", value: "pose" },
      { type: "set_setting", key: "quietFrom", value: "21:30" },
      { type: "set_setting", key: "durationMin", value: 80 },
      { type: "set_setting", key: "tone", value: "gentil" },
      { type: "set_setting", key: "weeklyGoal", value: 1 },
      { type: "set_setting", key: "email", value: "x" },
    ]);
    expect(r.settings).toEqual({ tone: "pose", quietFrom: "21:30", durationMin: 75 });
    expect(r.settingLines).toEqual(["Ton : posé", "Silence à partir de : 21 h 30", "Durée d'une séance : 75 min"]);
    expect(r.rejected).toEqual(["Ton : je ne connais pas ce choix.", "Ton objectif hebdomadaire se signe : Paramètres, Profil.", "Ce réglage ne se change pas d'ici."]);
  });

  it("propose un programme prêt à l'emploi, s'il existe", () => {
    const programs = [{ id: "recomposition", name: "Recomposition" }];
    const r = run([{ type: "use_program", program: "recomposition" }, { type: "use_program", program: "inconnu" }], { programs });
    expect(r.durable).toEqual([{ kind: "readyProgram", id: "recomposition", name: "Recomposition" }]);
    expect(r.rejected[0]).toMatch(/Je ne connais pas ce programme/);
    expect(r.changes).toEqual([]);
  });

  describe("pendant la séance", () => {
    const plan = { name: t1.name, items: t1.items.map((i) => ({ ...i })) };
    const live = mk({ id: "live", status: "en_cours", plan, log: initialLog(plan, exercises) });
    const inGym = (actions: CoachAction[]) => run(actions, { sessions: [live], workout: { sessionId: "live", index: 0 } });

    it("« trop lourd » : la charge des séries restantes de l'exercice en cours baisse", () => {
      const r = inGym([{ type: "w_set", weightKg: 50 }]);
      expect(r.workout.session!.log![0]!.map((q) => q.weightKg)).toEqual([50, 50, 50, 50]);
      expect(r.workout.lines).toEqual(["Développé couché : 4 × 8 · 60 kg → 4 × 8 · 50 kg"]);
      expect(r.changes).toEqual([]);
    });

    it("ajoute une série, remplace, note, règle le repos et passe à la suite", () => {
      const r = inGym([
        { type: "w_add_set" },
        { type: "w_swap", exercise: "rb", with: "dih" },
        { type: "w_note", text: "Épaule qui tire" },
        { type: "w_rest", seconds: 125 },
        { type: "w_skip" },
      ]);
      const s = r.workout.session!;
      expect(s.log![0]).toHaveLength(5);
      expect(s.plan!.items[1]!.exerciseId).toBe("dih");
      expect(s.plan!.items[0]!.note).toBe("Épaule qui tire");
      expect(r.workout.rest).toEqual({ exerciseId: "dc", seconds: 120 });
      expect(r.workout.skip).toBe(true);
      expect(r.workout.lines).toEqual(["Développé couché : 4 × 8 · 60 kg → 5 × 8 · 60 kg", "Rowing barre → Développé incliné haltères, 4 × 8 · 22,5 kg", "Note sur Développé couché : Épaule qui tire"]);
      expect(r.rejected).toEqual([]);
    });

    it("hors séance, ou hors bornes : refusé", () => {
      expect(run([{ type: "w_add_set" }]).rejected).toEqual(["Ça se règle pendant une séance. Lance-la d'abord."]);
      expect(inGym([{ type: "w_set", weightKg: 999 }]).rejected).toEqual(["Hors limites : il faut une charge entre 0 et 400 kg."]);
      expect(inGym([{ type: "w_rest", seconds: 5 }]).rejected).toEqual(["Un repos dure entre 15 secondes et 10 minutes."]);
      expect(inGym([{ type: "w_set", exercise: "sq", weightKg: 50 }]).rejected).toEqual(["Cet exercice n'est pas dans ta séance."]);
    });
  });
});
