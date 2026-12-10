# Firebase Hosting : web et CMS

Le projet Firebase `o-musiki-ca0ed` utilise deux sites distincts :

| Cible | Site Hosting | Domaine prévu |
| --- | --- | --- |
| `web` | `o-musiki-ca0ed` | `omusiki.com` |
| `cms` | `o-musiki-ca0ed-cms` | `cms.omusiki.com` |

Les deux clients utilisent `https://api.omusiki.com`. Leurs routes sont réécrites vers leur `index.html` respectif. Les domaines personnalisés doivent être associés dans Firebase Hosting ; suivre les valeurs DNS fournies par Firebase. Ne pas modifier l'enregistrement `api.omusiki.com`, qui pointe vers le VPS.

## Configuration et contrôles

- Installer les dépendances avec `npm ci`, puis placer la configuration **publique Web** Firebase dans `apps/web/.env.production.local` et `apps/cms/.env.production.local` ou dans leurs fichiers `.env` locaux. Les fichiers `.local` et `.env` sont ignorés par Git. Les variables nécessaires sont `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_PROJECT_ID` et `VITE_FIREBASE_APP_ID`. Les variables `VITE_*` sont intégrées au code fourni aux navigateurs : ne jamais y placer une clé privée ou un secret serveur.
- `apps/web/.env.production` et `apps/cms/.env.production` définissent l'URL publique de l'API. Un hook Firebase vérifie les champs requis, le projet ciblé et l'URL, puis compile le client avant chaque déploiement Hosting. Les variables système `VITE_*` prennent priorité : s'assurer qu'elles ne contiennent pas d'anciennes valeurs.
- Ajouter les domaines utilisés aux domaines autorisés de Firebase Authentication et vérifier la configuration OAuth selon les fournisseurs activés.
- Vérifier que `https://api.omusiki.com/health` et le catalogue sont accessibles en HTTPS avant la publication. Au moment de la préparation, l'accès public à l'API était encore bloqué. Tester aussi CORS, l'authentification et les parcours métier sur un environnement de prévisualisation.
- Vérifier les destinations de retour Stripe et l'URL CMS côté API avant d'activer les fonctionnalités correspondantes. Les paiements et les webhooks nécessitent leur propre validation de sécurité.

## Déploiement, une fois autorisé

Les fichiers `firebase.json` et `.firebaserc` définissent les deux cibles. Les commandes ci-dessous publient sur les sites Firebase concernés :

```sh
OMUSIKI_NODE="$(command -v node)" firebase deploy --project o-musiki-ca0ed --only hosting:web
OMUSIKI_NODE="$(command -v node)" firebase deploy --project o-musiki-ca0ed --only hosting:cms
```

Avant de connecter `omusiki.com` et `cms.omusiki.com`, vérifier si ces domaines servent déjà un site et planifier leur bascule. La création ou l'association d'un domaine et la modification du DNS ne sont pas réalisées par ces fichiers. Pour préparer une prévisualisation, utiliser les canaux Firebase Hosting en tenant compte du fait qu'ils créent des URL accessibles à ceux qui les possèdent.

`OMUSIKI_NODE` indique explicitement le Node installé sur la machine : certaines versions autonomes de Firebase CLI fournissent un exécutable Node interne incompatible avec le hook ESM.
