# THE EAT FOOD

Site de commande de repas pour THE EAT FOOD à Cotonou. Frontend React/Vite, backend Cloudflare Workers et base de données Cloudflare D1.

## Développement

```sh
npm install
npm run dev
```

Pour démarrer l’API Worker avec les assets, créer d’abord une base D1 locale :

```sh
npm run db:local
npm run worker:dev
```

Copier `.dev.vars.example` vers `.dev.vars`, puis renseigner les clés de test FedaPay. Les clés ne doivent jamais être ajoutées au dépôt.

## Déploiement Cloudflare

1. Installer les dépendances (`npm install`) et se connecter avec `npx wrangler login`.
2. Créer la base distante avec `npx wrangler d1 create the-eat-food`, puis remplacer `d1_databases[0].database_id` dans `wrangler.jsonc` par l’identifiant renvoyé.
3. Initialiser le schéma : `npm run db:remote`.
4. Ajouter les clés FedaPay depuis le terminal :

   ```sh
   npx wrangler secret put FEDAPAY_SECRET_KEY
   npx wrangler secret put FEDAPAY_WEBHOOK_SECRET
   ```

5. Garder `FEDAPAY_ENV` sur `sandbox` pour les essais. Après validation du compte marchand FedaPay, régler `FEDAPAY_ENV` sur `live` dans les variables Cloudflare et utiliser la clé API live ainsi que le secret du webhook live.
6. Déployer avec `npm run deploy`.
7. Dans FedaPay, déclarer le webhook HTTPS `https://<adresse-du-worker>/api/webhooks/fedapay` pour les événements de transaction.

Les assets de `dist/` sont servis avec l’API par le même Worker. Les routes frontend utilisent des URL hash pour fonctionner sur le domaine Workers et depuis un sous-chemin. Les demandes ne peuvent pas être envoyées depuis un fichier HTML local : il faut utiliser le site hébergé.

## Endpoints

- `POST /api/orders` : recalcule les prix depuis le catalogue serveur, enregistre la commande puis crée une transaction FedaPay en XOF.
- `GET /api/orders/:id/status` : vérifie le statut auprès de FedaPay avant de confirmer la commande.
- `POST /api/webhooks/fedapay` : vérifie la signature FedaPay et met à jour le statut de paiement.
- `POST /api/contact`, `/api/event-quotes`, `/api/driver-applications`, `/api/driver-access-requests`, `/api/newsletter` : enregistre les demandes dans D1.

Les formulaires et commandes sont conservés dans les tables D1 et n’ont pas de route de lecture publique. Les candidatures livreur contiennent une date de naissance et les coordonnées d’une personne de confiance ; limite l’accès à la base aux personnes chargées du recrutement et applique une durée de conservation conforme aux règles de l’entreprise. L’espace livreur actuel permet de demander une activation ; il ne gère pas encore de comptes ni de connexion.

Les commandes ne sont confirmées qu’après vérification côté serveur. Le retour navigateur seul n’est jamais considéré comme preuve de paiement.
