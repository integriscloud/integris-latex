#!/usr/bin/env bash
# Access test of the data server FROM app-latex (deploy/ETAPE-6-data-services.md), with the
# accounts of the encrypted bundle, before anything is installed on app-latex:
#   sudo /opt/integris/deploy/app/check-data-access.sh /home/<admin>/app.bundle.gpg
# Asks the passphrase of the bundle (read -s), decrypts it into this script's memory only, then,
# from throwaway containers on the host network (the images of deploy/data/compose.yml, pinned by
# digest, removed at the end), checks every account against data.latex.internal with TLS checked
# by the internal authority: the right password opens, a wrong one is refused, accounts out of
# their rights are refused. Passwords go to the containers through the environment, never in a
# command line, and are never printed. The bundle stays for gen-secrets.sh app.
set -euo pipefail
. "$(dirname "$0")/../common/lib.sh"

BUNDLE_FILE=${1:-}
require_root
require_role_machine app false
load_inventory DATA_IP
# Test bench only: a Docker network instead of the host network (never set on the servers).
NETWORK=${INTEGRIS_DOCKER_NETWORK:-host}
image_of() { sed -n "/^  $1:/,/^  [a-z]/s/^ *image: *//p" "$DEPLOY/data/compose.yml" | head -1; }
PG_IMAGE=$(image_of postgres)
REDIS_IMAGE=$(image_of redis)
MINIO_IMAGE=$(image_of minio)

say "Bundle"
bundle_load "$BUNDLE_FILE"
# Test bench only: another tmpfs directory for the CA file (never set on the servers).
WORK=$(mktemp -d "${INTEGRIS_RUN_DIR:-/run}/integris-check.XXXXXX")
trap 'rm -rf -- "${WORK:?}"' EXIT
printf '%s' "$INTERNAL_CA_B64" | base64 -d >"$WORK/ca.crt"
chmod 644 "$WORK/ca.crt"
echo "  autorité interne du bundle : SHA-256 $(cert_sha256 "$WORK/ca.crt")"
WRONG=wrong-$(random_hex 16)
SECRET_VALUES=("$DB_APP_PASSWORD" "$DB_OWNER_PASSWORD" "$REDIS_API_PASSWORD" "$REDIS_COLLAB_PASSWORD" "$MINIO_API_SECRET_KEY")

# Output of a test, with any secret masked (they should never appear; this makes sure).
masked() {
  local text=$1 secret
  for secret in "${SECRET_VALUES[@]}"; do text=${text//"$secret"/***}; done
  printf '%s' "$text" | tr '\n' ' ' | cut -c1-160
}
# The internal name is given to each container (the host's /etc/hosts has it too); a test bench
# that shares another container's network ("container:…") inherits that container's names.
NAMES=(--add-host "$INTERNAL_DATA_HOST:$DATA_IP")
[[ $NETWORK == container:* ]] && NAMES=()
# Every test ends by itself, under 20 seconds even when data-latex does not answer: the client
# runs under `timeout` inside its container (12 s), the docker command under `timeout -k` outside
# (15 s, SIGKILL 5 s later), and the container, named, is removed in any case (a killed
# `docker run` would leave it running).
RUNS=0
run() {
  local name status=0
  RUNS=$((RUNS + 1))
  name=integris-check-$$-$RUNS
  bounded 15 docker run --rm --name "$name" --network "$NETWORK" "${NAMES[@]}" \
    -v "$WORK/ca.crt:/ca.crt:ro" "$@" || status=$?
  bounded 15 docker rm -f "$name" >/dev/null 2>&1 || true
  return "$status"
}
FAILED=0
# expect <label> <expected text (grep -E)> <command...>
expect() {
  local label=$1 pattern=$2 output
  shift 2
  output=$("$@" 2>&1) || true
  if grep -qE "$pattern" <<<"$output"; then
    printf '  %-62s OK\n' "$label"
  else
    printf '  %-62s ÉCHEC : %s\n' "$label" "$(masked "$output")"
    FAILED=1
  fi
}
PG_URL="host=$INTERNAL_DATA_HOST port=5432 dbname=integris_latex sslmode=verify-full sslrootcert=/ca.crt"
PG_WHO="select current_user || ' tls=' || ssl from pg_stat_ssl where pid = pg_backend_pid()"
psql_as() {
  PGPASSWORD=$2 run -e PGPASSWORD --entrypoint timeout "$PG_IMAGE" -k 2 12 \
    psql "$PG_URL user=$1 connect_timeout=5" -Atc "$PG_WHO"
}
redis_as() {
  local user=$1 password=$2
  shift 2
  REDISCLI_AUTH=$password run -e REDISCLI_AUTH --entrypoint timeout "$REDIS_IMAGE" -k 2 12 \
    redis-cli -t 5 --tls --cacert /ca.crt -h "$INTERNAL_DATA_HOST" -p 6379 --user "$user" "$@"
}
mc_as() {
  local key=$1 secret=$2
  shift 2
  MC_HOST_data="https://$key:$secret@$INTERNAL_DATA_HOST:9000" run -e MC_HOST_data -e SSL_CERT_FILE=/ca.crt \
    --entrypoint timeout "$MINIO_IMAGE" -k 2 12 mc "$@"
}

mc_ok() { mc_as "$@" && echo LISTE-OK; }

say "Images (celles de data-latex, épinglées par empreinte)"
for image in "$PG_IMAGE" "$REDIS_IMAGE" "$MINIO_IMAGE"; do
  bounded 600 docker pull --quiet "$image" >/dev/null
  echo "  ${image%%@*}@${image##*@}" | cut -c1-90
done

say "PostgreSQL ($INTERNAL_DATA_HOST:5432, TLS vérifié, scram-sha-256)"
expect "integris_app, bon mot de passe : connecté en TLS" '^integris_app tls=(t|true)$' psql_as integris_app "$DB_APP_PASSWORD"
expect "integris_owner, bon mot de passe : connecté en TLS" '^integris_owner tls=(t|true)$' psql_as integris_owner "$DB_OWNER_PASSWORD"
expect "integris_app, mauvais mot de passe : refusé" 'password authentication failed for user "integris_app"' psql_as integris_app "$WRONG"
expect "postgres (superutilisateur) depuis app-latex : refusé" 'no pg_hba.conf entry' psql_as postgres "$WRONG"

say "Redis ($INTERNAL_DATA_HOST:6379, TLS seulement)"
expect "api, bon mot de passe : ACL WHOAMI = api" '^api$' redis_as api "$REDIS_API_PASSWORD" ACL WHOAMI
expect "api, mauvais mot de passe : refusé" 'WRONGPASS' redis_as api "$WRONG" ACL WHOAMI
expect "collab, bon mot de passe : PING" '^PONG$' redis_as collab "$REDIS_COLLAB_PASSWORD" PING
expect "collab : lecture d'une clé refusée (canal seulement)" 'NOPERM' redis_as collab "$REDIS_COLLAB_PASSWORD" GET integris:test
expect "sans compte (default coupé) : refusé" 'NOAUTH|WRONGPASS' redis_as default "$WRONG" PING

say "MinIO ($INTERNAL_DATA_HOST:9000, TLS vérifié)"
expect "integris-api, bonne clé : bucket projects lisible" '^LISTE-OK$' mc_ok integris-api "$MINIO_API_SECRET_KEY" ls data/projects
expect "integris-api, mauvaise clé : refusé" 'Access Key Id|signature|Access Denied|InvalidAccessKeyId|SignatureDoesNotMatch' mc_as integris-api "$WRONG" ls data/projects
expect "integris-api : bucket ops non listable (droits limités)" 'Access Denied' mc_as integris-api "$MINIO_API_SECRET_KEY" ls data/ops

for image in "$PG_IMAGE" "$REDIS_IMAGE" "$MINIO_IMAGE"; do bounded 60 docker image rm "$image" >/dev/null 2>&1 || true; done
unset DB_APP_PASSWORD DB_OWNER_PASSWORD REDIS_API_PASSWORD REDIS_COLLAB_PASSWORD MINIO_API_SECRET_KEY SECRET_VALUES
[ "$FAILED" -eq 0 ] || die "au moins un test d'accès a échoué (ci-dessus)"
say "Accès depuis app-latex conformes. Le bundle reste dans $BUNDLE_FILE pour gen-secrets.sh app."
