// @vitest-environment jsdom
import { act, fireEvent, screen } from "@testing-library/react";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { useApp } from "@/store/app";
import { actionContext, coachTiming } from "@/store/coach";
import { renderApp } from "@/test/render";

// Un coach IA factice : on vérifie seulement s'il est appelé.
const { reply } = vi.hoisted(() => ({ reply: vi.fn(async () => ({ text: "Ok. Tu y vas ce soir ?", actions: [] })) }));
vi.mock("@/coach/ai", () => ({ aiCoach: { reply } }));

beforeAll(() => {
  coachTiming.typing = 0;
  Element.prototype.scrollIntoView = () => {};
});
beforeEach(() => reply.mockClear());

const say = (text: string) => {
  act(() => useApp.setState({ coachDraft: text }));
  fireEvent.click(screen.getByRole("button", { name: "Envoyer" }));
};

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
