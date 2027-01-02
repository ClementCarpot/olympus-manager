# 🏛️ Olympus Manager

Application communautaire dédiée à la guilde Olympus
sur Dofus Retro — serveur Boune.

🌐 **Site officiel : https://olympus-boune.fr**

## Fonctionnalités

- Tableau de bord
- Gestion des membres de la guilde
- Gestion des cotisations mensuelles
- Suivi de la trésorerie
- Historique financier
- Export CSV
- Calculateur de probabilités de drop
- Calculateur de rentabilité des donjons

## Sécurité et confidentialité

L'authentification repose sur le système officiel OAuth2
de Discord.

Les permissions demandées sont :
- identify
- guilds.members.read

Ces permissions permettent d'identifier le membre et
de vérifier ses rôles sur le serveur Discord Olympus.

L'application ne demande aucun mot de passe Discord
ou Ankama et n'accède pas aux messages privés.

Les fonctionnalités financières et administratives
sont réservées au Staff.

### Protections techniques

- Connexion HTTPS
- Cookies HttpOnly, Secure et SameSite
- Sessions signées à durée limitée
- Vérification des autorisations côté serveur
- Requêtes SQL paramétrées
- Validation des données entrantes
- Protection contre les requêtes intersites
- Limitation des requêtes côté reverse proxy
- Sauvegardes quotidiennes

## Technologies

- Next.js
- React
- Node.js
- PostgreSQL
- Nginx
- Discord OAuth2

## Transparence

Le code source est rendu public afin de permettre
aux membres de consulter le fonctionnement de
l'application.

Les secrets d'authentification, les données privées,
les sauvegardes et les configurations sensibles
ne sont pas publiés.

La publication du code ne constitue pas une garantie
absolue de sécurité.

## Version

**Version actuelle :** 0.19.3

## Avertissement

Olympus Manager est un projet communautaire indépendant,
non affilié à Ankama ou Discord.


## Nouveautes - V0.16 Alpha 3

- Gestion des defenses de percepteurs avec analyse OCR.
- Classements mensuels et validation par le staff.
- Creation et gestion des evenements de guilde.
- Publication automatique sur Discord.
- Synchronisation des inscriptions et liste d'attente.
- Illustrations personnalisees pour les evenements.
- Calendrier personnalise.
- Synchronisation acceleree entre Discord et le site.

### V0.19.3 — 2 janvier 2027

- Synchronisation des membres Discord
- Association des comptes aux fiches de cotisation
- Gestion des membres sans connexion préalable
- Gestion des personnages par le Staff
- Archivage automatique lors des départs Discord
- Réactivation automatique lors des retours
- Notifications de première connexion, départ et retour
- Retrait individuel des notifications
- Compteur des défenses de percepteurs à valider
- Participation aux événements depuis Discord sans connexion au site
- Conservation de l'historique financier

### V0.19.3 — 2 janvier 2027

- Gestion des personnages dans une fenêtre modale
- Amélioration de l'espacement des boutons d'action
- Défilement interne et conservation de la position du tableau
- Adaptation aux mobiles et aux deux thèmes
