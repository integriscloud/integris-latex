#!/usr/bin/env bash
# Nightly backup of the data server (docs/spec.md: daily pg_dump and off-site MinIO mirror; 7
# daily, 4 weekly, 3 monthly). Run by integris-backup.timer, or by hand before an update:
#   sudo /opt/integris/deploy/backup/backup.sh            full backup
#   sudo /opt/integris/deploy/backup/backup.sh --db-only  database only (before a migration)
# In this order: dump of PostgreSQL (custom format) and of its roles; mirror of every MinIO
# bucket into the staging directory; encrypted snapshot of that directory with restic to the
# off-site repository (append-only: retention runs on the backup host); result written to
# ops/backup-status.json, which the API shows
# to the monitoring (GET /api/health/backup).
set -Eeuo pipefail
. "$(dirname "$0")/../common/lib.sh"
require_root

DB_ONLY=false
[ "${1:-}" = --db-only ] && DB_ONLY=true
ENV_FILE=$SECRETS/backup.env
[ -s "$ENV_FILE" ] || die "$ENV_FILE manquant (gen-secrets.sh data)"
check_filled "$ENV_FILE"
set -a
# shellcheck disable=SC1090
. "$ENV_FILE"
set +a
export RESTIC_CACHE_DIR=/var/cache/restic
restic_run() { restic "$@"; }

STAGING=$SRV/backup/staging
DC=$DEPLOY/ops/dc
STARTED=$(date -u +%Y-%m-%dT%H:%M:%SZ)
install -d -m 0700 "$SRV/backup" "$STAGING" "$STAGING/db"

# Records the result in MinIO (the API reads it for the monitoring), even after a failure.
# shellcheck disable=SC2016 # the variables are expanded inside the container
report() {
  local ok=$1
  printf '{"ok":%s,"startedAt":"%s","finishedAt":"%s","dbOnly":%s}\n' \
    "$ok" "$STARTED" "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$DB_ONLY" |
    "$DC" exec -T -e MINIO_BACKUP_SECRET_KEY minio bash -c '
      mc alias set backup https://data.latex.internal:9000 integris-backup "$MINIO_BACKUP_SECRET_KEY" >/dev/null &&
      mc pipe backup/ops/backup-status.json >/dev/null' || warn "état de la sauvegarde non enregistré dans MinIO"
}
trap 'report false; die "sauvegarde échouée (voir ci-dessus)"' ERR

say "PostgreSQL : pg_dump (format custom) et rôles"
"$DC" exec -T -u postgres postgres pg_dump --format=custom --compress=6 integris_latex \
  >"$STAGING/db/integris_latex.dump.part"
mv "$STAGING/db/integris_latex.dump.part" "$STAGING/db/integris_latex.dump"
"$DC" exec -T -u postgres postgres pg_dumpall --roles-only --no-role-passwords \
  >"$STAGING/db/roles.sql"

TAGS=(--tag integris-latex)
if $DB_ONLY; then
  TAGS+=(--tag db-only)
  PATHS=("$STAGING/db")
else
  # The buckets of data/minio/setup.sh, except "ops" (the result of the backups themselves).
  say "MinIO : miroir de chaque bucket (clé integris-backup, lecture seule)"
  install -d -o 65532 -g 65532 -m 0700 "$STAGING/minio"
  # shellcheck disable=SC2016 # expanded inside the container
  "$DC" exec -T -e MINIO_BACKUP_SECRET_KEY minio bash -c '
    set -euo pipefail
    mc alias set backup https://data.latex.internal:9000 integris-backup "$MINIO_BACKUP_SECRET_KEY" >/dev/null
    for bucket in templates projects exam-papers receipts compile-output compile-cache; do
      mc mirror --quiet --overwrite --remove "backup/$bucket" "/backup/$bucket"
    done'
  PATHS=("$STAGING/db" "$STAGING/minio")
fi

say "restic : instantané chiffré vers $RESTIC_REPOSITORY"
# The first night creates the repository (allowed in append-only mode).
restic_run cat config >/dev/null 2>&1 || restic_run init
restic_run backup --host integris-data "${TAGS[@]}" "${PATHS[@]}"

# Retention (7 daily, 4 weekly, 3 monthly) and pruning run on the backup host itself
# (backup/storage/prune.sh): the repository refuses any deletion from this server.
# A sample of the data is read back every night (all of it within a month).
restic_run check --read-data-subset="$(( $(date +%-d) % 30 + 1 ))/30"

trap - ERR
report true
say "Sauvegarde terminée."
restic_run snapshots --host integris-data --latest 1
