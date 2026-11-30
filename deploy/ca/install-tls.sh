#!/usr/bin/env bash
# Installs the internal CA (every server) and the certificate of the data server, copied by
# the administrator into /home/<admin>/integris-tls/ (deploy/README.md):
#   data:            ca.crt, data.crt, data.key  -> PostgreSQL, Redis and MinIO
#   app, compile1/2: ca.crt                       -> clients check the data server with it
#   sudo deploy/ca/install-tls.sh <data|app|compile1|compile2>
# The copies in the home directory are erased afterwards.
set -euo pipefail
. "$(dirname "$0")/../common/lib.sh"

ROLE=${1:-}
case "$ROLE" in data | app | compile1 | compile2) ;; *) die "usage : install-tls.sh <rôle>" ;; esac
require_root
load_inventory ADMIN_USER
FROM=/home/$ADMIN_USER/integris-tls
TLS=$SECRETS/tls
[ -s "$FROM/ca.crt" ] || die "$FROM/ca.crt manquant"
install -d -m 0755 "$TLS"
install -m 0644 "$FROM/ca.crt" "$TLS/ca.crt"

if [ "$ROLE" = data ]; then
  [ -s "$FROM/data.crt" ] && [ -s "$FROM/data.key" ] || die "$FROM/data.crt ou data.key manquant"
  openssl verify -CAfile "$FROM/ca.crt" "$FROM/data.crt" >/dev/null || die "data.crt n'est pas signé par ca.crt"
  # Each service reads its own copy, owned by its user in the container.
  # postgres and redis images: uid 999; Chainguard MinIO: uid 65532.
  for service in postgres:999 redis:999; do
    name=${service%%:*} uid=${service##*:}
    install -d -m 0750 -o "$uid" -g "$uid" "$TLS/$name"
    install -m 0644 -o "$uid" -g "$uid" "$FROM/data.crt" "$TLS/$name/server.crt"
    install -m 0600 -o "$uid" -g "$uid" "$FROM/data.key" "$TLS/$name/server.key"
    install -m 0644 -o "$uid" -g "$uid" "$FROM/ca.crt" "$TLS/$name/ca.crt"
  done
  install -d -m 0750 -o 65532 -g 65532 "$TLS/minio" "$TLS/minio/CAs"
  install -m 0644 -o 65532 -g 65532 "$FROM/data.crt" "$TLS/minio/public.crt"
  install -m 0600 -o 65532 -g 65532 "$FROM/data.key" "$TLS/minio/private.key"
  install -m 0644 -o 65532 -g 65532 "$FROM/ca.crt" "$TLS/minio/CAs/ca.crt"
  openssl x509 -in "$TLS/minio/public.crt" -noout -subject -ext subjectAltName -enddate
fi

find "$FROM" -type f -exec shred -u {} + 2>/dev/null || rm -rf -- "${FROM:?}"
rmdir "$FROM" 2>/dev/null || true
say "Certificats installés dans $TLS (copies effacées de $FROM)."
