#!/usr/bin/env bash
# Self-signed TLS certificate of the backup space (deploy/README.md 3.5), ON LATEX-DEV:
#   sudo deploy/backup/storage/make-cert.sh [IP] [--renew]     (default IP: 172.16.0.224)
# Its key is made here and never leaves latex-dev. No authority: the 4 servers pin this very
# certificate (restic --cacert trusts it alone, and every backup first checks its SHA-256
# fingerprint, BACKUP_CERT_SHA256 in the inventory). Name backup.latex.internal and the private
# address of latex-dev, 5 years. Safe to run again: an existing certificate is kept unless --renew
# (then the fingerprint changes and the 4 servers need the new certificate, README 8.6).
set -euo pipefail

IP=172.16.0.224
RENEW=false
for arg in "$@"; do
  case "$arg" in
    --renew) RENEW=true ;;
    *) IP=$arg ;;
  esac
done
[[ $IP =~ ^[0-9]{1,3}(\.[0-9]{1,3}){3}$ ]] || { echo "IP invalide : $IP" >&2; exit 1; }
[ "$(id -u)" -eq 0 ] || { echo "lancez ce script avec sudo" >&2; exit 1; }
DIR=/etc/integris-backup/tls
NAME=backup.latex.internal
install -d -m 0755 "$DIR"

if [ -s "$DIR/server.crt" ] && ! $RENEW; then
  echo "Certificat déjà présent, gardé (--renew pour le refaire) :"
else
  umask 077
  openssl ecparam -name prime256v1 -genkey -noout -out "$DIR/server.key.new"
  openssl req -x509 -new -key "$DIR/server.key.new" -sha256 -days 1825 -out "$DIR/server.crt.new" \
    -subj "/O=Integris Cloud/CN=$NAME" \
    -addext "basicConstraints=critical,CA:FALSE" \
    -addext "keyUsage=critical,digitalSignature" \
    -addext "extendedKeyUsage=serverAuth" \
    -addext "subjectAltName=DNS:$NAME,IP:$IP"
  # The REST server reads them as root, in its container.
  chmod 600 "$DIR/server.key.new"
  chmod 644 "$DIR/server.crt.new"
  mv "$DIR/server.key.new" "$DIR/server.key"
  mv "$DIR/server.crt.new" "$DIR/server.crt"
  echo "Certificat créé (la clé reste dans $DIR/server.key) :"
fi
openssl x509 -in "$DIR/server.crt" -noout -subject -ext subjectAltName -enddate
FINGERPRINT=$(openssl x509 -in "$DIR/server.crt" -noout -fingerprint -sha256 | sed 's/^.*=//' | tr -d ':' | tr 'A-F' 'a-f')
cat <<MSG

Empreinte à épingler (inventory.env) :
BACKUP_CERT_SHA256=$FINGERPRINT

Le certificat (public) va dans le kit, à côté de cette empreinte :
  install -m 0644 $DIR/server.crt deploy/backup/backup-server.crt
Puis : sudo docker compose restart rest-server (dans /opt/integris-backup), s'il tourne déjà.
MSG
