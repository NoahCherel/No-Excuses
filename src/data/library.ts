import type { Equipment, Exercise, Muscle } from "@/domain/types";

/**
 * Bibliothèque d'exercices : ce qu'on trouve dans une salle de sport classique.
 * Ce ne sont pas des données fictives : la liste vaut pour tous les comptes ; un compte n'y ajoute que ses
 * exercices perso. Chaque ligne : identifiant, nom, muscle principal, muscles secondaires, matériel,
 * niveau (1 guidé, 2 charge libre, 3 technique), charge de référence en kg (niveau intermédiaire, par haltère
 * pour les haltères ; 0 : sans charge), conseil. Les exercices chronométrés et le cardio sont marqués à part.
 */

type Row = [id: string, name: string, muscle: Muscle, secondary: Muscle[], equipment: Equipment, level: 1 | 2 | 3, refKg: number, tip: string];

const FORCE: Row[] = [
  // Pectoraux
  ["dc", "Développé couché", "Pectoraux", ["Triceps", "Épaules"], "Barre", 2, 60, "Omoplates serrées, pieds au sol. La barre descend au milieu de la poitrine."],
  ["dch", "Développé couché haltères", "Pectoraux", ["Triceps", "Épaules"], "Haltères", 2, 22, "Haltères au-dessus des épaules. Tu descends coudes à 45 degrés, sans rebond."],
  ["dih", "Développé incliné haltères", "Pectoraux", ["Épaules", "Triceps"], "Haltères", 2, 22, "Banc à 30 degrés. Coudes sous les poignets, descente contrôlée."],
  ["dib", "Développé incliné barre", "Pectoraux", ["Épaules", "Triceps"], "Barre", 2, 50, "Banc à 30 degrés. La barre descend en haut de la poitrine."],
  ["ddb", "Développé décliné", "Pectoraux", ["Triceps"], "Barre", 2, 60, "Jambes calées. La barre descend au bas de la poitrine."],
  ["cpm", "Développé à la machine", "Pectoraux", ["Triceps", "Épaules"], "Machine", 1, 50, "Dos collé au dossier. Tu pousses sans verrouiller les coudes."],
  ["pd", "Pec deck", "Pectoraux", [], "Machine", 1, 40, "Coudes à hauteur d'épaule. Tu serres une seconde au centre."],
  ["ech", "Écarté haltères", "Pectoraux", [], "Haltères", 2, 12, "Coudes légèrement fléchis. Tu ouvres jusqu'à sentir l'étirement, pas plus."],
  ["ecp", "Écarté à la poulie", "Pectoraux", [], "Poulie", 1, 15, "Bras presque tendus. Tu serres au centre, tu reviens lentement."],
  ["pom", "Pompes", "Pectoraux", ["Triceps", "Épaules"], "Poids du corps", 1, 0, "Corps gainé, mains sous les épaules. La poitrine frôle le sol."],
  ["dipp", "Dips buste penché", "Pectoraux", ["Triceps"], "Poids du corps", 3, 0, "Buste penché en avant, coudes ouverts. Tu descends jusqu'à l'angle droit."],
  ["po", "Pull-over haltère", "Pectoraux", ["Dos"], "Haltères", 2, 16, "Bras presque tendus. L'haltère descend derrière la tête, sans cambrer."],
  // Dos
  ["tr", "Tractions", "Dos", ["Biceps"], "Poids du corps", 3, 0, "Départ bras tendus. Menton au-dessus de la barre, sans élan."],
  ["trs", "Tractions supination", "Dos", ["Biceps"], "Poids du corps", 3, 0, "Paumes vers toi, mains largeur d'épaules. Tu montes la poitrine vers la barre."],
  ["tra", "Tractions assistées", "Dos", ["Biceps"], "Machine", 1, 30, "Genoux sur le support. Même mouvement qu'une traction, sans élan."],
  ["tv", "Tirage vertical", "Dos", ["Biceps"], "Machine", 1, 45, "Poitrine sortie. La barre vient au haut de la poitrine, pas derrière la nuque."],
  ["tvs", "Tirage vertical prise serrée", "Dos", ["Biceps"], "Machine", 1, 45, "Poignée serrée, coudes le long du corps. Tu tires vers le sternum."],
  ["th", "Tirage horizontal", "Dos", ["Biceps"], "Poulie", 1, 45, "Dos droit, tu tires vers le ventre et tu serres les omoplates."],
  ["rb", "Rowing barre", "Dos", ["Biceps"], "Barre", 2, 50, "Buste penché, dos plat. Tu tires la barre vers le nombril."],
  ["rh", "Rowing haltère", "Dos", ["Biceps"], "Haltères", 2, 22, "Une main et un genou sur le banc. Tu tires le coude vers la hanche."],
  ["rtb", "Rowing T-bar", "Dos", ["Biceps"], "Barre", 2, 40, "Dos plat, genoux fléchis. Tu tires la barre vers le ventre."],
  ["rm", "Rowing à la machine", "Dos", ["Biceps"], "Machine", 1, 45, "Poitrine contre l'appui. Tu tires les coudes en arrière, sans à-coup."],
  ["pbt", "Tirage bras tendus", "Dos", [], "Poulie", 1, 20, "Bras presque tendus. La barre descend jusqu'aux cuisses, buste fixe."],
  ["sdtc", "Soulevé de terre", "Dos", ["Ischios", "Fessiers"], "Barre", 3, 80, "Barre contre les tibias, dos plat. Tu pousses le sol, la barre longe les jambes."],
  ["shr", "Shrugs", "Dos", [], "Haltères", 1, 24, "Bras tendus. Tu montes les épaules vers les oreilles, sans rouler."],
  ["lomb", "Extension au banc à lombaires", "Dos", ["Fessiers", "Ischios"], "Poids du corps", 1, 0, "Hanches au bord de l'appui. Tu remontes jusqu'à l'alignement, pas au-delà."],
  // Épaules
  ["dm", "Développé militaire", "Épaules", ["Triceps"], "Barre", 2, 35, "Abdos gainés, fessiers serrés. La barre monte à la verticale."],
  ["deh", "Développé épaules haltères", "Épaules", ["Triceps"], "Haltères", 2, 16, "Assis, dos calé. Les haltères montent au-dessus de la tête, sans se toucher."],
  ["dem", "Développé épaules à la machine", "Épaules", ["Triceps"], "Machine", 1, 35, "Dos collé. Tu pousses à la verticale, coudes sous les poignets."],
  ["arn", "Développé Arnold", "Épaules", ["Triceps"], "Haltères", 2, 14, "Départ paumes vers toi. Tu tournes les poignets en montant."],
  ["el", "Élévations latérales", "Épaules", [], "Haltères", 1, 8, "Coudes légèrement fléchis. Tu montes à hauteur d'épaule, pas plus."],
  ["elp", "Élévations latérales à la poulie", "Épaules", [], "Poulie", 1, 6, "Un bras à la fois, câble derrière toi. Montée lente, descente retenue."],
  ["ef", "Élévations frontales", "Épaules", [], "Haltères", 1, 8, "Bras tendus devant toi, jusqu'à l'horizontale. Pas d'élan du buste."],
  ["ois", "Oiseau haltères", "Épaules", ["Dos"], "Haltères", 2, 6, "Buste penché, dos plat. Tu écartes les bras en serrant les omoplates."],
  ["rpd", "Pec deck inversé", "Épaules", ["Dos"], "Machine", 1, 25, "Face à la machine. Tu ouvres les bras vers l'arrière, épaules basses."],
  ["fp", "Face pull", "Épaules", ["Dos"], "Poulie", 1, 20, "Corde à hauteur du visage. Tu tires vers le front, coudes hauts."],
  ["tm", "Tirage menton", "Épaules", ["Dos"], "Barre", 2, 30, "Prise largeur d'épaules. Les coudes montent plus haut que les mains."],
  // Biceps
  ["cb", "Curl haltères", "Biceps", [], "Haltères", 1, 12, "Coudes collés au corps. Pas de balancement du buste."],
  ["cbb", "Curl barre", "Biceps", [], "Barre", 1, 30, "Prise largeur d'épaules. Tu montes sans avancer les coudes."],
  ["cm", "Curl marteau", "Biceps", [], "Haltères", 1, 12, "Pouces vers le haut, du début à la fin. Coudes fixes."],
  ["ci", "Curl incliné", "Biceps", [], "Haltères", 2, 10, "Banc incliné, bras qui pendent. Tu montes sans décoller les épaules."],
  ["cpu", "Curl au pupitre", "Biceps", [], "Machine", 1, 25, "Bras à plat sur le pupitre. Tu redescends presque jusqu'en bas, lentement."],
  ["cbp", "Curl à la poulie", "Biceps", [], "Poulie", 1, 25, "Coudes fixes le long du corps. La tension reste jusqu'en bas."],
  // Triceps
  ["et", "Extension triceps à la poulie", "Triceps", [], "Poulie", 1, 20, "Coudes fixes le long du corps. Tu tends complètement en bas."],
  ["etc", "Extension triceps à la corde", "Triceps", [], "Poulie", 1, 18, "Tu écartes la corde en bas. Les coudes ne bougent pas."],
  ["baf", "Barre au front", "Triceps", [], "Barre", 2, 25, "Allongé, coudes vers le plafond. La barre descend vers le front, puis tu tends."],
  ["en", "Extension nuque haltère", "Triceps", [], "Haltères", 2, 14, "Coude près de la tête. L'haltère descend derrière la nuque, puis tu tends."],
  ["tkb", "Kickback triceps", "Triceps", [], "Haltères", 1, 8, "Buste penché, bras le long du corps. Seul l'avant-bras bouge."],
  ["dips", "Dips", "Triceps", ["Pectoraux"], "Poids du corps", 3, 0, "Épaules basses. Tu descends jusqu'à l'angle droit, pas au-delà."],
  ["dipb", "Dips sur banc", "Triceps", ["Pectoraux"], "Poids du corps", 1, 0, "Mains sur le banc, dos près du bord. Tu descends jusqu'à l'angle droit."],
  ["dcs", "Développé couché prise serrée", "Triceps", ["Pectoraux"], "Barre", 2, 45, "Mains largeur d'épaules. Les coudes restent près du corps."],
  // Quadriceps
  ["sq", "Squat", "Quadriceps", ["Fessiers", "Ischios"], "Barre", 3, 70, "Pieds largeur d'épaules. Les hanches descendent sous les genoux, dos gainé."],
  ["fsq", "Squat avant", "Quadriceps", ["Fessiers", "Abdos"], "Barre", 3, 50, "Barre sur l'avant des épaules, coudes hauts. Buste droit jusqu'en bas."],
  ["gsq", "Squat goblet", "Quadriceps", ["Fessiers"], "Haltères", 1, 20, "Haltère contre la poitrine. Les coudes passent entre les genoux."],
  ["ssq", "Squat à la Smith", "Quadriceps", ["Fessiers"], "Machine", 1, 60, "Pieds un peu en avant. La barre est guidée : tu descends cuisses parallèles."],
  ["hsq", "Hack squat", "Quadriceps", ["Fessiers"], "Machine", 1, 80, "Dos plaqué, pieds largeur d'épaules. Tu descends sans décoller les talons."],
  ["pr", "Presse à cuisses", "Quadriceps", ["Fessiers"], "Machine", 1, 120, "Bas du dos collé au siège. Tu ne verrouilles pas les genoux en haut."],
  ["fe", "Fentes haltères", "Quadriceps", ["Fessiers"], "Haltères", 2, 14, "Grand pas, buste droit. Le genou arrière frôle le sol."],
  ["fem", "Fentes marchées", "Quadriceps", ["Fessiers"], "Haltères", 2, 12, "Un pas après l'autre, buste droit. Le genou avant reste au-dessus du pied."],
  ["bss", "Squat bulgare", "Quadriceps", ["Fessiers"], "Haltères", 3, 12, "Pied arrière sur le banc. Tu descends à la verticale, poids sur la jambe avant."],
  ["stp", "Montées sur banc", "Quadriceps", ["Fessiers"], "Haltères", 1, 10, "Tout le pied sur le banc. Tu montes sans pousser avec la jambe du bas."],
  ["le", "Leg extension", "Quadriceps", [], "Machine", 1, 40, "Tu tends sans à-coup et tu retiens la descente."],
  // Ischios
  ["sdt", "Soulevé de terre roumain", "Ischios", ["Fessiers", "Dos"], "Barre", 3, 60, "Jambes presque tendues, dos plat. La barre glisse le long des cuisses."],
  ["sdth", "Soulevé de terre roumain haltères", "Ischios", ["Fessiers", "Dos"], "Haltères", 2, 20, "Haltères le long des cuisses. Tu recules les hanches, dos plat."],
  ["lc", "Leg curl", "Ischios", [], "Machine", 1, 35, "Hanches plaquées. Tu ramènes les talons vers les fessiers."],
  ["lca", "Leg curl assis", "Ischios", [], "Machine", 1, 35, "Cuisses calées sous l'appui. Tu ramènes les talons sous le siège."],
  ["gm", "Good morning", "Ischios", ["Fessiers", "Dos"], "Barre", 3, 30, "Barre sur le haut du dos. Tu penches le buste en reculant les hanches, dos plat."],
  // Fessiers
  ["ht", "Hip thrust", "Fessiers", ["Ischios"], "Barre", 2, 60, "Haut du dos sur le banc. Tu montes le bassin et tu serres en haut."],
  ["pf", "Pont fessier", "Fessiers", ["Ischios"], "Poids du corps", 1, 0, "Allongé, pieds à plat. Tu montes le bassin jusqu'à l'alignement, une seconde en haut."],
  ["kbf", "Kickback fessiers à la poulie", "Fessiers", [], "Poulie", 1, 15, "Buste légèrement penché. Tu pousses le talon vers l'arrière, sans cambrer."],
  ["abd", "Abduction à la machine", "Fessiers", [], "Machine", 1, 45, "Dos collé. Tu écartes les genoux, tu retiens le retour."],
  ["add", "Adduction à la machine", "Fessiers", [], "Machine", 1, 45, "Dos collé. Tu serres les genoux, tu retiens l'ouverture."],
  ["sqs", "Squat sumo", "Fessiers", ["Quadriceps"], "Haltères", 1, 24, "Pieds larges, pointes ouvertes. Les genoux suivent les pointes."],
  // Mollets
  ["mo", "Mollets debout", "Mollets", [], "Machine", 1, 40, "Amplitude complète : talons bas, puis pointe haute, une seconde en haut."],
  ["moa", "Mollets assis", "Mollets", [], "Machine", 1, 30, "Genoux sous l'appui. Tu montes sur la pointe, tu redescends lentement."],
  ["mop", "Mollets à la presse", "Mollets", [], "Machine", 1, 80, "Avant du pied sur le bord de la plateforme. Seules les chevilles bougent."],
  // Abdos
  ["cr", "Crunch à la poulie", "Abdos", [], "Poulie", 1, 25, "À genoux, tu enroules le buste. Les hanches ne bougent pas."],
  ["crs", "Crunch au sol", "Abdos", [], "Poids du corps", 1, 0, "Bas du dos au sol. Tu décolles les épaules en soufflant, sans tirer sur la nuque."],
  ["rj", "Relevé de jambes suspendu", "Abdos", [], "Poids du corps", 2, 0, "Suspendu, sans balancer. Tu montes les genoux à la poitrine."],
  ["rjs", "Relevé de jambes au sol", "Abdos", [], "Poids du corps", 1, 0, "Bas du dos plaqué. Jambes tendues, tu descends sans toucher le sol."],
  ["rt", "Rotations russes", "Abdos", [], "Poids du corps", 1, 0, "Buste incliné, pieds décollés. Tu tournes les épaules d'un côté à l'autre."],
  ["abw", "Roue abdominale", "Abdos", [], "Poids du corps", 3, 0, "À genoux, dos rond. Tu roules jusqu'où tu tiens sans creuser."],
  ["mc", "Mountain climbers", "Abdos", ["Cardio"], "Poids du corps", 1, 0, "En appui sur les mains. Tu ramènes un genou après l'autre, hanches basses."],
  // Corps entier
  ["kbs", "Swing kettlebell", "Fessiers", ["Ischios", "Dos"], "Haltères", 2, 16, "C'est une poussée de hanches, pas un squat. Bras détendus, dos plat."],
  ["thr", "Thruster", "Quadriceps", ["Épaules", "Fessiers"], "Barre", 3, 30, "Squat avant, puis tu pousses la barre au-dessus de la tête dans l'élan."],
  ["fw", "Marche du fermier", "Dos", ["Abdos"], "Haltères", 1, 24, "Un haltère lourd dans chaque main. Épaules basses, petits pas réguliers."],
];

/** Chronométrés (en secondes par série). */
const TIMED: Row[] = [
  ["ga", "Gainage", "Abdos", [], "Poids du corps", 1, 0, "Corps aligné des épaules aux talons. Tu respires, tu ne creuses pas."],
  ["gal", "Gainage latéral", "Abdos", [], "Poids du corps", 1, 0, "Sur un avant-bras, corps aligné. Les hanches ne tombent pas."],
  ["ch", "Chaise contre le mur", "Quadriceps", [], "Poids du corps", 1, 0, "Dos au mur, cuisses à l'horizontale. Tu tiens sans poser les mains."],
  ["sus", "Suspension à la barre", "Dos", [], "Poids du corps", 1, 0, "Bras tendus, épaules actives. Tu tiens sans te balancer."],
];

const CARDIO: Row[] = [
  ["ra", "Rameur", "Cardio", ["Dos"], "Cardio", 1, 0, "Jambes, buste, bras. Dans cet ordre, puis l'inverse au retour."],
  ["tp", "Tapis de course", "Cardio", [], "Cardio", 1, 0, "Allure où tu peux encore parler. Tu finis par deux minutes de marche."],
  ["mi", "Marche inclinée", "Cardio", ["Fessiers"], "Cardio", 1, 0, "Pente forte, pas rapide. Tu ne te tiens pas aux barres."],
  ["ve", "Vélo", "Cardio", [], "Cardio", 1, 0, "Selle à hauteur de hanche. Cadence régulière."],
  ["ell", "Elliptique", "Cardio", [], "Cardio", 1, 0, "Dos droit, tu pousses et tu tires avec les bras. Cadence régulière."],
  ["esc", "Escalier", "Cardio", ["Fessiers"], "Cardio", 1, 0, "Tout le pied sur la marche. Buste droit, sans t'appuyer sur les rampes."],
  ["ab", "Vélo à bras", "Cardio", [], "Cardio", 2, 0, "Bras et jambes ensemble. Pars doucement : ça monte vite."],
  ["cs", "Corde à sauter", "Cardio", ["Mollets"], "Cardio", 1, 0, "Petits sauts, sur l'avant du pied. Ce sont les poignets qui tournent."],
  ["bur", "Burpees", "Cardio", ["Pectoraux", "Quadriceps"], "Poids du corps", 2, 0, "Au sol, pompe, tu ramènes les pieds, tu sautes. Rythme régulier."],
  ["brp", "Cordes ondulatoires", "Cardio", ["Épaules"], "Cardio", 1, 0, "Genoux fléchis, dos droit. Vagues courtes et rapides, sans arrêt."],
];

const make = (kind: Exercise["kind"]) => (r: Row): Exercise => ({
  id: r[0],
  name: r[1],
  muscle: r[2],
  secondary: r[3],
  equipment: r[4],
  kind,
  level: r[5],
  ...(r[6] ? { refKg: r[6] } : {}),
  tip: r[7],
});

export const exercises: Exercise[] = [...FORCE.map(make("force")), ...TIMED.map(make("temps")), ...CARDIO.map(make("cardio"))];
