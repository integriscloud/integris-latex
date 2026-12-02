#!/usr/bin/env bash
# Internal certificate authority of Integris LaTeX (docs/spec.md, "Certificats internes").
# Run ON THE ADMINISTRATION WORKSTATION, never on a server: the CA key must not leave it.
#   deploy/ca/make-ca.sh <DATA_IP> [directory]   (default: ~/integris-latex-ca)
# The CA may only sign data.latex.internal and its IP (name constraints): it is trusted by the
# API for every TLS connection, a stolen key could not impersonate anything else. The backup
# space has its own self-signed certificate, pinned (deploy/backup/storage/make-cert.sh).
# Creates ca.key (EC P-256, mode 600) and ca.crt (10 years). Keep ca.key offline and backed up
# (e.g. on an encrypted USB key): it signs the certificates of the data server.
set -euo pipefail

DATA_IP=${1:?usage : make-ca.sh <DATA_IP> [répertoire]}
[[ $DATA_IP =~ ^[0-9]{1,3}(\.[0-9]{1,3}){3}$ ]] || { echo "IP invalide : $DATA_IP" >&2; exit 1; }
DIR=${2:-$HOME/integris-latex-ca}
# The former second argument was the backup IP: a directory is never an address.
[[ ! $DIR =~ ^[0-9.]+$ ]] || { echo "usage : make-ca.sh <DATA_IP> [répertoire]" >&2; exit 1; }
umask 077
mkdir -p "$DIR"
cd "$DIR"
if [ -e ca.key ]; then
  echo "Une autorité existe déjà dans $DIR (ca.key) : rien n'a été modifié." >&2
  exit 1
fi
openssl ecparam -name prime256v1 -genkey -noout -out ca.key
openssl req -x509 -new -key ca.key -sha256 -days 3650 -out ca.crt \
  -subj "/O=Integris Cloud/CN=Integris LaTeX internal CA" \
  -addext "basicConstraints=critical,CA:TRUE,pathlen:0" \
  -addext "keyUsage=critical,keyCertSign,cRLSign" \
  -addext "nameConstraints=critical,permitted;DNS:data.latex.internal,permitted;IP:$DATA_IP/255.255.255.255" \
  -addext "subjectKeyIdentifier=hash"
chmod 600 ca.key
chmod 644 ca.crt
echo "Autorité créée : $DIR/ca.crt (public) et $DIR/ca.key (secret, à garder hors ligne)."
openssl x509 -in ca.crt -noout -subject -enddate -fingerprint -sha256
