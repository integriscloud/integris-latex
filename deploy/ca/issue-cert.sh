#!/usr/bin/env bash
# Server certificate signed by the internal CA, on the administration workstation:
#   deploy/ca/issue-cert.sh data <DATA_IP> [directory]   (default: ~/integris-latex-ca)
# data: data.latex.internal, shared by PostgreSQL, Redis and MinIO on the data server (the backup
# space has its own pinned certificate, deploy/backup/storage/make-cert.sh).
# Writes data.key and data.crt (825 days) for that name and IP. Every client checks the name
# against the CA (sslmode=verify-full, rediss://, https://).
# Renew before the end date (deploy/README.md, "Renouveler le certificat interne").
set -euo pipefail

ROLE=${1:-}
case "$ROLE" in
  data) ;;
  *) echo "usage : issue-cert.sh data <IP> [répertoire de l'autorité]" >&2; exit 1 ;;
esac
IP=${2:?usage : issue-cert.sh data <IP> [répertoire de l autorité]}
DIR=${3:-$HOME/integris-latex-ca}
NAME=$ROLE.latex.internal
umask 077
cd "$DIR"
[ -s ca.key ] && [ -s ca.crt ] || { echo "ca.key / ca.crt absents de $DIR (lancez make-ca.sh)" >&2; exit 1; }

openssl ecparam -name prime256v1 -genkey -noout -out "$ROLE.key"
openssl req -new -key "$ROLE.key" -out "$ROLE.csr" -subj "/O=Integris Cloud/CN=$NAME"
cat >"$ROLE.ext" <<EXT
basicConstraints=critical,CA:FALSE
keyUsage=critical,digitalSignature
extendedKeyUsage=serverAuth
subjectAltName=DNS:$NAME,IP:$IP
subjectKeyIdentifier=hash
authorityKeyIdentifier=keyid
EXT
openssl x509 -req -in "$ROLE.csr" -CA ca.crt -CAkey ca.key -CAcreateserial -sha256 -days 825 \
  -extfile "$ROLE.ext" -out "$ROLE.crt"
rm -f "$ROLE.csr" "$ROLE.ext"
chmod 600 "$ROLE.key"
chmod 644 "$ROLE.crt"
openssl verify -CAfile ca.crt "$ROLE.crt"
openssl x509 -in "$ROLE.crt" -noout -subject -ext subjectAltName -enddate
echo "À copier sur le serveur concerné : ca.crt, $ROLE.crt, $ROLE.key (deploy/README.md)."
