#!/usr/bin/env bash
# Retention of the backups, on the backup host itself (docs/spec.md: 7 daily, 4 weekly,
# 3 monthly), since the data server may not delete anything. Run every day by
# integris-backup-prune.timer, or by hand:
#   sudo /opt/integris-backup/prune.sh
# Needs the password of the repository in /etc/integris-backup/restic-password (mode 600), the
# same RESTIC_PASSWORD as the data server: it decrypts the index to know what to remove.
set -euo pipefail
# Overridable for a test bench only.
REPOSITORY=${PRUNE_REPOSITORY:-/srv/integris-backup/repositories/integris-data}
PASSWORD=${PRUNE_PASSWORD_FILE:-/etc/integris-backup/restic-password}
IMAGE=restic/restic@sha256:c907f4b76cf63e41517573a37b0319ff78b83db524aac3401a1cf54521d8f2a4
[ "$(id -u)" -eq 0 ] || { echo "lancez ce script avec sudo" >&2; exit 1; }
[ -s "$PASSWORD" ] || { echo "$PASSWORD manquant" >&2; exit 1; }
[ -d "$REPOSITORY" ] || { echo "pas encore de dépôt dans $REPOSITORY (aucune sauvegarde reçue)" >&2; exit 0; }

restic() {
  docker run --rm --network none -v "$REPOSITORY:/repository" -v "$PASSWORD:/password:ro" \
    "$IMAGE" -r /repository --password-file /password "$@"
}
restic forget --host integris-data --tag integris-latex \
  --keep-daily 7 --keep-weekly 4 --keep-monthly 3 --prune
# The whole repository is read back once a week (a sample on other days).
if [ "$(date +%u)" = 7 ]; then restic check --read-data; else restic check --read-data-subset=1/10; fi
restic snapshots --compact | tail -n 12
