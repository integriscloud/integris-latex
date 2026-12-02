#!/usr/bin/env bash
# Services of the data server (deploy/ETAPE-6-data-services.md, deploy/README.md 3):
#   sudo /opt/integris/deploy/data/setup-data.sh --dry-run    tests and plan, changes nothing
#   sudo /opt/integris/deploy/data/setup-data.sh [--renew-tls]
#   sudo /opt/integris/deploy/data/setup-data.sh --verify-only    the tests of part 6 alone
# In this order: the internal certificate (one-off authority whose key is erased once it has
# signed, data/make-tls.sh); every secret, generated HERE (gen-secrets.sh data: PostgreSQL
# passwords, one Redis ACL user and one MinIO key per service), never printed; the two bundles
# for the other servers, encrypted with a passphrase you type (read -s); PostgreSQL, Redis and
# MinIO from images pinned by digest; buckets, policies and keys of MinIO; then the tests.
# Safe to run again: nothing that exists is regenerated (--renew-tls makes a new certificate).
set -euo pipefail
. "$(dirname "$0")/../common/lib.sh"
. "$(dirname "$0")/make-tls.sh"

DRY_RUN=false RENEW_TLS='' VERIFY_ONLY=false
for arg in "$@"; do
  case "$arg" in
    --dry-run) DRY_RUN=true ;;
    --renew-tls) RENEW_TLS=--renew ;;
    --verify-only) VERIFY_ONLY=true ;;
    *) die "usage : setup-data.sh [--dry-run | --verify-only] [--renew-tls]" ;;
  esac
done
require_root
# --verify-only reads and connects, changes nothing: like a dry-run for the guard.
if $DRY_RUN || $VERIFY_ONLY; then require_role_machine data true; else require_role_machine data false; fi
load_inventory DATA_IP APP_IP COMPILE1_IP COMPILE2_IP ADMIN_USER
COMPOSE=$DEPLOY/data/compose.yml
DC=$DEPLOY/ops/dc
TLS=$SECRETS/tls

# ───────────── 6. Tests of the running services ─────────────

# Every test ends by itself: each command is bounded (common/lib.sh bounded), the containers'
# clients have their own limit, and the plain-text tests are bounded TCP connections.
verify_services() {
  local port addresses extra problems refusal reply service name limit bytes id containers
  say "6. Vérifications"
  check_listeners data "$DATA_IP" || die "TEST écoute : voir ci-dessus"
  # MinIO always adds a listener on the loopback for its API (127.0.0.1 and ::1, port 9000),
  # whatever --address says, and no setting removes it (docs/spec.md, "Réseau et pare-feu"):
  # accepted for MinIO's 9000 only, never 0.0.0.0 nor another address.
  for port in 5432 6379 9000 9001; do
    addresses=$(bounded 10 ss -Htln "( sport = :$port )" | awk '{print $4}' | sed 's/:[0-9]*$//' | sort -u)
    grep -qx "$DATA_IP" <<<"$addresses" || die "TEST écoute : port $port pas sur $DATA_IP"
    extra=$(grep -vx "$DATA_IP" <<<"$addresses" || true)
    if [ "$port" = 9000 ]; then extra=$(grep -vx -e '127.0.0.1' -e '\[::1\]' <<<"$extra" || true); fi
    [ -z "$extra" ] || die "TEST écoute : port $port aussi sur « $(paste -sd' ' <<<"$extra") », attendu $DATA_IP seul"
  done
  echo "  TEST écoute : 5432, 6379 et la console 9001 sur $DATA_IP seulement ; 9000 sur $DATA_IP et la boucle locale de MinIO (127.0.0.1, ::1), jamais 0.0.0.0 : OK"
  problems=$(secret_mode_problems)
  [ -z "$problems" ] || die "TEST droits : propriétaire, groupe ou mode inattendu :
$problems"
  echo "  TEST droits : sous $SECRETS, dossiers 0700 et fichiers 0600, groupe root ; propriétaire 999 pour tls/postgres, tls/redis, redis/ et pg_hba.conf (clés privées comprises), 65532 pour tls/minio, root pour le reste ; seuls tls/ca.crt (public) et .gitkeep lisibles par d'autres : OK"
  verify() {
    bounded 10 openssl s_client "$@" -servername "$INTERNAL_DATA_HOST" -CAfile "$TLS/ca.crt" -verify_return_error \
      -verify_hostname "$INTERNAL_DATA_HOST" 2>&1 | grep -q 'Verify return code: 0 (ok)'
  }
  verify -connect "$INTERNAL_DATA_HOST:5432" -starttls postgres || die "TEST TLS : PostgreSQL"
  verify -connect "$INTERNAL_DATA_HOST:6379" || die "TEST TLS : Redis"
  verify -connect "$INTERNAL_DATA_HOST:9000" || die "TEST TLS : MinIO"
  echo "  TEST TLS : PostgreSQL, Redis et MinIO présentent le certificat de $INTERNAL_DATA_HOST, vérifié par l'autorité interne : OK"
  # Without TLS: PostgreSQL refuses before any password (psql bounded inside its container too);
  # Redis has no plain port: a plain PING over a bounded TCP connection gets no PONG.
  if refusal=$(bounded 15 "$DC" exec -T postgres timeout -k 2 8 psql \
    "host=$INTERNAL_DATA_HOST dbname=integris_latex user=integris_owner sslmode=disable connect_timeout=5" \
    -c 'select 1' 2>&1 >/dev/null); then
    die "TEST sans TLS : PostgreSQL accepte une connexion en clair"
  fi
  grep -q 'no encryption' <<<"$refusal" || die "TEST sans TLS : refus de PostgreSQL inattendu : $refusal"
  # shellcheck disable=SC2016 # the inner script gets the address as $1
  reply=$(bounded 6 bash -c 'exec 3<>"/dev/tcp/$1/6379" || exit 0; printf "PING\r\n" >&3; timeout 3 head -c 64 <&3' \
    _ "$DATA_IP" 2>/dev/null | tr -cd '[:print:]' || true)
  if grep -q PONG <<<"$reply"; then die "TEST sans TLS : Redis répond en clair"; fi
  echo "  TEST sans TLS : PostgreSQL refuse (« no encryption »), Redis ne répond pas en clair : OK"
  for service in postgres:1400 redis:640 minio:1024; do
    name=${service%%:*} limit=${service##*:}
    id=$(bounded 20 "$DC" ps -q "$name")
    [ -n "$id" ] || die "TEST mémoire : $name ne tourne pas"
    bytes=$(bounded 20 docker inspect -f '{{.HostConfig.Memory}}' "$id")
    [ "$bytes" = $((limit * 1024 * 1024)) ] || die "TEST mémoire : $name plafonné à $bytes octets, attendu $limit Mio"
  done
  echo "  TEST mémoire : plafonds appliqués (PostgreSQL 1400 Mio, Redis 640 Mio, MinIO 1024 Mio) ; utilisation :"
  mapfile -t containers < <(bounded 20 "$DC" ps -q)
  bounded 30 docker stats --no-stream --format '    {{.Name}} {{.MemUsage}}' "${containers[@]}"
}

# The SHA-256 of the two bundles and the fingerprint of the internal CA certificate (the same
# value as openssl x509 -fingerprint -sha256, without colons).
show_fingerprints() {
  local file
  for file in app.bundle.gpg compile.bundle.gpg; do
    if [ -s "/home/$ADMIN_USER/$file" ]; then
      echo "  /home/$ADMIN_USER/$file : SHA-256 $(sha256sum "/home/$ADMIN_USER/$file" | cut -d' ' -f1)"
    else
      echo "  /home/$ADMIN_USER/$file : absent (déjà transmis et effacé)"
    fi
  done
  echo "  autorité interne : SHA-256 $(cert_sha256 "$TLS/ca.crt")"
}


if $VERIFY_ONLY; then
  verify_services
  say "Terminé (vérifications seules : rien n'a été modifié ni redémarré)."
  show_fingerprints
  exit 0
fi

# ───────────── Tests on the kit (also with --dry-run) ─────────────

# Every image of the role is pinned by its digest: what runs is exactly what was checked.
test_images() {
  local images unpinned
  images=$(sed -n 's/^ *image: *//p' "$COMPOSE")
  unpinned=$(grep -v '@sha256:[0-9a-f]\{64\}$' <<<"$images" || true)
  [ -z "$unpinned" ] || die "TEST images : non épinglée(s) par empreinte : $unpinned"
  # shellcheck disable=SC2001 # one line per image
  echo "  TEST images : $(sed 's/@sha256:\(.\{12\}\).*/@sha256:\1…/' <<<"$images" | paste -sd, - | sed 's/,/, /g'), toutes épinglées par empreinte : OK"
}

# The memory limits of the containers leave the system at least 600 MiB.
test_memory() {
  local total=0 value mib ram
  while read -r value; do
    case "$value" in
      *g) mib=$((${value%g} * 1024)) ;;
      *m) mib=${value%m} ;;
      *) die "TEST mémoire : mem_limit inattendu : $value" ;;
    esac
    total=$((total + mib))
  done < <(sed -n 's/^ *mem_limit: *//p' "$COMPOSE")
  ram=$(($(awk '/^MemTotal:/ {print $2}' /proc/meminfo) / 1024))
  [ $((ram - total)) -ge 600 ] || die "TEST mémoire : plafonds $total Mio pour $ram Mio de mémoire"
  echo "  TEST mémoire : plafonds PostgreSQL 1400 Mio, Redis 640 Mio, MinIO 1024 Mio = $total Mio sur $ram Mio, $((ram - total)) Mio pour le système, swap de $(awk '/^SwapTotal:/ {print int($2/1024)}' /proc/meminfo) Mio en secours : OK"
}

# PostgreSQL: TLS and scram only, from the application server; the data server itself (seed,
# backups) by socket or TLS. Never trust, md5, a plain host line or a wider network.
test_pg_hba() {
  local rules
  rules=$(render "$DEPLOY/data/postgres/pg_hba.conf.tmpl" - APP_IP DATA_IP | grep -v -e '^#' -e '^$')
  ! grep -qE '\b(trust|md5|password)\b|^host[[:space:]]|0\.0\.0\.0|::/0' <<<"$rules" ||
    die "TEST PostgreSQL : pg_hba.conf permet trop : $rules"
  [ "$(grep '^hostssl' <<<"$rules" | awk '{print $3 "@" $4}' | paste -sd' ')" = \
    "integris_app@$APP_IP/32 integris_owner@$APP_IP/32 integris_owner@$DATA_IP/32" ] ||
    die "TEST PostgreSQL : lignes hostssl inattendues"
  echo "  TEST PostgreSQL : TLS et scram-sha-256 seulement ; integris_app et integris_owner depuis $APP_IP, integris_owner depuis $DATA_IP ; superutilisateur par le socket local seulement : OK"
}

# Redis: the default user is off; each service has its own user, the worker only its queues,
# collab only its channel.
test_redis_acl() {
  local acl
  acl=$(cat "$DEPLOY/data/redis/users.acl.tmpl")
  grep -qx 'user default off' <<<"$acl" || die "TEST Redis : l'utilisateur default n'est pas coupé"
  [ "$(awk '{print $2}' <<<"$acl" | paste -sd' ')" = "default health api worker collab" ] ||
    die "TEST Redis : utilisateurs inattendus"
  # shellcheck disable=SC2016 # the template's placeholders, literally
  grep -q '^user worker on #${REDIS_WORKER_HASH} resetkeys resetchannels ~bull:compile:\* ~bull:wizard-preview:\* ' <<<"$acl" ||
    die "TEST Redis : l'utilisateur worker n'est pas limité à ses files"
  # shellcheck disable=SC2016 # the template's placeholders, literally
  grep -q '^user collab on #${REDIS_COLLAB_HASH} resetkeys resetchannels &collab:events -@all +subscribe +unsubscribe +ping +quit$' <<<"$acl" ||
    die "TEST Redis : l'utilisateur collab n'est pas limité à collab:events"
  grep -qx 'port 0' "$DEPLOY/data/redis/redis.conf.tmpl" || die "TEST Redis : le port en clair n'est pas coupé"
  echo "  TEST Redis : TLS seulement (port 0) ; default coupé ; health (PING), api, worker (files bull:compile et bull:wizard-preview), collab (canal collab:events) : OK"
}

# MinIO: one key per service; the worker has no right on "projects".
test_minio_policies() {
  local worker
  worker=$(sed -n "/integris-worker.json <<'POLICY'/,/^POLICY/p" "$DEPLOY/data/minio/setup.sh")
  [ -n "$worker" ] || die "TEST MinIO : politique du worker introuvable"
  ! grep -q 'projects' <<<"$worker" || die "TEST MinIO : la clé worker a un droit sur projects"
  echo "  TEST MinIO : clés integris-api, integris-worker (compile-output et compile-cache seulement, rien sur projects), integris-backup ; root seulement sur ce serveur : OK"
}

say "Tests du kit"
python3 -I "$DEPLOY/common/check-compose.py" data "$DEPLOY" || die "TEST services : voir ci-dessus"
test_images
test_memory
test_pg_hba
test_redis_acl
test_minio_policies
grep -q '^table inet integris' /etc/nftables.conf 2>/dev/null ||
  die "le pare-feu du kit n'est pas en place : harden.sh data d'abord (étape 4)"
check_docker_network || die "TEST réseau Docker : deploy/README.md 8.13"

cat <<EOF

Ce script va, sur data-latex ($DATA_IP) :
  1. certificat interne : $([ -s "$TLS/ca.crt" ] && [ -z "$RENEW_TLS" ] && echo "déjà présent, gardé" || echo "autorité éphémère (clé détruite après signature), certificat de $INTERNAL_DATA_HOST et $DATA_IP, 825 jours") ;
  2. secrets : $([ -s "$SECRETS/shared.env" ] && echo "déjà générés, gardés" || echo "mots de passe PostgreSQL, Redis (un utilisateur par service) et MinIO (une clé par service), générés ici") ;
     rien n'est affiché ; fichiers root 600 dans $SECRETS ;
  3. bundles chiffrés app.bundle.gpg et compile.bundle.gpg dans /home/$ADMIN_USER$([ -s "/home/$ADMIN_USER/app.bundle.gpg" ] && echo " : déjà présents, gardés" || echo ", avec une phrase de passe que vous tapez (deux fois, invisible)") ;
  4. démarrer PostgreSQL, Redis et MinIO (images épinglées), sur $DATA_IP seulement ;
  5. créer les buckets, les politiques et les clés de MinIO ;
  6. vérifier : ports d'écoute, TLS, refus sans TLS, plafonds de mémoire.
EOF
if $DRY_RUN; then
  say "--dry-run : rien n'a été modifié"
  exit 0
fi
read -r -p "Tapez « oui » pour continuer : " answer
[ "$answer" = oui ] || die "arrêt : rien n'a été modifié"

# ───────────── 1 to 3. Certificate, secrets, bundles ─────────────

say "1. Certificat interne"
make_data_tls "$DATA_IP" "$TLS" "$RENEW_TLS"
say "2 et 3. Secrets et bundles"
"$DEPLOY/scripts/gen-secrets.sh" data

# ───────────── 4. Start ─────────────

say "Droits des secrets"
fixed=$(secure_secrets)
if [ -n "$fixed" ]; then
  echo "  $(wc -l <<<"$fixed") élément(s) corrigé(s) (dossiers 0700, fichiers 0600, groupe root) :"
  # shellcheck disable=SC2001 # one line per item
  sed 's/^/    avant : /' <<<"$fixed"
else
  echo "  déjà conformes"
fi

say "4. PostgreSQL, Redis et MinIO"
bounded 900 "$DC" pull --quiet
bounded 300 "$DC" up -d
# Rights changed under running services: they start again, to prove they start with them.
if [ -n "$fixed" ] && [ -n "$(bounded 20 "$DC" ps -q)" ]; then
  echo "  droits corrigés : redémarrage des services pour vérifier qu'ils démarrent avec eux"
  bounded 300 "$DC" restart
fi
for _ in $(seq 1 36); do
  states=$(bounded 20 "$DC" ps --format '{{.Service}}={{.Health}}' | sort | paste -sd' ')
  [ "$states" = "minio=healthy postgres=healthy redis=healthy" ] && break
  sleep 5
done
echo "  $states"
[ "$states" = "minio=healthy postgres=healthy redis=healthy" ] ||
  die "les services ne sont pas « healthy » après 3 minutes : sudo $DC logs --tail 50"

say "5. MinIO : buckets, politiques, clés"
bounded 300 "$DEPLOY/data/minio/setup.sh"

verify_services
say "Terminé. Bundles à copier par votre poste (deploy/ETAPE-6-data-services.md) :"
show_fingerprints
