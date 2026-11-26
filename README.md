# THE EAT FOOD

Site vitrine et maquette frontend de commande pour THE EAT FOOD à Cotonou. Projet React construit avec Vite.

## Développement local

```sh
npm install
npm run dev
```

Pour produire les fichiers statiques :

```sh
npm run build
npm run preview
```

La version à publier est générée dans `dist/`.

## Déploiement sur Cloudflare Pages

Créer un projet Pages depuis le dépôt GitHub privé, puis configurer :

- Commande de build : `npm run build`
- Répertoire de sortie : `dist`

Chaque push sur la branche configurée déclenchera un déploiement et Cloudflare fournira un lien public à partager au client. Le code source du dépôt restera privé.

## Fonctionnalités

- Accueil, catalogue, zones de livraison, événements, contact, espace livreur et confidentialité.
- Navigation par URL avec hash, compatible avec les sous-chemins et l'ouverture du fichier HTML sur mobile.
- Panier conservé dans `localStorage` lorsque le navigateur l'autorise.

Les commandes et formulaires sont des démonstrations frontend : aucun paiement ni envoi de données n'est effectué. Les photos et polices chargées depuis des services externes nécessitent une connexion Internet.
