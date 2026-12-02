#!/usr/bin/env bash
# Restore test of the backups (docs/spec.md: monthly, deploy/README.md "Tester la restauration"),
# run on each server, from its own repository on the backup space:
#   sudo /opt/integris/deploy/backup/restore-test.sh [snapshot]   (default: the latest one)
# Data server: restores the snapshot into a scratch directory, loads the database into a
# disposable PostgreSQL container WITHOUT network, compares it with production (the numbers of
# accounts, projects and payments must be identical: run it right after a backup), counts the
# objects of each bucket and compares one restored MinIO file with the live object (SHA-256).
# Other servers: restores their settings and compares each file with the one in place. The result goes to /var/log/integris-restore-tests.log, then the
# scratch directory and the container are erased. Production is only read.
# Needs free disk space at least the size of the backup.
set -euo pipefail
. "$(dirname "$0")/../common/lib.sh"
require_root

SNAPSHOT=${1:-latest}
[ -s "$SECRETS/backup.env" ] || die "$SECRETS/backup.env manquant (deploy/backup/setup.sh)"
set -a
# shellcheck disable=SC1090
. "$SECRETS/backup.env"
set +a
# The backup space is trusted by its pinned certificate only.
check_pinned_cert "$RESTIC_CACERT" "$(env_get "$DEPLOY/inventory.env" BACKUP_CERT_SHA256)"
export RESTIC_CACHE_DIR=/var/cache/restic
ROLE=$(env_get "$SECRETS/release.env" ROLE)
HOST=integris-$ROLE
DC=$DEPLOY/ops/dc
SCRATCH=$SRV/restore-test
CONTAINER=integris-restore-test
LOG=/var/log/integris-restore-tests.log

cleanup() {
  # -v: the anonymous volume of the PostgreSQL image goes with the container.
  timeout -k 5 60 docker rm -f -v "$CONTAINER" >/dev/null 2>&1 || true
  rm -rf -- "${SCRATCH:?}"
}
trap cleanup EXIT
cleanup
install -d -m 0700 "$SCRATCH"

say "Restauration de l'instantané $SNAPSHOT ($HOST) dans $SCRATCH"
bounded 14400 restic restore "$SNAPSHOT" --host "$HOST" --target "$SCRATCH"

# Settings: every restored file must be the one in place (a file changed since the night is
# reported, not counted as a failure).
config_check() {
  local files changed=0 file
  files=$(find "$SCRATCH" -type f -not -path "$SCRATCH/srv/*" | wc -l)
  while IFS= read -r file; do
    cmp -s "$file" "${file#"$SCRATCH"}" || {
      changed=$((changed + 1))
      echo "  modifié depuis la sauvegarde : ${file#"$SCRATCH"}"
    }
  done < <(find "$SCRATCH" -type f -not -path "$SCRATCH/srv/*")
  echo "$files fichiers de réglages restaurés, $changed modifiés depuis"
  [ "$files" -gt 0 ]
}

if [ "$ROLE" != data ]; then
  say "Comparaison des réglages"
  STATUS=OK
  RESULT=$(config_check) || STATUS=ÉCHEC
  echo "$RESULT"
  printf '%s %s %s snapshot=%s %s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$STATUS" "$HOST" "$SNAPSHOT" \
    "$(tail -n 1 <<<"$RESULT")" >>"$LOG"
  say "Test de restauration : $STATUS (consigné dans $LOG)"
  [ "$STATUS" = OK ]
  exit
fi
POSTGRES_IMAGE=$(docker inspect --format '{{.Config.Image}}' "$("$DC" ps -q postgres)")
DUMP=$(find "$SCRATCH" -name integris_latex.dump -print -quit)
[ -s "$DUMP" ] || die "aucun dump PostgreSQL dans l'instantané"
MIRROR=$(dirname "$(dirname "$DUMP")")/minio

say "Chargement du dump dans un PostgreSQL jetable, sans réseau"
bounded 300 docker run -d --name "$CONTAINER" --network none -e POSTGRES_PASSWORD=restore-test \
  -v "$(dirname "$DUMP"):/restore:ro" "$POSTGRES_IMAGE" >/dev/null
for _ in $(seq 60); do
  bounded 10 docker exec "$CONTAINER" pg_isready -U postgres >/dev/null 2>&1 && break
  sleep 2
done
bounded 60 docker exec "$CONTAINER" psql -q -U postgres -c 'CREATE ROLE integris_owner; CREATE ROLE integris_app;'
bounded 60 docker exec "$CONTAINER" createdb -U postgres -O integris_owner integris_latex
bounded 3600 docker exec "$CONTAINER" pg_restore -U postgres -d integris_latex --exit-on-error /restore/integris_latex.dump

QUERY='SELECT (SELECT count(*) FROM "User") AS users, (SELECT count(*) FROM "Project") AS projects,
  (SELECT count(*) FROM "Payment") AS payments, (SELECT count(*) FROM "AuditLog") AS audit,
  (SELECT max("createdAt") FROM "AuditLog") AS last_audit'
RESTORED=$(bounded 120 docker exec "$CONTAINER" psql -U postgres -d integris_latex -At -F ' ' -c "$QUERY")
LIVE=$(bounded 120 "$DC" exec -T -u postgres postgres psql -d integris_latex -At -F ' ' -c "$QUERY")

say "Comparaison"
config_check | tail -n 1 || true
printf 'Base restaurée : utilisateurs projets paiements audit dernier-audit\n  %s\n' "$RESTORED"
printf 'Production     :\n  %s\n' "$LIVE"
BUCKETS=''
if [ -d "$MIRROR" ]; then
  for dir in "$MIRROR"/*/; do
    bucket=$(basename "$dir")
    BUCKETS+="$bucket=$(find "$dir" -type f | wc -l) "
  done
  printf 'Objets restaurés par bucket : %s\n' "$BUCKETS"
fi
# Right after a backup, accounts, projects and payments are the same in both (the beta is quiet
# at night); a difference means activity since the backup, or a bad restore: run both again.
read -r r_users r_projects r_payments _ <<<"$RESTORED"
read -r l_users l_projects l_payments _ <<<"$LIVE"
STATUS=OK
if [ "$r_users" -eq 0 ] || [ "$r_users" != "$l_users" ] || [ "$r_projects" != "$l_projects" ] ||
  [ "$r_payments" != "$l_payments" ]; then
  STATUS=ÉCHEC
  echo "  comptes, projets ou paiements différents (activité depuis la sauvegarde ? relancez backup.sh puis ce test)"
else
  echo "  comptes ($l_users), projets ($l_projects) et paiements ($l_payments) identiques"
fi
# One file of MinIO: the first receipt (or else the first template archive), restored and live.
FILE=$(find "$MIRROR/receipts" "$MIRROR/templates" -type f 2>/dev/null | sort | head -n 1)
if [ -z "$FILE" ]; then
  STATUS=ÉCHEC
  echo "  aucun fichier restauré dans receipts ni templates"
else
  OBJECT=${FILE#"$MIRROR/"}
  restored_sum=$(sha256sum "$FILE" | cut -d' ' -f1)
  export OBJECT
  # shellcheck disable=SC2016 # expanded inside the container
  live_sum=$(bounded 120 "$DC" exec -T -e MINIO_BACKUP_SECRET_KEY -e OBJECT minio bash -c '
    mc alias set backup https://data.latex.internal:9000 integris-backup "$MINIO_BACKUP_SECRET_KEY" >/dev/null &&
    mc cat "backup/$OBJECT"' | sha256sum | cut -d' ' -f1)
  if [ "$restored_sum" = "$live_sum" ]; then
    echo "  fichier MinIO $OBJECT : restauré identique à l'original (SHA-256 ${live_sum:0:16}…)"
    BUCKETS+="fichier=$OBJECT:identique "
  else
    STATUS=ÉCHEC
    echo "  fichier MinIO $OBJECT : DIFFÉRENT de l'original"
    BUCKETS+="fichier=$OBJECT:différent "
  fi
fi
printf '%s %s snapshot=%s restored=[%s] live=[%s] objects=[%s]\n' \
  "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$STATUS" "$SNAPSHOT" "$RESTORED" "$LIVE" "$BUCKETS" >>"$LOG"
say "Test de restauration : $STATUS (consigné dans $LOG)"
[ "$STATUS" = OK ]
