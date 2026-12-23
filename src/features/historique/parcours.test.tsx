// @vitest-environment jsdom
import { act, fireEvent, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { mk } from "@/domain/__fixtures__/session";
import type { Session } from "@/domain/types";
import { useApp } from "@/store/app";
import { firstDayPreset } from "@/store/demo";
import { renderApp } from "@/test/render";

const nbsp = (t: string) => t.replace(/\s/g, " ");
const click = (name: string | RegExp) => fireEvent.click(screen.getAllByRole("button", { name })[0]!);

describe("historique, 8 semaines", () => {
  it("assiduité, indicateurs et rappel depuis l'inscription", () => {
    renderApp("/historique");
    expect(screen.getByText("83 %", { normalizer: nbsp })).toBeInTheDocument();
    expect(screen.getByText(/19 tenues sur 23 comptabilisées/)).toHaveTextContent("19 tenues sur 23 comptabilisées. Semaines complètes, jusqu'au dim. 8 nov.");
    expect(screen.getByText("Depuis l'inscription : 78 séances en 36 semaines. Meilleure série : 6 semaines, du 13 avr. au 24 mai.")).toBeInTheDocument();
  });

  it("les graphiques affichent leurs valeurs au toucher", () => {
    renderApp("/historique");
    expect(screen.getByText("S45 · lun. 2 nov. : 3 tenues, 0 ratée")).toBeInTheDocument();
    click("Semaine 40, 1 tenue, 2 ratées");
    expect(screen.getByText("S40 · lun. 28 sept. : 1 tenue, 2 ratées")).toBeInTheDocument();
    expect(screen.getByText("S45 : 100 % sur 4 semaines glissantes")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("tab", { name: "Excuses" }));
    expect(screen.getByText("Le lundi tient le moins bien : 4 sur 8 le jour prévu.")).toBeInTheDocument();
  });

  it("le casier : relevé, lecture du coach, séances concernées", () => {
    renderApp("/historique");
    fireEvent.click(screen.getByRole("tab", { name: "Excuses" }));
    expect(screen.getByText("Ton problème n'est pas la fatigue. C'est le lundi.")).toBeInTheDocument();
    click("Fatigue : 3 fois. Voir les séances.");
    const sheet = screen.getByRole("dialog", { name: "Fatigue" });
    expect(sheet).toHaveTextContent("3 séances concernées. Tes mots, pas les miens.");
    expect(within(sheet).getByText("Lun. 12 oct.")).toBeInTheDocument();
  });

  it("la liste se filtre par statut", () => {
    renderApp("/historique");
    fireEvent.click(screen.getByRole("tab", { name: "Séances" }));
    fireEvent.click(within(screen.getByText(/^Séances · /).parentElement!).getByRole("button", { name: "Reportées" }));
    expect(screen.getByText("Séances · 5 sur la période")).toBeInTheDocument();
  });

  it("vide avant la première séance", () => {
    renderApp("/historique");
    firstDayPreset();
    expect(useApp.getState().firstDay).toBe(true);
  });
});

describe("bilan du dimanche", () => {
  it("quatre panneaux, un verdict, un engagement", () => {
    renderApp("/bilan-hebdo");
    expect(screen.getByText("3 sur 3")).toBeInTheDocument();
    click("Suivant");
    expect(screen.getByText("Record : 6 semaines, du 13 avr. au 24 mai. Encore deux pour l'égaler.")).toBeInTheDocument();
    click("Suivant");
    expect(screen.getByText("« J'irai demain. »")).toBeInTheDocument();
    expect(screen.getByText("4 lundis reportés sur 6")).toBeInTheDocument();
    click("Suivant");
    expect(screen.getByText("Trois sur trois, mais le lundi a encore glissé. Cette semaine, tu le tiens à l'heure ?")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Je m'engage" })).toBeDisabled();
    click("Lundi à l'heure, sans report");
    click("Je m'engage");
    expect(useApp.getState().memories.at(-1)?.text).toBe("Engagement pour la semaine 46 : lundi à l'heure, sans report");
  });
});

describe("bilan d'un compte récent", () => {
  /** Inscrit le lundi 2 novembre, deux séances par semaine (mercredi, vendredi). */
  const recent = (sessions: Session[], now = "2026-11-15T20:00") => {
    renderApp("/bilan-hebdo", now);
    act(() =>
      useApp.setState((s) => ({
        sessions,
        pauses: [],
        goals: [],
        memories: [],
        profile: { ...s.profile, signupDate: "2026-11-02" },
        program: s.program.filter((p) => p.weekday !== 0),
      })),
    );
  };
  const at = (date: string, status: Session["status"]) => mk({ id: `s-${date}`, date, status });

  it("pas de semaine ratée avant l'inscription, ni de record à zéro", () => {
    recent([at("2026-11-04", "manquee"), at("2026-11-06", "terminee"), at("2026-11-11", "manquee"), at("2026-11-13", "terminee")]);
    click("Suivant");
    expect(screen.getAllByRole("img", { name: /objectif/ })).toHaveLength(2);
    expect(screen.queryByText(/Record : 0/)).not.toBeInTheDocument();
    expect(screen.queryByText(/égalé/)).not.toBeInTheDocument();
    expect(screen.getByText("Aucune semaine à l'objectif pour l'instant. La première lance ta série.")).toBeInTheDocument();
  });

  it("une seule semaine : record au singulier, et égalé", () => {
    recent([at("2026-11-11", "terminee"), at("2026-11-13", "terminee")]);
    click("Suivant");
    expect(screen.getByText(/^Record : 1 semaine, du 9 nov\. au 15 nov\. Tu l'as égalé\.$/)).toBeInTheDocument();
  });

  it("l'engagement parle d'un jour du programme, jamais d'un lundi sans séance", () => {
    recent([at("2026-11-11", "terminee"), at("2026-11-13", "terminee")]);
    for (let i = 0; i < 3; i++) click("Suivant");
    expect(screen.queryByRole("button", { name: /Lundi à l'heure/ })).not.toBeInTheDocument();
    click("Mercredi à l'heure, sans report");
    click("Je m'engage");
    expect(useApp.getState().memories.map((m) => m.text)).toEqual(["Engagement pour la semaine 47 : mercredi à l'heure, sans report"]);
  });

  it("un premier report n'est pas « encore » un report", () => {
    recent([mk({ id: "s-2026-11-11", date: "2026-11-11", status: "reportee", reason: "Fatigue" }), mk({ id: "n", date: "2026-11-12", status: "terminee", reportedFrom: "s-2026-11-11" }), at("2026-11-13", "terminee")]);
    for (let i = 0; i < 3; i++) click("Suivant");
    expect(screen.getByText("Deux sur deux, mais le mercredi a glissé. Cette semaine, tu le tiens à l'heure ?")).toBeInTheDocument();
  });

  it("semaine sans objectif (tout excusé) : ni « 0 sur 0 », ni « rien à redire »", () => {
    recent([at("2026-11-11", "excusee"), at("2026-11-13", "excusee")]);
    expect(screen.queryByText("0 sur 0")).not.toBeInTheDocument();
    for (let i = 0; i < 3; i++) click("Suivant");
    expect(screen.queryByText(/Rien à redire/)).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "2 sur 2, comme prévu" })).toBeInTheDocument();
  });

  it("première semaine en cours : le bilan porte sur elle, pas sur une semaine d'avant l'inscription", () => {
    recent([at("2026-11-04", "terminee"), at("2026-11-06", "prevue")], "2026-11-05T12:00");
    expect(screen.getByText(/Bilan · semaine 45/)).toBeInTheDocument();
    expect(screen.getByText("1 sur 2")).toBeInTheDocument();
  });

  it("s'engager deux fois pour la même semaine ne garde que le dernier", () => {
    recent([at("2026-11-11", "terminee"), at("2026-11-13", "terminee")]);
    act(() => useApp.setState({ memories: [{ id: "m1", category: "Ce qui marche", text: "Engagement pour la semaine 47 : sac prêt la veille, chaque fois", origin: "Déclarée", date: "2026-11-15" }] }));
    for (let i = 0; i < 3; i++) click("Suivant");
    click("2 sur 2, comme prévu");
    click("Je m'engage");
    expect(useApp.getState().memories.map((m) => m.text)).toEqual(["Engagement pour la semaine 47 : 2 sur 2, comme prévu"]);
  });
});

describe("graphiques de l'historique", () => {
  it("un objectif de 2 ou de 5 séances s'affiche tel quel, et tient dans le graphique", () => {
    renderApp("/historique");
    act(() => useApp.setState((s) => ({ goals: [{ from: s.profile.signupDate, goal: 5 }], program: ([0, 1, 2, 3, 4] as const).map((weekday) => ({ weekday, time: "19:30" })) })));
    expect(Number.parseInt((screen.getByText("objectif 5").previousElementSibling as HTMLElement).style.bottom)).toBeLessThanOrEqual(108);
    act(() => useApp.setState((s) => ({ goals: [{ from: s.profile.signupDate, goal: 2 }], program: ([0, 2] as const).map((weekday) => ({ weekday, time: "19:30" })) })));
    expect(screen.getByText("objectif 2")).toBeInTheDocument();
  });

  it("au poids du corps, pas de courbe à « 0 kg »", () => {
    renderApp("/historique", "2026-11-16T12:00");
    act(() =>
      useApp.setState((s) => ({
        loads: {},
        templates: [{ id: "t1", name: "Dos", items: [{ exerciseId: "tr", sets: 3, reps: 8, weightKg: 0 }] }],
        sessions: [...s.sessions.map((x) => ({ ...x, plan: undefined, log: undefined })), mk({ id: "z", date: "2026-11-11", status: "terminee", plan: { name: "Dos", items: [{ exerciseId: "tr", sets: 1, reps: 8 }] }, log: [[{ reps: 8, weightKg: 0, done: true }]] })],
      })),
    );
    fireEvent.click(screen.getByRole("tab", { name: "Corps" }));
    expect(screen.queryByText(/\b0 kg/i)).not.toBeInTheDocument();
    expect(screen.getByText(/Aucune charge suivie/)).toBeInTheDocument();
  });
});

describe("carte « Bilan du dimanche »", () => {
  it("annonce la semaine que le bilan ouvre : celle qui s'achève, le dimanche soir", () => {
    renderApp("/historique", "2026-11-15T21:00");
    const card = screen.getByRole("button", { name: /Bilan du dimanche/ });
    expect(card).toHaveTextContent(/Semaine 46 :/);
    fireEvent.click(card);
    expect(screen.getByText(/Bilan · semaine 46/)).toBeInTheDocument();
  });
});

describe("série dans le bilan du dimanche", () => {
  const openStreak = (friday: "manquee" | "prevue", sunday = false) => {
    renderApp("/bilan-hebdo", "2026-11-15T12:00");
    act(() =>
      useApp.setState((s) => ({
        banner: null,
        sessions: s.sessions
          .map((x) => (x.date === "2026-11-09" || x.date === "2026-11-11" ? { ...x, status: "terminee" as const } : x.date === "2026-11-13" ? { ...x, status: friday } : x))
          .filter((x) => !(sunday && x.date === "2026-11-13"))
          .concat(sunday ? [mk({ id: "dim", date: "2026-11-15", time: "18:00", status: "prevue" })] : []),
      })),
    );
    fireEvent.click(screen.getByRole("button", { name: "Suivant" }));
  };

  it("semaine manquée : la série s'arrête, et on ne parle plus d'égaler le record", () => {
    openStreak("manquee");
    expect(screen.getByRole("img", { name: "S46 : objectif manqué" })).toBeInTheDocument();
    expect(screen.getByText(/Semaine 46 manquée : ta série s'arrête à quatre\./)).toBeInTheDocument();
    expect(screen.queryByText(/pour l'égaler/)).not.toBeInTheDocument();
  });

  it("une séance reste à faire ce dimanche : la semaine n'est pas barrée", () => {
    openStreak("prevue", true);
    expect(screen.getByRole("img", { name: "S46 : en cours" })).toBeInTheDocument();
    expect(screen.getByText(/Encore deux pour l'égaler/)).toBeInTheDocument();
  });
});

describe("courbe d'assiduité", () => {
  it("l'étiquette d'un repère se met du côté où la courbe ne passe pas", () => {
    renderApp("/historique");
    expect(screen.getByText("85 % · régulier")).toHaveClass("left-0");
    expect(screen.getByText("60 % · fragile")).toHaveClass("right-0");
  });
});
