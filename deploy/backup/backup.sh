#!/usr/bin/env bash
# Nightly backup of every server (docs/spec.md: daily pg_dump and off-site MinIO mirror; 7
# daily, 4 weekly, 6 monthly). Run by integris-backup.timer (deploy/backup/setup.sh), or by hand
# before an update:
#   sudo /opt/integris/deploy/backup/backup.sh            full backup
#   sudo /opt/integris/deploy/backup/backup.sh --db-only  data server: database only (before a migration)
# On the data server, in this order: compressed dump of PostgreSQL (custom format), checked
# (its table of contents read back, every table of the live database present), and its roles;
# mirror of the MinIO buckets that hold users' data (projects, receipts, exam-papers, templates;
# not compile-output nor compile-cache, which are made again by compiling); the files of Redis
# (AOF and RDB: queues and sessions); the settings of the server; encrypted snapshot with restic
# to this server's repository on the backup space (append-only: the retention is applied by the
# administrator, deploy/backup/storage/prune.sh); result written to ops/backup-status.json, which
# the API shows to the monitoring (GET /api/health/backup).
# On the other servers: their settings only (secrets of the kit, inventory, firewall, SSH,
# fail2ban, Docker; Let's Encrypt and Nginx on Application). Everything is encrypted on the
# server, with the password typed by the administrator: the backup space only receives encrypted
# data. Every server also writes its result to /var/lib/integris-backup/last.json, and the
# backup space checks that each repository received a snapshot in the last 26 hours
# (deploy/backup/storage/freshness.sh, read by Uptime Kuma). Every call is bounded.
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
# restic, bounded (4 hours for a backup or a check, far above what the beta needs).
restic_run() { bounded 14400 restic "$@"; }
# The address only: the account's password stays out of the logs.
SHOWN=rest:https://${RESTIC_REPOSITORY#*@}
ROLE=$(env_get "$SECRETS/release.env" ROLE)
HOST=integris-$ROLE
# Settings of the server: small, and what a reinstallation needs besides the kit.
CONFIG=("$SECRETS" "$DEPLOY/inventory.env" /etc/nftables.conf /etc/ssh/sshd_config.d
  /etc/fail2ban/jail.d /etc/docker/daemon.json /etc/sysctl.d/90-integris.conf
  /etc/systemd/resolved.conf.d)
# Application: the certificates, and Nginx (the rendered sites are in $SECRETS/nginx).
[ "$ROLE" = app ] && CONFIG+=("${LETSENCRYPT:?}" "$DEPLOY/app/nginx")
for path in "${CONFIG[@]}"; do [ -e "$path" ] || warn "$path absent : ignoré"; done
mapfile -t CONFIG < <(for path in "${CONFIG[@]}"; do [ -e "$path" ] && echo "$path"; done)

STARTED=$(date -u +%Y-%m-%dT%H:%M:%SZ)
# Result of the last run on this server (status.sh, and the journal of integris-backup.service).
local_report() {
  install -d -m 0755 /var/lib/integris-backup
  printf '{"ok":%s,"role":"%s","startedAt":"%s","finishedAt":"%s","dbOnly":%s}\n' \
    "$1" "$ROLE" "$STARTED" "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$DB_ONLY" >/var/lib/integris-backup/last.json
}

if [ "$ROLE" != data ]; then
  $DB_ONLY && die "--db-only : serveur Données seulement"
  trap 'local_report false; die "sauvegarde échouée (voir ci-dessus)"' ERR
  say "restic : réglages de $ROLE vers $SHOWN"
  restic_run cat config >/dev/null 2>&1 || restic_run init
  restic_run backup --host "$HOST" --tag integris-latex --tag config "${CONFIG[@]}"
  restic_run check --read-data-subset="$(($(date +%-d) % 30 + 1))/30"
  trap - ERR
  local_report true
  say "Sauvegarde terminée."
  restic_run snapshots --host "$HOST" --latest 1
  exit 0
fi

STAGING=$SRV/backup/staging
DC=$DEPLOY/ops/dc
install -d -m 0700 "$SRV/backup" "$STAGING" "$STAGING/db"

# Records the result in MinIO (the API reads it for the monitoring), even after a failure. The
# JSON goes to the container through its environment (bounded gives it no stdin).
# shellcheck disable=SC2016 # the variables are expanded inside the container
report() {
  local ok=$1
  local_report "$ok"
  BACKUP_STATUS_JSON=$(printf '{"ok":%s,"startedAt":"%s","finishedAt":"%s","dbOnly":%s}' \
    "$ok" "$STARTED" "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$DB_ONLY")
  export BACKUP_STATUS_JSON
  bounded 120 "$DC" exec -T -e MINIO_BACKUP_SECRET_KEY -e BACKUP_STATUS_JSON minio bash -c '
      mc alias set backup https://data.latex.internal:9000 integris-backup "$MINIO_BACKUP_SECRET_KEY" >/dev/null &&
      printf "%s\n" "$BACKUP_STATUS_JSON" | mc pipe backup/ops/backup-status.json >/dev/null' ||
    warn "état de la sauvegarde non enregistré dans MinIO"
}
trap 'report false; die "sauvegarde échouée (voir ci-dessus)"' ERR

say "PostgreSQL : pg_dump (format custom) et rôles"
bounded 3600 "$DC" exec -T -u postgres postgres pg_dump --format=custom --compress=6 integris_latex \
  >"$STAGING/db/integris_latex.dump.part"
# The dump is checked before it replaces the previous one: its table of contents reads back (a
# truncated file fails here), with the data of every table of the live database.
tables=$(bounded 60 "$DC" exec -T -u postgres postgres psql -d integris_latex -Atc \
  "select count(*) from pg_tables where schemaname = 'public'")
listed=$(timeout -k 5 600 "$DC" exec -T -u postgres postgres pg_restore --list \
  <"$STAGING/db/integris_latex.dump.part" | grep -c ' TABLE DATA public ' || true)
if ! [[ $tables =~ ^[1-9][0-9]*$ ]]; then
  report false
  die "nombre de tables de la base illisible : $tables"
fi
if [ "$listed" -lt "$tables" ]; then
  report false
  die "dump incomplet : $listed tables dans le dump pour $tables dans la base (dump précédent gardé)"
fi
mv "$STAGING/db/integris_latex.dump.part" "$STAGING/db/integris_latex.dump"
echo "  dump vérifié : $tables tables, $(du -h "$STAGING/db/integris_latex.dump" | cut -f1)"
bounded 600 "$DC" exec -T -u postgres postgres pg_dumpall --roles-only --no-role-passwords \
  >"$STAGING/db/roles.sql"

TAGS=(--tag integris-latex)
if $DB_ONLY; then
  TAGS+=(--tag db-only)
  PATHS=("$STAGING/db")
else
  # The buckets with users' data. Not "ops" (the result of the backups themselves), nor
  # compile-output and compile-cache (PDFs, previews and caches, made again by compiling).
  say "MinIO : miroir de projects, receipts, exam-papers, templates (clé integris-backup, lecture seule)"
  install -d -o 65532 -g 65532 -m 0700 "$STAGING/minio"
  rm -rf -- "${STAGING:?}/minio/compile-output" "${STAGING:?}/minio/compile-cache"
  # shellcheck disable=SC2016 # expanded inside the container
  bounded 3600 "$DC" exec -T -e MINIO_BACKUP_SECRET_KEY minio bash -c '
    set -euo pipefail
    mc alias set backup https://data.latex.internal:9000 integris-backup "$MINIO_BACKUP_SECRET_KEY" >/dev/null
    for bucket in projects receipts exam-papers templates; do
      mc mirror --quiet --overwrite --remove "backup/$bucket" "/backup/$bucket"
    done'
  for bucket in projects receipts exam-papers templates; do
    # An empty bucket has no directory in the mirror: 0 objects, not an error.
    count=0
    if [ -d "$STAGING/minio/$bucket" ]; then count=$(find "$STAGING/minio/$bucket" -type f | wc -l); fi
    echo "  $bucket : $count objets"
  done
  # Redis: its append-only file and its snapshot, as they are (sessions and queues).
  PATHS=("$STAGING/db" "$STAGING/minio" "$SRV/redis" "${CONFIG[@]}")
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
