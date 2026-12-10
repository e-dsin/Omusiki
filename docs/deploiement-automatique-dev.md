# Déploiement automatique de `dev`

Le workflow `.github/workflows/deploy-dev.yml` cible les services **en production** : l'API `api.omusiki.com`, le site Firebase `o-musiki-ca0ed` et le CMS Firebase `o-musiki-ca0ed-cms`. Un push sur `dev` publiera les composants concernés ; protéger cette branche en conséquence. Un lancement manuel depuis `dev` déploie les trois composants.

## Sélection des composants

- `apps/api/`, `apps/functions/`, `packages/db/` ou `deploy/vps/` : backend VPS.
- `apps/web/` : site web Firebase ; `apps/cms/` : CMS Firebase.
- `packages/types/`, `package.json`, `package-lock.json` ou le workflow lui-même : les trois composants. `firebase.json`, `.firebaserc` et le contrôle Firebase : les deux sites.
- Les changements du mobile ou de documentation seuls ne publient pas ces services. Les applications mobiles ne sont pas déployées par ce workflow.

La comparaison porte sur le dernier workflow réussi sur `dev`, pour reprendre les changements d'un déploiement échoué ou d'un push en attente remplacé. Sans référence fiable, les trois composants sont sélectionnés. Si le backend et un client sont modifiés ensemble, le client attend la réussite du backend.

## Configuration GitHub requise

Dans les paramètres du dépôt GitHub, créer ces **secrets Actions** :

| Secret | Contenu |
| --- | --- |
| `VPS_SSH_PRIVATE_KEY` | Clé privée dédiée au déploiement, autorisée pour `ubuntu@13.50.225.251`. Ce compte doit pouvoir exécuter `sudo -n docker`. L'accès à Docker avec sudo donne des privilèges élevés : restreindre et protéger cette clé. |
| `VPS_KNOWN_HOSTS` | Ligne(s) `known_hosts` vérifiées pour `13.50.225.251`, afin de contrôler l'identité SSH du serveur. Vérifier l'empreinte par un canal indépendant avant de l'enregistrer. |
| `FIREBASE_SERVICE_ACCOUNT` | Contenu JSON d'un compte de service destiné à la CI pour le projet `o-musiki-ca0ed`. Donner les droits nécessaires à Firebase Hosting, notamment `roles/firebasehosting.admin` et `roles/serviceusage.apiKeysViewer`. Ne pas committer ce fichier. |

Créer aussi ces **variables Actions** avec la configuration publique de l'application Firebase :

- `FIREBASE_WEB_API_KEY`
- `FIREBASE_AUTH_DOMAIN`
- `FIREBASE_WEB_APP_ID`

Les configurations web et CMS déjà fournies sont identiques. Ces trois valeurs correspondent aux champs `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN` et `VITE_FIREBASE_APP_ID` des fichiers locaux de l'application web. Elles sont intégrées au code client public : n'y mettre aucune clé privée. Le projet et l'API sont fixés à `o-musiki-ca0ed` et `https://api.omusiki.com`.

Les secrets ne sont pas fournis ni installés par ce dépôt. Le compte de service Firebase Admin actuellement utilisé par le backend dispose des permissions Hosting vérifiées, mais la permission `serviceusage.apiKeys.list` n'a pas été accordée lors du contrôle. Préférer un compte de service distinct pour la CI avec les rôles indiqués. Les secrets sont chargés sur le runner uniquement pendant le travail concerné. Ne pas les afficher dans les logs ni les committer.

## Fonctionnement du VPS

Le code versionné est transféré dans `~/omusiki-releases/`, sans fichiers `.env` du dépôt. Le workflow réutilise les fichiers privés existants dans `~/omusiki-backend/deploy-vps/` et le réseau PostgreSQL existant. Il construit une image liée au commit, compare le schéma réel au schéma Prisma, puis remplace uniquement l'API et les fonctions. La base, son volume et le proxy Caddy ne sont ni remplacés ni réinitialisés.

La comparaison Prisma est en lecture seule. En cas de différence de schéma, le déploiement s'arrête **sans appliquer de migration ni faire de seed**. Préparer et valider séparément une migration adaptée et une sauvegarde avant de modifier une base contenant des données. Le dépôt n'a actuellement pas de migrations Prisma versionnées.

Après remplacement des services, le script vérifie leur état et les endpoints internes ; s'ils échouent, il tente de restaurer les images précédentes. Un contrôle HTTPS public est ensuite effectué depuis GitHub Actions. S'il échoue après la validation interne, le workflow est en échec et nécessite une vérification ; il ne déclenche pas de restauration automatique. Surveiller également l'espace disque des versions et images conservées sur le VPS.

## Activation et suivi

Configurer les secrets et variables, puis inclure les fichiers de configuration Firebase, du VPS et du workflow dans un commit sur `dev`. Le premier lancement, sans déploiement précédent réussi, sélectionnera les trois composants. Aucun push ni déploiement n'est effectué lors de la rédaction de ce guide.

Consulter l'onglet **Actions** du dépôt après chaque push. En cas d'échec, corriger le problème et relancer depuis `dev` ; un lancement manuel redéploie les trois composants. Ne pas utiliser ce workflow pour appliquer un changement de schéma en forçant une perte de données.
