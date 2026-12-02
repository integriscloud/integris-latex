#!/usr/bin/env bash
# Nightly backup of every server (docs/spec.md: daily pg_dump and off-site MinIO mirror; 7
# daily, 4 weekly, 6 monthly). Run by integris-backup.timer (deploy/backup/setup.sh), or by hand
# before an update:
#   sudo /opt/integris/deploy/backup/backup.sh            full backup
#   sudo /opt/integris/deploy/backup/backup.sh --db-only  data server: database only (before a migration)
# On the data server, in this order: compressed dump of PostgreSQL (custom format) and of its
# roles; mirror of every MinIO bucket into the staging directory; the settings of the server;
# encrypted snapshot with restic to this server's repository on the backup space (append-only:
# the retention is applied by the administrator, deploy/README.md 8.3); result written to
# ops/backup-status.json, which the API shows to the monitoring (GET /api/health/backup).
# On the other servers: their settings only (secrets of the kit, inventory, firewall, SSH,
# fail2ban, Docker; Let's Encrypt on Application). Everything is encrypted on the server, with
# the password typed by the administrator: the backup space only receives encrypted data.
set -Eeuo pipefail
. "$(dirname "$0")/../common/lib.sh"
require_root

DB_ONLY=false
[ "${1:-}" = --db-only ] && DB_ONLY=true
ENV_FILE=$SECRETS/backup.env
[ -s "$ENV_FILE" ] || die "$ENV_FILE manquant (deploy/backup/setup.sh)"
check_filled "$ENV_FILE"
set -a
# shellcheck disable=SC1090
. "$ENV_FILE"
set +a
# The backup space is trusted by its pinned certificate only.
check_pinned_cert "$RESTIC_CACERT" "$(env_get "$DEPLOY/inventory.env" BACKUP_CERT_SHA256)"
export RESTIC_CACHE_DIR=/var/cache/restic
restic_run() { restic "$@"; }
# The address only: the account's password stays out of the logs.
SHOWN=rest:https://${RESTIC_REPOSITORY#*@}
ROLE=$(env_get "$SECRETS/release.env" ROLE)
HOST=integris-$ROLE
# Settings of the server: small, and what a reinstallation needs besides the kit.
CONFIG=("$SECRETS" "$DEPLOY/inventory.env" /etc/nftables.conf /etc/ssh/sshd_config.d
  /etc/fail2ban/jail.d /etc/docker/daemon.json /etc/sysctl.d/90-integris.conf
  /etc/systemd/resolved.conf.d)
[ "$ROLE" = app ] && CONFIG+=("${LETSENCRYPT:?}")
for path in "${CONFIG[@]}"; do [ -e "$path" ] || warn "$path absent : ignoré"; done
mapfile -t CONFIG < <(for path in "${CONFIG[@]}"; do [ -e "$path" ] && echo "$path"; done)

if [ "$ROLE" != data ]; then
  $DB_ONLY && die "--db-only : serveur Données seulement"
  say "restic : réglages de $ROLE vers $SHOWN"
  restic_run cat config >/dev/null 2>&1 || restic_run init
  restic_run backup --host "$HOST" --tag integris-latex --tag config "${CONFIG[@]}"
  restic_run check --read-data-subset="$(($(date +%-d) % 30 + 1))/30"
  say "Sauvegarde terminée."
  restic_run snapshots --host "$HOST" --latest 1
  exit 0
fi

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
    bounded 3600 "$DC" exec -T -e MINIO_BACKUP_SECRET_KEY minio bash -c '
      mc alias set backup https://data.latex.internal:9000 integris-backup "$MINIO_BACKUP_SECRET_KEY" >/dev/null &&
      mc pipe backup/ops/backup-status.json >/dev/null' || warn "état de la sauvegarde non enregistré dans MinIO"
}
trap 'report false; die "sauvegarde échouée (voir ci-dessus)"' ERR

say "PostgreSQL : pg_dump (format custom) et rôles"
bounded 3600 "$DC" exec -T -u postgres postgres pg_dump --format=custom --compress=6 integris_latex \
  >"$STAGING/db/integris_latex.dump.part"
mv "$STAGING/db/integris_latex.dump.part" "$STAGING/db/integris_latex.dump"
bounded 600 "$DC" exec -T -u postgres postgres pg_dumpall --roles-only --no-role-passwords \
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
  bounded 3600 "$DC" exec -T -e MINIO_BACKUP_SECRET_KEY minio bash -c '
    set -euo pipefail
    mc alias set backup https://data.latex.internal:9000 integris-backup "$MINIO_BACKUP_SECRET_KEY" >/dev/null
    for bucket in templates projects exam-papers receipts compile-output compile-cache; do
      mc mirror --quiet --overwrite --remove "backup/$bucket" "/backup/$bucket"
    done'
  PATHS=("$STAGING/db" "$STAGING/minio" "${CONFIG[@]}")
fi

say "restic : instantané chiffré vers $SHOWN"
# The first night creates the repository (allowed in append-only mode).
restic_run cat config >/dev/null 2>&1 || restic_run init
restic_run backup --host "$HOST" "${TAGS[@]}" "${PATHS[@]}"

# Retention (7 daily, 4 weekly, 6 monthly) is applied every week by the administrator from
# their workstation (backup/storage/prune.sh): the repository refuses any deletion from this server.
# A sample of the data is read back every night (all of it within a month).
restic_run check --read-data-subset="$(( $(date +%-d) % 30 + 1 ))/30"

trap - ERR
report true
say "Sauvegarde terminée."
restic_run snapshots --host "$HOST" --latest 1
