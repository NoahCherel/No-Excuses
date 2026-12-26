import { describe, expect, it } from "vitest";
import { exercises, templates } from "@/data/mock";
import { initialLog } from "./content";
import { mk } from "./__fixtures__/session";
import { lighten, parseActions, planActions, type ActionState, type CoachAction } from "./coachActions";
import type { Session } from "./types";
import { toggleWarmups } from "./workout";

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
    // Une charge qui devait monter ne monte pas ce jour-là : on allège depuis la dernière tenue.
    const goal = { kind: "charge", base: 5, sets: 5, reps: 5, weightKg: 100 } as const;
    expect(lighten([{ exerciseId: "sq", sets: 5, reps: 5, weightKg: 100, previousWeightKg: 97.5, goal }], exercises)).toEqual([{ exerciseId: "sq", sets: 4, reps: 5, weightKg: 97.5 }]);
    expect(lighten([{ exerciseId: "sq", sets: 3, reps: 5, weightKg: 100, previousWeightKg: 97.5, goal }], exercises)[0]!.weightKg).toBeLessThan(90);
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
    // À moins de 24 h : le parcours de report s'ouvre, avec le jour déjà demandé. Aucun changement direct.
    const late = run([{ type: "move_session", session: "soir", date: "2026-11-10", time: "18:00" }]);
    expect(late).toMatchObject({ changes: [], intent: "report", report: { date: "2026-11-10", time: "18:00" } });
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
      { type: "create_exercise", id: "n1", name: "Curl à la serviette", muscle: "Biceps", equipment: "Haltères" },
      { type: "add_exercise", session: "soir", exercise: "n1", sets: 3, reps: 15, weightKg: 15 },
      { type: "create_exercise", id: "n2", name: "Truc", muscle: "Genou", equipment: "Poulie" },
    ]);
    expect(r.exercises).toHaveLength(1);
    expect(r.exercises[0]).toMatchObject({ name: "Curl à la serviette", muscle: "Biceps", equipment: "Haltères", own: true, kind: "force" });
    expect(r.changes[0]!.session.plan!.items.at(-1)).toMatchObject({ exerciseId: r.exercises[0]!.id, sets: 3, reps: 15, weightKg: 15 });
    expect(r.changes[0]!.lines).toEqual(["Ajouté : Curl à la serviette, 3 × 15 · 15 kg"]);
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
    expect(r.changes[0]!.lines).toEqual([expect.stringMatching(/^Nouveau contenu : Force, environ \d+ min$/), "Squat : 5 × 5 · 80 kg", "Gainage : 3 × 60 s"]);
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
    expect(r.rejected).toEqual(["Ton : je ne connais pas ce choix.", "Ton objectif hebdomadaire se signe : c'est ta main, pas la mienne.", "Ce réglage ne se change pas d'ici."]);
  });

  it("« 21h » se comprend, et une charge garde son quart de kilo", () => {
    expect(run([{ type: "set_setting", key: "quietFrom", value: "21h" }]).settings).toEqual({ quietFrom: "21:00" });
    const r = run([{ type: "set_item", session: "soir", exercise: "dc", weightKg: 61.25 }]);
    expect(r.changes[0]!.session.plan!.items.find((i) => i.exerciseId === "dc")!.weightKg).toBe(61.25);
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

    it("compte les séries comme à l'écran : l'échauffement ne décale pas les numéros", () => {
      const warm = toggleWarmups(live, 0, exercises)!;
      const n = warm.log![0]!.filter((q) => q.warmup).length;
      expect(n).toBeGreaterThan(0);
      const act = (actions: CoachAction[]) => run(actions, { sessions: [warm], workout: { sessionId: "live", index: 0 } });
      const r = act([{ type: "w_set_one", set: 1, weightKg: 62.5 }]);
      expect(r.workout.session!.log![0]![0]).toEqual(warm.log![0]![0]);
      expect(r.workout.session!.log![0]![n]!.weightKg).toBe(62.5);
      expect(r.workout.lines).toEqual(["Développé couché · série 1 modifiée"]);
      expect(act([{ type: "w_warmup", set: 1 }]).workout.session!.log![0]![n]!.warmup).toBe(true);
      // Sans numéro : la série en cours, ici le premier échauffement, redevient une série de travail.
      expect(act([{ type: "w_warmup" }]).workout.session!.log![0]![0]!.warmup).toBeUndefined();
      expect(act([{ type: "w_set_one", set: 5, weightKg: 50 }]).rejected).toEqual(["Numéro de série invalide pour Développé couché."]);
    });

    it("gère série par série, échauffement, superset, ajout et retrait d'exercice en séance", () => {
      const r = inGym([
        { type: "w_set_one", set: 1, weightKg: 40, reps: 12 },
        { type: "w_warmup", set: 1 },
        { type: "w_superset" },
        { type: "w_add_exercise", exercise: "cb" },
      ]);
      const s = r.workout.session!;
      expect(s.log![0]![0]).toMatchObject({ weightKg: 40, reps: 12, warmup: true });
      expect(s.plan!.items[0]!.superset).toBe(true);
      expect(s.plan!.items.at(-1)!.exerciseId).toBe("cb");
      expect(r.rejected).toEqual([]);
    });
  });

  it("crée une séance type et la place directement sur un jour en une proposition unifiée", () => {
    const r = run([
      { type: "create_template", id: "t_bras", name: "Bras", items: [{ exercise: "cez", sets: 4, reps: 10 }, { exercise: "etc", sets: 4, reps: 12 }] },
      { type: "assign_template", weekday: 4, template: "t_bras" },
    ]);
    expect(r.durable).toHaveLength(1);
    expect(r.durable[0]).toMatchObject({ kind: "newTemplate", name: "Bras", weekdays: [4] });
    expect(r.rejected).toEqual([]);
  });

  it("modifie entièrement une séance type, change l'heure du programme, ajoute une séance datée et oublie une mémoire", () => {
    const r = run(
      [
        { type: "edit_template", template: t1.id, name: "Haut v2", items: [{ exercise: "dc", sets: 4, reps: 8, weightKg: 65 }] },
        { type: "set_program_time", weekday: 0, time: "18:30" },
        { type: "add_session", date: "2026-11-14", time: "10:00", template: t1.id },
        { type: "forget_memory", id: "m1" },
        { type: "set_setting", key: "gym", value: "Basic Fit Bastille" },
        { type: "set_setting", key: "sundayRecap", value: true },
      ],
      { memoryIds: ["m1", "m2"] },
    );
    expect(r.durable).toEqual([
      expect.objectContaining({ kind: "template", templateId: t1.id, newName: "Haut v2" }),
      { kind: "programTime", weekday: 0, time: "18:30" },
    ]);
    expect(r.addedSessions).toHaveLength(1);
    expect(r.addedSessions[0]!.session).toMatchObject({ date: "2026-11-14", time: "10:00", extra: true, templateId: t1.id });
    expect(r.removedMemories).toEqual(["m1"]);
    expect(r.settings).toEqual({ gym: "Basic Fit Bastille", sundayRecap: true });
    expect(r.rejected).toEqual([]);
  });

  it("add_session évite toute collision d'ID et accepte une séance type créée dans le même message", () => {
    const existingReported = mk({ id: "e-2026-11-14-1", date: "2026-11-14", status: "reportee" });
    const r = run(
      [
        { type: "create_template", id: "t_new", name: "Express", items: [{ exercise: "dc", sets: 3, reps: 10 }] },
        { type: "add_session", date: "2026-11-14", time: "11:00", template: "t_new" },
      ],
      { sessions: [existingReported] },
    );
    expect(r.addedSessions).toHaveLength(1);
    expect(r.addedSessions[0]!.session.id).toBe("e-2026-11-14-2");
    expect(r.addedSessions[0]!.session.plan?.name).toBe("Express");
    expect(r.rejected).toEqual([]);
  });

  it("gère les cas limites de validation (mutedWeekdays vide, NaN, date impossible, suppression multiple, rename après update)", () => {
    const r1 = run([
      { type: "set_setting", key: "mutedWeekdays", value: "" },
      { type: "set_setting", key: "tone", value: "toString" },
      { type: "add_session", date: "2026-02-31", time: "10:00" },
      { type: "update_template", template: t1.id, exercise: "dc", weightKg: 65 },
      { type: "edit_template", template: t1.id, name: "Haut fort" },
      { type: "create_template", id: "t_ex", name: "Express", items: [{ exercise: "dc", sets: 3, reps: 10 }], weekdays: [6] },
      { type: "use_template", session: "mer", template: "t_ex" },
    ]);
    expect(r1.settings.mutedWeekdays).toEqual([]);
    expect(r1.settings.tone).toBeUndefined();
    expect(r1.addedSessions).toEqual([]);
    expect(r1.durable[0]).toMatchObject({ kind: "template", templateId: t1.id, newName: "Haut fort" });
    expect((r1.durable[0] as { items: { exerciseId: string; weightKg?: number }[] }).items[0]!.weightKg).toBe(65);
    expect(r1.changes[0]!.session.plan?.name).toBe("Express");
    expect(r1.rejected).toEqual([
      "Ton : je ne connais pas ce choix.",
      "Date ou heure invalide pour cette séance.",
      "Un ou plusieurs jours demandés ne sont pas dans ton programme.",
    ]);

    const del = run(
      [
        { type: "delete_template", template: templates[0]!.id },
        { type: "delete_template", template: templates[1]!.id },
      ],
      { templates: templates.slice(0, 2) },
    );
    expect(del.durable).toHaveLength(1);
    expect(del.rejected).toEqual(["Garde au moins une séance type."]);

    const livePlan = { name: "Haut", items: templates[0]!.items.map((i) => ({ ...i })) };
    const live = mk({ id: "s-live", status: "en_cours", plan: livePlan, log: initialLog(livePlan, exercises) });
    const badW = planActions(
      [
        { type: "w_warmup", set: "abc" as unknown as number },
        { type: "w_set_one", set: 1, sets: 5 },
      ],
      state({ now: "2026-11-11T19:40", sessions: [live], workout: { sessionId: live.id, index: 0 } }),
      () => livePlan,
    );
    expect(badW.workout.session).toBeNull();
    expect(badW.workout.lines).toEqual([]);
    expect(badW.rejected).toEqual(["Numéro de série invalide pour Développé couché."]);
  });
});

describe("séance allégée : chaque charge baisse vraiment", () => {
  it("petites charges et exercice assisté compris", () => {
    const items = [
      { exerciseId: "dc", sets: 3, reps: 8, weightKg: 10 },
      { exerciseId: "el", sets: 3, reps: 12, weightKg: 4 },
      { exerciseId: "tra", sets: 3, reps: 8, weightKg: 30 },
    ];
    expect(lighten(items, exercises).map((i) => i.weightKg)).toEqual([7.5, 3, 32.5]);
  });
});

describe("séance allégée", () => {
  it("est marquée allégée, et perd les objectifs du jour", () => {
    const goal = { kind: "reps", base: 8, sets: 4, reps: 9, repsMax: 10, weightKg: 60 } as const;
    const plan = { name: "Haut", items: [{ exerciseId: "dc", sets: 4, reps: 9, weightKg: 60, why: "4 × 8 tenues", goal }] };
    const s = mk({ id: "soir", date: "2026-11-09", plan });
    const p = planActions([{ type: "lighten", session: "soir" }], { now: "2026-11-09T18:12", sessions: [s], templates: [], program: [], exercises, memoryIds: [], programs: [] }, (x) => x.plan ?? null).changes[0]!.session.plan!;
    expect(p.light).toBe(true);
    expect(p.items[0]).toEqual({ exerciseId: "dc", sets: 3, reps: 9, weightKg: 60 });
  });
  it("une dose changée par le coach n'est plus l'objectif calculé", () => {
    const goal = { kind: "charge", base: 8, sets: 4, reps: 8, repsMax: 10, weightKg: 62.5 } as const;
    const s = mk({ id: "soir", date: "2026-11-09", plan: { name: "Haut", items: [{ exerciseId: "dc", sets: 4, reps: 8, weightKg: 62.5, previousWeightKg: 60, why: "tenu", goal }] } });
    const p = planActions([{ type: "set_item", session: "soir", exercise: "dc", weightKg: 55 }], { now: "2026-11-09T18:12", sessions: [s], templates: [], program: [], exercises, memoryIds: [], programs: [] }, (x) => x.plan ?? null).changes[0]!.session.plan!;
    expect(p.items[0]).toEqual({ exerciseId: "dc", sets: 4, reps: 8, weightKg: 55 });
  });
});

describe("tout ce que l'app sait faire, dit au coach", () => {
  it("le jour nommé l'emporte sur une date mal comptée", () => {
    const r = run([{ type: "move_session", session: "mer", day: "jeudi", date: "2026-11-13", time: "18:00" }]);
    expect(r.changes[0]!.session.date).toBe("2026-11-12");
  });

  it("une séance que le coach vient d'ajouter se déplace sans devenir un report", () => {
    const extra = mk({ id: "plus", date: "2026-11-09", time: "20:30", extra: true });
    const move: CoachAction[] = [{ type: "move_session", session: "plus", date: "2026-11-12" }];
    expect(run(move, { sessions: [extra] }).intent).toBe("report");
    expect(run(move, { sessions: [extra], fresh: ["plus"] }).changes[0]!.session.date).toBe("2026-11-12");
  });

  it("deux séances s'échangent dans le même message ; si l'une ne peut pas bouger, l'autre reste", () => {
    const ven = mk({ id: "ven", date: "2026-11-13" });
    const swap: CoachAction[] = [
      { type: "move_session", session: "mer", date: "2026-11-13" },
      { type: "move_session", session: "ven", date: "2026-11-11" },
    ];
    expect(run(swap, { sessions: [mercredi, ven] }).changes.map((c) => c.session.date)).toEqual(["2026-11-13", "2026-11-11"]);
    const half = run([swap[0]!, { ...swap[1]!, date: "2026-11-08" } as CoachAction], { sessions: [mercredi, ven] });
    expect(half.changes).toEqual([]);
    expect(half.rejected).toContain("Tu as déjà une séance ce jour-là.");
  });

  it("un jour déjà pris par le programme n'est pas libre, même si sa semaine n'existe pas encore", () => {
    expect(run([{ type: "add_session", date: "2026-11-18", time: "19:30" }], { busy: ["2026-11-18"] }).rejected[0]).toMatch(/déjà une séance/);
  });

  it("pense-bête : posé, remplacé, retiré", () => {
    expect(run([{ type: "remind", session: "mer", text: "Prendre ta ceinture." }]).changes[0]).toMatchObject({ session: { memo: "Prendre ta ceinture" }, lines: ["Pense-bête : Prendre ta ceinture"] });
    const kept = { ...mercredi, memo: "Ceinture" };
    expect(run([{ type: "remind", session: "mer", text: "" }], { sessions: [kept] }).changes[0]!.session.memo).toBeUndefined();
  });

  it("rappel la veille, pour cette séance seulement", () => {
    expect(run([{ type: "remind", session: "mer", eve: true }]).changes[0]).toMatchObject({ session: { eve: true }, lines: ["Rappel la veille, à 20 h"] });
    // Un pense-bête posé ne s'efface pas parce qu'on ajoute la veille.
    expect(run([{ type: "remind", session: "mer", eve: true }], { sessions: [{ ...mercredi, memo: "Ceinture" }] }).changes[0]!.session.memo).toBe("Ceinture");
  });

  it("une séance type se retouche exercice par exercice, sans toucher aux autres charges", () => {
    const r = run([
      { type: "update_template", template: "t1", exercise: "el", remove: true },
      { type: "update_template", template: "t1", exercise: "sq", add: true, sets: 3, reps: 8, weightKg: 60 },
      { type: "update_template", template: "t1", exercise: "rb", with: "th" },
    ]);
    const d = r.durable[0] as { items: { exerciseId: string }[]; lines: string[] };
    expect(r.durable).toHaveLength(1);
    expect(d.lines).toEqual(["Retiré : Élévations latérales", "Ajouté : Squat, 3 × 8 · 60 kg", expect.stringMatching(/^Rowing barre → Tirage horizontal, 4 × 8/)]);
    expect(d.items.find((i) => i.exerciseId === "dc")).toEqual(t1.items.find((i) => i.exerciseId === "dc"));
  });

  it("« j'y étais hier » : la séance manquée se corrige, elle ne se double pas", () => {
    const missed = mk({ id: "hier", date: "2026-11-08", status: "manquee" });
    const r = run([{ type: "add_done_session", date: "2026-11-08", time: "19:30", minutes: 60 }], { sessions: [missed], signupDate: "2026-06-01" });
    expect(r).toMatchObject({ intent: "did", doneSessions: [] });
  });

  it("un parcours nommé sans son enveloppe se comprend", () => {
    expect(parseActions([{ intent: "nope", name: "nope" }, { type: "report", reason: "fatigue" }, { type: "danse" }])).toEqual([
      { intent: "nope", name: "nope", type: "intent" },
      { type: "intent", name: "report", reason: "fatigue" },
    ]);
  });

  it("superset et ordre des exercices", () => {
    const r = run([
      { type: "superset", session: "soir", exercise: "el", with: "et" },
      { type: "reorder", session: "soir", exercises: ["rb"] },
    ]);
    const items = r.changes[0]!.session.plan!.items;
    expect(items[0]!.exerciseId).toBe("rb");
    const el = items.findIndex((i) => i.exerciseId === "el");
    expect(items[el]!.superset).toBe(true);
    expect(items[el + 1]!.exerciseId).toBe("et");
  });

  it("renomme une séance, retire une séance en plus, jamais une séance du programme", () => {
    expect(run([{ type: "rename_session", session: "mer", name: "Jambes lourdes" }]).changes[0]!.session.plan!.name).toBe("Jambes lourdes");
    const extra = mk({ id: "plus", date: "2026-11-14", extra: true });
    const r = run([{ type: "remove_session", session: "plus" }, { type: "remove_session", session: "mer" }], { sessions: [mercredi, extra] });
    expect(r.removedSessions.map((x) => x.id)).toEqual(["plus"]);
    expect(r.rejected[0]).toMatch(/ne se retire pas/);
  });

  it("saisie dictée après la séance : ce qui a été fait, et le ressenti", () => {
    const done = mk({ id: "fait", date: "2026-11-09", time: "12:00", status: "terminee", arrivedAt: "2026-11-09T12:00", endedAt: "2026-11-09T13:00", durationMin: 60 });
    const r = run(
      [
        { type: "log_session", items: [{ exercise: "dc", done: [{ reps: 8, weightKg: 62.5 }, { reps: 7 }] }] },
        { type: "rate_session", feel: 2, note: "Épaules lourdes" },
      ],
      { sessions: [done, mercredi] },
    );
    expect(r.changes).toHaveLength(1);
    expect(r.changes[0]!.session).toMatchObject({ status: "terminee", feel: 2, note: "Épaules lourdes", log: [[{ reps: 8, weightKg: 62.5, done: true }, { reps: 7, weightKg: 62.5, done: true }]] });
    expect(r.changes[0]!.session.plan!.items.map((i) => i.exerciseId)).toEqual(["dc"]);
    expect(run([{ type: "log_session", items: [{ exercise: "dc", sets: 3 }] }]).rejected[0]).toMatch(/Je ne trouve pas de séance/);
  });

  it("une séance terminée depuis plus de 24 h ne se modifie plus", () => {
    const old = mk({ id: "vieux", date: "2026-11-05", status: "terminee", arrivedAt: "2026-11-05T19:30", endedAt: "2026-11-05T20:30", durationMin: 60 });
    expect(run([{ type: "rate_session", feel: 3 }], { sessions: [old] }).rejected[0]).toMatch(/plus de 24 h/);
  });

  it("une séance faite hors planning s'ajoute sur un jour libre des sept derniers jours, jamais dans le futur", () => {
    const ok = run([{ type: "add_done_session", day: "dimanche", date: "2026-11-08", time: "09:00", minutes: 40, name: "Footing", items: [{ exercise: "cou", minutes: 40 }] }], { signupDate: "2026-06-01" });
    expect(ok.doneSessions[0]).toMatchObject({ date: "2026-11-08", time: "09:00", minutes: 40, plan: { name: "Footing" }, log: [[{ minutes: 40, done: true }]] });
    expect(run([{ type: "add_done_session", date: "2026-10-01" }], { signupDate: "2026-06-01" }).rejected[0]).toMatch(/sept derniers jours/);
    expect(run([{ type: "add_done_session", date: "2026-11-09", time: "18:00", minutes: 60 }], { sessions: [], signupDate: "2026-06-01" }).rejected[0]).toMatch(/pas encore finie/);
  });

  it("nouvelle semaine complète : une seule proposition, avec ses séances types", () => {
    const r = run([
      { type: "create_template", id: "neuf", name: "Dos", items: [{ exercise: "rb", sets: 4, reps: 8, weightKg: 50 }] },
      { type: "set_program", days: [{ weekday: "lundi", template: "t1" }, { weekday: "mercredi" }, { weekday: "jeudi", time: "18:00", template: "neuf" }, { weekday: "vendredi" }] },
    ]);
    expect(r.durable).toHaveLength(1);
    expect(r.durable[0]).toMatchObject({ kind: "week", templates: [{ name: "Dos" }] });
    const days = (r.durable[0] as { days: { weekday: number; time: string; created?: number }[] }).days;
    expect(days.map((d) => d.weekday)).toEqual([0, 2, 3, 4]);
    expect(days[2]).toMatchObject({ time: "18:00", created: 0 });
    expect(r.changes).toEqual([]);
  });

  it("une heure écrite « 10h » se comprend ; une semaine refusée ne place aucune séance type", () => {
    const week = (time: string) =>
      run([
        { type: "create_template", id: "neuf", name: "Dos", weekdays: [5], items: [{ exercise: "rb", sets: 4 }] },
        { type: "set_program", days: [{ weekday: "lundi" }, { weekday: "samedi", time, template: "neuf" }] },
      ]).durable;
    expect(week("10h")[0]).toMatchObject({ kind: "week", days: [{ weekday: 0 }, { weekday: 5, time: "10:00" }] });
    const [t] = week("bientôt");
    expect(t).toMatchObject({ kind: "newTemplate", name: "Dos" });
    expect(t).not.toHaveProperty("weekdays");
    expect(run([{ type: "move_session", session: "mer", date: "2026-11-12", time: "9 h 05" }]).changes[0]!.session.time).toBe("09:05");
  });

  it("une pause datée se propose ; des dates à l'envers, passées ou trop longues, non", () => {
    expect(run([{ type: "set_pause", from: "2026-11-20", to: "2026-11-30", motive: "vacances" }]).durable).toEqual([{ kind: "pause", from: "2026-11-20", to: "2026-11-30", motive: "Vacances" }]);
    for (const [from, to] of [["2026-11-30", "2026-11-20"], ["2026-11-01", "2026-11-05"], ["2026-11-20", "2027-03-01"], ["2026-02-30", "2026-11-20"]] as const)
      expect(run([{ type: "set_pause", from, to }]).durable).toEqual([]);
  });

  it("l'objectif se signe : le coach prépare la page, il ne l'écrit pas", () => {
    const r = run([{ type: "set_goal", perWeek: 4 }], { goal: 3 });
    expect(r.links).toEqual([{ screen: "objectif", goal: 4, label: "Signer 4 séances par semaine" }]);
    expect(r.settings).toEqual({});
    expect(run([{ type: "set_goal", perWeek: 3 }], { goal: 3 }).rejected[0]).toMatch(/déjà de 3 séances/);
  });

  it("relances, pas de charge et repos se règlent dans leurs bornes", () => {
    const r = run([
      { type: "set_reminder", key: "rappel", minutesBefore: 120 },
      { type: "set_reminder", key: "relance", enabled: false },
      { type: "set_step", equipment: "Haltères", step: 2 },
      { type: "set_step", exercise: "sq", step: 5 },
      { type: "set_rest", exercise: "sq", seconds: 120 },
      { type: "set_reminder", key: "rappel", minutesBefore: 600 },
      { type: "set_step", exercise: "sq", step: 90 },
    ]);
    expect(r.settings).toEqual({ reminders: [{ key: "rappel", enabled: true, offsetMin: -120 }, { key: "relance", enabled: false }], steps: { "materiel:Haltères": 2, sq: 5 }, rests: { sq: 120 } });
    expect(r.settingLines).toEqual(["Rappel : 2 h avant", "Relance : coupé", "Haltères : de 2 kg en 2 kg", "Squat : de 5 kg en 5 kg", "Repos, Squat : 2 min"]);
    expect(r.rejected).toHaveLength(2);
  });

  it("« plus rien après 21 h » rangé en fin de silence par erreur : corrigé, jamais une journée muette", () => {
    const quiet = { from: "22:00", to: "08:00" };
    const r = run([{ type: "set_setting", key: "quietTo", value: "21:00" }], { quiet });
    expect(r.settings).toEqual({ quietFrom: "21:00" });
    expect(r.settingLines).toEqual(["Silence à partir de : 21 h"]);
    const all = run([{ type: "set_setting", key: "quietFrom", value: "09:00" }], { quiet });
    expect(all.settings).toEqual({});
    expect(all.rejected[0]).toMatch(/plus de 14 heures/);
  });

  it("n'ouvre que des écrans et des éléments qui existent", () => {
    const r = run([
      { type: "open", screen: "exercice", exercise: "dc" },
      { type: "open", screen: "exercice", exercise: "inconnu" },
      { type: "open", screen: "banque" },
      { type: "open", screen: "bibliotheque", muscle: "Dos" },
      { type: "open", screen: "recap", session: "mer" },
      { type: "open", screen: "exercice", exercise: "dc" },
    ]);
    expect(r.links).toEqual([{ screen: "exercice", target: "dc", label: "Développé couché" }, { screen: "bibliotheque", target: "Dos", label: "Exercices : dos" }]);
  });

  it("un parcours garde ce qui est déjà dit ; une raison inconnue est ignorée", () => {
    expect(run([{ type: "intent", name: "report", reason: "temps", day: "mardi", date: "2026-11-10", time: "18:00" }]).report).toEqual({ reason: "Manque de temps", date: "2026-11-10", time: "18:00" });
    expect(run([{ type: "intent", name: "report", reason: "toString" }]).report).toEqual({});
    expect(run([{ type: "intent", name: "free", title: "Dos", items: [{ exercise: "rb", sets: 3 }] }]).free).toMatchObject({ name: "Dos", accepted: true, items: [{ exerciseId: "rb", sets: 3 }] });
  });
});

describe("série cochée par la voix", () => {
  const live = (): Session => {
    const plan = { templateId: "t1", name: t1.name, items: t1.items.map((i) => ({ ...i })) };
    return mk({ id: "soir", date: "2026-11-09", status: "en_cours", arrivedAt: "2026-11-09T18:00", plan, log: initialLog(plan, exercises) });
  };
  const go = (actions: CoachAction[]) => run(actions, { sessions: [live()], workout: { sessionId: "soir", index: 0 } });

  it("la série à l'écran se coche par l'écran, avec ce qu'il vient de dire", () => {
    const r = go([{ type: "w_done", reps: 7, weightKg: 62.5 }]);
    expect(r.workout.check).toBe(true);
    expect(r.workout.session!.log![0]![0]).toMatchObject({ reps: 7, weightKg: 62.5, done: false });
    expect(r.workout.lines).toEqual(["Développé couché · série 1 : 62,5 kg × 7"]);
  });

  it("« 4 séries : 8, 8, 8, 7 » décrit tout l'exercice, même si la première était déjà cochée", () => {
    const s = live();
    const rb = s.log![1]!;
    rb[0] = { ...rb[0]!, done: true };
    const r = run([{ type: "w_done", exercise: "rb", done: [{ reps: 8 }, { reps: 8 }, { reps: 8 }, { reps: 7 }] }], { sessions: [s], workout: { sessionId: "soir", index: 0 } });
    expect(r.workout.session!.log![1]!.map((q) => [q.reps, q.done])).toEqual([[8, true], [8, true], [8, true], [7, true]]);
  });

  it("plusieurs séries d'un coup, ou un autre exercice : cochées directement", () => {
    const two = go([{ type: "w_done", done: [{ reps: 8 }, { reps: 6 }] }]);
    expect(two.workout.session!.log![0]!.slice(0, 2)).toMatchObject([{ reps: 8, done: true }, { reps: 6, done: false }]);
    const other = go([{ type: "w_done", exercise: "rb", reps: 8 }]);
    expect(other.workout.check).toBe(false);
    expect(other.workout.session!.log![1]![0]).toMatchObject({ reps: 8, done: true });
  });
});
