/**
 * Santé d'abord : ce qui parle de douleur, de blessure, de maladie ou de détresse est reconnu ici, sans IA.
 * Règle du projet : ces textes ne partent jamais à l'IA, ni comme message, ni dans l'historique, la mémoire ou les notes.
 * En cas de doute, le texte est retenu et le coach demande. Mieux vaut une question de trop qu'une douleur envoyée.
 */
export type HealthSignal = "urgent" | "sick" | "hurt" | "distress" | "unsure";

const plain = (t: string) =>
  t
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[’`]/g, "'")
    .replace(/\s+/g, " ");

/** Tournures avec « mal » ou « malade » qui ne parlent pas de santé. */
const IDIOMS = [/\bdu mal (a |avec |pour )(?!l'?(epaule|aine))/g, /\bmal a l'aise\b/g, /\bpas mal\b/g, /\bde malades?\b/g];

const DISTRESS = /suicid|envie de mourir|plus envie de vivre|en finir avec (la|ma) vie|me faire du mal|\bdepressi(on|f|ve)\b|je (suis|me sens) (tres |completement )?deprim|burn ?-?out|crise d'(angoisse|panique)|attaque de panique|\bidees noires\b|anorexi|boulimi|scarifi|automutil|trouble(s)? (du comportement )?alimentaire/;

/** La poitrine comme endroit du corps (« à la poitrine »), pas comme séance (« je fais poitrine ce soir »). */
const CHEST = "(?:a|dans|sur|de|du|au niveau de|au niveau du) (?:la |ma |mon |le )?(?:poitrine|thorax)\\b";
/** Signes d'urgence : poitrine qui serre, souffle coupé, perte de connaissance. Le coach donne le numéro, tout de suite. */
const URGENT = [
  new RegExp(`\\b(?:douleurs?|oppressions?|brulures?)(?: [a-z']+){0,3} ${CHEST}|\\bdouleurs? thoraciques?\\b`),
  new RegExp(`(?<!\\bpas )\\bmal(?: partout| un peu| tres| vraiment| encore)? ${CHEST}|\\bune pointe ${CHEST}`),
  new RegExp(`\\b(?:ca|cela|qui)(?: me)? (?:serre|oppresse|comprime)(?: [a-z']+){0,2} (?:${CHEST}|(?:la |ma )poitrine\\b)`),
  /\bpoitrine (?:(?:qui|me|se|est|toute|tres|bien|un peu) )*(?:serre|serree|oppressee|comprimee|fait (?:tres )?mal|douloureuse)\b/,
  /\b(mal|peine|n'arrive (pas|plus)|arrive (pas|plus)) a respirer\b|\brespire (plus|tres mal)\b|\b(j'|je m')etouffe\b/,
  // « avc » seul est aussi une abréviation de « avec ».
  /\b(evanoui|fait un malaise|un malaise la|perdu connaissance|tourne de l'oeil|infarctus|crise cardiaque)|\b(un |mon |son |l'|d')avc\b/,
  // « je sens plus mon bras droit que le gauche » compare, il ne signale rien.
  /\b(paralyse|sens plus) (le |mon |la |ma )?(bras|jambe|visage|moitie)\b(?!.{0,16}\bque\b)/,
];

const SICK =
  /malad|gripp|fievre|fievreu|\bcovid|angine|gastro|\brhume|enrhum|\b(la|une) creve\b|bronchit|sinusit|\botite|vomi|nausee|migraine|vertige|\bmalaise|antibio|\binfect|\b(mal|maux) (a la |a l'|au |aux |de |d')(tete|gorge|ventre|estomac|coeur|crane)\b|\btouss|\btoux\b|(pris|attrape) froid|\bnez (qui (coule|saigne)|bouche)|patraque|diarrhee|indigestion|intoxication|insolation|asthm|diabet|\bcancer|\bchimio|epilep|\banemi|palpitation|cardiaque|\b(problemes?|soucis?|douleurs?) (au|de|du) coeur\b|hopital|hospital|cloue(e|s|es)? au lit|commotion|evanoui|perdu connaissance/;

/** « J'ai mal », « ça me fait super mal », « mal au genou » ; pas « mal dormi » ni « mal fait ». */
const PAIN = [
  /\b(ai|a|as|ont|avais|avait|avoir|ayant|eu|fait|fais|font|faire|faisait)( [a-z']+){0,3} mal(?=$| ?[.,!?;:…)]| (a|au|aux|dans|partout|en|quand|depuis|derriere|sous|sur|si|et|mais|la|ici|des|apres|pendant|lors|hier|ce|cette|encore|ca|entre|juste)\b)/,
  /\bmal (au|aux|a la|a l'|dans (le|la|l'|les|mon|ma|mes)|partout)\b/,
];

const JOINT = "epaules?|genoux?|dos|coudes?|poignets?|chevilles?|hanches?|nuque|cou|lombaires?|cervicales?|rotules?|tendons?|aine|adducteurs?|clavicule|colonne";
const BODY = `${JOINT}|cuisses?|mollets?|ischios?|quadri\\w*|bras|jambes?|pieds?|mains?|doigts?|pecs?|pectoral|pectoraux|biceps|triceps|trapezes?|fessiers?|muscles?|cotes`;
const near = (a: string, b: string) => new RegExp(`\\b(${a})\\b.{0,30}\\b(${b})|\\b(${b})\\b.{0,30}\\b(${a})\\b`);

/** Une blessure dite avec une partie du corps : « mal de dos », « cheville foulée », « jambe cassée », « je me suis pété le genou ». */
const HURT_THERE = [
  new RegExp(`\\bma(l|ux) (de|du|des|d') ?(${BODY})\\b`),
  new RegExp(`\\b(${BODY})( est| sont| encore| completement)* (foulee?s?|cassee?s?|tordue?s?|petee?s?|dechiree?s?)\\b`),
  new RegExp(`\\b(foule|casse|tordu|pete|nique|explose|froisse|flingue|bousille)e?s? (le |la |l'|les |mon |ma |mes |un |une )(${JOINT}|jambes?|bras|mains?|doigts?|pieds?|muscles?|cotes)\\b`),
  near(BODY, "souffr\\w*"),
];

const HURT =
  /bless(e|es|ee|ees|ure|ures)\b|douleur|douloureu|tendinit|\bsouffrance|arthros|arthrit|\bnerf\b.{0,12}(coince|pince)|(coince|pince).{0,6} nerf\b|\boperation (du|de la|de l'|au|a la|a l') ?(genou|epaule|dos|hanche|cheville|poignet|coude|menisque|main|pied)|froissement|ligament|tendinopath|entorse|foulure|suis foule|elongation|claquage|dechir|fractur|\bluxation|\bluxe\b|sciatique|lumbago|\bhernie|torticolis|contracture|tour de reins|periostite|pubalgie|\bmenisque|\bkine\b|kinesi|\bopere(e|es)?\b|\battelle|bequille|\bplatre|reeduc|\bdos (est |tout |completement )?(bloque|coince)|(bloque|coince) (le|mon|du) dos|\bcasse (le |la |l'|un |une )?(bras|jambe|poignet|cheville|main|doigt|pied|orteil|cote|clavicule|epaule|coude|genou)/;

const UNSURE = [
  /courbatur|\bbless|\bmedecin|\bdocteur|\burgences\b|\binflamm|\bosteo\b/,
  near(BODY, "me lancen?t?|me lance|lancinant|brulen?t?|brule|piquen?t?|pique|enflen?t?|enfle|gonflen?t?|gonfle|engourdie?s?|fourmille\\w*|tiraille\\w*|(ca|qui|me|m') ?tiren?t?"),
  near(JOINT, "craquen?t?|craque|coincen?t?|coince|bloquee?s?|lachen?t?|lache|cedent?|cede|grince\\w*|raides?|fragiles?|sensibles?"),
  near(JOINT, "gene|genes|genent|gener|problemes?|soucis?|siennes|en vrac|en compote|en feu|tire|tirent|fatiguee?s?"),
  /\bcrampes?\b|\bsouffr|point de cote|\bje boite\b|boitill|\bboiter\b|cicatrice|\bsutur|\bampoules?\b|\bsaign|\bmaux\b/,
  /\b(suis|sens|me sens|etais) (vraiment |tres |trop |un peu |toujours )?(pas |plus )(tres |trop |vraiment |au top |super )?bien\b(?! (sur|sure|certain|convaincu))|\bme sens (tres |vraiment |un peu |trop )?(faible|mal(?! a l'aise)|bizarre)|dans mon assiette|mal en point|\bchope (un truc|quelque chose|un virus)|\bvirus\b/,
  /\benceinte\b|grossesse|accouch|fausse couche|\b(mes|avec les) regles\b|insomni|allergi|\btension (arterielle|trop|haute|basse|elevee)/,
  /\b(suis|etais|me suis) tombee?s?\b(?! (sur|d'accord|amoureu))|\bchute (a|en|de) (velo|moto|ski|cheval|scooter|trottinette|escalier)|\baccident\b/,
  /doliprane|paracetamol|ibuprofen|efferalgan|cortison|infiltration|medicament|\birm\b|\bscanner\b|\bradio (du|de la|de l')/,
  // « Du mal à lever l'épaule » : difficulté ou douleur, on demande.
  new RegExp(`\\bdu mal a (lever|plier|tendre|bouger|tourner|poser|marcher)\\b`),
];

/** Ce que le texte dit de la santé, ou null s'il n'en parle pas. */
export function healthSignal(text: string): HealthSignal | null {
  const raw = plain(text);
  if (DISTRESS.test(raw)) return "distress";
  if (URGENT.some((re) => re.test(raw))) return "urgent";
  // Prévention (« éviter de me blesser », « sans me blesser ») : une question, pas une blessure. On demande.
  const prevention = /(evit\w*|sans|risque\w*|preveni\w*|peur|pour ne pas|pour pas)( [a-z']+){0,3} bless/.test(raw);
  const t = IDIOMS.reduce((s, re) => s.replace(re, " "), raw);
  if (SICK.test(t)) return "sick";
  if (!prevention && (HURT.test(t) || [...HURT_THERE, ...PAIN].some((re) => re.test(t)))) return "hurt";
  if (prevention || UNSURE.some((re) => re.test(raw))) return "unsure";
  return null;
}
