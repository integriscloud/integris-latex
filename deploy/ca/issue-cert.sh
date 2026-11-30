#!/usr/bin/env bash
# Server certificate of the data server (PostgreSQL, Redis and MinIO share it), signed by the
# internal CA. Run on the administration workstation, next to make-ca.sh:
#   deploy/ca/issue-cert.sh <DATA_IP> [directory]   (default: ~/integris-latex-ca)
# Writes data.key and data.crt (825 days) for the name data.latex.internal and the IP. Every
# client checks this name against the CA (sslmode=verify-full, rediss://, https://).
# Renew before the end date (deploy/README.md, "Renouveler le certificat interne").
set -euo pipefail

IP=${1:?usage : issue-cert.sh <DATA_IP> [répertoire de l autorité]}
DIR=${2:-$HOME/integris-latex-ca}
NAME=data.latex.internal
umask 077
cd "$DIR"
[ -s ca.key ] && [ -s ca.crt ] || { echo "ca.key / ca.crt absents de $DIR (lancez make-ca.sh)" >&2; exit 1; }

openssl ecparam -name prime256v1 -genkey -noout -out data.key
openssl req -new -key data.key -out data.csr -subj "/O=Integris Cloud/CN=$NAME"
cat >data.ext <<EXT
basicConstraints=critical,CA:FALSE
keyUsage=critical,digitalSignature
extendedKeyUsage=serverAuth
subjectAltName=DNS:$NAME,IP:$IP
subjectKeyIdentifier=hash
authorityKeyIdentifier=keyid
EXT
openssl x509 -req -in data.csr -CA ca.crt -CAkey ca.key -CAcreateserial -sha256 -days 825 \
  -extfile data.ext -out data.crt
rm -f data.csr data.ext
chmod 600 data.key
chmod 644 data.crt
openssl verify -CAfile ca.crt data.crt
openssl x509 -in data.crt -noout -subject -ext subjectAltName -enddate
echo "À copier sur le serveur Données : ca.crt, data.crt, data.key (deploy/README.md)."
