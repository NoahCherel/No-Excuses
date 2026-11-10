Brief de design No Excuses
9 nov. 2026 · @Noah
Mission
Conçois le prototype interactif complet d'une PWA iPhone qui me fait tenir mes engagements à la salle de sport, avec un coach IA au centre de l'expérience.
Ce n'est ni une landing page, ni un dashboard isolé. Je veux une application cohérente, navigable, avec toutes ses pages, ses états, ses formulaires, ses modales et ses notifications.
• Format principal : iPhone, 390 × 844 pt, mode standalone sans barre Safari.
• Format secondaire : ordinateur à partir de 1024 px, avec navigation latérale.
• Thème : sombre uniquement. Nomme les couleurs par rôle (fond, surface, accent, tension, échec) pour qu'un thème clair reste possible plus tard.
• Langue : français partout, tutoiement, semaine commençant le lundi, heures au format « 19 h 30 », dates au format « lun. 9 nov. ».
• Interactivité : chaque bouton visible a un effet cohérent, avec un état local et des données fictives.
• Panneau de démo : une pastille discrète change l'heure simulée et le scénario. La liste des scénarios figure dans « Parcours à prototyper ».
• Reprise en code : structure pensée pour React, TypeScript, Tailwind CSS et shadcn/ui, icônes Lucide, données fictives isolées dans un seul fichier pour être remplacées par une API.
En cas de doute : si un détail manque, tranche dans l'esprit des principes ci-dessous et signale ton choix en une ligne. Les règles de ce brief priment sur tes habitudes par défaut.
Travaille par lots, dans l'ordre donné à la fin de ce brief. Montre chaque lot et attends mes retours avant de passer au suivant.
Le produit
L'application ne mesure pas mes performances : elle vérifie que je fais ce que j'ai dit que je ferais. Un seul chiffre compte, l'assiduité.
Utilisateur : moi, seul, avec un programme habituel de 3 séances par semaine. Le produit pourrait s'ouvrir à d'autres plus tard, donc prévois un vrai compte, un vrai onboarding et aucune donnée codée en dur dans la structure.
Principes de conception
1. Le coach parle en premier. À l'ouverture, je vois d'abord ce qu'il a à me dire et ce qu'il attend de moi.
2. Une décision par moment. Chaque écran lié à une séance pose une question claire, avec une action principale évidente.
3. Répondre prend 2 secondes. « J'y vais » doit rester accessible au pouce, sans navigation.
4. Reporter coûte quelque chose. Un report demande une nouvelle date et une raison. Il reste possible, mais jamais gratuit.
5. Mes propres mots me sont rappelés. Engagements, excuses et chiffres réels sont la matière première de la confrontation.
6. Échouer ne ferme pas la porte. Après une série cassée, l'interface propose la prochaine séance, sans humiliation.
7. L'app marche sans l'IA. Séances, planning et relances fonctionnent même quand le coach est indisponible.
Addictif dans le bon sens. Le plaisir vient de voir la semaine se remplir et la série tenir. Pas de points, de badges décoratifs, de fausse urgence ni de confettis à répétition.
Moments forts. Quatre événements seulement méritent une animation unique et une phrase du coach : objectif de la semaine atteint, record de série battu, première séance tenue après une série cassée, et les 10e, 25e, 50e et 100e séances.
Hors périmètre : programmes d'entraînement, suivi des charges, nutrition, feed social, classements, partage public.
Vocabulaire. Ces mots gardent le même sens partout dans l'interface.
Terme
Sens
Séance
Un créneau d'entraînement daté, avec un statut
Programme
Mes jours et heures habituels
Objectif
Le nombre de séances à tenir par semaine
Engagement
La phrase que j'ai signée à l'inscription
Relance
Une notification envoyée par le coach
Report
Une séance déplacée à une date précise, moins de 24 h avant son heure
Excuse
La raison donnée pour un report, un abandon ou une séance manquée
Séance excusée
Une séance annulée pour une vraie contrainte, sans pénalité
Assiduité
La part des séances prévues que j'ai tenues
Série
Le nombre de semaines consécutives à l'objectif
Identité visuelle
L'interface doit ressembler à une affiche de sport qui interpelle : noire, typographique, tendue, avec une seule couleur qui claque. « No Excuses » est le nom de travail : utilise-le, et déclare-le à un seul endroit pour qu'il se change facilement.
Élément
Point de départ, à affiner
Fond
Quasi noir, #0B0D0C
Surfaces
#151917 et #1E2320, séparées par la teinte, sans ombre portée
Bordures
1 px, #2A302C
Texte
#F4F6F1, secondaire #8E968F
Accent
Vert vif #B6FF2E : action principale et réussites. Texte posé dessus en #0B0D0C
Tension
Orange #FF6A2B : relances, reports, séance à valider
Échec
Rouge #FF4D4D : séances manquées ou abandonnées, actions destructives
Neutre
Gris du texte secondaire : séances à venir, excusées, pause
Titres et chiffres
Grotesque condensée très grasse, par exemple Big Shoulders Display, chiffres tabulaires. Réplique du coach vers 56 pt, chiffres clés vers 40 pt, titres vers 28 pt
Texte courant
Sans-serif lisible et neutre, par exemple Geist. 16 pt, légendes en 13 pt, jamais sous 12 pt
Espacement
Base de 4 pt, marges d'écran de 20 pt, 16 pt entre les cartes
Rayons
Cartes 20 px, boutons 14 px, pastilles entièrement arrondies
Boutons
Principal : plein, vert, 56 pt de haut, pleine largeur. Secondaire : contour. Tertiaire : texte seul. Destructif : rouge
Icônes
Lucide, trait de 2 px
Mouvement
150 à 250 ms, sobre. Safari ne gère pas l'API de vibration (source) : chaque action se confirme à l'écran, jamais par retour haptique
Les cinq couleurs de texte et d'accent tiennent le contraste AA sur les trois fonds.
Éléments signature à créer
• La réplique du coach en très grand. En haut de l'accueil, sa phrase du moment est composée comme un titre d'affiche. Elle change selon l'heure et ma situation.
• La semaine en cases. Chaque séance de la semaine est une case physique, pas un anneau de progression générique. Une case se remplit de vert quand la séance est tenue, avec une animation brève et satisfaisante. Les cases tiennent lieu de barre de progression.
• La tension du jour. Le jour d'une séance, l'accent du haut de l'accueil est vert jusqu'à la première relance, vire à l'orange tant que je n'ai pas répondu, et redevient vert dès que je confirme.
• L'engagement signé. Ma phrase d'engagement est présentée comme un contrat signé et daté. Le coach peut la ressortir dans la conversation et dans la modale de confrontation.
• Le casier des excuses. Mes excuses récurrentes sont présentées comme un relevé, avec des bâtons de comptage. C'est la page qui doit me piquer un peu.
• L'icône et l'écran de lancement. Propose un monogramme fort, lisible en petit sur l'écran d'accueil, repris seul sur fond noir au lancement.
À éviter : look d'administration, grilles de cartes interchangeables, dégradés violets, photos de bodybuilders, mascotte, emojis dans l'interface, anneaux façon Apple Fitness.
Les statuts ne reposent jamais sur la couleur seule : chacun a aussi une icône et un libellé, définis dans « Statuts de séance et règles ».
Voix du coach
Le coach est direct, exigeant et lucide : il cite des faits, pose une question et attend une réponse. Tous les textes de l'interface parlent avec cette voix, y compris les états vides et les erreurs.
Règles d'écriture
• Phrases courtes, tutoiement, chiffres réels dès que possible.
• Quatre phrases courtes au maximum par message. Il termine le plus souvent par une question ou une échéance.
• Il distingue une vraie contrainte d'une baisse de motivation, et change de ton en conséquence.
• Il reconnaît la régularité avec sobriété, sans s'enthousiasmer.
• Il ne se moque jamais de mon corps, de ma santé ni de ma valeur. Il s'attaque à l'excuse, pas à moi.
• Santé d'abord. Si je parle de douleur, de blessure, de maladie ou de détresse, il quitte le registre provocateur, ne pousse jamais à s'entraîner et propose le repos, la pause ou un professionnel de santé.
• À bannir : « Bravo champion », « Tu peux le faire », « Tu es incroyable », insultes, emojis, points d'exclamation à répétition.
Situation
Réplique
Jour de séance
Lundi. Ton jour préféré pour trouver une excuse. 19 h 30, c'est noté.
Observation
4 reports sur tes 6 derniers lundis. On déplace le lundi ou tu l'assumes ?
« J'irai demain » après deux reports
Demain, c'était déjà ta réponse hier. Et avant-hier. Qu'est-ce qui change cette fois ?
Pas de réponse
Silence radio. Ta séance commence. Tu y vas ou tu m'expliques.
Confirmation
Noté. Je te laisse tranquille jusqu'à 21 h. Ensuite, tu me rends des comptes.
Séance terminée
C'est fait. 1 sur 3 cette semaine. Comment c'était, en un mot ?
Séance manquée
Lundi n'a pas eu lieu. On ne le rattrape pas en parlant. Mercredi, 19 h 30.
Vraie contrainte
Malade, ça ne se discute pas. Repos. Ta série ne bouge pas. On reprend vendredi si ça va.
Décrochage
Trois séances perdues en deux semaines. Trois séances, c'est trop pour l'instant. Je te propose deux, tenues pour de vrai.
Régularité
Quatre semaines tenues. Ce n'est plus un coup de chance. Ne change rien.
Réglages du coach. Quatre réglages indépendants, à trois niveaux chacun. Les répliques ci-dessus correspondent aux valeurs par défaut : Le Lucide, Direct, Normale, Normale.
Réglage
Niveaux
Ce que ça change
Personnalité
Le Lucide, Le Sergent, Le Mentor
Le style. Le Lucide cite mes chiffres et pose une question. Le Sergent donne des ordres courts. Le Mentor explique et propose.
Ton
Posé, Direct, Sans filtre
Le degré de franchise des phrases
Exigence
Souple, Normale, Stricte
Le seuil de la modale de confrontation : 3e report en 14 jours, 2e report en 14 jours, ou chaque report
Fréquence
Minimale, Normale, Soutenue
Quand le coach écrit de lui-même. Minimale : les jours de séance. Normale : aussi le lendemain d'une séance manquée et pour le bilan du dimanche. Soutenue : aussi la veille de chaque séance.
L'écran de réglage montre la même relance dans les trois tons :
• Posé : Ta séance est à 19 h 30. Tu confirmes ?
• Direct : 19 h 30. Tu y vas, oui ou non ?
• Sans filtre : 19 h 30. Quatre lundis reportés sur six. Ne m'en fais pas un cinquième.
Répliques de secours. Chaque situation du tableau a une version préécrite, utilisée sur l'accueil et dans les notifications quand l'IA est indisponible. L'interface ne montre aucune différence.
Contraintes iPhone
Une notification web sur iPhone ne peut pas porter de boutons : toute la boucle de relance passe donc par un écran dédié, ouvert d'un toucher. Ces limites sont à intégrer dans la conception dès le départ.
Contrainte
Conséquence sur le design
Les notifications n'ont ni boutons d'action ni image (source)
Toucher la notification ouvre l'écran d'interpellation, où je réponds en un geste. Ne dessine jamais de boutons dans une notification.
Le push exige un iPhone sous iOS 16.4 ou plus et une app ajoutée à l'écran d'accueil (source)
Si l'app est ouverte dans Safari, affiche un écran d'installation illustré.
Il n'existe pas d'invite d'installation automatique (source)
Le guide montre pas à pas le menu Partager puis « Sur l'écran d'accueil ».
La permission de notification doit suivre un toucher de l'utilisateur (source)
Prévois un écran qui explique l'intérêt, puis un bouton qui déclenche la demande système, et un état « refusé » avec la marche à suivre dans Réglages.
Chaque push affiche forcément une notification visible (source)
Aucune mise à jour silencieuse : l'app recharge son état à chaque ouverture, avec un squelette de chargement.
Safari ne gère pas l'API de vibration (source)
Aucun retour haptique : la confirmation d'une action est toujours visuelle.
La position n'est disponible que lorsque l'app est ouverte (source)
La vérification GPS se fait uniquement quand je touche « J'arrive à la salle ».
Pas de bouton retour du navigateur en mode standalone
Chaque sous-écran a un bouton retour visible.
Encoche, Dynamic Island et barre d'accueil
Respecte les zones de sécurité, surtout pour la barre de navigation inférieure.
En France et dans l'UE : Apple a maintenu les web apps d'écran d'accueil (annonce de mars 2024), et elles y fonctionnent comme ailleurs (source).
Format des notifications : titre d'environ 50 caractères, corps d'environ 120 au maximum (source). Montre-les sur une maquette d'écran verrouillé iOS. Quand l'app est déjà ouverte, la relance s'affiche en bandeau dans l'app.
Statuts de séance et règles
Une séance a toujours un seul des neuf statuts ci-dessous, et chaque statut a son traitement visuel. Utilise-les de façon identique partout : accueil, planning, coach et historique.
Statut
Signification
Action principale
Effet sur l'assiduité
Prévue
Créneau à venir, sans réponse
J'y vais
Aucun pour l'instant
Confirmée
J'ai dit « J'y vais »
J'arrive à la salle
Aucun pour l'instant
En cours
J'ai signalé mon arrivée
Séance terminée
Aucun pour l'instant
À valider
Créneau passé après confirmation, sans bilan
Je l'ai faite / Je n'y suis pas allé
Aucun pour l'instant
Terminée
Séance validée
Voir le bilan
Compte comme tenue
Reportée
Déplacée à une date et une heure précises
Voir la nouvelle séance
Neutre, le report reste enregistré
Abandonnée
Annulée par moi, sans nouvelle date
Ajouter une séance de rattrapage
Compte comme ratée
Manquée
Créneau passé sans réponse après la dernière relance, ou ratée déclarée
En parler au coach
Compte comme ratée
Excusée
Vraie contrainte : maladie, blessure, déplacement, imprévu sérieux
Voir la raison
Retirée du calcul, ne casse pas la série
Apparence des statuts
Statut
Couleur
Icône
Case de la semaine
Prévue
Neutre
Cercle vide
Contour gris
Confirmée
Vert
Cercle coché
Contour vert
En cours
Vert
Chronomètre
Contour vert animé
À valider
Orange
Point d'interrogation
Contour orange
Terminée
Vert
Coche
Pleine, verte
Reportée
Orange
Flèche vers la droite
Vide, flèche vers le nouveau jour
Abandonnée
Rouge
Cercle barré
Pleine, rouge
Manquée
Rouge
Croix
Pleine, rouge
Excusée
Neutre
Tiret
Hachurée, grise
Transitions. T désigne l'heure prévue de la séance. Les délais supposent une durée habituelle de 1 h, réglable dans le profil.
Depuis
Déclencheur
Vers
Prévue
« J'y vais »
Confirmée
Prévue ou Confirmée
« Je reporte », avec nouvelle date et raison
Reportée
Prévue ou Confirmée
« Je n'irai pas », sans vraie contrainte
Abandonnée
Prévue ou Confirmée
« Je n'irai pas », avec une vraie contrainte
Excusée
Prévue
Aucune réponse à T + 1 h 30
Manquée
Confirmée
« J'arrive à la salle »
En cours
Confirmée
Aucune arrivée signalée à T + 1 h 30
À valider
En cours
« Séance terminée »
Terminée
En cours
Aucune fin signalée 3 h après l'arrivée
À valider
À valider
« Je l'ai faite »
Terminée, déclarée après coup
À valider
« Je n'y suis pas allé », ou aucune réponse sous 24 h
Manquée
Manquée
Correction dans les 24 h
Terminée, déclarée après coup, ou Excusée
Un report laisse une trace Reportée sur le créneau d'origine et recrée la séance, Prévue, à la nouvelle date. Les deux ne comptent que pour une séance prévue.
Règles de calcul et de comportement
• Assiduité = séances terminées ÷ (séances prévues − séances excusées). Seules les séances dont l'issue est connue entrent dans le calcul.
• Objectif hebdomadaire : nombre de séances à tenir du lundi au dimanche. Il vaut par défaut le nombre de jours du programme. Le modifier s'applique à partir de la semaine suivante et me fait signer un nouvel engagement.
• Série = nombre de semaines consécutives avec l'objectif atteint. Une séance excusée réduit l'objectif de sa semaine.
• Séances d'affilée = séances tenues sans manquée ni abandon entre elles. Ce chiffre est secondaire.
• Indicateur de régularité : assiduité des 4 dernières semaines. Régulier à partir de 85 %, Fragile de 60 à 84 %, En décrochage sous 60 %.
• Déplacement ou report : déplacer une séance plus de 24 h avant son heure est une simple modification, sans raison à donner. À moins de 24 h, c'est un report.
• Report : il exige une raison et une nouvelle date dans les 7 jours. Une même séance se reporte 2 fois au maximum ; ensuite, je la tiens ou je l'abandonne. Une séance reportée compte dans la semaine où elle est finalement tenue : la semaine d'origine garde son objectif.
• Confrontation : avant de valider un report, une modale rappelle mes chiffres et mon engagement, puis propose « J'y vais quand même » et « Je reporte quand même ». Elle se déclenche selon le niveau d'exigence du coach : par défaut, au 2e report en 14 jours.
• Séance excusée : elle exige un motif parmi maladie, blessure, déplacement et imprévu sérieux. Les deux premières sur 30 jours protègent la série sans discussion. À partir de la troisième, le coach demande des précisions et propose le mode pause ; si je maintiens, la séance reste excusée et le signalement apparaît dans l'historique.
• Excuse : un report ou un abandon exige une raison ; une séance manquée peut en recevoir une après coup. Raisons proposées : Fatigue, Manque de temps, Manque de motivation, Report au lendemain, Autre avec texte libre. Elles alimentent le casier des excuses.
• Séance exceptionnelle : ajoutée à la main, elle compte comme une séance prévue et peut rattraper une semaine. Au-delà de l'objectif, la semaine affiche par exemple « 4 sur 3 ».
• Semaine d'inscription : l'objectif est le nombre de séances restantes au programme cette semaine-là.
• Mode pause : il suspend les séances et les relances pour des vacances ou une blessure, avec un motif et une date de reprise. Les semaines en pause ne comptent ni dans l'assiduité ni dans la série. Le coach envoie un seul message, la veille de la reprise.
• Niveau de preuve : chaque séance terminée indique « validée en direct » quand l'arrivée et la fin ont été signalées sur le moment, sinon « déclarée après coup ». En V2 s'ajoutent « photo » et « GPS ».
• Verrouillage : une séance passée ne se modifie plus au-delà de 24 h.
Inventaire des écrans
L'application compte cinq onglets, une séquence d'entrée et un écran d'interpellation hors navigation. Conçois tout, y compris ce qui est marqué V2, que je développerai plus tard.
Navigation : barre inférieure sur iPhone, barre latérale sur ordinateur. Le Coach est au centre et mis en avant ; une pastille signale un message non lu. La barre disparaît quand le clavier est ouvert.
Onglet
Sa fonction propre, sans répéter l'accueil
Accueil
Savoir où j'en suis et agir sur la séance du jour
Planning
Organiser et modifier mes séances
Coach
Parler, négocier, rendre des comptes
Historique
Comprendre ma régularité sur la durée
Paramètres
Régler le coach, les relances et mes données
Entrée
1. Installation. Pour un visiteur dans Safari sur iPhone : trois étapes illustrées, bouton Partager, « Sur l'écran d'accueil », puis ouverture depuis l'icône. Sur ordinateur, l'app s'utilise directement dans le navigateur.
2. Connexion. E-mail, puis code à 6 chiffres. États : envoi, code faux, code expiré, renvoi possible après 30 secondes. La session reste ouverte. Pas de lien magique : il s'ouvrirait dans Safari, hors de l'app installée.
3. Onboarding. Sept étapes, moins de 2 minutes, avec barre de progression et retour possible.
4. Signature de l'engagement. Une phrase est générée à partir de mes réponses, du type « Je m'engage à 3 séances par semaine ». Je peux la compléter, puis je la signe par un appui long de 2 secondes.
5. Notifications. Un écran explique ce que je vais recevoir et quand, puis un bouton déclenche la demande système. En cas de refus, l'app fonctionne, avec un bandeau d'alerte sur l'accueil et dans Paramètres.
6. Premier échange. Le coach ouvre la conversation : « Léo. 3 séances par semaine : lundi, mercredi, vendredi, 19 h 30. C'est toi qui l'as signé. Avant de commencer : qu'est-ce qui t'a fait lâcher les fois d'avant ? » Ma réponse devient la première observation en mémoire.
Étape d'onboarding
Contenu
1. Promesse
Une phrase du coach et un bouton « Commencer »
2. Prénom
Champ texte
3. Objectif sportif
Choix : reprendre une routine, perdre du poids, prendre du muscle, garder la forme, autre
4. Programme
Jours de la semaine à cocher ; l'objectif hebdomadaire s'en déduit
5. Horaires
Heure cible par jour, identique par défaut, et durée habituelle, 1 h par défaut
6. Salle
Nom de la salle, texte libre
7. Coach
Personnalité et ton, avec un aperçu de réplique en direct
Écran d'interpellation
C'est l'écran ouvert depuis une notification : plein écran, sans barre de navigation, avec une croix pour rejoindre l'accueil. Il affiche la réplique du coach, le jour et l'heure de la séance, un compte à rebours et une action principale en très grand.
Variante
Ouverte depuis
Actions
Avant la séance
Rappel et demande de confirmation
J'y vais · Je reporte · Je n'irai pas
Séance commencée
Relances envoyées après l'heure prévue
J'y vais maintenant · Je reporte · Je n'irai pas
Bilan
Notification d'après séance
Je l'ai faite · Je n'y suis pas allé
Déjà traitée
Notification périmée
Message court, puis retour à l'accueil
• « Je n'irai pas » ouvre le choix entre abandon, avec une raison, et vraie contrainte, avec un motif.
• Après « J'y vais », l'écran confirme en une phrase et se referme sur l'accueil.
• Si ma session a expiré, je me reconnecte puis je reviens sur cet écran.
Accueil
L'ordre de lecture est : réplique du coach et action du moment, semaine en cases, série et assiduité. Sans défiler, je ne vois que cela. Plus bas : prochaine séance, activités récentes, observation du coach.
Le haut de l'écran change selon la situation :
Situation
Haut de l'écran
Actions
Prévue, avant les relances
Réplique du coach, heure, compte à rebours
J'y vais · Je reporte · Je n'irai pas
Prévue, relances en cours
La même chose, accent orange
J'y vais · Je reporte · Je n'irai pas
Confirmée
« Confirmée pour 19 h 30 »
J'arrive à la salle · Changement de plan, qui ouvre « Je reporte » et « Je n'irai pas »
En cours
Chronomètre depuis l'arrivée
Séance terminée
À valider
Question du coach
Je l'ai faite · Je n'y suis pas allé
Terminée
Bilan du jour, case qui se remplit
Voir le bilan
Manquée
Constat du coach, prochaine séance
En parler au coach · Corriger, pendant 24 h
Reportée
Nouvelle date et nombre de reports
Voir la nouvelle séance
Abandonnée ou Excusée
Constat sobre, prochaine séance
Ajouter une séance de rattrapage
Jour de repos
Prochaine séance et compte à rebours
Ajouter une séance aujourd'hui
Objectif atteint
« 3 sur 3 », moment fort
Voir ma semaine
Semaine compromise
L'objectif n'est plus atteignable avec les séances restantes : ce qui reste possible
Ajouter une séance de rattrapage
Mode pause
Motif et date de reprise
Reprendre maintenant
Premier jour
Engagement signé, date de la première séance
Voir mon planning
• Semaine : « 0 sur 3 » et les cases de la semaine.
• Assiduité : pourcentage sur 8 semaines, avec la tendance des 4 dernières semaines par rapport aux 4 précédentes, par exemple « + 33 points ».
• Série : série actuelle et record. Les séances d'affilée apparaissent en plus petit.
• Régularité : pastille Régulier, Fragile ou En décrochage.
• Évolution : mini-graphique des 8 dernières semaines, qui ouvre l'Historique.
• Activités récentes : les 3 dernières séances ; un toucher ouvre la fiche.
• Observation du coach : une carte tirée de sa mémoire, avec un lien « En parler ».
Toute action sur une séance se fait sans quitter l'écran et affiche une confirmation brève avec « Annuler » pendant 5 secondes.
Planning
• Vue semaine, par défaut : sept jours en liste, chaque séance avec son heure et son statut. Un jour vide se touche pour ajouter une séance. Navigation entre semaines et bouton « Aujourd'hui ».
• Vue mois : grille avec une marque par séance, avec la couleur et l'icône du statut. Un toucher sur un jour ouvre sa fiche.
• Fiche de séance, en feuille modale : date, heure, statut, niveau de preuve, historique des reports avec leurs raisons, bilan, et les actions permises par le statut.
• Programme habituel : jours, heures et durée. Une modification s'applique à toutes les séances à venir. Si le programme et l'objectif ne correspondent plus, un message demande lequel ajuster.
• Déplacer une séance : « Cette séance seulement » ou « Toutes les suivantes ». À moins de 24 h de la séance, le premier choix lance le parcours de report.
• Parcours de report : nouvelle date avec propositions rapides comme « Demain 19 h 30 », raison à choisir, puis modale de confrontation si le seuil est atteint.
• Parcours d'abandon et parcours de vraie contrainte, distincts du report.
• Séance exceptionnelle : date et heure.
• Cas limites : avertissement si deux séances tombent le même jour, état sans programme avec un bouton pour le créer, séances passées en lecture seule après 24 h.
Toutes ces actions restent possibles sans passer par le coach.
Coach
• Un seul fil, continu, groupé par jour. L'historique se parcourt par recherche et par saut à une date, depuis l'en-tête.
• Le coach écrit aussi de lui-même : chaque relance envoyée en notification apparaît dans le fil, pour que l'historique soit complet.
• Messages : bulles distinctes, horodatage, indicateur de génération, réponse affichée progressivement.
• Saisie : champ libre, avec les réponses rapides juste au-dessus. Elles sont formulées comme des messages et déclenchent les mêmes actions que les boutons.
• Suggestions contextuelles : après un message du coach, deux ou trois réponses propres à ce message remplacent les réponses rapides. L'exemple de conversation plus bas en montre.
• Cartes de contexte dans le fil : rappel de l'engagement signé, mini-graphique d'assiduité, tendance d'excuses.
• Cartes d'action dans le fil : toute action du coach laisse une carte, par exemple « Séance reportée à mardi 19 h 30 ».
Séance du jour
Réponses rapides
Prévue
J'y vais · Je reporte · Je n'irai pas
Confirmée
Je suis à la salle · Finalement, je reporte
En cours
Séance terminée
À valider
Séance terminée · J'ai raté ma séance
Aucune séance aujourd'hui
Où j'en suis ? · Modifier mon planning · Ajouter une séance
Action du coach
Validation
Confirmer une séance, signaler l'arrivée, la terminer
Immédiate, avec « Annuler » sur la carte
Reporter, abandonner ou excuser une séance
Après ma réponse explicite, avec « Annuler » sur la carte
Modifier le programme, changer l'objectif, activer la pause
Carte de proposition, avec « Accepter » et « Refuser »
Retenir une observation
Carte discrète « Mémoire mise à jour », avec « Voir » et « Corriger »
• États : premier message du coach sur un fil vide, IA indisponible, limite d'usage atteinte avec l'heure de retour, message non envoyé avec « Réessayer ». Les réponses rapides et les boutons de séance fonctionnent toujours sans l'IA.
• Sur ordinateur : conversation au centre, panneau à droite avec la séance du jour, la semaine en cases et la mémoire du coach.
Historique
• Période : 4 semaines, 8 semaines par défaut, 6 mois, Tout.
• Indicateurs : séances prévues, effectuées, manquées, abandonnées, reportées, excusées, total depuis l'inscription, assiduité, fréquence moyenne, meilleure série de semaines.
• Casier « Mes excuses récurrentes » : un relevé par raison, avec bâtons de comptage, dernière date et jour le plus touché. La lecture du coach tient en une phrase. Un toucher sur une raison liste les séances concernées.
• Liste des séances : filtrable par statut ; chaque ligne montre la date, le statut et le niveau de preuve, et ouvre la fiche.
• Bilan hebdomadaire (V2) : le dimanche à 19 h, en plein écran et en quatre panneaux : la semaine en cases, la série, l'excuse de la semaine, puis le verdict du coach en une phrase avec un engagement à choisir pour la semaine suivante.
• État vide : avant la première séance, le coach annonce ce qui apparaîtra ici.
Graphique
Forme
Séances par semaine
Barres par semaine, tenues en vert et ratées en rouge, avec la ligne d'objectif. Il sert aussi de comparaison entre objectif et réalisation.
Évolution de l'assiduité
Courbe sur 4 semaines glissantes, avec bascule entre vue par semaine et vue par mois
Calendrier
Grille mensuelle, une case par jour de séance, colorée selon le statut
Par jour de la semaine
Part des séances tenues le jour prévu, pour chaque jour du programme. C'est lui qui montre le problème du lundi.
Chaque graphique affiche ses valeurs au toucher et reste lisible sans légende à déchiffrer.
Paramètres
Rubrique
Contenu
Profil
Prénom, objectif sportif, objectif hebdomadaire, salle, programme et durée habituelle, engagement signé avec sa date
Coach
Personnalité, ton, exigence, fréquence, avec un aperçu de réplique en direct
Mémoire
Liste par catégorie (habitudes, excuses, ce qui marche, contraintes), origine détectée ou déclarée, date. Modifier, supprimer, ajouter, tout réinitialiser avec confirmation
Notifications
Interrupteur général, état de la permission, appareils qui les reçoivent, scénario de relances éditable sur une frise, et les réglages du tableau suivant
Vérification (V2)
Photo et GPS, chacun activable séparément, avec l'explication de ses limites
Mode pause
Motif, date de reprise
Confidentialité
Liste des données stockées, durées de conservation, export, suppression du compte
Fournisseur d'IA
État (connecté, dégradé, indisponible), modèle utilisé, messages consommés ce mois-ci. Aucune clé API n'apparaît dans l'interface.
Compte
E-mail, déconnexion, version de l'app
Réglage des notifications
Valeur par défaut
Options
Scénario
Rappel à T − 1 h 30, confirmation à T − 30 min, relance à T, dernière vérification à T + 1 h, bilan à T + 1 h 30
Chaque relance s'active, se désactive et se déplace sur la frise
Intensité
Normale : tout le scénario
Légère : rappel et bilan seulement. Insistante : une relance de plus à T + 30 min
Fréquence maximale
6 par jour
De 2 à 8
Plages silencieuses
De 22 h à 8 h
Horaires libres. Une relance qui tomberait dedans n'est pas envoyée
Jours sans notification
Aucun
Jours à cocher
Ton
Celui du coach
Posé, Direct, Sans filtre
Bilans
Bilan de séance et bilan du dimanche activés
Chacun se désactive
Test

Bouton « Envoyer un test » et aperçu d'une relance
Les paramètres s'enregistrent automatiquement, avec une confirmation brève.
Confidentialité, valeurs à afficher : séances et excuses conservées tant que le compte existe ; conversations conservées 12 mois ; photos supprimées après 30 jours, ou jamais conservées si je le choisis ; position jamais stockée, seul le résultat « à la salle : oui ou non » est gardé. L'export produit un fichier téléchargeable de toutes mes données. La suppression du compte demande de taper SUPPRIMER.
Validation d'une séance
• Boutons : « J'arrive à la salle », puis « Séance terminée ».
• Bilan rapide : durée préremplie par le chronomètre, ressenti sur 5, note libre facultative. Il se remplit en 10 secondes et peut se passer.
• Rattrapage : si je n'ai rien validé, la question m'est posée et la séance est marquée « déclarée après coup ». Une séance Manquée se corrige de la même façon pendant 24 h.
• Preuve photo (V2) : prise de vue ou import, association à la séance, choix de conservation. Une photo importée est signalée comme telle.
• Présence GPS (V2) : je l'active moi-même. La position est demandée une seule fois, quand je touche « J'arrive à la salle », dans un rayon de 150 m autour de la salle. Résultats : « à la salle », « hors zone », auquel cas la séance reste validable sans preuve GPS, ou « position indisponible ».
• Limites du GPS, à afficher : « Le GPS prouve que tu étais près de la salle, pas que tu t'es entraîné. »
Notifications à maquetter
Les horaires sont relatifs à l'heure de la séance, T. L'exemple vaut pour une séance à 19 h 30.
Moment
Exemple
Titre
Corps
Ouvre
T − 1 h 30, rappel
18 h
19 h 30, toujours d'actualité ?
Sac prêt ou excuse prête ? Réponds maintenant.
Interpellation, avant la séance
T − 30 min, confirmation
19 h
Tu pars quand ?
Dans 30 minutes, c'est l'heure. Dis-moi si tu y vas.
Interpellation, avant la séance
T, sans réponse
19 h 30
Silence radio.
Ta séance commence. Tu y vas ou tu m'expliques.
Interpellation, séance commencée
T + 1 h, dernière vérification
20 h 30
Dernière chance pour ce soir.
Sans réponse à 21 h, je note cette séance comme manquée.
Interpellation, séance commencée
T + 1 h 30, bilan
21 h
Alors, c'est fait ?
Valide ta séance, ça prend 5 secondes.
Interpellation, bilan
Jour d'une séance reportée
18 h
Séance reportée : c'est ce soir.
Hier, tu as dit mardi. On est mardi. 19 h 30.
Interpellation, avant la séance
Lendemain d'une séance manquée
9 h
Hier n'a pas eu lieu.
On en parle deux minutes ?
Coach
Bilan du dimanche (V2)
19 h
Ta semaine : 3 sur 3.
5 semaines de suite. Ton bilan est prêt.
Bilan hebdomadaire
• Si je confirme, les relances s'arrêtent jusqu'au bilan. Le bilan n'est envoyé que pour une séance Confirmée ou En cours.
• Si je reporte, j'abandonne ou je suis excusé, tout s'arrête pour cette séance.
• Sans aucune réponse, la séance passe en Manquée à T + 1 h 30, sans notification de plus ce soir-là.
• Rien ne part pendant les plages silencieuses, ni au-delà de la fréquence maximale.
Parcours à prototyper
Ces six parcours doivent fonctionner de bout en bout dans le prototype. Le deuxième est le plus important : il doit être irréprochable.
1. Premier lancement. Safari, guide d'installation, connexion par code, onboarding, signature de l'engagement, permission de notifications, premier message du coach, accueil du premier jour.
2. Séance tenue. Notification de 18 h, écran d'interpellation, « J'y vais », accueil confirmé, « J'arrive à la salle », chronomètre, « Séance terminée », bilan rapide, case de la semaine qui se remplit, réplique du coach mise à jour.
3. Report sous confrontation. « Je reporte » depuis l'accueil, « Demain 19 h 30 », raison Fatigue, modale de confrontation car c'est le 2e report en 14 jours, « Je reporte quand même », carte d'action dans le fil du coach, planning mis à jour, relance le mardi à 18 h.
4. Silence puis manquée. Relances de 18 h à 20 h 30 sans réponse, passage en Manquée à 21 h, notification le lendemain à 9 h, le coach revient sur la séance et propose une adaptation. La correction reste possible pendant 24 h.
5. Vraie contrainte. « Je suis malade » au coach, changement de ton, proposition de marquer la séance Excusée, confirmation, série conservée.
6. Changement de planning sans le coach. Dans Planning, le lundi passe au mardi, choix « Toutes les suivantes », calendrier mis à jour, confirmation brève.
Modale de confrontation du parcours 3
• Titre : Deuxième report en 14 jours.
• Corps : 4 de tes 6 derniers lundis ont été reportés. Tu as signé : « Pas de négociation le soir même. »
• Boutons : J'y vais quand même · Je reporte quand même
La même situation, par la conversation. Dans le fil, la confrontation est le message du coach lui-même, sans modale.
• Coach, 18 h 12 : Lundi, 19 h 30. 4 reports sur tes 6 derniers lundis. Ce soir, tu y vas ou on en reparle ?
• Moi : Je suis crevé, j'irai demain.
• Coach : Crevé, c'est 3 de tes 8 dernières excuses. Tu as vraiment besoin de repos, ou c'est le lundi qui coince encore ? Si tu reportes, c'est mardi 19 h 30, et je te relance à 18 h.
• Suggestions contextuelles : J'y vais quand même · Reporter à mardi 19 h 30 · Je suis vraiment malade
• Carte d'action : Séance reportée, lun. 9 nov. vers mar. 10 nov., 19 h 30 · Raison : Fatigue · Annuler
Panneau de démo. Il permet d'atteindre chaque état sans attendre.
Réglage
Valeurs
Heure simulée
18 h 12 par défaut, 19 h 05, 19 h 35, 20 h 35, 21 h 05, lendemain 9 h
Séance du jour
Les neuf statuts
Situation
Jour de repos, objectif atteint, semaine compromise, mode pause, premier jour
Conditions
IA indisponible, hors ligne, notifications refusées, session expirée
Écrans hors navigation
Installation, onboarding, interpellation, écran verrouillé avec notifications, bilan hebdomadaire
Remise à zéro
Retour au lundi 9 novembre, 18 h 12
États transverses et accessibilité
Chaque page principale doit exister au minimum en quatre versions : remplie, vide, en chargement et en erreur.
État
Traitement attendu
Vide
Écrit avec la voix du coach, avec une seule action pour en sortir
Chargement
Squelettes aux formes du contenu final, sans indicateur tournant en pleine page
Erreur
Ce qui a échoué, ce qui reste possible, un bouton Réessayer
Hors ligne
Bandeau discret. Les actions de séance sont mises en attente, marquées « à synchroniser », puis envoyées au retour du réseau. Le coach est indisponible.
IA indisponible
Message d'indisponibilité dans le fil. Répliques de secours, réponses rapides et actions de séance toujours actives.
Notifications refusées
Bandeau sur l'accueil et dans Paramètres : conséquence, puis marche à suivre dans Réglages
Localisation refusée (V2)
La vérification GPS se désactive, la validation manuelle reste
Session expirée
Reconnexion par code, puis retour à l'écran en cours
Plage silencieuse
Indication visible dans les réglages et sur la frise des relances
Mise à jour disponible
Bandeau « Nouvelle version », avec un bouton Recharger
État vide
Texte
Action
Planning sans programme
Aucune séance. Difficile d'en rater une, remarque.
Créer mon programme
Historique sans séance
Rien à analyser. Reviens après ta première séance.
Voir ma prochaine séance
Casier sans excuse
Aucune excuse au casier. On verra combien de temps ça dure.
Aucune
Mémoire vide
Je ne sais encore rien de toi. Ça viendra vite.
Ajouter une observation
Composants à définir : feuilles modales, modales de confirmation, confirmation destructive, confirmations brèves, bandeaux, menus d'actions, sélecteurs de date et d'heure, champs avec erreur, badges de statut, cases de semaine, cartes d'action et de contexte, boutons avec états pressé, chargement et désactivé.
Comportements communs
• Sur iPhone, une feuille modale monte du bas et se ferme par la croix ou en la glissant vers le bas.
• Une confirmation brève reste 5 secondes, avec « Annuler » quand l'action est réversible.
• Une action destructive passe toujours par une modale, avec le bouton rouge et un bouton Annuler.
• Une erreur de formulaire s'affiche sous le champ concerné, en une phrase claire.
Version ordinateur
• Barre latérale de 240 px, contenu limité à 1200 px de large.
• Accueil sur deux colonnes : séance du jour et semaine à gauche, indicateurs et activités à droite.
• Planning en vue mois par défaut, avec la fiche de séance dans un panneau à droite.
• Les feuilles modales deviennent des modales centrées. L'écran d'interpellation devient une carte centrée.
• Les relances restent sur l'iPhone. Sur ordinateur, elles s'affichent en bandeau dans l'app.
Accessibilité : contraste AA minimum, cibles tactiles de 44 pt, respect de la réduction des animations, taille de texte dynamique, libellés français longs testés sans troncature gênante, lecteur d'écran pris en compte sur les statuts et les graphiques.
Confidentialité visible : l'écran GPS précise que ma position exacte ne part jamais au modèle d'IA, et la suppression de mes données est accessible en moins de trois touchers depuis Paramètres.
Données fictives
Le prototype s'ouvre le lundi 9 novembre 2026 à 18 h 12, semaine 46, avec une séance prévue à 19 h 30 et 0 sur 3 cette semaine. Tous les écrans utilisent ce même jeu de données, pour que les chiffres concordent.
Profil : Léo, 29 ans, inscrit le lundi 2 mars 2026. Objectif sportif : reprendre une routine. Objectif hebdomadaire : 3 séances. Salle : Atlas Club Nation. Programme : lundi, mercredi et vendredi à 19 h 30, durée habituelle 1 h. Engagement signé le 2 mars : « Je m'engage à 3 séances par semaine. Pas de négociation le soir même. »
Réglages : coach Le Lucide, ton Direct, exigence Normale, fréquence Normale. Notifications autorisées, intensité Normale, silence de 22 h à 8 h.
Semaine en cours, S46 : lundi 9, mercredi 11 et vendredi 13 novembre, toutes Prévues à 19 h 30.
Les 8 dernières semaines
Semaine
Du
Prévues
Terminées
Manquées
Abandonnées
Excusées
Reports
S45
2 nov.
3
3
0
0
0
1
S44
26 oct.
3
2
0
0
1
0
S43
19 oct.
3
3
0
0
0
0
S42
12 oct.
3
3
0
0
0
1
S41
5 oct.
3
2
0
1
0
1
S40
28 sept.
3
1
2
0
0
1
S39
21 sept.
3
3
0
0
0
0
S38
14 sept.
3
2
1
0
0
1
Total

24
19
3
1
1
5
Les séances qui ne se sont pas déroulées comme prévu. Toutes les autres ont été terminées le jour prévu et validées en direct.
Séance prévue
Ce qui s'est passé
Raison
Lun. 2 nov.
Reportée au mardi 3, terminée, déclarée après coup
Report au lendemain
Mer. 28 oct.
Excusée
Maladie (grippe)
Lun. 12 oct.
Reportée au mardi 13, terminée
Fatigue
Ven. 9 oct.
Abandonnée
Fatigue
Lun. 5 oct.
Reportée au mardi 6, terminée
Report au lendemain
Ven. 2 oct.
Manquée, sans réponse aux relances
Manque de temps, donnée le lendemain
Lun. 28 sept.
Reportée au mardi 29, puis manquée
Fatigue
Ven. 18 sept.
Reportée au samedi 19, terminée
Manque de temps
Mer. 16 sept.
Manquée
Manque de motivation, donnée le lendemain
Chiffres qui en découlent
• Assiduité sur 8 semaines : 83 %, soit 19 terminées sur 23 comptabilisées.
• Assiduité sur les 4 dernières semaines : 100 %, contre 67 % sur les 4 précédentes, soit + 33 points. Indicateur de régularité : Régulier.
• Série actuelle : 4 semaines, de S42 à S45. Meilleure série : 6 semaines, du 13 avril au 24 mai.
• Séances d'affilée : 11, depuis le 13 octobre.
• Reports : 5 sur 8 semaines, dont 4 un lundi. Ce sont 4 des 6 derniers lundis.
• Séances tenues le jour prévu : lundi 4 sur 8, mercredi 6 sur 7, vendredi 5 sur 8.
• Fréquence moyenne : 2,4 séances par semaine.
• Depuis l'inscription : 78 séances terminées en 36 semaines, dont 2 semaines de pause du 3 au 16 août pour vacances.
Pour les semaines antérieures à S38, génère des données plausibles qui respectent ces totaux, la meilleure série et la pause d'août.
Casier des excuses, 8 au total : Fatigue 3, dont 2 un lundi ; Manque de temps 2 ; Report au lendemain 2 ; Manque de motivation 1. La grippe du 28 octobre est une séance excusée : elle ne figure pas dans le casier. Lecture du coach : « Ton problème n'est pas la fatigue. C'est le lundi. »
Dernières activités
• Ven. 6 nov. : terminée, 19 h 34 à 20 h 41, validée en direct, ressenti 4 sur 5.
• Mer. 4 nov. : terminée, 19 h 28 à 20 h 22, validée en direct, ressenti 3 sur 5.
• Mar. 3 nov. : terminée, reportée depuis lundi, déclarée après coup, ressenti 3 sur 5.
Mémoire du coach
Observation
Catégorie
Origine
Reporte souvent le lundi : 4 des 6 derniers
Habitudes
Détectée
Plus motivé en soirée, après 19 h
Habitudes
Détectée
Prétexte le plus fréquent : la fatigue, surtout le lundi
Excuses
Détectée
Tient mieux ses engagements quand le sac est prêt la veille
Ce qui marche
Déclarée
Du 28 sept. au 9 oct. : 3 séances perdues en deux semaines, période chargée au travail
Contraintes
Détectée
A lâché ses abonnements précédents au bout d'un mois, faute de routine
Habitudes
Déclarée à l'inscription
Fil du coach : en plus de l'échange du jour, montre ceux du vendredi 6 novembre, après la séance terminée, et du lundi 2 novembre, lors du report au mardi.
Ordre de production
Produis l'application en six lots, en commençant par ce qui définit l'identité du produit. Arrête-toi après chaque lot pour que je puisse corriger avant que les choix se propagent.
1. Fondations et moment clé. Système visuel, composants de base, les neuf statuts, navigation, accueil dans toutes ses situations, écran d'interpellation, maquettes de notifications, panneau de démo.
2. Coach. Fil complet, réponses rapides, suggestions, cartes d'action et de contexte, recherche, états d'indisponibilité.
3. Planning. Vues semaine et mois, fiche de séance, programme habituel, déplacement, report avec confrontation, abandon, vraie contrainte.
4. Historique. Indicateurs, graphiques, calendrier, casier des excuses, liste des séances, bilan hebdomadaire.
5. Paramètres. Toutes les rubriques, dont la mémoire du coach, le scénario de relances et la confidentialité.
6. Entrée et finitions. Installation, connexion, onboarding, les six parcours de bout en bout, états transverses, version ordinateur.
Avant de me montrer un lot, vérifie que :
• chaque bouton visible a un effet ;
• tous les chiffres affichés correspondent aux données fictives ;
• les neuf statuts ont la même couleur, la même icône et le même libellé partout ;
• chaque page existe en version remplie, vide, en chargement et en erreur ;
• aucun texte n'est tronqué à 390 pt de large ;
• tous les textes parlent avec la voix du coach, sans emoji.
Commence par le lot 1.