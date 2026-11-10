/**
 * Données fictives : tout le jeu de données de la maquette (docs/prototype/Main.dc.html), en un seul fichier,
 * remplaçable par l'API. Les chiffres affichés (83 %, + 33 points, série 4, record 6…) en découlent.
 * Le prototype s'ouvre le lundi 9 novembre 2026 à 18 h 12, semaine 46.
 */
import { addDays, weekday } from "@/domain/dates";
import type {
  CalendarContext,
  CoachSettings,
  Commitment,
  Exercise,
  Memory,
  NotificationSettings,
  PausePeriod,
  PlanItem,
  ProgramDay,
  Session,
  Template,
  ThreadItem,
} from "@/domain/types";

/* ---------- Horloge de démo ---------- */

export const DEMO_NOW = "2026-11-09T18:12";

/* ---------- Profil ---------- */

export const user = {
  id: "u-leo",
  firstName: "Léo",
  age: 29,
  email: "leo@exemple.fr",
  signupDate: "2026-03-02",
  sportGoal: "Reprendre une routine",
  weeklyGoal: 3,
  gym: "Atlas Club Nation",
  durationMin: 60,
} as const;

export const commitment: Commitment = {
  text: "Je m'engage à 3 séances par semaine. Pas de négociation le soir même.",
  signedAt: "2026-03-02",
};

export const program: ProgramDay[] = [
  { weekday: 0, time: "19:30", templateId: "t1" },
  { weekday: 2, time: "19:30", templateId: "t2" },
  { weekday: 4, time: "19:30", templateId: "t3" },
];

/** Deux semaines de pause pour vacances, du 3 au 16 août. */
export const pauses: PausePeriod[] = [{ from: "2026-08-03", to: "2026-08-16", motive: "Vacances" }];

export const calendar: CalendarContext = {
  signupDate: user.signupDate,
  program,
  goals: [{ from: user.signupDate, goal: user.weeklyGoal }],
  pauses,
};

/* ---------- Réglages ---------- */

export const coachSettings: CoachSettings = {
  personality: "lucide",
  tone: "direct",
  demand: "normale",
  frequency: "normale",
};

export const notificationSettings: NotificationSettings = {
  enabled: true,
  permission: "granted",
  intensity: "normale",
  scenario: [
    { key: "rappel", label: "Rappel", offsetMin: -90, enabled: true },
    { key: "confirmation", label: "Confirmation", offsetMin: -30, enabled: true },
    { key: "relance", label: "Relance", offsetMin: 0, enabled: true },
    { key: "insist", label: "Relance insistante", offsetMin: 30, enabled: false },
    { key: "derniere", label: "Dernière vérification", offsetMin: 60, enabled: true },
    { key: "bilan", label: "Bilan", offsetMin: 90, enabled: true },
  ],
  maxPerDay: 6,
  quietFrom: "22:00",
  quietTo: "08:00",
  mutedWeekdays: [],
  tone: null,
  sessionRecap: true,
  sundayRecap: true,
};

export const verification = { photo: false, gps: false, photoRetentionDays: 30 } as const;

export const devices = [{ id: "d1", name: `iPhone de ${user.firstName}`, receives: true }] as const;

export const aiProvider = {
  status: "connecte" as "connecte" | "degrade" | "indisponible",
  model: "Claude Sonnet 5.5",
  messagesUsed: 312,
  messagesLimit: 1000,
};

/* ---------- Séances ---------- */

const T = "19:30";
const templateOf = (day: number) => program.find((p) => p.weekday === day)?.templateId;

/**
 * Historique de S10 (lundi 2 mars) à S37, une lettre par jour du programme (lundi, mercredi, vendredi).
 * T tenue le jour prévu · R reportée au lendemain puis tenue · r reportée puis manquée
 * M manquée · A abandonnée · E excusée · P pause. Raisons non relevées à l'époque.
 */
const EARLY_WEEKS =
  "TTT RTT MTT MTA ATM MTT TTT TTR TTT RTT TTT TTT MTT RTT MTA TTR TRT TET MMT ATM RTT RTE PPP PPP MTT RTT MTA TTM".split(" ");

function earlyWeeks(): Session[] {
  const out: Session[] = [];
  EARLY_WEEKS.forEach((code, w) => {
    const monday = addDays(user.signupDate, 7 * w);
    program.forEach((p, i) => {
      const ch = code.charAt(i);
      const date = addDays(monday, p.weekday);
      const base = { id: `s-${date}`, date, time: p.time, templateId: p.templateId };
      if (ch === "T") out.push({ ...base, status: "terminee", proof: "direct", durationMin: 60 });
      if (ch === "M") out.push({ ...base, status: "manquee", autoMissed: true });
      if (ch === "A") out.push({ ...base, status: "abandonnee" });
      if (ch === "E") out.push({ ...base, status: "excusee" });
      if (ch === "R" || ch === "r") {
        const to = addDays(date, 1);
        out.push({ ...base, status: "reportee", reportedTo: { date: to, time: p.time } });
        out.push({
          id: `s-${to}`,
          date: to,
          time: p.time,
          templateId: p.templateId,
          reportedFrom: base.id,
          reportCount: 1,
          ...(ch === "R"
            ? { status: "terminee" as const, proof: "direct" as const, durationMin: 60 }
            : { status: "manquee" as const, autoMissed: true }),
        });
      }
    });
  });
  return out;
}

const held = (date: string, extra: Partial<Session> = {}): Session => ({
  id: `s-${date}`,
  date,
  time: T,
  status: "terminee",
  proof: "direct",
  durationMin: 60,
  templateId: templateOf(weekday(date)),
  ...extra,
});

/**
 * S38 à S45 (14 sept. → 8 nov.) : les séances qui ne se sont pas déroulées comme prévu sont détaillées,
 * toutes les autres ont été terminées le jour prévu et validées en direct.
 */
const LAST_WEEKS: Session[] = [
  // S38
  held("2026-09-14"),
  { id: "s-2026-09-16", date: "2026-09-16", time: T, status: "manquee", autoMissed: true, missedAt: "2026-09-16T21:00", lateExcuse: "Manque de motivation", templateId: "t2" },
  { id: "s-2026-09-18", date: "2026-09-18", time: T, status: "reportee", reportedTo: { date: "2026-09-19", time: "10:00" }, reason: "Manque de temps", templateId: "t3" },
  { id: "s-2026-09-19", date: "2026-09-19", time: "10:00", status: "terminee", proof: "direct", durationMin: 60, reportedFrom: "s-2026-09-18", reportCount: 1, reason: "Manque de temps", templateId: "t3" },
  // S39
  held("2026-09-21"),
  held("2026-09-23"),
  held("2026-09-25"),
  // S40
  { id: "s-2026-09-28", date: "2026-09-28", time: T, status: "reportee", reportedTo: { date: "2026-09-29", time: T }, reason: "Fatigue", templateId: "t1" },
  { id: "s-2026-09-29", date: "2026-09-29", time: T, status: "manquee", autoMissed: true, missedAt: "2026-09-29T21:00", reportedFrom: "s-2026-09-28", reportCount: 1, reason: "Fatigue", templateId: "t1" },
  held("2026-09-30"),
  { id: "s-2026-10-02", date: "2026-10-02", time: T, status: "manquee", autoMissed: true, missedAt: "2026-10-02T21:00", lateExcuse: "Manque de temps", templateId: "t3" },
  // S41
  { id: "s-2026-10-05", date: "2026-10-05", time: T, status: "reportee", reportedTo: { date: "2026-10-06", time: T }, reason: "Report au lendemain", templateId: "t1" },
  held("2026-10-06", { reportedFrom: "s-2026-10-05", reportCount: 1, reason: "Report au lendemain", templateId: "t1" }),
  held("2026-10-07"),
  { id: "s-2026-10-09", date: "2026-10-09", time: T, status: "abandonnee", reason: "Fatigue", templateId: "t3" },
  // S42
  { id: "s-2026-10-12", date: "2026-10-12", time: T, status: "reportee", reportedTo: { date: "2026-10-13", time: T }, reason: "Fatigue", templateId: "t1" },
  held("2026-10-13", { reportedFrom: "s-2026-10-12", reportCount: 1, reason: "Fatigue", templateId: "t1" }),
  held("2026-10-14"),
  held("2026-10-16"),
  // S43
  held("2026-10-19"),
  held("2026-10-21"),
  held("2026-10-23"),
  // S44
  held("2026-10-26"),
  { id: "s-2026-10-28", date: "2026-10-28", time: T, status: "excusee", motive: "Maladie", motiveDetail: "grippe", templateId: "t2" },
  held("2026-10-30"),
  // S45
  { id: "s-2026-11-02", date: "2026-11-02", time: T, status: "reportee", reportedTo: { date: "2026-11-03", time: T }, reportedAt: "2026-11-02T18:41", reason: "Report au lendemain", templateId: "t1" },
  { id: "s-2026-11-03", date: "2026-11-03", time: T, status: "terminee", proof: "apres", durationMin: 60, feel: 3, reportedFrom: "s-2026-11-02", reportCount: 1, reason: "Report au lendemain", templateId: "t1" },
  held("2026-11-04", { arrivedAt: "2026-11-04T19:28", endedAt: "2026-11-04T20:22", durationMin: 54, feel: 3 }),
  held("2026-11-06", { arrivedAt: "2026-11-06T19:34", endedAt: "2026-11-06T20:41", durationMin: 67, feel: 4 }),
];

/** Semaine en cours, S46 : lundi 9, mercredi 11 et vendredi 13 novembre, toutes Prévues à 19 h 30. */
const CURRENT_WEEK: Session[] = program.map((p) => {
  const date = addDays("2026-11-09", p.weekday);
  return { id: `s-${date}`, date, time: p.time, status: "prevue", templateId: p.templateId };
});

export const sessions: Session[] = [...earlyWeeks(), ...LAST_WEEKS, ...CURRENT_WEEK];

/* ---------- Mémoire du coach ---------- */

export const memories: Memory[] = [
  { id: "m1", category: "Habitudes", text: "Reporte souvent le lundi : 4 des 6 derniers", origin: "Détectée", date: "2026-11-02" },
  { id: "m2", category: "Habitudes", text: "Plus motivé en soirée, après 19 h", origin: "Détectée", date: "2026-11-06" },
  { id: "m3", category: "Excuses", text: "Prétexte le plus fréquent : la fatigue, surtout le lundi", origin: "Détectée", date: "2026-10-12" },
  { id: "m4", category: "Ce qui marche", text: "Tient mieux ses engagements quand le sac est prêt la veille", origin: "Déclarée", date: "2026-09-21" },
  { id: "m5", category: "Contraintes", text: "Du 28 sept. au 9 oct. : 3 séances perdues en deux semaines, période chargée au travail", origin: "Détectée", date: "2026-10-09" },
  { id: "m6", category: "Habitudes", text: "A lâché ses abonnements précédents au bout d'un mois, faute de routine", origin: "Déclarée à l'inscription", date: "2026-03-02" },
];

/* ---------- Fil du coach : 2 nov. (report), 6 nov. (séance terminée), 9 nov. (aujourd'hui) ---------- */

export const thread: ThreadItem[] = [
  { kind: "coach", id: "c1", at: "2026-11-02T18:00", tag: "Relance", text: "19 h 30, toujours d'actualité ? Sac prêt ou excuse prête ? Réponds maintenant." },
  { kind: "me", id: "c2", at: "2026-11-02T18:40", text: "Pas ce soir. J'irai demain." },
  { kind: "coach", id: "c3", at: "2026-11-02T18:40", text: "Demain. Je le note mot pour mot. Si tu reportes, c'est mardi 19 h 30, et je te relance à 18 h. Tu confirmes ?" },
  { kind: "me", id: "c4", at: "2026-11-02T18:41", text: "Oui, mardi." },
  { kind: "action", id: "c5", at: "2026-11-02T18:41", status: "reportee", title: "Séance reportée", detail: "lun. 2 nov. vers mar. 3 nov., 19 h 30 · Raison : Report au lendemain" },
  { kind: "action", id: "c6", at: "2026-11-06T20:41", status: "terminee", title: "Séance terminée", detail: "19 h 34 à 20 h 41 · validée en direct" },
  { kind: "coach", id: "c7", at: "2026-11-06T20:42", text: "C'est fait. 3 sur 3 cette semaine. Comment c'était, en un mot ?" },
  { kind: "me", id: "c8", at: "2026-11-06T20:44", text: "Solide." },
  { kind: "coach", id: "c9", at: "2026-11-06T20:44", text: "Quatre semaines tenues. Ce n'est plus un coup de chance. Ne change rien." },
  { kind: "graph", id: "c10", at: "2026-11-06T20:44" },
  { kind: "memory", id: "c11", at: "2026-11-06T20:44", text: "Plus motivé en soirée, après 19 h" },
  { kind: "coach", id: "c12", at: "2026-11-09T18:00", tag: "Relance", text: "19 h 30, toujours d'actualité ? Sac prêt ou excuse prête ? Réponds maintenant." },
  { kind: "coach", id: "c13", at: "2026-11-09T18:12", text: "Lundi, 19 h 30. 4 reports sur tes 6 derniers lundis. Ce soir, tu y vas ou on en reparle ?" },
];

/* ---------- Exercices ---------- */

/** Les niveaux n'existent pas dans la maquette : attribués ici (1 machine ou guidé, 2 charge libre, 3 technique). */
export const exercises: Exercise[] = [
  { id: "dc", name: "Développé couché", muscle: "Pectoraux", secondary: ["Triceps", "Épaules"], equipment: "Barre", kind: "force", level: 2, tip: "Omoplates serrées, pieds au sol. La barre descend au milieu de la poitrine." },
  { id: "dih", name: "Développé incliné haltères", muscle: "Pectoraux", secondary: ["Épaules", "Triceps"], equipment: "Haltères", kind: "force", level: 2, tip: "Banc à 30 degrés. Coudes sous les poignets, descente contrôlée." },
  { id: "ecp", name: "Écarté à la poulie", muscle: "Pectoraux", secondary: [], equipment: "Poulie", kind: "force", level: 1, tip: "Bras presque tendus. Tu serres au centre, tu reviens lentement." },
  { id: "tr", name: "Tractions", muscle: "Dos", secondary: ["Biceps"], equipment: "Poids du corps", kind: "force", level: 3, tip: "Départ bras tendus. Menton au-dessus de la barre, sans élan." },
  { id: "rb", name: "Rowing barre", muscle: "Dos", secondary: ["Biceps"], equipment: "Barre", kind: "force", level: 2, tip: "Buste penché, dos plat. Tu tires la barre vers le nombril." },
  { id: "tv", name: "Tirage vertical", muscle: "Dos", secondary: ["Biceps"], equipment: "Machine", kind: "force", level: 1, tip: "Poitrine sortie. La barre vient au haut de la poitrine, pas derrière la nuque." },
  { id: "th", name: "Tirage horizontal", muscle: "Dos", secondary: ["Biceps"], equipment: "Poulie", kind: "force", level: 1, tip: "Dos droit, tu tires vers le ventre et tu serres les omoplates." },
  { id: "dm", name: "Développé militaire", muscle: "Épaules", secondary: ["Triceps"], equipment: "Barre", kind: "force", level: 2, tip: "Abdos gainés, fessiers serrés. La barre monte à la verticale." },
  { id: "el", name: "Élévations latérales", muscle: "Épaules", secondary: [], equipment: "Haltères", kind: "force", level: 1, tip: "Coudes légèrement fléchis. Tu montes à hauteur d'épaule, pas plus." },
  { id: "cb", name: "Curl haltères", muscle: "Biceps", secondary: [], equipment: "Haltères", kind: "force", level: 1, tip: "Coudes collés au corps. Pas de balancement du buste." },
  { id: "et", name: "Extension triceps à la poulie", muscle: "Triceps", secondary: [], equipment: "Poulie", kind: "force", level: 1, tip: "Coudes fixes le long du corps. Tu tends complètement en bas." },
  { id: "dips", name: "Dips", muscle: "Triceps", secondary: ["Pectoraux"], equipment: "Poids du corps", kind: "force", level: 3, tip: "Épaules basses. Tu descends jusqu'à l'angle droit, pas au-delà." },
  { id: "sq", name: "Squat", muscle: "Quadriceps", secondary: ["Fessiers", "Ischios"], equipment: "Barre", kind: "force", level: 3, tip: "Pieds largeur d'épaules. Les hanches descendent sous les genoux, dos gainé." },
  { id: "pr", name: "Presse à cuisses", muscle: "Quadriceps", secondary: ["Fessiers"], equipment: "Machine", kind: "force", level: 1, tip: "Bas du dos collé au siège. Tu ne verrouilles pas les genoux en haut." },
  { id: "fe", name: "Fentes haltères", muscle: "Quadriceps", secondary: ["Fessiers"], equipment: "Haltères", kind: "force", level: 2, tip: "Grand pas, buste droit. Le genou arrière frôle le sol." },
  { id: "le", name: "Leg extension", muscle: "Quadriceps", secondary: [], equipment: "Machine", kind: "force", level: 1, tip: "Tu tends sans à-coup et tu retiens la descente." },
  { id: "sdt", name: "Soulevé de terre roumain", muscle: "Ischios", secondary: ["Fessiers", "Dos"], equipment: "Barre", kind: "force", level: 3, tip: "Jambes presque tendues, dos plat. La barre glisse le long des cuisses." },
  { id: "lc", name: "Leg curl", muscle: "Ischios", secondary: [], equipment: "Machine", kind: "force", level: 1, tip: "Hanches plaquées. Tu ramènes les talons vers les fessiers." },
  { id: "ht", name: "Hip thrust", muscle: "Fessiers", secondary: ["Ischios"], equipment: "Barre", kind: "force", level: 2, tip: "Haut du dos sur le banc. Tu montes le bassin et tu serres en haut." },
  { id: "mo", name: "Mollets debout", muscle: "Mollets", secondary: [], equipment: "Machine", kind: "force", level: 1, tip: "Amplitude complète : talons bas, puis pointe haute, une seconde en haut." },
  { id: "ga", name: "Gainage", muscle: "Abdos", secondary: [], equipment: "Poids du corps", kind: "temps", level: 1, tip: "Corps aligné des épaules aux talons. Tu respires, tu ne creuses pas." },
  { id: "cr", name: "Crunch à la poulie", muscle: "Abdos", secondary: [], equipment: "Poulie", kind: "force", level: 1, tip: "À genoux, tu enroules le buste. Les hanches ne bougent pas." },
  { id: "ra", name: "Rameur", muscle: "Cardio", secondary: ["Dos"], equipment: "Cardio", kind: "cardio", level: 1, tip: "Jambes, buste, bras. Dans cet ordre, puis l'inverse au retour." },
  { id: "tp", name: "Tapis de course", muscle: "Cardio", secondary: [], equipment: "Cardio", kind: "cardio", level: 1, tip: "Allure où tu peux encore parler. Tu finis par deux minutes de marche." },
  { id: "ve", name: "Vélo", muscle: "Cardio", secondary: [], equipment: "Cardio", kind: "cardio", level: 1, tip: "Selle à hauteur de hanche. Cadence régulière." },
];

/* ---------- Séances types (données par défaut d'un nouvel inscrit) ---------- */

const force = (exerciseId: string, sets: number, reps: number, weightKg: number): PlanItem => ({ exerciseId, sets, reps, weightKg });

export const templates: Template[] = [
  {
    id: "t1",
    name: "Haut du corps",
    items: [force("dc", 4, 8, 60), force("rb", 4, 8, 50), force("dm", 3, 10, 35), force("tv", 3, 10, 45), force("el", 3, 12, 8), force("et", 3, 12, 20)],
  },
  {
    id: "t2",
    name: "Jambes",
    items: [force("sq", 4, 8, 70), force("pr", 3, 10, 120), force("sdt", 3, 10, 60), force("lc", 3, 12, 35), force("mo", 3, 15, 40), { exerciseId: "ga", sets: 3, seconds: 45 }],
  },
  {
    id: "t3",
    name: "Complet et cardio",
    items: [force("dih", 3, 10, 22), force("th", 3, 10, 45), force("fe", 3, 10, 14), force("ht", 3, 10, 60), force("cr", 3, 15, 25), { exerciseId: "ra", minutes: 15, intensity: "Modéré" }],
  },
];

/** Ajustements de charge que le coach propose d'après les dernières séances. */
export const coachAdjustments: Record<string, { weightKg: number; why: string }> = {
  dc: { weightKg: 62.5, why: "4 × 8 tenues à 60 kg deux lundis de suite" },
  el: { weightKg: 9, why: "12 répétitions faciles la dernière fois" },
  sq: { weightKg: 72.5, why: "8 répétitions propres à 70 kg mercredi dernier" },
  th: { weightKg: 47.5, why: "10 répétitions tenues sur les trois séries" },
};

/** Charge de travail par exercice sur les 8 dernières semaines (S38 à S45), en kg. */
export const loadProgression: Record<string, number[]> = {
  dc: [50, 52.5, 52.5, 55, 55, 57.5, 60, 60],
  rb: [40, 42.5, 45, 45, 47.5, 47.5, 50, 50],
  dm: [27.5, 30, 30, 30, 32.5, 32.5, 35, 35],
  tv: [35, 37.5, 40, 40, 42.5, 42.5, 45, 45],
  el: [6, 6, 7, 7, 7, 8, 8, 8],
  et: [15, 15, 17.5, 17.5, 17.5, 20, 20, 20],
  sq: [55, 57.5, 60, 60, 62.5, 65, 67.5, 70],
  pr: [90, 100, 100, 110, 110, 110, 120, 120],
  sdt: [45, 47.5, 50, 50, 55, 55, 57.5, 60],
  lc: [27.5, 30, 30, 30, 32.5, 32.5, 35, 35],
  mo: [30, 30, 35, 35, 35, 40, 40, 40],
  dih: [16, 18, 18, 18, 20, 20, 22, 22],
  th: [35, 37.5, 40, 40, 42.5, 42.5, 45, 45],
  fe: [10, 10, 12, 12, 12, 14, 14, 14],
  ht: [40, 45, 45, 50, 50, 55, 60, 60],
  cr: [17.5, 20, 20, 20, 22.5, 22.5, 25, 25],
};
