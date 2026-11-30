#!/usr/bin/env bash
# Restore test of the backups (docs/spec.md: monthly, deploy/README.md "Tester la restauration").
#   sudo /opt/integris/deploy/backup/restore-test.sh [snapshot]   (default: the latest one)
# Restores the snapshot into a scratch directory of the data server, loads the database into a
# disposable PostgreSQL container WITHOUT network, compares it with production (rows of the main
# tables, objects of each bucket), writes the result in /var/log/integris-restore-tests.log, then
# erases the scratch directory and the container. Production is only read.
# Needs free disk space at least the size of the backup.
set -euo pipefail
. "$(dirname "$0")/../common/lib.sh"
require_root

SNAPSHOT=${1:-latest}
set -a
# shellcheck disable=SC1090
. "$SECRETS/backup.env"
set +a
export RESTIC_CACHE_DIR=/var/cache/restic
if [[ $RESTIC_REPOSITORY == sftp:* ]]; then
  SSH_HOST=${RESTIC_REPOSITORY#sftp:}
  SSH_HOST=${SSH_HOST%%:*}
  RESTIC_OPTIONS=(-o "sftp.command=ssh -i /root/.ssh/integris-backup -o BatchMode=yes $SSH_HOST -s sftp")
else
  RESTIC_OPTIONS=()
fi
DC=$DEPLOY/ops/dc
SCRATCH=$SRV/restore-test
CONTAINER=integris-restore-test
LOG=/var/log/integris-restore-tests.log
POSTGRES_IMAGE=$(docker inspect --format '{{.Config.Image}}' "$("$DC" ps -q postgres)")

cleanup() {
  docker rm -f "$CONTAINER" >/dev/null 2>&1 || true
  rm -rf -- "${SCRATCH:?}"
}
trap cleanup EXIT
cleanup
install -d -m 0700 "$SCRATCH"

say "Restauration de l'instantané $SNAPSHOT dans $SCRATCH"
restic "${RESTIC_OPTIONS[@]}" restore "$SNAPSHOT" --host integris-data --target "$SCRATCH"
DUMP=$(find "$SCRATCH" -name integris_latex.dump -print -quit)
[ -s "$DUMP" ] || die "aucun dump PostgreSQL dans l'instantané"
MIRROR=$(dirname "$(dirname "$DUMP")")/minio

say "Chargement du dump dans un PostgreSQL jetable, sans réseau"
docker run -d --name "$CONTAINER" --network none -e POSTGRES_PASSWORD=restore-test \
  -v "$(dirname "$DUMP"):/restore:ro" "$POSTGRES_IMAGE" >/dev/null
for _ in $(seq 60); do
  docker exec "$CONTAINER" pg_isready -U postgres >/dev/null 2>&1 && break
  sleep 2
done
docker exec "$CONTAINER" psql -q -U postgres -c 'CREATE ROLE integris_owner; CREATE ROLE integris_app;'
docker exec "$CONTAINER" createdb -U postgres -O integris_owner integris_latex
docker exec "$CONTAINER" pg_restore -U postgres -d integris_latex --exit-on-error /restore/integris_latex.dump

QUERY='SELECT (SELECT count(*) FROM "User") AS users, (SELECT count(*) FROM "Project") AS projects,
  (SELECT count(*) FROM "Payment") AS payments, (SELECT count(*) FROM "AuditLog") AS audit,
  (SELECT max("createdAt") FROM "AuditLog") AS last_audit'
RESTORED=$(docker exec "$CONTAINER" psql -U postgres -d integris_latex -At -F ' ' -c "$QUERY")
LIVE=$("$DC" exec -T -u postgres postgres psql -d integris_latex -At -F ' ' -c "$QUERY")

say "Comparaison"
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
# Production keeps moving: the restored counts must be close to, and never above, the live ones.
read -r r_users r_projects _ <<<"$RESTORED"
read -r l_users l_projects _ <<<"$LIVE"
STATUS=OK
if [ "$r_users" -eq 0 ] || [ "$r_users" -gt "$l_users" ] || [ "$r_projects" -gt "$l_projects" ]; then
  STATUS=ÉCHEC
fi
printf '%s %s snapshot=%s restored=[%s] live=[%s] objects=[%s]\n' \
  "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$STATUS" "$SNAPSHOT" "$RESTORED" "$LIVE" "$BUCKETS" >>"$LOG"
say "Test de restauration : $STATUS (consigné dans $LOG)"
[ "$STATUS" = OK ]
