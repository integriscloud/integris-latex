#!/usr/bin/env bash
# Internal TLS of the data server (docs/spec.md, "Certificats internes"), made ON data-latex by
# data/setup-data.sh (sourced, never run alone):
#   make_data_tls <DATA_IP> <TLS directory> [--renew]
# A one-off certificate authority, limited by name constraints to data.latex.internal and
# DATA_IP, signs the certificate of PostgreSQL, Redis and MinIO; its private key lives in a
# tmpfs directory and is erased as soon as the certificate is signed: nobody can sign another
# certificate, here or anywhere. The CA certificate (public) goes to the clients inside the
# encrypted bundles. Renewal (before 825 days, deploy/README.md 8.6): --renew makes a new
# authority and certificate, then the clients get the new ca.crt.

make_data_tls() {
  local data_ip=$1 tls=$2 renew=${3:-} work service name uid
  if [ -s "$tls/ca.crt" ] && [ -s "$tls/minio/public.crt" ] && [ "$renew" != --renew ]; then
    echo "  certificats déjà présents dans $tls : gardés (--renew-tls pour les refaire)"
    return
  fi
  # The CA key never touches the disk: /run is a tmpfs.
  work=$(mktemp -d /run/integris-ca.XXXXXX)
  chmod 700 "$work"
  # shellcheck disable=SC2064 # the directory is known now
  trap "rm -rf -- '$work'" EXIT
  openssl ecparam -name prime256v1 -genkey -noout -out "$work/ca.key"
  openssl req -x509 -new -key "$work/ca.key" -sha256 -days 900 -out "$work/ca.crt" \
    -subj "/O=Integris Cloud/CN=Integris LaTeX internal CA $(date -u +%Y-%m-%d)" \
    -addext "basicConstraints=critical,CA:TRUE,pathlen:0" \
    -addext "keyUsage=critical,keyCertSign,cRLSign" \
    -addext "nameConstraints=critical,permitted;DNS:$INTERNAL_DATA_HOST,permitted;IP:$data_ip/255.255.255.255" \
    -addext "subjectKeyIdentifier=hash" 2>/dev/null
  openssl ecparam -name prime256v1 -genkey -noout -out "$work/data.key"
  openssl req -new -key "$work/data.key" -out "$work/data.csr" -subj "/O=Integris Cloud/CN=$INTERNAL_DATA_HOST"
  printf '%s\n' "basicConstraints=critical,CA:FALSE" "keyUsage=critical,digitalSignature" \
    "extendedKeyUsage=serverAuth" "subjectAltName=DNS:$INTERNAL_DATA_HOST,IP:$data_ip" \
    "subjectKeyIdentifier=hash" "authorityKeyIdentifier=keyid" >"$work/data.ext"
  openssl x509 -req -in "$work/data.csr" -CA "$work/ca.crt" -CAkey "$work/ca.key" -CAcreateserial \
    -sha256 -days 825 -extfile "$work/data.ext" -out "$work/data.crt" 2>/dev/null
  # The authority has signed its only certificate: its key goes now.
  shred -u "$work/ca.key"
  openssl verify -CAfile "$work/ca.crt" "$work/data.crt" >/dev/null || die "data.crt n'est pas signé par ca.crt"

  install -d -m 0700 "$tls"
  install -m 0644 "$work/ca.crt" "$tls/ca.crt"
  # Each service reads its own copy, owned by its user in the container (postgres and redis
  # images uid 999, Chainguard MinIO uid 65532) and by group root, never a group of the host:
  # directories 0700, files 0600 (secure_secrets, common/lib.sh).
  for service in postgres:999 redis:999; do
    name=${service%%:*} uid=${service##*:}
    install -d -m 0700 -o "$uid" -g 0 "$tls/$name"
    install -m 0600 -o "$uid" -g 0 "$work/data.crt" "$tls/$name/server.crt"
    install -m 0600 -o "$uid" -g 0 "$work/data.key" "$tls/$name/server.key"
    install -m 0600 -o "$uid" -g 0 "$work/ca.crt" "$tls/$name/ca.crt"
  done
  install -d -m 0700 -o 65532 -g 0 "$tls/minio" "$tls/minio/CAs"
  install -m 0600 -o 65532 -g 0 "$work/data.crt" "$tls/minio/public.crt"
  install -m 0600 -o 65532 -g 0 "$work/data.key" "$tls/minio/private.key"
  install -m 0600 -o 65532 -g 0 "$work/ca.crt" "$tls/minio/CAs/ca.crt"
  shred -u "$work/data.key"
  rm -rf -- "${work:?}"
  trap - EXIT
  echo "  autorité éphémère créée, certificat signé, clé de l'autorité détruite"
  openssl x509 -in "$tls/minio/public.crt" -noout -subject -ext subjectAltName -enddate | sed 's/^/    /'
}
