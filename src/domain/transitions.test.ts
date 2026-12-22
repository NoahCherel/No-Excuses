import { describe, expect, it } from "vitest";
import { mk } from "./__fixtures__/session";
import { advance, allowedEvents, canCorrect, isLocked, transition, type SessionEvent } from "./transitions";
import type { Session, SessionStatus } from "./types";

const NOW = "2026-11-09T18:12";

function run(s: Session, e: SessionEvent, now = NOW) {
  const r = transition(s, e, now);
  if (!r.ok) throw new Error(r.error);
  return r.session;
}

describe("transitions du tableau du brief", () => {
  it("Prévue + « J'y vais » → Confirmée", () => {
    const s = run(mk(), { type: "confirmer" });
    expect(s.status).toBe("confirmee");
    expect(s.confirmedAt).toBe(NOW);
  });

  it.each<SessionStatus>(["prevue", "confirmee"])("%s + « Je reporte » avec date et raison → Reportée", (status) => {
    const s = run(mk({ status }), { type: "reporter", to: { date: "2026-11-10", time: "19:30" }, reason: "Fatigue" });
    expect(s.status).toBe("reportee");
    expect(s.reportedTo).toEqual({ date: "2026-11-10", time: "19:30" });
    expect(s.reason).toBe("Fatigue");
  });

  it.each<SessionStatus>(["prevue", "confirmee"])("%s + « Je n'irai pas » sans vraie contrainte → Abandonnée", (status) => {
    const s = run(mk({ status }), { type: "abandonner", reason: "Manque de motivation" });
    expect(s.status).toBe("abandonnee");
    expect(s.reason).toBe("Manque de motivation");
  });

  it.each<SessionStatus>(["prevue", "confirmee"])("%s + « Je n'irai pas » avec vraie contrainte → Excusée", (status) => {
    const s = run(mk({ status }), { type: "excuser", motive: "Maladie" });
    expect(s.status).toBe("excusee");
    expect(s.motive).toBe("Maladie");
  });

  it("Prévue sans réponse à T + 1 h 30 → Manquée", () => {
    const s = mk();
    expect(advance(s, "2026-11-09T20:59").status).toBe("prevue");
    const m = advance(s, "2026-11-09T21:00");
    expect(m.status).toBe("manquee");
    expect(m.autoMissed).toBe(true);
    expect(m.missedAt).toBe("2026-11-09T21:00");
  });

  it("Confirmée + « J'arrive à la salle » → En cours", () => {
    const s = run(mk({ status: "confirmee" }), { type: "arriver" }, "2026-11-09T19:32");
    expect(s.status).toBe("en_cours");
    expect(s.arrivedAt).toBe("2026-11-09T19:32");
  });

  it("Confirmée sans arrivée signalée à T + 1 h 30 → À valider", () => {
    const s = advance(mk({ status: "confirmee" }), "2026-11-09T21:05");
    expect(s.status).toBe("a_valider");
    expect(s.awaitingSince).toBe("2026-11-09T21:00");
  });

  it("En cours + « Séance terminée » → Terminée, validée en direct", () => {
    const s = run(mk({ status: "en_cours", arrivedAt: "2026-11-09T19:34" }), { type: "terminer", feel: 4 }, "2026-11-09T20:41");
    expect(s.status).toBe("terminee");
    expect(s.proof).toBe("direct");
    expect(s.durationMin).toBe(67);
    expect(s.feel).toBe(4);
  });

  it("En cours sans fin signalée 3 h après l'arrivée → À valider", () => {
    const s = mk({ status: "en_cours", arrivedAt: "2026-11-09T19:30" });
    expect(advance(s, "2026-11-09T22:29").status).toBe("en_cours");
    expect(advance(s, "2026-11-09T22:30").status).toBe("a_valider");
  });

  it("À valider + « Je l'ai faite » → Terminée, déclarée après coup", () => {
    const s = run(mk({ status: "a_valider" }), { type: "declarer_faite", feel: 3 });
    expect(s.status).toBe("terminee");
    expect(s.proof).toBe("apres");
  });

  it("À valider + « Je n'y suis pas allé » → Manquée", () => {
    const s = run(mk({ status: "a_valider" }), { type: "declarer_non_faite" }, "2026-11-09T21:10");
    expect(s.status).toBe("manquee");
    expect(s.autoMissed).toBe(false);
  });

  it("À valider sans réponse sous 24 h → Manquée", () => {
    const s = mk({ status: "a_valider", awaitingSince: "2026-11-09T21:00" });
    expect(advance(s, "2026-11-10T20:59").status).toBe("a_valider");
    expect(advance(s, "2026-11-10T21:00").status).toBe("manquee");
  });

  it("Manquée corrigée dans les 24 h → Terminée, déclarée après coup", () => {
    const s = run(mk({ status: "manquee", missedAt: "2026-11-09T21:00" }), { type: "corriger_faite" }, "2026-11-10T09:00");
    expect(s.status).toBe("terminee");
    expect(s.proof).toBe("apres");
  });

  it("Manquée corrigée dans les 24 h → Excusée", () => {
    const s = run(mk({ status: "manquee", missedAt: "2026-11-09T21:00" }), { type: "corriger_excusee", motive: "Maladie" }, "2026-11-10T09:00");
    expect(s.status).toBe("excusee");
  });

  it("Manquée : plus de correction au-delà de 24 h", () => {
    const s = mk({ status: "manquee", missedAt: "2026-11-09T21:00" });
    expect(canCorrect(s, "2026-11-10T21:00")).toBe(true);
    expect(canCorrect(s, "2026-11-10T21:01")).toBe(false);
    expect(transition(s, { type: "corriger_faite" }, "2026-11-11T09:00")).toEqual({ ok: false, error: "delai_depasse" });
  });
});

describe("règles autour des transitions", () => {
  it("une transition absente du tableau est refusée", () => {
    expect(transition(mk({ status: "terminee" }), { type: "confirmer" }, NOW)).toEqual({ ok: false, error: "transition_interdite" });
    expect(transition(mk(), { type: "arriver" }, NOW)).toEqual({ ok: false, error: "transition_interdite" });
    expect(transition(mk({ status: "en_cours" }), { type: "reporter", to: { date: "2026-11-10", time: "19:30" }, reason: "Fatigue" }, NOW).ok).toBe(false);
  });

  it("chaque statut n'expose que ses actions permises", () => {
    expect(allowedEvents("prevue")).toEqual(["confirmer", "reporter", "abandonner", "excuser"]);
    expect(allowedEvents("terminee")).toEqual([]);
    expect(allowedEvents("excusee")).toEqual([]);
  });

  it("un report ou un abandon exige une raison, « Autre » exige un texte", () => {
    expect(transition(mk(), { type: "abandonner", reason: undefined as never }, NOW)).toEqual({ ok: false, error: "raison_requise" });
    expect(transition(mk(), { type: "abandonner", reason: "Autre", reasonText: " " }, NOW)).toEqual({ ok: false, error: "texte_requis" });
    expect(transition(mk(), { type: "abandonner", reason: "Autre", reasonText: "Réunion tardive" }, NOW).ok).toBe(true);
  });

  it("une séance excusée exige un motif", () => {
    expect(transition(mk(), { type: "excuser", motive: undefined as never }, NOW)).toEqual({ ok: false, error: "motif_requis" });
  });

  it("une séance manquée peut recevoir une raison après coup, pas au-delà de 24 h", () => {
    const s = mk({ status: "manquee", missedAt: "2026-11-09T21:00" });
    const r = transition(s, { type: "donner_raison", reason: "Manque de temps" }, "2026-11-10T09:00");
    expect(r.ok && r.session.lateExcuse).toBe("Manque de temps");
    expect(transition(s, { type: "donner_raison", reason: "Fatigue" }, "2026-11-11T09:00").ok).toBe(false);
  });

  it("une séance passée est verrouillée au-delà de 24 h", () => {
    const s = mk({ status: "terminee", endedAt: "2026-11-09T20:41" });
    expect(isLocked(s, "2026-11-10T20:40")).toBe(false);
    expect(isLocked(s, "2026-11-10T21:00")).toBe(true);
  });

  it("les délais suivent la durée habituelle réglée dans le profil", () => {
    const s = mk();
    expect(advance(s, "2026-11-09T21:00", { durationMin: 90 }).status).toBe("prevue");
    expect(advance(s, "2026-11-09T21:30", { durationMin: 90 }).status).toBe("manquee");
  });

  it("le temps qui passe enchaîne les transitions : Confirmée oubliée → À valider → Manquée", () => {
    expect(advance(mk({ status: "confirmee" }), "2026-11-11T09:00").status).toBe("manquee");
  });
});

describe("corriger une manquée", () => {
  it("garde la note écrite", () => {
    const r = transition(mk({ status: "manquee", missedAt: "2026-11-09T21:00" }), { type: "corriger_faite", feel: 3, note: "Salle bondée" }, "2026-11-10T09:00");
    expect(r.ok && r.session.note).toBe("Salle bondée");
  });
});
