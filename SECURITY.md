# Sécurité

## Signaler une faille

Ne pas ouvrir d'issue publique. Passer par le signalement privé de GitHub : onglet **Security → Report a vulnerability** du dépôt. Décrire la faille, comment la reproduire et son impact.

Sont particulièrement utiles : un accès aux données d'un autre compte (sécurité par ligne de Supabase), un contournement du quota ou des bornes du coach, une fuite de données de santé vers l'IA, un envoi de Web Push vers une adresse arbitraire.

## Ce que fait l'app

- Chaque table Supabase est protégée par une sécurité par ligne : un compte ne lit et n'écrit que ses propres données.
- La fonction `coach` vérifie l'utilisateur connecté, borne la taille de la requête et applique un quota journalier par compte. Douleur, blessure et maladie ne sont jamais envoyées à l'IA.
- Les adresses Web Push sont limitées aux services officiels en HTTPS.
- La vérification GPS et photo, facultative, reste sur l'appareil.
- Aucun secret dans le dépôt : clés NanoGPT, clé secrète Supabase, clé VAPID privée et secret du cron vivent dans des fichiers ignorés par git et dans les secrets Supabase (voir [docs/DEPLOIEMENT.md](docs/DEPLOIEMENT.md)).
