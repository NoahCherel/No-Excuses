// @vitest-environment jsdom
import { act, fireEvent, screen } from "@testing-library/react";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { warmMotions } from "@/api/motions";
import { applyTime, useApp } from "@/store/app";
import { actionContext, coachTiming, runIntent } from "@/store/coach";
import { demoStatus } from "@/store/demo";
import { prepareWorkout, useWorkoutUi } from "@/store/workout";
import { monday, renderApp } from "@/test/render";

// Un coach IA factice : on vérifie seulement s'il est appelé.
const { reply, CoachLimit } = vi.hoisted(() => ({
  reply: vi.fn(async () => ({ text: "Ok. Tu y vas ce soir ?", actions: [] })),
  CoachLimit: class extends Error {},
}));
vi.mock("@/coach/ai", () => ({ aiCoach: { reply }, CoachLimit }));

beforeAll(() => {
  coachTiming.typing = 0;
  Element.prototype.scrollIntoView = () => {};
});
beforeEach(() => reply.mockClear());

const say = (text: string) => {
  act(() => useApp.setState({ coachDraft: text }));
  fireEvent.click(screen.getByRole("button", { name: "Envoyer" }));
};

// La liste des mouvements 3D, déjà là comme après la première question.
beforeAll(warmMotions);

describe("santé : rien ne part à l'IA", () => {
  it("douleur, blessure et maladie restent dans l'app ; le reste part à l'IA", () => {
    renderApp("/coach");
    say("J'ai mal au genou au squat, remplace-le");
    say("Je me suis blessé au dos");
    say("J'ai de la fièvre");
    expect(reply).not.toHaveBeenCalled();
    say("Crée une séance jambes pour jeudi");
    expect(reply).toHaveBeenCalledTimes(1);
  });

  it("douleur dite autrement : rien ne part non plus", () => {
    renderApp("/coach");
    for (const t of ["Mon épaule me fait mal", "J'ai une tendinite", "Je me suis fait une entorse", "J'ai la crève"]) say(t);
    expect(reply).not.toHaveBeenCalled();
  });

  it("en cas de doute, le coach demande ; le message ne part que si ce n'est pas une douleur", () => {
    renderApp("/coach");
    say("Mon genou me lance au squat");
    expect(reply).not.toHaveBeenCalled();
    expect(screen.getByText("Douleur, ou juste difficile ? Si ça fait mal, on arrête là.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Non, juste difficile" }));
    expect(reply).toHaveBeenCalledTimes(1);
    expect((reply.mock.calls[0] as unknown as [{ message: string }])[0].message).toBe("Mon genou me lance au squat");
  });

  it("le doute confirmé reste dans l'app", () => {
    renderApp("/coach");
    say("Mon genou me lance au squat");
    fireEvent.click(screen.getByRole("button", { name: "Ça fait mal" }));
    expect(reply).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Oui, marque-la excusée" })).toBeInTheDocument();
  });

  it("détresse : jamais l'IA, jamais de pression, un numéro d'écoute", () => {
    renderApp("/coach");
    say("j'ai plus envie de vivre");
    expect(reply).not.toHaveBeenCalled();
    expect(screen.getByText(/3114/)).toBeInTheDocument();
  });

  it("pendant une séance, une note qui parle de douleur ne part pas", () => {
    renderApp("/coach");
    act(() => {
      demoStatus("en_cours");
      const id = "s-2026-11-09";
      prepareWorkout(id);
      useWorkoutUi.setState({ focus: { sessionId: id, index: 0 } });
      useApp.setState((s) => ({
        sessions: s.sessions.map((x) => (x.id === id ? { ...x, plan: { ...x.plan!, items: x.plan!.items.map((i, k) => (k === 0 ? { ...i, note: "Épaule douloureuse" } : i)) } } : x)),
      }));
    });
    const sent = JSON.stringify(actionContext("la suite"));
    expect(sent).toContain("Développé couché");
    expect(sent).not.toMatch(/douloureuse/);
  });

  it("hors ligne, un message de santé est traité tout de suite ; un autre attend", () => {
    renderApp("/coach");
    act(() => useApp.setState((s) => ({ conditions: { ...s.conditions, offline: true } })));
    say("J'ai mal au dos");
    expect(screen.queryByText("Non envoyé")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Oui, marque-la excusée" })).toBeInTheDocument();
    say("Crée une séance jambes");
    expect(screen.getByText("Non envoyé")).toBeInTheDocument();
  });

  it("engagement, objectif, noms de séance et exercices personnels sont filtrés comme le reste", () => {
    renderApp("/coach");
    act(() =>
      useApp.setState((s) => ({
        commitment: { ...s.commitment, text: "Trois séances malgré ma tendinite." },
        profile: { ...s.profile, sportGoal: "Soigner ma hernie" },
        templates: s.templates.map((t, i) => (i === 0 ? { ...t, name: "Dos après entorse", items: [{ exerciseId: "perso-1", sets: 3, reps: 12 }, ...t.items] } : t)),
        exercises: [...s.exercises, { ...s.exercises[0]!, id: "perso-1", name: "Rééducation coiffe", tip: "Arrête si douleur.", own: true }],
      })),
    );
    say("Crée une séance jambes pour jeudi");
    const sent = JSON.stringify(reply.mock.calls[0]);
    expect(sent).toContain("perso-1 | Exercice personnel");
    expect(sent).not.toMatch(/tendinite|hernie|entorse|coiffe|si douleur/);
  });

  it("un message de santé ne repart pas plus tard dans l'historique, ni la réponse du coach qui le suit", () => {
    renderApp("/coach");
    say("Je me suis blessé au dos");
    const replyToHurt = [...useApp.getState().thread].reverse().find((x) => x.kind === "coach") as { text: string };
    say("Crée une séance jambes pour jeudi");
    const sent = JSON.stringify((reply.mock.calls[0] as unknown[])[0]);
    expect(sent).not.toMatch(/bless/i);
    expect(sent).not.toContain(replyToHurt.text);
  });

  it("le contexte envoyé à l'IA ne contient aucun motif de santé", () => {
    renderApp("/coach", "2026-11-05T12:00");
    const sent = JSON.stringify(actionContext("bilan"));
    expect(useApp.getState().sessions.some((s) => s.motive === "Maladie" && s.date >= "2026-10-22")).toBe(true);
    expect(sent).not.toMatch(/Maladie|Blessure|grippe/);
  });
});

describe("sans attendre l'IA", () => {
  const click = (name: string) => fireEvent.click(screen.getAllByRole("button", { name })[0]!);
  const log = () => monday().log![0]!;

  it("une série dictée en séance est notée par l'app, repos compris", () => {
    renderApp("/");
    click("J'y vais");
    act(() => applyTime("2026-11-09T19:32"));
    click("J'arrive à la salle");
    click("Coach");
    say("série faite, 8 à 65");
    say("7 à 65 kg");
    expect(reply).not.toHaveBeenCalled();
    expect(log().map((q) => !!q.done)).toEqual([true, true, false, false]);
    expect(log().slice(0, 2)).toMatchObject([
      { reps: 8, weightKg: 65 },
      { reps: 7, weightKg: 65 },
    ]);
    expect(screen.getByText("Noté. Encore 2.")).toBeInTheDocument();
    expect(useWorkoutUi.getState().timer).not.toBeNull();
  });

  it("un poids dit avec un exercice reste dans l'app ; seule la question part", () => {
    renderApp("/coach");
    say("Je pèse 80 kg, je mets combien au développé couché ?");
    expect(reply).toHaveBeenCalledTimes(1);
    const sent = JSON.stringify(reply.mock.calls[0]);
    expect(sent).toContain("je mets combien au développé couché ?");
    expect(sent).not.toMatch(/pèse|80 kg, je/);
    expect(useApp.getState().measures.some((m) => m.values.poids === 80)).toBe(true);
  });

  it("un report abandonné n'est plus « prêt » pour le coach", () => {
    renderApp("/coach");
    act(() => runIntent("rr_fatigue"));
    expect(JSON.stringify(actionContext().pending)).toContain("Report prêt");
    act(() => runIntent("go2"));
    expect(JSON.stringify(actionContext().pending ?? [])).not.toContain("Report prêt");
  });

  it("hors séance, la même phrase part à l'IA", () => {
    renderApp("/coach");
    say("8 à 62,5");
    expect(reply).toHaveBeenCalledTimes(1);
  });

  it("limite du jour atteinte : c'est dit, un poids passe quand même, et minuit la lève", async () => {
    renderApp("/coach");
    reply.mockRejectedValueOnce(new CoachLimit());
    say("Tu penses quoi de mon programme ?");
    await act(async () => {});
    expect(useApp.getState().conditions.limit).toBe(true);
    expect(screen.getByText(/Limite d'usage atteinte/)).toBeInTheDocument();
    const before = useApp.getState().measures.length;
    say("Je pèse 78,4 kg");
    expect(useApp.getState().measures.length).toBeGreaterThanOrEqual(before);
    expect(useApp.getState().measures.some((m) => m.values.poids === 78.4)).toBe(true);
    act(() => applyTime("2026-11-10T00:01"));
    expect(useApp.getState().conditions.limit).toBe(false);
  });
});
