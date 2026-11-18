import { describe, expect, it } from "vitest";
import { mk } from "@/domain/__fixtures__/session";
import { parseIntent, quickReplies, type QuickContext } from "./intents";

describe("texte libre reconnu par mots-clés", () => {
  it.each([
    ["Je suis malade", "sick"],
    ["J'ai de la fièvre", "sick"],
    ["J'ai mal au genou", "hurt"],
    ["Douleur à l'épaule", "hurt"],
    ["Je suis crevé, j'irai demain.", "rr_fatigue"],
    ["J'irai demain", "rr_demain"],
    ["Je préfère reporter", "report"],
    ["Je n'irai pas", "nope"],
    ["J'y vais", "go"],
    ["Où j'en suis ?", "status"],
    ["Je fais quoi ce soir ?", "plan_today"],
    ["Il pleut", "other"],
  ])("« %s » → %s", (text, intent) => {
    expect(parseIntent(text)).toBe(intent);
  });

  it("santé d'abord : la maladie passe avant la fatigue", () => {
    expect(parseIntent("Crevé et malade")).toBe("sick");
  });

  it("santé d'abord : douleur, blessure et maladie restent toujours en local, même avec un exercice ou une demande de changement", () => {
    expect(parseIntent("J'ai mal au dos")).toBe("hurt");
    expect(parseIntent("Je me suis blessé au squat")).toBe("hurt");
    expect(parseIntent("J'ai un peu mal au genou au squat, remplace-le par de la presse")).toBe("hurt");
    expect(parseIntent("J'ai de la fièvre, change ma séance")).toBe("sick");
  });
});

const ctx = (p: Partial<QuickContext> = {}): QuickContext => ({
  current: null,
  missedYesterday: null,
  paused: false,
  firstDay: false,
  silent: false,
  hasPlan: false,
  ...p,
});
const labels = (c: QuickContext) => quickReplies(c).map((s) => s.label);

describe("réponses rapides selon la séance du jour", () => {
  it("Prévue : J'y vais · Je reporte · Je n'irai pas", () => {
    expect(labels(ctx({ current: mk() }))).toEqual(["J'y vais", "Je reporte", "Je n'irai pas"]);
  });
  it("Confirmée : Je suis à la salle · Finalement, je reporte", () => {
    expect(labels(ctx({ current: mk({ status: "confirmee" }) }))).toEqual(["Je suis à la salle", "Finalement, je reporte"]);
  });
  it("En cours : Séance terminée", () => {
    expect(labels(ctx({ current: mk({ status: "en_cours" }) }))).toEqual(["Séance terminée"]);
  });
  it("À valider : Séance terminée · J'ai raté ma séance", () => {
    expect(labels(ctx({ current: mk({ status: "a_valider" }) }))).toEqual(["Séance terminée", "J'ai raté ma séance"]);
  });
  it("Aucune séance aujourd'hui : Où j'en suis ? · Modifier mon planning · Ajouter une séance", () => {
    expect(labels(ctx())).toEqual(["Où j'en suis ?", "Modifier mon planning", "Ajouter une séance"]);
  });
  it("lendemain d'une manquée sans raison : les raisons, en mots à moi", () => {
    expect(labels(ctx({ missedYesterday: mk({ status: "manquee" }) }))).toEqual(["En fait, je l'ai faite", "J'étais crevé", "Pas eu le temps", "Pas envie"]);
  });
  it("premier échange et pause", () => {
    expect(labels(ctx({ firstDay: true, silent: true }))[0]).toBe("Pas de routine");
    expect(labels(ctx({ paused: true }))).toEqual(["Reprendre maintenant", "Où j'en suis ?"]);
  });
});
