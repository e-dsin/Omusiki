#!/usr/bin/env bash
set -Eeuo pipefail

release_id=${1:-}
if [[ ! "$release_id" =~ ^[a-f0-9]{40}-[0-9]+-[0-9]+$ ]]; then
  echo "Identifiant de version invalide." >&2
  exit 1
fi
release="$HOME/omusiki-releases/$release_id"
shared="$HOME/omusiki-backend/deploy-vps"
deployment="$release/deploy/vps"
image="omusiki-backend:${release_id%%-*}"
for f in .env api.env functions.env; do
  test -f "$shared/$f" || { echo "Configuration serveur manquante : $f" >&2; exit 1; }
done
test -f "$deployment/compose.yaml" || { echo "Version transférée incomplète." >&2; exit 1; }
exec 9>"$HOME/omusiki-deploy.lock"
flock -n 9 || { echo "Un autre déploiement est en cours." >&2; exit 1; }

for f in api.env functions.env; do
  test ! -e "$deployment/$f" && test ! -L "$deployment/$f" || { echo "Fichier de configuration inattendu : $f" >&2; exit 1; }
  ln -s "$shared/$f" "$deployment/$f"
done
cd "$release"
compose() {
  sudo -n env COMPOSE_IGNORE_ORPHANS=true OMUSIKI_IMAGE="$1" docker compose --env-file "$shared/.env" -f "$deployment/compose.yaml" "${@:2}"
}
sudo -n docker inspect omusiki-backend-db-1 >/dev/null
previous_api=$(sudo -n docker inspect --format '{{.Image}}' omusiki-backend-api-1)
previous_functions=$(sudo -n docker inspect --format '{{.Image}}' omusiki-backend-functions-1)
compose "$image" config --quiet
compose "$image" build api

prisma() {
  compose "$image" run -T --rm --no-deps api ./node_modules/.bin/prisma "$@" --schema /app/packages/db/prisma/schema.prisma
}

# A backup is mandatory before Prisma can modify the database, including baseline metadata.
umask 077
backup_dir="$HOME/omusiki-backups"
mkdir -p "$backup_dir"
chmod 700 "$backup_dir"
backup="$backup_dir/pre-migration-${release_id}.dump"
test ! -e "$backup" || { echo "La sauvegarde existe déjà : $backup" >&2; exit 1; }
if ! sudo -n docker exec omusiki-backend-db-1 sh -c 'exec pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc' > "$backup"; then
  rm -f "$backup"
  echo 'Sauvegarde impossible ; aucune migration appliquée.' >&2
  exit 1
fi
test -s "$backup" || { echo 'Sauvegarde vide ; aucune migration appliquée.' >&2; exit 1; }
sudo -n docker exec -i omusiki-backend-db-1 pg_restore --list < "$backup" >/dev/null
echo "Sauvegarde vérifiée : $backup"

# Baseline an existing database only if it already exactly matches the schema.
migration_table=$(printf '%s\n' "SELECT CASE WHEN to_regclass('public._prisma_migrations') IS NULL THEN 'absent' ELSE 'present' END;" |
  sudo -n docker exec -i omusiki-backend-db-1 sh -c 'exec psql -X -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB" -At')
if [[ "$migration_table" == absent ]]; then
  compose "$image" run -T --rm --no-deps api ./node_modules/.bin/prisma migrate diff \
    --from-schema-datasource /app/packages/db/prisma/schema.prisma \
    --to-schema-datamodel /app/packages/db/prisma/schema.prisma --exit-code
  prisma migrate resolve --applied 20261211000000_baseline
elif [[ "$migration_table" != present ]]; then
  echo 'Impossible de déterminer l’état des migrations.' >&2
  exit 1
fi

prisma migrate deploy
# Block application deployment if a schema edit was committed without a migration.
compose "$image" run -T --rm --no-deps api ./node_modules/.bin/prisma migrate diff \
  --from-schema-datasource /app/packages/db/prisma/schema.prisma \
  --to-schema-datamodel /app/packages/db/prisma/schema.prisma --exit-code

activated=0
rollback() {
  local status=$?
  trap - ERR
  if (( activated )); then
    echo "Déploiement interrompu : restauration des images précédentes." >&2
    compose "$previous_api" up -d --no-deps --no-build --pull never api || echo "Échec de restauration de l'API." >&2
    compose "$previous_functions" up -d --no-deps --no-build --pull never functions || echo "Échec de restauration des fonctions." >&2
  fi
  exit "$status"
}
trap rollback ERR
activated=1
compose "$image" up -d --no-deps --no-build --pull never api functions

ready=0
for _ in {1..45}; do
  api_health=$(sudo -n docker inspect --format '{{if .State.Health}}{{.State.Health.Status}}{{else}}none{{end}}' omusiki-backend-api-1 2>/dev/null || true)
  functions_state=$(sudo -n docker inspect --format '{{.State.Running}} {{.State.Restarting}}' omusiki-backend-functions-1 2>/dev/null || true)
  if [[ "$api_health" == healthy && "$functions_state" == "true false" ]]; then ready=1; break; fi
  sleep 2
done
(( ready )) || { echo "Les services ne sont pas prêts." >&2; false; }
compose "$image" exec -T api node -e 'Promise.all([fetch("http://127.0.0.1:3001/health"),fetch("http://127.0.0.1:3001/api/titles"),fetch("http://functions:3002/")]).then(([health,titles,functions])=>{if(!health.ok||!titles.ok||functions.status!==404)process.exit(1);console.log("API, catalogue et fonctions accessibles.")}).catch(()=>process.exit(1))'
trap - ERR
echo "Backend déployé : ${release_id%%-*}"
