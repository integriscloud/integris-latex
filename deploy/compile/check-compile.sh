#!/usr/bin/env bash
# Checks of a compilation server once its worker runs (deploy/ETAPE-8-compilation.md):
#   sudo /opt/integris/deploy/compile/check-compile.sh
# With the worker's own accounts (worker.env), from throwaway containers on the host network (the
# Redis and MinIO images of deploy/data/compose.yml, pinned by digest, removed at the end):
#   Redis    TLS checked by the internal authority, user worker, limited to the compilation queues;
#   MinIO    TLS checked, key integris-worker: compile-output written, read and deleted under a
#            test prefix, the bucket projects refused;
#   sandbox  the TeX Live image under gVisor with the worker's settings: no network, non-root, no
#            capability, read-only root;
#   proxy    the worker has no Docker socket and its proxy refuses any other container;
#   services sandbox-proxy listening, the worker connected to both queues.
# Passwords go to the containers through the environment, never in a command line, never printed.
# Every call is bounded; the test containers are named and removed in any case.
set -euo pipefail
. "$(dirname "$0")/../common/lib.sh"

require_root
RELEASE=$SECRETS/release.env
[ -s "$RELEASE" ] || die "$RELEASE manquant (gen-secrets.sh compile1|compile2)"
ROLE=$(env_get "$RELEASE" ROLE)
case "$ROLE" in compile1 | compile2) ;; *) die "rôle $ROLE : ce script est pour compile1 et compile2" ;; esac
require_role_machine "$ROLE" false
load_inventory DATA_IP
DC=$DEPLOY/ops/dc
CA=$SECRETS/tls/ca.crt
[ -s "$CA" ] || die "$CA manquant (gen-secrets.sh)"
# Test bench only: a Docker network instead of the host network (never set on the servers).
NETWORK=${INTEGRIS_DOCKER_NETWORK:-host}
image_of() { sed -n "/^  $1:/,/^  [a-z]/s/^ *image: *//p" "$DEPLOY/data/compose.yml" | head -1; }
REDIS_IMAGE=$(image_of redis)
MINIO_IMAGE=$(image_of minio)
SANDBOX_IMAGE=$(env_read "$SECRETS/sandbox.env" SANDBOX_IMAGE)
SANDBOX_RUNTIME=$(env_read "$SECRETS/sandbox.env" SANDBOX_RUNTIME)

# The worker's accounts, read from its files (never printed).
redis_url=$(env_read "$SECRETS/worker.env" REDIS_URL)
REDIS_PASSWORD=${redis_url#rediss://worker:}
REDIS_PASSWORD=${REDIS_PASSWORD%@*}
MINIO_SECRET=$(env_read "$SECRETS/worker.env" MINIO_WORKER_SECRET_KEY)
if [ -z "$REDIS_PASSWORD" ] || [ "$REDIS_PASSWORD" = "$redis_url" ]; then die "REDIS_URL de worker.env illisible"; fi
[ -n "$MINIO_SECRET" ] || die "MINIO_WORKER_SECRET_KEY vide dans worker.env"
WRONG=wrong-$(random_hex 16)
SECRET_VALUES=("$REDIS_PASSWORD" "$MINIO_SECRET")

masked() {
  local text=$1 secret
  for secret in "${SECRET_VALUES[@]}"; do text=${text//"$secret"/***}; done
  printf '%s' "$text" | tr '\n' ' ' | cut -c1-160
}
NAMES=(--add-host "$INTERNAL_DATA_HOST:$DATA_IP")
[[ $NETWORK == container:* ]] && NAMES=()
RUNS=0
# A throwaway container, named, bounded outside (timeout -k) and removed in any case.
run_named() {
  local limit=$1 name status=0
  shift
  RUNS=$((RUNS + 1))
  name=integris-check-$$-$RUNS
  bounded "$limit" docker run --rm --name "$name" "$@" || status=$?
  bounded 15 docker rm -f "$name" >/dev/null 2>&1 || true
  return "$status"
}
run() { run_named 15 --network "$NETWORK" "${NAMES[@]}" -v "$CA:/ca.crt:ro" "$@"; }
# Files given to the test containers (a test object for MinIO), removed at the end.
WORK=$(mktemp -d)
trap 'rm -rf -- "${WORK:?}"' EXIT
chmod 755 "$WORK"
FAILED=0
# One result line, the label padded by characters (accents count once).
line() { printf '  %s%*s %s\n' "$1" $((66 - ${#1})) '' "$2"; }
# expect <label> <expected text (grep -E)> <command...>
expect() {
  local label=$1 pattern=$2 output
  shift 2
  output=$("$@" 2>&1) || true
  if grep -qE "$pattern" <<<"$output"; then
    line "$label" OK
  else
    line "$label" "ÉCHEC : $(masked "$output")"
    FAILED=1
  fi
}
redis_as() {
  local password=$1
  shift
  REDISCLI_AUTH=$password run -e REDISCLI_AUTH --entrypoint timeout "$REDIS_IMAGE" -k 2 12 \
    redis-cli -t 5 --tls --cacert /ca.crt -h "$INTERNAL_DATA_HOST" -p 6379 --user worker "$@"
}
mc_as() {
  local secret=$1
  shift
  MC_HOST_data="https://integris-worker:$secret@$INTERNAL_DATA_HOST:9000" run -e MC_HOST_data \
    -e SSL_CERT_FILE=/ca.crt -v "$WORK:/in:ro" --entrypoint timeout "$MINIO_IMAGE" -k 2 12 mc "$@"
}
mc_ok() { mc_as "$@" && echo MC-OK; }

say "Images de test (celles de data-latex, épinglées par empreinte)"
for image in "$REDIS_IMAGE" "$MINIO_IMAGE"; do
  bounded 600 docker pull --quiet "$image" >/dev/null
  echo "  ${image%%@*}@${image##*@}" | cut -c1-90
done

say "Redis ($INTERNAL_DATA_HOST:6379, TLS vérifié, compte worker)"
expect "worker, bon mot de passe : ACL WHOAMI = worker" '^worker$' redis_as "$REDIS_PASSWORD" ACL WHOAMI
expect "worker, mauvais mot de passe : refusé" 'WRONGPASS' redis_as "$WRONG" ACL WHOAMI
expect "worker : clé de la file compile accessible" '^[0-9]+$' redis_as "$REDIS_PASSWORD" EXISTS bull:compile:integris-check
expect "worker : clé hors des files de compilation refusée" 'NOPERM' redis_as "$REDIS_PASSWORD" GET integris:check
expect "worker : file des notifications refusée" 'NOPERM' redis_as "$REDIS_PASSWORD" GET bull:notifications:id
expect "worker : commande d'administration refusée" 'NOPERM' redis_as "$REDIS_PASSWORD" CONFIG GET maxmemory

say "MinIO ($INTERNAL_DATA_HOST:9000, TLS vérifié, clé integris-worker)"
OBJECT=compile-output/integris-check/$(random_hex 8).txt
CONTENT=integris-check-$(random_hex 8)
printf '%s' "$CONTENT" >"$WORK/object.txt"
chmod 644 "$WORK/object.txt"
expect "compile-output : écriture d'un objet de test" '^MC-OK$' mc_ok "$MINIO_SECRET" cp /in/object.txt "data/$OBJECT"
expect "compile-output : relecture identique" "^$CONTENT\$" mc_as "$MINIO_SECRET" cat "data/$OBJECT"
expect "compile-output : suppression" '^MC-OK$' mc_ok "$MINIO_SECRET" rm "data/$OBJECT"
expect "projects : liste refusée" 'Access Denied' mc_as "$MINIO_SECRET" ls data/projects
expect "projects : lecture refusée" 'Access Denied|Insufficient permissions' mc_as "$MINIO_SECRET" cat data/projects/integris-check
expect "mauvaise clé : refusée" 'Access Key Id|signature|Access Denied|InvalidAccessKeyId|SignatureDoesNotMatch' mc_as "$WRONG" cat "data/$OBJECT"

say "Bac à sable ($SANDBOX_IMAGE, runtime $SANDBOX_RUNTIME, réglages du worker)"
# The flags of apps/worker/src/sandbox.ts; only the command differs (a probe, not compile.sh).
# shellcheck disable=SC2016 # evaluated inside the sandbox
probe=$(run_named 90 --runtime="$SANDBOX_RUNTIME" --network=none --read-only --cap-drop=ALL \
  --security-opt=no-new-privileges --user=10001:10001 --cpus=1 --memory=512m --memory-swap=512m \
  --pids-limit=64 --tmpfs=/work:rw,nosuid,nodev,size=64m,mode=0700,uid=10001,gid=10001 \
  --tmpfs=/tmp:rw,nosuid,nodev,size=64m,mode=1777 --log-driver=none --hostname=sandbox \
  --dns=127.0.0.1 --ipc=none --entrypoint bash "$SANDBOX_IMAGE" -c '
    echo "kernel=$(uname -r)"
    echo "uid=$(id -u)"
    awk "\$2 == \"/\" {split(\$4, o, \",\"); print \"rootfs=\" o[1]}" /proc/mounts
    echo "interfaces=$(awk "NR > 2 {sub(/:.*/, \"\"); gsub(/ /, \"\"); printf \"%s \", \$0}" /proc/net/dev)"
    if (exec 3<>/dev/tcp/1.1.1.1/443) 2>/dev/null; then echo network=open; else echo network=none; fi
    grep -E "^(CapEff|NoNewPrivs):" /proc/self/status | tr -d "\t" | tr ":" "="
    touch /work/probe && echo workdir=writable' </dev/null 2>&1 || true)
field() { sed -n "s/^$1=//p" <<<"$probe" | head -1; }
check_field() {
  local label=$1 key=$2 pattern=$3 value
  value=$(field "$key")
  if [[ $value =~ $pattern ]]; then line "$label" OK; else
    line "$label" "ÉCHEC : $key=${value:-?}"
    FAILED=1
  fi
}
check_field "gVisor (noyau du bac à sable, pas celui de l'hôte)" kernel 'gvisor'
check_field "utilisateur non root (10001)" uid '^10001$'
check_field "système de fichiers racine en lecture seule" rootfs '^ro$'
check_field "aucune interface réseau hors boucle locale" interfaces '^lo ?$'
check_field "aucune connexion sortante" network '^none$'
check_field "aucune capacité" CapEff '^0+$'
check_field "no-new-privileges" NoNewPrivs '^1$'
check_field "dossier de travail en mémoire, inscriptible" workdir '^writable$'

say "Proxy du socket Docker et services"
expect "worker : pas de socket Docker dans son conteneur" '^ABSENT$' \
  bounded 20 "$DC" exec -T worker sh -c 'test -e /var/run/docker.sock && echo PRESENT || echo ABSENT'
expect "proxy : un autre conteneur que le bac à sable est refusé" 'refused by the sandbox proxy' \
  bounded 30 "$DC" exec -T worker docker run --rm alpine true
expect "sandbox-proxy en écoute" 'sandbox proxy listening' bounded 20 "$DC" logs --no-log-prefix sandbox-proxy
expect "worker connecté à Redis (files compile et wizard-preview)" 'worker connected to Redis' \
  bounded 20 "$DC" logs --no-log-prefix worker
connected=$(bounded 20 "$DC" logs --no-log-prefix worker 2>&1 | grep -c 'worker connected to Redis' || true)
line "  lignes « worker connected to Redis »" "$connected (2 au moins)"
[ "$connected" -ge 2 ] || FAILED=1

for image in "$REDIS_IMAGE" "$MINIO_IMAGE"; do bounded 60 docker image rm "$image" >/dev/null 2>&1 || true; done
unset REDIS_PASSWORD MINIO_SECRET SECRET_VALUES redis_url
[ "$FAILED" -eq 0 ] || die "au moins un contrôle a échoué (ci-dessus)"
say "Serveur $ROLE conforme : comptes limités, bac à sable isolé, proxy en place."
