#!/usr/bin/env bash
# Pins the certificate of the backup space on this server (deploy/ETAPE-9-sauvegardes.md):
#   sudo /opt/integris/deploy/backup/pin-cert.sh /home/<admin>/backup-server.crt <SHA-256>
# The certificate (public) comes from latex-dev through the administrator's PC; the SHA-256 is
# the one make-cert.sh printed on latex-dev, typed here. The file is installed only when its
# fingerprint is that one: then deploy/backup/backup-server.crt (read by setup.sh) and
# BACKUP_CERT_SHA256 in the inventory (checked before every backup). The copy in the home
# directory is removed. Nothing else changes.
set -euo pipefail
. "$(dirname "$0")/../common/lib.sh"
FILE=${1:-}
SHA=$(normalize_sha256 "${2:-}")
if [ -z "$FILE" ] || ! [[ $SHA =~ ^[0-9a-f]{64}$ ]]; then
  die "usage : pin-cert.sh <certificat> <empreinte SHA-256, 64 caractères hexadécimaux>"
fi
require_root
check_pinned_cert "$FILE" "$SHA"
openssl x509 -in "$FILE" -noout -ext subjectAltName | grep -q 'DNS:backup.latex.internal' ||
  die "$FILE ne porte pas le nom backup.latex.internal"
install -m 0644 -o root -g root "$FILE" "$DEPLOY/backup/backup-server.crt"
INVENTORY=$DEPLOY/inventory.env
if grep -q '^BACKUP_CERT_SHA256=' "$INVENTORY"; then
  sed -i "s/^BACKUP_CERT_SHA256=.*/BACKUP_CERT_SHA256=$SHA/" "$INVENTORY"
else
  printf 'BACKUP_CERT_SHA256=%s\n' "$SHA" >>"$INVENTORY"
fi
rm -f -- "$FILE"
check_pinned_cert "$DEPLOY/backup/backup-server.crt" "$(env_get "$INVENTORY" BACKUP_CERT_SHA256)"
openssl x509 -in "$DEPLOY/backup/backup-server.crt" -noout -subject -ext subjectAltName -enddate | sed 's/^/  /'
say "Certificat de l'espace de sauvegarde épinglé (${SHA:0:16}…) ; copie de $FILE effacée."
