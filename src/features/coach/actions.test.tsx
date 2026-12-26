// @vitest-environment jsdom
import { act, fireEvent, screen, within } from "@testing-library/react";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { warmMotions } from "@/api/motions";
import { useApp } from "@/store/app";
import { actionContext, applyReply, coachTiming, openConversation, runIntent } from "@/store/coach";
import { aiHistory } from "@/store/coachContext";
import { proposedPlan } from "@/store/planning";
import { monday, renderApp } from "@/test/render";

beforeAll(() => {
  coachTiming.typing = 0;
  Element.prototype.scrollIntoView = () => {};
});

const lastCoach = () => [...useApp.getState().thread].reverse().find((x) => x.kind === "coach")!;
const say = (text: string) => {
  act(() => useApp.setState({ coachDraft: text }));
  fireEvent.click(screen.getByRole("button", { name: "Envoyer" }));
};

// La liste des mouvements 3D, déjà là comme après la première question.
beforeAll(warmMotions);

describe("le coach modifie une séance", () => {
  it("« Allège ma séance » : carte avant → après, et « Annuler » rétablit tout", () => {
    renderApp("/coach");
    const before = proposedPlan(monday())!.items.map((i) => ({ ...i }));
    say("Allège ma séance de ce soir");
    expect(monday().plan).toMatchObject({ accepted: true, source: "coach+" });
    expect(monday().plan!.items[1]).toMatchObject({ exerciseId: "rb", sets: 3 });
    expect(screen.getByText("Séance modifiée")).toBeInTheDocument();
    expect(screen.getByText("4 × 8 · 52,5 kg → 3 × 8 · 50 kg")).toBeInTheDocument();
    expect(lastCoach()).toMatchObject({ text: "Allégée : une série ou 10 % de moins partout. 19 h 30, tu y vas quand même ?" });
    fireEvent.click(screen.getByRole("button", { name: "Annuler" }));
    expect(monday().plan).toBeUndefined();
    expect(proposedPlan(monday())!.items).toEqual(before);
  });

  it("les actions de l'IA passent par la validation : appliquées, ou refusées en clair", () => {
    renderApp("/coach");
    act(() =>
      applyReply({
        text: "Squat ajouté, développé couché à 55 kg. Tu y vas ?",
        actions: [
          { type: "set_item", session: "s-2026-11-09", exercise: "dc", weightKg: 55 },
          { type: "add_exercise", session: "s-2026-11-09", exercise: "sq", sets: 3, reps: 8, weightKg: 60 },
          { type: "set_item", session: "s-2026-11-09", exercise: "rb", sets: 99 },
        ],
      }),
    );
    const items = monday().plan!.items;
    expect(items.find((i) => i.exerciseId === "dc")!.weightKg).toBe(55);
    expect(items.at(-1)).toMatchObject({ exerciseId: "sq", sets: 3, reps: 8, weightKg: 60 });
    expect(items.find((i) => i.exerciseId === "rb")!.sets).toBe(4);
    expect(screen.getByText("Non appliqué : Hors limites : il faut entre 1 et 10 séries.")).toBeInTheDocument();
    expect(lastCoach()).toMatchObject({ text: "Squat ajouté, développé couché à 55 kg. Tu y vas ?" });
  });

  it("rien d'applicable : le coach dit le refus, pas un changement qui n'existe pas", () => {
    renderApp("/coach");
    act(() => applyReply({ text: "C'est déplacé à hier.", actions: [{ type: "move_session", session: "s-2026-11-11", date: "2026-11-08" }] }));
    expect(lastCoach()).toMatchObject({ text: "Je ne déplace pas une séance dans le passé." });
  });

  it("déplacer la séance du soir, c'est un report : le vrai parcours, avec le jour demandé", () => {
    renderApp("/coach");
    act(() => applyReply({ text: "C'est déplacé à demain 18 h.", actions: [{ type: "move_session", session: "s-2026-11-09", date: "2026-11-10", time: "18:00" }] }));
    expect(monday()).toMatchObject({ date: "2026-11-09", status: "prevue" });
    act(() => runIntent("rr_temps"));
    expect(screen.getByRole("button", { name: "Reporter à mardi 18 h" })).toBeInTheDocument();
    act(() => applyReply({ text: "Reporté.", actions: [{ type: "intent", name: "confirm_report" }] }));
    expect(useApp.getState().sessions.find((x) => x.id === "s-2026-11-09")).toMatchObject({ status: "reportee" });
    expect(useApp.getState().sessions.find((x) => x.date === "2026-11-10")).toMatchObject({ time: "18:00", status: "prevue" });
  });

  it("une action qui terminerait ou excuserait une séance est ignorée", () => {
    renderApp("/coach");
    act(() => applyReply({ text: "Noté.", actions: [{ type: "finish_session", session: "s-2026-11-09" }, { type: "excuse", session: "s-2026-11-09" }] }));
    expect(monday().status).toBe("prevue");
    expect(screen.queryByText("Séance modifiée")).not.toBeInTheDocument();
  });

  it("un changement de séance type se propose, et ne s'applique qu'accepté", () => {
    renderApp("/coach");
    act(() => applyReply({ text: "Je te propose 55 kg au développé couché, pour de bon. D'accord ?", actions: [{ type: "update_template", template: "t1", exercise: "dc", weightKg: 55 }] }));
    const t1 = () => useApp.getState().templates.find((t) => t.id === "t1")!;
    expect(t1().items[0]!.weightKg).toBe(60);
    const card = screen.getByText("Modifier Haut du corps").closest("div")!;
    expect(within(card).getByText("4 × 8 · 60 kg → 4 × 8 · 55 kg")).toBeInTheDocument();
    fireEvent.click(within(card).getByRole("button", { name: "Accepter" }));
    expect(t1().items[0]!.weightKg).toBe(55);
    expect(lastCoach()).toMatchObject({ text: "C'est changé dans Haut du corps. Ça vaut pour les prochaines séances." });
  });

  it("le contexte envoyé à l'IA décrit les séances à venir, les séances types et les exercices", () => {
    renderApp("/coach");
    const c = actionContext();
    expect(c.sessions![0]).toMatch(/^s-2026-11-09 \| lundi 2026-11-09 19 h 30 \(aujourd'hui\) \| Prévue \| Haut du corps \(environ [^)]+\) : dc 4 × 8 · /);
    // Deux semaines, celle qui n'existe pas encore comprise.
    expect(c.sessions).toHaveLength(7);
    expect(c.sessions!.at(-1)).toMatch(/^s-2026-11-23 \| /);
    expect(c.calendar).toMatch(/^lundi 2026-11-09 \(aujourd'hui\) ; mardi 2026-11-10 \(demain\)/);
    expect(c.progress!.join(" ")).toMatch(/Objectif signé : 3 séances par semaine/);
    expect(c.templates).toHaveLength(3);
    expect(c.exercises![0]).toMatch(/^dc \| Développé couché \| Pectoraux \| Barre \| dernière fois 4 × 10 à 60 kg \| objectif [^|]+ \| conseil : /);
    expect(c.program).toBe("0 lundi 19 h 30 ; 2 mercredi 19 h 30 ; 4 vendredi 19 h 30");
  });

  it("« Change un exercice » ouvre le contenu de la séance", () => {
    renderApp("/coach");
    say("Change un exercice");
    expect(useApp.getState().sheet).toEqual({ kind: "contenu", id: "s-2026-11-09" });
  });

  it("santé d'abord : une douleur ne part jamais vers un changement de charge", () => {
    renderApp("/coach");
    say("J'ai mal à l'épaule, allège ma séance");
    expect(monday().plan).toBeUndefined();
    expect(lastCoach().kind === "coach" && lastCoach().text).toMatch(/^Blessé, on arrête là/);
  });

  it("« j'ai fait 30 kg » : une carte recale toutes les séances types, une fois acceptée", () => {
    renderApp("/coach");
    act(() => applyReply({ text: "Je recale tout sur 30 kg. D'accord ?", actions: [{ type: "calibrate", exercise: "dc", weightKg: 30 }] }));
    const t2 = () => useApp.getState().templates.find((t) => t.id === "t2")!;
    expect(t2().items[0]!.weightKg).toBe(70);
    const card = screen.getByText("Recaler sur Développé couché à 30 kg").closest("div")!;
    fireEvent.click(within(card).getByRole("button", { name: "Accepter" }));
    expect(t2().items[0]!.weightKg).toBe(35);
    expect(useApp.getState().templates[0]!.items[0]!.weightKg).toBe(30);
  });

  it("un programme proposé par le coach ne se met en place qu'accepté", () => {
    renderApp("/coach");
    act(() => applyReply({ text: "Pour une recomposition, je te propose ce programme. Tu le prends ?", actions: [{ type: "use_program", program: "recomposition" }] }));
    expect(useApp.getState().program.map((p) => p.templateId)).toEqual(["t1", "t2", "t3"]);
    const card = screen.getByText("Passer à « Recomposition »").closest("div")!;
    expect(within(card).getByText("Recomposition C · circuit")).toBeInTheDocument();
    fireEvent.click(within(card).getByRole("button", { name: "Accepter" }));
    expect(useApp.getState().program.map((p) => p.templateId)).toEqual(["rc-a", "rc-b", "rc-c"]);
    expect(lastCoach()).toMatchObject({ text: "Recomposition est en place sur tes jours. Regarde tes séances de la semaine : ça commence à la prochaine." });
  });

  it("« je reporte » dit à l'IA lance le vrai parcours de report, avec sa raison", () => {
    renderApp("/coach");
    act(() => applyReply({ text: "C'est reporté.", actions: [{ type: "intent", name: "report" }] }));
    expect(monday().status).toBe("prevue");
    expect(lastCoach()).toMatchObject({ text: "Encore un lundi : 4 reports sur tes 6 derniers. Pourquoi, cette fois ?" });
  });

  it("le coach règle le ton et crée un exercice", () => {
    renderApp("/coach");
    act(() =>
      applyReply({
        text: "C'est réglé. Tu y vas ?",
        actions: [
          { type: "set_setting", key: "tone", value: "pose" },
          { type: "create_exercise", id: "n1", name: "Curl à la serviette", muscle: "Biceps", equipment: "Haltères" },
          { type: "add_exercise", session: "s-2026-11-09", exercise: "n1" },
        ],
      }),
    );
    expect(useApp.getState().coach.tone).toBe("pose");
    expect(useApp.getState().exercises.at(-1)).toMatchObject({ name: "Curl à la serviette", own: true });
    expect(monday().plan!.items.at(-1)!.exerciseId).toBe(useApp.getState().exercises.at(-1)!.id);
    expect(screen.getByText("Réglé : Ton : posé")).toBeInTheDocument();
  });

  it("le coach crée une séance type et la place sur le vendredi en une seule validation", () => {
    renderApp("/coach");
    act(() =>
      applyReply({
        text: "Je te crée Bras et je la place le vendredi. Tu valides ?",
        actions: [
          { type: "create_template", id: "t_bras", name: "Bras", items: [{ exercise: "cez", sets: 4, reps: 10 }, { exercise: "etc", sets: 4, reps: 12 }] },
          { type: "assign_template", weekday: 4, template: "t_bras" },
        ],
      }),
    );
    const card = screen.getByText("Créer « Bras » (vendredi)").closest("div")!;
    fireEvent.click(within(card).getByRole("button", { name: "Accepter" }));
    const created = useApp.getState().templates.find((t) => t.name === "Bras")!;
    expect(created).toBeTruthy();
    expect(useApp.getState().program.find((p) => p.weekday === 4)!.templateId).toBe(created.id);
  });
});

describe("conversations à part", () => {
  it("une question s'ouvre dans sa propre conversation, sans toucher au suivi", () => {
    renderApp("/coach");
    const before = useApp.getState().thread.length;
    fireEvent.click(screen.getByRole("button", { name: /^Conversations/ }));
    fireEvent.click(screen.getByRole("button", { name: "Nouvelle conversation" }));
    expect(screen.getByText("Pose ta question.")).toBeInTheDocument();
    // Le panneau de contexte (ordinateur) garde ses boutons ; les réponses rapides du fil, elles, disparaissent.
    const quick = () => screen.queryAllByRole("button", { name: "J'y vais" }).filter((b) => b.classList.contains("chip"));
    expect(quick()).toHaveLength(0);
    fireEvent.click(screen.getByRole("button", { name: "Comment bien faire un squat ?" }));
    const added = useApp.getState().thread.slice(before);
    expect(added.map((x) => x.kind)).toEqual(["me", "coach", "link"]);
    expect(added[2]).toMatchObject({ screen: "exercice", target: "sq" });
    // Sans IA, l'exercice nommé dans la question est expliqué avec son conseil.
    expect(added[1]).toMatchObject({ kind: "coach", text: ["**Squat**", "- Pieds largeur d'épaules.", "- Les hanches descendent sous les genoux, dos gainé.", "- **Muscles** : quadriceps, fessiers, adducteurs.", "- **Erreur courante** : les genoux rentrent vers l'intérieur. Pousse-les vers les petits orteils, à la descente comme à la montée."].join("\n") });
    expect(new Set(added.map((x) => x.conv)).size).toBe(1);
    expect(added[0]!.conv).toBeTruthy();
    expect(screen.queryByText("Lundi, 19 h 30. 4 reports sur tes 6 derniers lundis. Ce soir, tu y vas ou on en reparle ?")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Revenir au suivi" }));
    expect(screen.getByText("Lundi, 19 h 30. 4 reports sur tes 6 derniers lundis. Ce soir, tu y vas ou on en reparle ?")).toBeInTheDocument();
    expect(screen.queryByText("Comment bien faire un squat ?")).not.toBeInTheDocument();
    expect(quick()).toHaveLength(1);
  });

  it("la conversation se retrouve dans la liste, et se supprime", () => {
    renderApp("/coach");
    const before = useApp.getState().thread.length;
    fireEvent.click(screen.getByRole("button", { name: /^Conversations/ }));
    fireEvent.click(screen.getByRole("button", { name: "Nouvelle conversation" }));
    fireEvent.click(screen.getByRole("button", { name: "Comment bien faire un squat ?" }));
    fireEvent.click(screen.getByRole("button", { name: "Revenir au suivi" }));
    fireEvent.click(screen.getByRole("button", { name: "Conversations : 1 à part" }));
    fireEvent.click(screen.getByRole("button", { name: "Supprimer la conversation « Comment bien faire un squat ? »" }));
    fireEvent.click(screen.getByRole("button", { name: "Supprimer" }));
    expect(useApp.getState().thread).toHaveLength(before);
    expect(useApp.getState().conv).toBeNull();
  });
});

describe("le coach oublie une observation", () => {
  it("une carte annulable : « Annuler » rend l'observation", () => {
    renderApp("/coach");
    const before = useApp.getState().memories.map((m) => m.id);
    act(() => applyReply({ text: "C'est oublié. On avance ?", actions: [{ type: "forget_memory", id: before[0]! }] }));
    expect(useApp.getState().memories.map((m) => m.id)).not.toContain(before[0]);
    expect([...useApp.getState().thread].reverse().find((x) => x.kind === "action")).toMatchObject({ title: "Mémoire mise à jour", detail: "1 observation retirée" });
    fireEvent.click(screen.getByRole("button", { name: "Annuler" }));
    expect(useApp.getState().memories.map((m) => m.id)).toEqual(before);
  });
});

describe("ce que l'IA lit n'est ni périmé, ni inventé", () => {
  it("un message d'un autre jour porte sa date, ceux du jour non", () => {
    renderApp("/coach");
    act(() => useApp.setState({ thread: [
      { kind: "me", id: "a", at: "2026-11-02T18:40", text: "Pas ce soir. J'irai demain." },
      { kind: "coach", id: "b", at: "2026-11-09T18:00", text: "Tu y vas ?" },
      { kind: "me", id: "c", at: "2026-11-09T18:10", text: "la question en cours" },
    ] }));
    expect(aiHistory(useApp.getState().thread).map((x) => x.content)).toEqual(["[lun. 2 nov.] Pas ce soir. J'irai demain.", "Tu y vas ?"]);
  });

  it("les séances récentes disent ce qui a été fait, et aucun repère de la bibliothèque ne passe pour une charge soulevée", () => {
    renderApp("/coach");
    const c = actionContext("J'ai fait quoi à ma dernière séance ?");
    expect(c.recent![0]).toMatch(/^vendredi 2026-11-06 \| Terminée .* \| fait : .+ 22 kg × 12, 12, 12/);
    expect(c.exercises!.join("\n")).not.toMatch(/\| ref /);
  });

  it("une séance corrigée « j'y étais » ne laisse pas « manquée » en mémoire", () => {
    renderApp("/coach");
    const before = useApp.getState().memories.length;
    act(() => useApp.setState((s) => ({ sessions: s.sessions.map((x) => (x.id === "s-2026-11-09" ? { ...x, date: "2026-11-08", status: "manquee" as const, missedAt: "2026-11-09T00:30" } : x)) })));
    act(() => runIntent("r_fatigue"));
    expect(useApp.getState().memories.at(-1)?.text).toBe("Dim. 8 nov. manquée : fatigue");
    act(() => runIntent("did"));
    expect(useApp.getState().memories).toHaveLength(before);
  });
});

describe("la bibliothèque envoyée au coach", () => {
  it("tes exercices et ceux dont tu parles d'abord, puis les classiques, et la demande reste légère", () => {
    renderApp("/coach");
    act(() => useApp.setState((s) => ({ exercises: [...s.exercises, { ...s.exercises[0]!, id: "perso-9", name: "Tirage maison", own: true }] })));
    const c = actionContext("comment faire un hip thrust à la Smith ?");
    const ids = c.exercises!.map((l) => l.split(" | ")[0]!);
    expect(ids.length).toBeLessThanOrEqual(400);
    // Tous les classiques y sont ; les autres, seulement si la question les vise.
    expect(useApp.getState().exercises.filter((e) => e.classic && !ids.includes(e.id))).toEqual([]);
    expect(ids).not.toContain("suspension-row");
    expect(actionContext("je peux faire quoi avec des sangles ?").exercises!.some((l) => l.startsWith("suspension-row |"))).toBe(true);
    expect(actionContext("un étirement pour les hanches ?").exercises!.some((l) => l.startsWith("spiderman-stretch |"))).toBe(true);
    const mine = new Set(useApp.getState().templates.flatMap((t) => t.items.map((i) => i.exerciseId)));
    const head = ids.slice(0, mine.size + 4);
    for (const id of [...mine, "htsm", "perso-9"]) expect(head, id).toContain(id);
    expect(JSON.stringify(c).length).toBeLessThan(60_000);
  });
});

describe("ce que le coach comprend seul, sans IA et sans réseau", () => {
  it("une mesure du corps est notée ici, hors ligne aussi, et ne part jamais à l'IA", () => {
    renderApp("/coach");
    act(() => useApp.setState((s) => ({ conditions: { ...s.conditions, offline: true } })));
    say("Je pèse 78,4 kg ce matin");
    expect(useApp.getState().measures.find((m) => m.date === "2026-11-09")).toMatchObject({ values: { poids: 78.4 } });
    expect(lastCoach()).toMatchObject({ text: expect.stringContaining("Noté : 78,4 kg, soit") });
    act(() => useApp.setState((s) => ({ conditions: { ...s.conditions, offline: false } })));
    expect(JSON.stringify([aiHistory(useApp.getState().thread), actionContext("autre question")])).not.toMatch(/78,4|78\.4/);
  });

  it("« oui » accepte la proposition qui attend, « non » la refuse", () => {
    renderApp("/coach");
    const offer = () => act(() => applyReply({ text: "Je te propose 55 kg. D'accord ?", actions: [{ type: "update_template", template: "t1", exercise: "dc", weightKg: 55 }] }));
    const dc = () => useApp.getState().templates.find((t) => t.id === "t1")!.items[0]!.weightKg;
    offer();
    say("non merci");
    expect(dc()).toBe(60);
    offer();
    say("ok");
    expect(dc()).toBe(55);
  });

  it("« oui » à « Tu y vas ? » confirme la séance, même si une vieille proposition attend", () => {
    renderApp("/coach");
    act(() => applyReply({ text: "Je te propose 55 kg.", actions: [{ type: "update_template", template: "t1", exercise: "dc", weightKg: 55 }] }));
    act(() => applyReply({ text: "19 h 30, ce soir. Tu y vas ?", actions: [] }));
    say("oui");
    expect(monday().status).toBe("confirmee");
    expect(useApp.getState().templates.find((t) => t.id === "t1")!.items[0]!.weightKg).toBe(60);
  });

  it("« tu sais faire quoi ? » : la liste vient de l'app", () => {
    renderApp("/coach");
    say("Tu sais faire quoi ?");
    expect(lastCoach()).toMatchObject({ text: expect.stringContaining("Tout ce que font les boutons") });
  });

  it("une douleur passe avant tout le reste, même avec un chiffre dans la phrase", () => {
    renderApp("/coach");
    say("je pèse 78 kg et j'ai une douleur vive à la poitrine");
    expect(useApp.getState().measures.some((m) => m.date === "2026-11-09")).toBe(false);
    expect(lastCoach()).toMatchObject({ text: expect.stringMatching(/15|112/) });
  });
});

describe("le coach règle tout le reste", () => {
  it("passer à quatre jours : une proposition, puis le programme, les séances et la page à signer", () => {
    renderApp("/coach");
    act(() =>
      applyReply({
        text: "C'est fait : quatre jours.",
        actions: [{ type: "set_program", days: [{ weekday: "lundi" }, { weekday: "mercredi" }, { weekday: "vendredi" }, { weekday: "samedi", time: "10:00", template: "t1" }] }],
      }),
    );
    // Rien n'est fait tant qu'il n'a pas accepté : le coach ne l'annonce pas.
    expect(lastCoach()).toMatchObject({ text: "Proposition prête : quatre jours." });
    expect(useApp.getState().program).toHaveLength(3);
    fireEvent.click(screen.getByRole("button", { name: "Accepter" }));
    expect(useApp.getState().program.map((p) => p.weekday)).toEqual([0, 2, 4, 5]);
    expect(useApp.getState().sessions.some((x) => x.date === "2026-11-14" && x.time === "10:00")).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Signer 4 séances par semaine" }));
    expect(useApp.getState().sheet).toEqual({ kind: "engage", goal: 4 });
    act(() => applyReply({ text: "Annulé.", actions: [{ type: "intent", name: "undo" }] }));
    expect(useApp.getState().program).toHaveLength(3);
  });

  it("des vacances annoncées : la pause se prévoit, sans arrêter la semaine en cours", () => {
    renderApp("/coach");
    act(() => applyReply({ text: "Pause du 20 au 30.", actions: [{ type: "set_pause", from: "2026-11-20", to: "2026-11-30", motive: "Vacances" }] }));
    fireEvent.click(screen.getByRole("button", { name: "Accepter" }));
    expect(useApp.getState().pause).toBeNull();
    expect(useApp.getState().pauses.at(-1)).toMatchObject({ from: "2026-11-20", to: "2026-11-30", planned: true });
    expect(monday().status).toBe("prevue");
    act(() => applyReply({ text: "Annulé.", actions: [{ type: "intent", name: "undo" }] }));
    expect(useApp.getState().pauses.some((p) => p.planned)).toBe(false);
  });

  it("une séance de la semaine prochaine se change, même si elle n'existait pas encore", () => {
    renderApp("/coach");
    expect(useApp.getState().sessions.some((x) => x.id === "s-2026-11-18")).toBe(false);
    act(() => applyReply({ text: "Noté.", actions: [{ type: "remind", session: "s-2026-11-18", text: "Prendre ta ceinture" }] }));
    expect(useApp.getState().sessions.find((x) => x.id === "s-2026-11-18")).toMatchObject({ memo: "Prendre ta ceinture" });
    expect(screen.getByText("Pense-bête : Prendre ta ceinture")).toBeInTheDocument();
  });

  it("une proposition refaite remplace la précédente", () => {
    renderApp("/coach");
    for (const kg of [55, 57.5]) act(() => applyReply({ text: "Voilà.", actions: [{ type: "update_template", template: "t1", exercise: "dc", weightKg: kg }] }));
    expect(screen.getByText("Remplacée")).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "Accepter" })).toHaveLength(1);
  });
});

describe("explication", () => {
  it("annoncée mais pas donnée par l'IA : l'app donne la sienne, avec la démonstration", () => {
    renderApp("/coach");
    say("Explique-moi le squat");
    const own = lastCoach();
    act(() => applyReply({ text: "Le squat, voilà tout ce qu'il faut savoir.", actions: [{ type: "open", screen: "exercice", exercise: "sq" }] }, "Explique-moi le squat"));
    expect(lastCoach()).toMatchObject({ text: (own as { text: string }).text });
    expect((own as { text: string }).text).toContain("**Erreur courante**");
  });
});

describe("exercices conseillés", () => {
  it("leurs fiches sont posées, même si l'IA les annonce sans le faire", () => {
    renderApp("/coach");
    act(() => applyReply({ text: "Essaie le hip thrust ou le soulevé de terre roumain. Les fiches sont là.", actions: [] }, "Un exercice pour les fessiers ?"));
    expect(screen.getByRole("button", { name: "Hip thrust : voir la démonstration" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Soulevé de terre roumain : voir la démonstration" })).toBeInTheDocument();
  });
});

describe("il répond pendant que le coach écrit encore", () => {
  it("la proposition se pose d'un coup, et « oui » l'accepte", () => {
    vi.useFakeTimers();
    coachTiming.typing = 650;
    try {
      renderApp("/coach");
      act(() => applyReply({ text: "Je te propose 55 kg au développé couché. D'accord ?", actions: [{ type: "update_template", template: "t1", exercise: "dc", weightKg: 55 }] }));
      act(() => void vi.advanceTimersByTime(700));
      expect(screen.queryByRole("button", { name: "Accepter" })).not.toBeInTheDocument();
      say("oui");
      expect(useApp.getState().templates.find((t) => t.id === "t1")!.items[0]!.weightKg).toBe(55);
      expect(screen.getByText("Acceptée")).toBeInTheDocument();
    } finally {
      coachTiming.typing = 0;
      vi.useRealTimers();
    }
  });

  it("changer de conversation ne perd pas la carte annoncée", () => {
    vi.useFakeTimers();
    coachTiming.typing = 650;
    try {
      renderApp("/coach");
      act(() => applyReply({ text: "Je te propose 55 kg. D'accord ?", actions: [{ type: "update_template", template: "t1", exercise: "dc", weightKg: 55 }] }));
      act(() => openConversation("v-1"));
      const p = useApp.getState().thread.at(-1)!;
      expect(p).toMatchObject({ kind: "proposal" });
      expect(p.conv).toBeUndefined();
    } finally {
      coachTiming.typing = 0;
      vi.useRealTimers();
    }
  });
});
