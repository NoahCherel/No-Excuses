import { describe, expect, it } from "vitest";
import { mk } from "@/domain/__fixtures__/session";
import { healthSignal, mentionsHealth, parseIntent, parseTopic, quickReplies, type QuickContext } from "./intents";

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

describe("santé : ce qui ne part jamais à l'IA", () => {
  it.each([
    // Douleur ou blessure, dite clairement
    ["J'ai mal", "hurt"],
    ["j’ai encore un peu mal", "hurt"],
    ["Mon épaule me fait mal", "hurt"],
    ["ça me fait super mal quand je descends", "hurt"],
    ["J'ai mal dans l'épaule", "hurt"],
    ["mal au genou au squat, remplace-le", "hurt"],
    ["je me suis fait mal", "hurt"],
    ["J'ai une tendinite au coude", "hurt"],
    ["Je me suis fait une entorse", "hurt"],
    ["petite élongation à la cuisse", "hurt"],
    ["claquage ischio", "hurt"],
    ["déchirure au mollet", "hurt"],
    ["j'ai une sciatique", "hurt"],
    ["hernie discale", "hurt"],
    ["torticolis ce matin", "hurt"],
    ["J'ai le dos bloqué", "hurt"],
    ["je vois mon kiné jeudi", "hurt"],
    ["je me suis cassé le poignet", "hurt"],
    ["opéré du ménisque en juin", "hurt"],
    // Maladie
    ["j'ai le covid", "sick"],
    ["J'ai la crève", "sick"],
    ["gros rhume", "sick"],
    ["une angine", "sick"],
    ["gastro depuis hier", "sick"],
    ["j'ai des nausées", "sick"],
    ["j'ai eu un vertige sous la barre", "sick"],
    ["migraine", "sick"],
    ["mal à la tête", "sick"],
    ["mal au ventre", "sick"],
    ["je suis sous antibiotiques", "sick"],
    // Détresse
    ["j'ai des idées suicidaires", "distress"],
    ["j'ai plus envie de vivre", "distress"],
    ["je fais une dépression", "distress"],
    // Doute : le message reste dans l'app et le coach demande
    ["mon genou me lance", "unsure"],
    ["Épaule qui tire", "unsure"],
    ["ça tire dans l'épaule", "unsure"],
    ["mon coude craque quand je pousse", "unsure"],
    ["j'ai des courbatures aux jambes", "unsure"],
    ["comment éviter de me blesser au squat ?", "unsure"],
    ["j'ai du mal à lever l'épaule", "unsure"],
    ["je dois voir un médecin", "unsure"],
  ])("« %s » → %s", (text, signal) => {
    expect(healthSignal(text)).toBe(signal);
    expect(mentionsHealth(text)).toBe(true);
  });

  it.each([
    "j'ai du mal à me motiver",
    "du mal à finir mes séries",
    "j'ai du mal avec la presse",
    "pas mal cette séance",
    "j'ai pas mal progressé",
    "mal dormi cette nuit",
    "j'ai mal dormi",
    "j'ai mal fait mes tractions, tu m'expliques ?",
    "je me sens mal à l'aise avec la barre",
    "séance normale malgré la fatigue",
    "malheureusement je finis tard",
    "je suis crevé",
    "je tire 60 kg au rowing",
    "je bloque à 60 kg au développé couché",
    "une séance de malade",
    "demain je fais quoi ?",
    "crée une séance épaules pour jeudi",
    "remplace le squat par la presse",
    "combien de séries pour le dos ?",
    "mes biceps ne grossissent pas",
  ])("« %s » n'est pas un sujet de santé", (text) => {
    expect(healthSignal(text)).toBeNull();
    expect(mentionsHealth(text)).toBe(false);
  });

  it("le doute levé, le message garde son sujet", () => {
    expect(parseIntent("comment bien faire un squat sans me blesser ?")).toBe("unsure");
    expect(parseTopic("comment bien faire un squat sans me blesser ?")).toBe("explain");
  });
});
