import { describe, expect, it, vi } from "vitest";
import { PROGRAMS } from "@/data/programs";
import { askModel, chatMessages, cleanLongReply, coachBody, ModelError, cleanReply, parseCoachReply, sanitizeCoachRequest, systemPrompt, type CoachRequest } from "./coach";

const req: CoachRequest = {
  message: "J'ai pas trop envie ce soir",
  context: "0 sur 3 cette semaine. 83 % sur 8 semaines, série de 4 semaines. Prochaine : lundi, 19 h 30.",
  personality: "lucide",
  tone: "direct",
  firstName: "Léo",
  commitment: "Je m'engage à 3 séances par semaine. Pas de négociation le soir même.",
  memories: ["m1 | Reporte souvent le lundi : 4 des 6 derniers | remarqué par toi, lun. 2 nov."],
  history: [{ role: "assistant", content: "Lundi, 19 h 30. Tu y vas ?" }],
};

describe("coach IA", () => {
  it("le prompt porte la voix, les chiffres réels, l'engagement et la santé d'abord", () => {
    const p = systemPrompt(req);
    expect(p).toContain("Le Lucide");
    expect(p).toContain("Ton direct");
    expect(p).toContain("83 % sur 8 semaines");
    expect(p).toContain("Pas de négociation le soir même.");
    expect(p).toContain("Santé d'abord");
    expect(p).toContain("Reporte souvent le lundi");
  });

  it("l'historique récent précède le message", () => {
    const m = chatMessages(req);
    expect(m.map((x) => x.role)).toEqual(["system", "assistant", "user"]);
  });

  it("la réponse est nettoyée : sans emoji, sans raisonnement, quatre phrases au plus", () => {
    expect(cleanReply("<think>réfléchir</think>Pas envie 💪. C'est 1 sur 8. Tu y vas ? Ou tu reportes ? Cinquième phrase.")).toBe(
      "Pas envie. C'est 1 sur 8. Tu y vas ? Ou tu reportes ?",
    );
    expect(cleanReply("Allez !!!")).toBe("Allez !");
    // La date dont l'app marque les anciens messages ne se recopie pas dans la réponse.
    expect(cleanReply("[lun. 2 nov.] Tu y vas ?")).toBe("Tu y vas ?");
  });

  it("une date abrégée ne coupe pas la phrase, et la question finale survit à la coupe", () => {
    const t = "Pause du ven. 20 nov. au lun. 30 nov. inclus. Reprise le mar. 1 déc. à 19 h 30.";
    expect(cleanReply(t)).toBe(t);
    expect(cleanReply("Une. Deux. Trois. Quatre. Cinq. Tu y vas ?")).toBe("Une. Deux. Trois. Tu y vas ?");
  });

  it("le calendrier, les chiffres, l'historique cité et ce qui attend à l'écran sont dans le prompt", () => {
    const p = systemPrompt({ ...req, today: "lundi 2026-11-09, 18 h 12", sessions: [], calendar: "lundi 2026-11-09 (aujourd'hui)", progress: ["Objectif signé : 3 séances par semaine."], details: ["Développé couché | records : 80 kg"], pending: ["Proposition sans réponse : « Pause »."] });
    for (const x of ["Calendrier : lundi 2026-11-09", "Objectif signé : 3 séances", "Développé couché | records", "Proposition sans réponse"]) expect(p).toContain(x);
  });

  it("sans séances en contexte, le coach ne modifie rien", () => {
    expect(systemPrompt(req)).toContain("Tu ne modifies rien toi-même");
    expect(systemPrompt(req)).not.toContain("set_item");
  });

  it("avec les séances à venir, le prompt décrit les actions, leurs limites et le format JSON", () => {
    const p = systemPrompt({
      ...req,
      today: "lundi 2026-11-09, 18 h 12",
      sessions: ["s-2026-11-09 | lundi 2026-11-09 19 h 30 | Prévue | Haut du corps : dc 4 × 8 · 60 kg"],
      templates: ["t1 | Haut du corps : dc 4 × 8 · 60 kg"],
      exercises: ["dc | Développé couché | Pectoraux"],
      program: "0 lundi 19 h 30",
    });
    expect(p).toContain('"type":"set_item"');
    expect(p).toContain("s-2026-11-09 | lundi 2026-11-09 19 h 30");
    expect(p).toContain("Reporter, abandonner, terminer : toujours par l'action intent");
    expect(p).toContain('"type":"calibrate"');
    expect(p).toContain("Aucun avis médical");
    expect(p).toContain("Santé d'abord");
    expect(p).toContain('{"text":"ta réponse","actions":[…]}');
    expect(p).not.toContain("Tu ne modifies rien toi-même");
  });

  describe("lecture de la réponse", () => {
    const action = { type: "lighten", session: "s-2026-11-09" };

    it("un objet JSON : texte nettoyé et actions", () => {
      expect(parseCoachReply(JSON.stringify({ text: "Allégée 💪. Tu y vas ?", actions: [action] }))).toEqual({ text: "Allégée. Tu y vas ?", actions: [action] });
    });

    it("du JSON dans un bloc de code, ou après un raisonnement", () => {
      const raw = `<think>il est fatigué</think>Voilà :\n\`\`\`json\n${JSON.stringify({ text: "Allégée. Tu y vas ?", actions: [action] })}\n\`\`\``;
      expect(parseCoachReply(raw)).toEqual({ text: "Allégée. Tu y vas ?", actions: [action] });
    });

    it("du texte simple : gardé tel quel, sans action", () => {
      expect(parseCoachReply("C'est 1 sur 3. Tu y vas ?")).toEqual({ text: "C'est 1 sur 3. Tu y vas ?", actions: [] });
    });

    it("un JSON coupé : le texte est sauvé, aucune action n'est inventée", () => {
      expect(parseCoachReply('{"text":"Allégée. Tu y vas ?","actions":[{"type":"ligh')).toEqual({ text: "Allégée. Tu y vas ?", actions: [] });
      expect(parseCoachReply('{"actions":[{"type":"lighten"}]}')).toEqual({ text: "", actions: [] });
      expect(parseCoachReply('{"tex')).toEqual({ text: "", actions: [] });
    });

    it("une réponse longue garde ses lignes, ses listes et son gras", () => {
      const text = "Voilà le mouvement.\n\n- **Placement** : omoplates serrées.\n* **Descente** :   lente 💪.\n## Erreur courante\n1. Rebondir.\nTu essaies ce soir ?";
      expect(parseCoachReply(JSON.stringify({ text, long: true })).text).toBe(
        "Voilà le mouvement.\n- **Placement** : omoplates serrées.\n- **Descente** : lente.\n**Erreur courante**\n1. Rebondir.\nTu essaies ce soir ?",
      );
    });

    it("une réponse longue ne dépasse pas quatorze lignes, et un gras coupé redevient du texte", () => {
      const many = Array.from({ length: 30 }, (_, i) => `- Ligne ${i + 1}.`).join("\n");
      expect(cleanLongReply(many).split("\n")).toHaveLength(14);
      expect(cleanLongReply("- **Placement : dos plat.")).toBe("- Placement : dos plat.");
    });

    it("sans « long », la réponse reste sur une ligne de quatre phrases", () => {
      expect(parseCoachReply(JSON.stringify({ text: "Un.\n- Deux.\nTrois. Quatre. Cinq." })).text).toBe("Un. - Deux. Trois. Quatre.");
    });

    it("une vraie liste n'est jamais coupée, même si « long » a été oublié", () => {
      const text = "Le rowing barre travaille le dos.\n- **Placement** : dos plat.\n- **Mouvement** : tire vers le nombril.\nTu essaies ce soir ?";
      expect(parseCoachReply(JSON.stringify({ text })).text).toBe(text);
    });

    it("jamais plus de vingt actions, et « actions » absent vaut aucune", () => {
      expect(parseCoachReply(JSON.stringify({ text: "Ok.", actions: Array(29).fill(action) })).actions).toHaveLength(20);
      expect(parseCoachReply('{"text":"Ok."}').actions).toEqual([]);
    });
  });

  describe("nettoyage de la requête (sanitizeCoachRequest)", () => {
    it("refuse une requête vide ou sans message", () => {
      expect(sanitizeCoachRequest(null)).toBeNull();
      expect(sanitizeCoachRequest({})).toBeNull();
      expect(sanitizeCoachRequest({ message: "   " })).toBeNull();
    });

    it("garde une séance longue de 6 exercices et les conseils techniques (< 1 000 car.) mais coupe les abus", () => {
      const longSession = "s-2026-11-09 | lun. 9 nov. 19 h 30 | Prévue | " + "dc 4 × 8 · 60 kg ; ".repeat(30);
      const many = sanitizeCoachRequest({ message: "Salut", exercises: Array.from({ length: 450 }, (_, i) => `e${i} | Exercice`) });
      expect(many!.exercises).toHaveLength(400);
      const huge = "x".repeat(2500);
      const out = sanitizeCoachRequest({
        ...req,
        message: huge,
        sessions: [longSession],
        exercises: [huge],
        history: Array.from({ length: 15 }, (_, i) => ({ role: "user" as const, content: `msg-${i}-${huge}` })),
      });
      expect(out).not.toBeNull();
      expect(out!.message).toHaveLength(1000);
      expect(out!.sessions![0]).toBe(longSession);
      expect(out!.exercises![0]).toHaveLength(1000);
      expect(out!.history).toHaveLength(10);
      expect(out!.history[0]!.content).toHaveLength(1000);
    });
  });
});

describe("programmes prêts", () => {
  it("le coach les reçoit tous, aucun n'est coupé", () => {
    const programs = PROGRAMS.map((p) => `${p.id} | ${p.name} | ${p.pitch}`);
    expect(sanitizeCoachRequest({ message: "Un programme ?", programs })!.programs).toEqual(programs);
  });
});

describe("appel du modèle", () => {
  const acting: CoachRequest = { ...req, sessions: ["s-1 | lundi | Prévue"] };
  const answer = (text: string, status = 200) => new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify({ text, actions: [] }) } }] }), { status });
  const later = (ms: number, res: Response, signal?: AbortSignal | null) =>
    new Promise<Response>((ok, no) => {
      const t = setTimeout(() => ok(res), ms);
      signal?.addEventListener("abort", () => (clearTimeout(t), no(new DOMException("arrêt", "AbortError"))));
    });

  it("le format JSON est imposé dès que le coach peut agir", () => {
    expect(coachBody(acting, "m")).toMatchObject({ model: "m", response_format: { type: "json_object" } });
    expect(coachBody(acting, "m").messages.at(-1)).toMatchObject({ role: "system" });
    expect(coachBody(req, "m")).not.toHaveProperty("response_format");
  });

  it("une panne ou une réponse vide se retente une fois", async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(answer("", 500)).mockResolvedValueOnce(answer("Tu y vas ?"));
    await expect(askModel(acting, "m", "k", { fetcher })).resolves.toMatchObject({ text: "Tu y vas ?" });
    const empty = vi.fn<typeof fetch>().mockImplementation(async () => answer(""));
    await expect(askModel(acting, "m", "k", { fetcher: empty })).rejects.toBeInstanceOf(ModelError);
    expect(empty).toHaveBeenCalledTimes(2);
  });

  it("clé refusée : pas de seconde demande ; trop de demandes : une seule, un peu plus tard", async () => {
    const refused = vi.fn<typeof fetch>().mockImplementation(async () => answer("", 401));
    await expect(askModel(acting, "m", "k", { fetcher: refused })).rejects.toMatchObject({ status: 401 });
    expect(refused).toHaveBeenCalledTimes(1);
    const busy = vi.fn<typeof fetch>().mockResolvedValueOnce(answer("", 429)).mockResolvedValueOnce(answer("Tu y vas ?"));
    await expect(askModel(acting, "m", "k", { fetcher: busy, busyMs: 5 })).resolves.toMatchObject({ text: "Tu y vas ?" });
  });

  it("une réponse qui traîne est doublée, et la première arrivée gagne", async () => {
    const fetcher = vi.fn<typeof fetch>().mockImplementationOnce((_u, i) => later(5000, answer("lente"), i?.signal)).mockImplementationOnce(async () => answer("rapide"));
    await expect(askModel(acting, "m", "k", { fetcher, slowMs: 10 })).resolves.toMatchObject({ text: "rapide" });
  });

  it("au bout du délai, on abandonne", async () => {
    const fetcher = vi.fn<typeof fetch>().mockImplementation((_u, i) => later(5000, answer("trop tard"), i?.signal));
    await expect(askModel(acting, "m", "k", { fetcher, slowMs: 10, timeoutMs: 40 })).rejects.toBeTruthy();
  });
});
