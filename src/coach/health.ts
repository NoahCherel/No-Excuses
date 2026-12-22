/**
 * Santé d'abord : ce qui parle de douleur, de blessure, de maladie ou de détresse est reconnu ici, sans IA.
 * Règle du projet : ces textes ne partent jamais à l'IA, ni comme message, ni dans l'historique, la mémoire ou les notes.
 * En cas de doute, le texte est retenu et le coach demande. Mieux vaut une question de trop qu'une douleur envoyée.
 */
export type HealthSignal = "sick" | "hurt" | "distress" | "unsure";

const plain = (t: string) =>
  t
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[’`]/g, "'")
    .replace(/\s+/g, " ");

/** Tournures avec « mal » ou « malade » qui ne parlent pas de santé. */
const IDIOMS = [/\bdu mal (a |avec |pour )(?!l'?(epaule|aine))/g, /\bmal a l'aise\b/g, /\bpas mal\b/g, /\bde malades?\b/g];

const DISTRESS = /suicid|envie de mourir|plus envie de vivre|en finir avec (la|ma) vie|me faire du mal|\bdepressi(on|f|ve)\b|je (suis|me sens) (tres |completement )?deprim|burn ?-?out|crise d'(angoisse|panique)|attaque de panique/;

const SICK =
  /malad|gripp|fievre|fievreu|\bcovid|angine|gastro|\brhume|enrhum|\b(la|une) creve\b|bronchit|sinusit|\botite|vomi|nausee|migraine|vertige|\bmalaise|antibio|\binfect|\bmal (a la |a l'|au |aux |de )(tete|gorge|ventre|estomac|coeur|crane)\b/;

/** « J'ai mal », « ça me fait super mal », « mal au genou » ; pas « mal dormi » ni « mal fait ». */
const PAIN = [
  /\b(ai|a|as|ont|avais|avait|avoir|ayant|eu|fait|fais|font|faire|faisait)( [a-z']+){0,3} mal(?=$| ?[.,!?;:…)]| (a|au|aux|dans|partout|en|quand|depuis|derriere|sous|sur|si|et|mais|la|ici|des|apres|pendant|lors|hier|ce|cette|encore|ca|entre|juste)\b)/,
  /\bmal (au|aux|a la|a l'|dans (le|la|l'|les|mon|ma|mes)|partout)\b/,
];

const HURT =
  /bless(e|es|ee|ees|ure|ures)\b|douleur|douloureu|tendinit|tendinopath|entorse|foulure|suis foule|elongation|claquage|dechir|fractur|\bluxation|\bluxe\b|sciatique|lumbago|\bhernie|torticolis|contracture|tour de reins|periostite|pubalgie|\bmenisque|\bkine\b|kinesi|\bopere(e|es)?\b|\battelle|bequille|\bplatre|reeduc|\bdos (est |tout |completement )?(bloque|coince)|(bloque|coince) (le|mon|du) dos|\bcasse (le |la |l'|un |une )?(bras|jambe|poignet|cheville|main|doigt|pied|orteil|cote|clavicule|epaule|coude|genou)/;

const JOINT = "epaules?|genoux?|dos|coudes?|poignets?|chevilles?|hanches?|nuque|cou|lombaires?|cervicales?|rotules?|tendons?|aine|adducteurs?|clavicule|colonne";
const BODY = `${JOINT}|cuisses?|mollets?|ischios?|quadri\\w*|bras|jambes?|pieds?|mains?|doigts?|pecs?|pectoral|pectoraux|biceps|triceps|trapezes?|fessiers?|muscles?|cotes`;
const near = (a: string, b: string) => new RegExp(`\\b(${a})\\b.{0,30}\\b(${b})|\\b(${b})\\b.{0,30}\\b(${a})\\b`);

const UNSURE = [
  /courbatur|\bbless|\bmedecin|\bdocteur|\burgences\b|\binflamm|\bosteo\b/,
  near(BODY, "me lancen?t?|me lance|lancinant|brulen?t?|brule|piquen?t?|pique|enflen?t?|enfle|gonflen?t?|gonfle|engourdie?s?|fourmille\\w*|tiraille\\w*|(ca|qui|me|m') ?tiren?t?"),
  near(JOINT, "craquen?t?|craque|coincen?t?|coince|bloquee?s?|lachen?t?|lache|cedent?|cede|grince\\w*|raides?|fragiles?|sensibles?"),
  // « Du mal à lever l'épaule » : difficulté ou douleur, on demande.
  new RegExp(`\\bdu mal a (lever|plier|tendre|bouger|tourner|poser|marcher)\\b`),
];

/** Ce que le texte dit de la santé, ou null s'il n'en parle pas. */
export function healthSignal(text: string): HealthSignal | null {
  const raw = plain(text);
  if (DISTRESS.test(raw)) return "distress";
  // Prévention (« éviter de me blesser », « sans me blesser ») : une question, pas une blessure. On demande.
  const prevention = /(evit\w*|sans|risque\w*|preveni\w*|peur|pour ne pas|pour pas)( [a-z']+){0,3} bless/.test(raw);
  const t = IDIOMS.reduce((s, re) => s.replace(re, " "), raw);
  if (SICK.test(t)) return "sick";
  if (!prevention && (HURT.test(t) || PAIN.some((re) => re.test(t)))) return "hurt";
  if (prevention || UNSURE.some((re) => re.test(raw))) return "unsure";
  return null;
}
