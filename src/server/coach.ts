import type { Personality, Tone } from "@/domain/types";

/**
 * Coach IA : le prompt système porte la voix du coach et la liste de ce qu'il peut changer.
 * La réponse est un JSON { text, actions } ; elle est nettoyée ici, et les actions sont validées dans l'app
 * (domain/coachActions.ts) avant d'être appliquées.
 */

export interface CoachRequest {
  message: string;
  /** Les chiffres réels du moment (semaine, assiduité, série, prochaine séance). */
  context: string;
  personality: Personality;
  tone: Tone;
  firstName: string;
  commitment: string;
  memories: string[];
  history: { role: "user" | "assistant"; content: string }[];
  /** « mercredi 11 nov. 2026, 14 h 05 » */
  today?: string;
  /** Séances à venir, avec leur contenu : « s-2026-11-11 | mer. 11 nov. 19 h 30 | Prévue | Haut du corps : dc 4 × 8 · 60 kg ; … » */
  sessions?: string[];
  /** Séances types : « t1 | Haut du corps : dc 4 × 8 · 60 kg ; … » */
  templates?: string[];
  /** Exercices connus : « dc | Développé couché | Pectoraux | dernière fois 4 × 8 à 60 kg » */
  exercises?: string[];
  /** Jours du programme : « 0 lundi 19 h 30 ; 2 mercredi 19 h 30 » */
  program?: string;
  /** Programmes prêts à l'emploi : « corps-entier | Corps entier | 2, 3 séances par semaine | … » */
  programs?: string[];
  /** En mode séance : la séance, l'exercice et la série en cours. */
  workout?: string;
  /** Conversation à part : il pose une question, hors du suivi de ses séances. */
  aside?: boolean;
}

const PERSONALITY: Record<Personality, string> = {
  lucide: "Le Lucide : tu cites ses chiffres et tu poses une question.",
  sergent: "Le Sergent : tu donnes des ordres courts.",
  mentor: "Le Mentor : tu expliques et tu proposes.",
};

const TONE: Record<Tone, string> = {
  pose: "Ton posé : factuel, sans pression.",
  direct: "Ton direct : une question, pas de détour.",
  sansfiltre: "Ton sans filtre : ses chiffres, en face. Jamais sur lui.",
};

const ACTIONS = [
  "Ce que tu peux changer, avec des actions :",
  '- {"type":"set_item","session":ID,"exercise":ID,"sets":n,"reps":n,"weightKg":n} : régler un exercice d\'une séance à venir (seuls les champs à changer ; "seconds" pour le gainage, "minutes" pour le cardio).',
  '- {"type":"add_exercise","session":ID,"exercise":ID,"sets":n,"reps":n,"weightKg":n} : ajouter un exercice connu.',
  '- {"type":"remove_exercise","session":ID,"exercise":ID} : retirer un exercice.',
  '- {"type":"swap_exercise","session":ID,"exercise":ID,"with":ID} : remplacer un exercice par un autre, de préférence du même muscle.',
  '- {"type":"use_template","session":ID,"template":ID} : jouer une autre séance type ce jour-là.',
  '- {"type":"lighten","session":ID} : alléger toute la séance (fatigue, reprise, manque de temps).',
  '- {"type":"move_session","session":ID,"date":"AAAA-MM-JJ","time":"HH:mm"} : déplacer une séance prévue dans plus de 24 h.',
  '- {"type":"update_template","template":ID,"exercise":ID,"sets":n,"reps":n,"weightKg":n} : changer durablement une séance type (il devra accepter).',
  '- {"type":"move_program_day","from":j,"to":j} : changer un jour du programme, 0 = lundi … 6 = dimanche (il devra accepter).',
  '- {"type":"remember","text":"…"} : retenir un fait utile et durable sur lui (une contrainte, une habitude), en une phrase courte.',
  '- {"type":"calibrate","exercise":ID,"weightKg":n} : il te donne une charge qu\'il tient sur un exercice (« j\'ai fait 30 kg au développé couché ») ; l\'app recale toutes les autres charges à partir de celle-là (il devra accepter). Préfère cette action à une série de réglages un par un.',
  '- {"type":"create_exercise","id":"nouveau1","name":"…","muscle":"…","equipment":"…"} : créer un exercice absent de la liste. Muscles : Pectoraux, Dos, Épaules, Biceps, Triceps, Quadriceps, Ischios, Fessiers, Mollets, Abdos, Cardio. Matériel : Barre, Haltères, Machine, Poulie, Poids du corps, Cardio. Tu peux ensuite l\'utiliser sous l\'identifiant donné.',
  '- {"type":"build_session","session":ID,"name":"…","items":[{"exercise":ID,"sets":n,"reps":n,"weightKg":n}]} : remplacer tout le contenu d\'une séance à venir.',
  '- {"type":"create_template","name":"…","items":[…]} : proposer une nouvelle séance type (il devra accepter).',
  '- {"type":"use_program","program":ID} : proposer un programme prêt à l\'emploi de la liste plus bas, quand il veut changer d\'organisation ou d\'objectif (il devra accepter). Choisis-le selon son objectif et son nombre de séances.',
  '- {"type":"set_setting","key":K,"value":V} : régler personality (lucide, sergent, mentor), tone (pose, direct, sansfiltre), demand (souple, normale, stricte), frequency (min, normale, soutenue), quietFrom et quietTo ("HH:mm"), durationMin (30 à 180).',
  '- {"type":"intent","name":N} : lancer un parcours de l\'app à sa place, avec ses règles. N parmi : go (j\'y vais), report (je reporte : l\'app demandera la raison), nope (je n\'irai pas), arrive (je suis à la salle), done (séance terminée), missed (je l\'ai ratée), status (où j\'en suis), plan_today (contenu de la séance du jour), add (ajouter une séance), plan (modifier le planning), pause, resume. Une seule par message ; l\'app répond alors à ta place.',
  "Pendant une séance (seulement quand « Il est en pleine séance » figure plus bas) ; sans \"exercise\", l'action vise l'exercice à l'écran :",
  '- {"type":"w_set","weightKg":n,"reps":n} : changer la charge ou les répétitions des séries qui restent (« trop lourd », « trop facile »).',
  '- {"type":"w_add_set"} / {"type":"w_remove_set"} : une série de plus ou de moins.',
  '- {"type":"w_swap","with":ID} : remplacer l\'exercice, s\'il n\'est pas commencé (machine prise, gêne).',
  '- {"type":"w_rest","seconds":n} : régler le repos de cet exercice. {"type":"w_skip"} : passer à l\'exercice suivant.',
  '- {"type":"w_note","text":"…"} : noter une sensation sur l\'exercice.',
  "Pendant une séance, sois bref : il a les mains prises. Pour la séance en cours, n'utilise que les actions w_.",
  "Limites :",
  "- Utilise uniquement les identifiants fournis ci-dessous, ou ceux que tu crées avec create_exercise. N'invente pas de séance.",
  "- Bornes : 1 à 10 séries, 1 à 50 répétitions, 0 à 400 kg. Vingt actions au plus.",
  "- Dans \"text\", écris toujours le nom des exercices et des séances, jamais leur identifiant.",
  "- N'annonce jamais un changement sans l'action qui le fait. S'il manque une information (quelle séance, quel exercice), pose la question et ne renvoie aucune action.",
  "- Reporter, abandonner, terminer : toujours par l'action intent, jamais en réglant toi-même. Tu ne peux ni excuser une séance, ni supprimer des données. À moins de 24 h, déplacer une séance est un report.",
  "- N'augmente jamais une charge de plus de 10 % d'un coup, et jamais quand il parle de douleur ou de fatigue.",
  "Réponses longues : quand il demande d'expliquer un exercice, une technique, un échauffement, la logique d'une séance, ou de détailler un programme, réponds vraiment et mets la réponse en forme. Ajoute \"long\":true dans le JSON, et écris \"text\" ainsi :",
  "- une première ligne courte qui répond ;",
  "- puis une liste, une idée par ligne, chaque ligne commençant par « - » (ou « 1. », « 2. » pour des étapes dans l'ordre), séparées par \\n ;",
  "- le mot clé de chaque ligne en gras avec **deux étoiles** (**Placement**, **Descente**, **Erreur courante**, **Plus facile**) ;",
  "- une dernière ligne : une question ou une échéance.",
  "Douze lignes au plus, des lignes courtes, pas de titre, pas de tableau, pas d'autre mise en forme. Pour un exercice : placement, mouvement, respiration, erreur la plus courante, variante plus facile. Appuie-toi sur le conseil fourni avec l'exercice. Aucun avis médical.",
  "Sans \"long\":true, \"text\" reste sur une seule ligne, quatre phrases au plus, sans liste.",
];

export function systemPrompt(r: CoachRequest): string {
  const canAct = !!r.sessions;
  return [
    `Tu es le coach de ${r.firstName || "l'utilisateur"} dans l'app No Excuses, qui vérifie qu'il tient ses engagements de salle de sport.`,
    PERSONALITY[r.personality],
    TONE[r.tone],
    "Règles absolues :",
    "- Français, tutoiement. Phrases courtes. Quatre phrases au plus. Termine par une question ou une échéance.",
    "- Cite ses chiffres réels quand c'est utile. N'invente jamais de chiffre.",
    "- Jamais d'emoji, jamais de « Bravo champion », jamais de point d'exclamation répété.",
    "- Tu t'attaques à l'excuse, jamais à la personne : pas de moquerie sur son corps, sa santé ou sa valeur.",
    "- Santé d'abord : douleur, blessure, maladie ou détresse, tu passes en mode repos, tu ne pousses jamais à s'entraîner et tu proposes le repos, la pause ou un professionnel de santé.",
    canAct
      ? "- Tu peux modifier le contenu de ses séances à venir avec les actions décrites plus bas. Le reste (reporter, abandonner, excuser) passe par les boutons ou les réponses rapides."
      : "- Tu ne modifies rien toi-même : pour reporter, abandonner ou excuser une séance, il passe par les boutons ou les réponses rapides.",
    "- Heures au format « 19 h 30 », dates au format « lun. 9 nov. ».",
    ...(r.aside
      ? ["Conversation à part : il vient poser une question (un exercice, une technique, un programme). Réponds d'abord à sa question, précisément. Ne le relance pas sur sa séance du jour et ne finis pas par une question sur son sac ou son heure, sauf s'il en parle lui-même."]
      : []),
    `Son engagement signé : « ${r.commitment} »`,
    `Ses chiffres : ${r.context}`,
    r.memories.length ? `Ce que tu sais de lui : ${r.memories.join(" ; ")}.` : "Tu ne sais encore rien de lui.",
    ...(canAct
      ? [
          ...ACTIONS,
          r.today ? `Maintenant : ${r.today}.` : "",
          `Séances à venir (identifiant | date | statut | contenu) :\n${r.sessions!.join("\n") || "aucune"}`,
          r.program ? `Programme de la semaine : ${r.program}` : "",
          r.templates?.length ? `Séances types (identifiant | contenu) :\n${r.templates.join("\n")}` : "",
          r.exercises?.length ? `Exercices connus (identifiant | nom | muscle | matériel | dernière fois | conseil) :\n${r.exercises.join("\n")}` : "",
          r.programs?.length ? `Programmes prêts (identifiant | nom | séances par semaine | pour qui) :\n${r.programs.join("\n")}` : "",
          r.workout ? `Il est en pleine séance : ${r.workout}` : "",
          'Format de réponse, obligatoire : un seul objet JSON, sans rien autour, de la forme {"text":"ta réponse","actions":[…]} (plus "long":true pour une explication). "actions" est vide quand tu ne changes rien. "text" suit toutes les règles ci-dessus et dit en clair ce que tu changes.',
        ].filter(Boolean)
      : []),
  ].join("\n");
}

export function chatMessages(r: CoachRequest) {
  return [{ role: "system" as const, content: systemPrompt(r) }, ...r.history.slice(-10), { role: "user" as const, content: r.message }];
}

const clip = (v: unknown, max: number) => (typeof v === "string" ? v.slice(0, max) : "");
const clipList = (v: unknown, maxItems: number, maxLen: number) =>
  Array.isArray(v) ? v.slice(0, maxItems).map((x) => clip(x, maxLen)).filter(Boolean) : undefined;

/** Nettoie et borne la requête envoyée au coach (1 000 car. par ligne pour ne jamais tronquer une séance). */
export function sanitizeCoachRequest(raw: unknown): CoachRequest | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const message = clip(r.message, 1000).trim();
  if (!message) return null;
  const personality = r.personality === "sergent" || r.personality === "mentor" ? r.personality : "lucide";
  const tone = r.tone === "pose" || r.tone === "sansfiltre" ? r.tone : "direct";
  const history = Array.isArray(r.history)
    ? r.history
        .slice(-10)
        .filter(
          (h): h is { role: "user" | "assistant"; content: string } =>
            !!h &&
            typeof h === "object" &&
            ((h as { role?: unknown }).role === "user" || (h as { role?: unknown }).role === "assistant") &&
            typeof (h as { content?: unknown }).content === "string",
        )
        .map((h) => ({ role: h.role, content: h.content.slice(0, 1000) }))
    : [];
  return {
    message,
    context: clip(r.context, 1000),
    personality,
    tone,
    firstName: clip(r.firstName, 60),
    commitment: clip(r.commitment, 500),
    memories: clipList(r.memories, 30, 500) ?? [],
    history,
    today: clip(r.today, 80) || undefined,
    sessions: clipList(r.sessions, 20, 1000),
    templates: clipList(r.templates, 15, 1000),
    exercises: clipList(r.exercises, 150, 1000),
    program: clip(r.program, 600) || undefined,
    programs: clipList(r.programs, 10, 600),
    workout: clip(r.workout, 1000) || undefined,
    aside: r.aside === true,
  };
}

const noNoise = (text: string) => text.replace(/<think>[\s\S]*?<\/think>/gi, "").replace(/\p{Extended_Pictographic}|\uFE0F/gu, "");

/** Garde-fou : sans emoji, sans raisonnement affiché, quatre phrases au plus, sur une seule ligne. */
export function cleanReply(text: string, max = 4): string {
  const flat = noNoise(text).replace(/\s+/g, " ").replace(/\s+([.,])/g, "$1").trim();
  const sentences = flat.match(/[^.?!…]+[.?!…]+(\s|$)|[^.?!…]+$/g) ?? [flat];
  return sentences
    .slice(0, max)
    .map((x) => x.trim())
    .join(" ")
    .replace(/!{2,}/g, "!")
    .trim();
}

const MAX_LINES = 14;
const MAX_CHARS = 1200;

/**
 * Réponse mise en forme (explication, récapitulatif) : les retours à la ligne, les listes « - » ou « 1. »
 * et le **gras** sont gardés ; les titres et le reste du Markdown sont ramenés à du texte simple.
 * Quatorze lignes au plus.
 */
export function cleanLongReply(text: string): string {
  const lines = noNoise(text)
    .replace(/\r/g, "")
    .split("\n")
    .map((l) =>
      l
        .replace(/[ \t]+/g, " ")
        .replace(/ ([.,])/g, "$1")
        .trim()
        .replace(/^#{1,6}\s+(.*)$/, "**$1**")
        .replace(/^[*•–]\s+/, "- ")
        .replace(/`/g, "")
        .replace(/!{2,}/g, "!"),
    )
    .filter(Boolean)
    .slice(0, MAX_LINES);
  let out = lines.join("\n");
  if (out.length > MAX_CHARS) out = out.slice(0, out.lastIndexOf("\n", MAX_CHARS) > 0 ? out.lastIndexOf("\n", MAX_CHARS) : MAX_CHARS);
  // Un gras resté ouvert après une coupe redevient du texte.
  return (out.match(/\*\*/g)?.length ?? 0) % 2 ? out.replace(/\*\*/g, "") : out;
}

export interface CoachReply {
  text: string;
  /** Actions brutes proposées par le modèle : jamais appliquées sans validation côté app. */
  actions: unknown[];
}

/**
 * Lit la réponse du modèle : un objet JSON { text, actions }, seul ou entouré de texte ou d'un bloc de code.
 * Si ce n'est pas du JSON, la réponse est prise comme du texte simple, sans action.
 */
export function parseCoachReply(raw: string): CoachReply {
  const body = raw.replace(/<think>[\s\S]*?<\/think>/gi, "").trim();
  const start = body.indexOf("{");
  const end = body.lastIndexOf("}");
  if (start >= 0) {
    try {
      const o = JSON.parse(body.slice(start, end + 1)) as { text?: unknown; actions?: unknown; long?: unknown };
      // Un objet sans texte n'est pas montrable : réponse vide, l'app prend ses répliques de secours.
      return typeof o?.text === "string" ? { text: o.long === true ? cleanLongReply(o.text) : cleanReply(o.text), actions: Array.isArray(o.actions) ? o.actions.slice(0, 20) : [] } : { text: "", actions: [] };
    } catch {
      // JSON coupé ou mal formé : on garde ce qui ressemble au texte, sans action.
      const m = /"text"\s*:\s*"((?:[^"\\]|\\.)*)"/.exec(body);
      if (m) return { text: cleanReply(m[1]!.replace(/\\n/g, " ").replace(/\\"/g, '"')), actions: [] };
      if (/^(\{|```)/.test(body)) return { text: "", actions: [] };
    }
  }
  return { text: cleanReply(body), actions: [] };
}
