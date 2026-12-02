#!/usr/bin/env bash
# Generates every random secret ON THE SERVER and writes the environment files of its role in
# /opt/integris/deploy/secrets (mode 600, root). No secret is in the repository (deploy/README.md).
#   sudo deploy/scripts/gen-secrets.sh data                (run by data/setup-data.sh)
#   sudo deploy/scripts/gen-secrets.sh data --bundles      bundles made again (same secrets)
#   sudo deploy/scripts/gen-secrets.sh app      --bundle /home/<admin>/app.bundle.gpg
#   sudo deploy/scripts/gen-secrets.sh app      --external          the external secrets missing
#   sudo deploy/scripts/gen-secrets.sh app      --replace <NAME>    one of them, typed again
#   sudo deploy/scripts/gen-secrets.sh compile1 --bundle /home/<admin>/compile.bundle.gpg
#   sudo deploy/scripts/gen-secrets.sh compile2 --bundle /home/<admin>/compile.bundle.gpg
# The data server generates the passwords of PostgreSQL, Redis and MinIO and leaves two bundles,
# ENCRYPTED with a passphrase you type (read -s, never displayed nor written), in the home of the
# administration account: app.bundle.gpg and compile.bundle.gpg, with the internal CA
# certificate. You carry them through your workstation (the servers do not talk SSH to each
# other, latex-dev never sees them), check their SHA-256 at each end, and the receiving server
# asks the same passphrase, then erases its copy. No secret is ever printed.
# A file that already exists is never overwritten: run again after a change of template only
# after moving the old file away.
set -euo pipefail
. "$(dirname "$0")/../common/lib.sh"

ROLE=${1:-}
BUNDLE=
REMAKE_BUNDLES=false
EXTERNAL_ONLY=false
REPLACE=
case "${2:-}" in
  --bundle) BUNDLE=${3:-} ;;
  --bundles) REMAKE_BUNDLES=true ;;
  --external) EXTERNAL_ONLY=true ;;
  --replace) EXTERNAL_ONLY=true REPLACE=${3:?--replace <NOM>} ;;
esac
case "$ROLE" in
  data | app | compile1 | compile2) ;;
  *) die "usage : gen-secrets.sh <data|app|compile1|compile2> [--bundle <fichier>]" ;;
esac
require_root
load_inventory APP_IP DATA_IP ADMIN_USER APP_DOMAIN FILES_DOMAIN IMAGE_REPO
install -d -m 0700 "$SECRETS"
umask 077

# Renders a template of deploy/env into /opt/integris/deploy/secrets unless the file exists.
write_env() {
  local name=$1
  shift
  local target=$SECRETS/$name
  if [ -e "$target" ]; then
    echo "  $target existe déjà : inchangé"
    return
  fi
  render "$DEPLOY/env/$name.tmpl" "$target" "$@"
  chmod 600 "$target"
  echo "  $target écrit"
}

# Compose variables of the server (addresses, images): read by deploy/ops/dc.
write_release() {
  local target=$SECRETS/release.env
  [ -e "$target" ] || {
    printf '# Compose variables of this server (deploy/ops). IMAGE_TAG: the commit deployed.\n' >"$target"
  }
  env_set "$target" ROLE "$ROLE"
  env_set "$target" APP_IP "$APP_IP"
  env_set "$target" DATA_IP "$DATA_IP"
  env_set "$target" APP_DOMAIN "$APP_DOMAIN"
  env_set "$target" FILES_DOMAIN "$FILES_DOMAIN"
  env_set "$target" IMAGE_REPO "$IMAGE_REPO"
  grep -q '^IMAGE_TAG=' "$target" || env_set "$target" IMAGE_TAG ""
  chmod 600 "$target"
}

# Decrypts the bundle written by the data server (passphrase typed here) into the environment
# of this script only, and installs the internal CA certificate it carries.
read_bundle() {
  bundle_load "$BUNDLE"
  install -d -m 0700 "$SECRETS/tls"
  printf '%s' "$INTERNAL_CA_B64" | base64 -d >"$SECRETS/tls/ca.crt"
  chmod 644 "$SECRETS/tls/ca.crt"
  echo "  autorité interne installée : $SECRETS/tls/ca.crt (SHA-256 $(cert_sha256 "$SECRETS/tls/ca.crt"))"
}

forget_bundle() { shred -u "$BUNDLE" 2>/dev/null || rm -f "$BUNDLE"; }

sha() { printf '%s' "$1" | sha256sum | cut -d' ' -f1; }

# The two encrypted bundles of the data server, in the home of the administration account, unless
# they exist (--bundles makes them again). Nothing secret is printed: names and SHA-256 only.
make_bundles() {
  local home_dir=/home/$ADMIN_USER ca_b64 file
  if [ -s "$home_dir/app.bundle.gpg" ] && [ -s "$home_dir/compile.bundle.gpg" ] && ! $REMAKE_BUNDLES; then
    echo "  bundles déjà présents dans $home_dir : gardés (--bundles pour les refaire)"
  else
    [ -s "$SECRETS/tls/ca.crt" ] || die "$SECRETS/tls/ca.crt manquant : le certificat interne vient d'abord (data/setup-data.sh)"
    ca_b64=$(base64 -w0 "$SECRETS/tls/ca.crt")
    say "Bundles chiffrés pour les autres serveurs (dans $home_dir, à copier par votre poste)"
    echo "Choisissez la phrase de passe des bundles : vous la retaperez sur app-latex et les workers."
    read_passphrase BUNDLE_PASSPHRASE --new
    umask 077
    {
      echo "# For gen-secrets.sh app. Never commit, never keep."
      echo "DB_APP_PASSWORD=$DB_APP_PASSWORD"
      echo "DB_OWNER_PASSWORD=$DB_OWNER_PASSWORD"
      echo "REDIS_API_PASSWORD=$REDIS_API_PASSWORD"
      echo "REDIS_COLLAB_PASSWORD=$REDIS_COLLAB_PASSWORD"
      echo "MINIO_API_SECRET_KEY=$MINIO_API_SECRET_KEY"
      echo "INTERNAL_CA_B64=$ca_b64"
    } | encrypt_to "$home_dir/app.bundle.gpg" BUNDLE_PASSPHRASE
    {
      echo "# For gen-secrets.sh compile1 and compile2. Never commit, never keep."
      echo "REDIS_WORKER_PASSWORD=$REDIS_WORKER_PASSWORD"
      echo "MINIO_WORKER_SECRET_KEY=$MINIO_WORKER_SECRET_KEY"
      echo "INTERNAL_CA_B64=$ca_b64"
    } | encrypt_to "$home_dir/compile.bundle.gpg" BUNDLE_PASSPHRASE
    unset BUNDLE_PASSPHRASE
    chown "$ADMIN_USER:" "$home_dir/app.bundle.gpg" "$home_dir/compile.bundle.gpg"
    chmod 600 "$home_dir/app.bundle.gpg" "$home_dir/compile.bundle.gpg"
  fi
  for file in app.bundle.gpg compile.bundle.gpg; do
    echo "  $home_dir/$file : SHA-256 $(sha256sum "$home_dir/$file" | cut -d' ' -f1)"
  done
  echo "  autorité interne : SHA-256 $(cert_sha256 "$SECRETS/tls/ca.crt")"
}

# ───────────── External secrets of the application server ─────────────
# Typed by hand on app-latex (decision of 2 December 2026), with the name each one has on the
# platform of Integris Cloud so that it is easy to find there. "secret": read -s, typed twice;
# "visible": typed once, on screen. Only the length of a value is ever printed; nothing goes to a
# command line (pure bash writes), a log or the repository.
# Our name | name on the platform of Integris Cloud | kind | rule
EXTERNAL=(
  "LIGDICASH_API_KEY|LIGDICASH_API_KEY|secret|"
  "LIGDICASH_AUTH_TOKEN|LIGDICASH_AUTH_TOKEN|secret|"
  "SMTP_HOST|SMTP_HOST|visible|host"
  "SMTP_PORT|SMTP_PORT|visible|port"
  "SMTP_SECURE|SMTP_SECURE|visible|bool"
  "SMTP_USER|SMTP_USER|secret|"
  "SMTP_PASSWORD|SMTP_PASSWORD|secret|"
  "SMTP_FROM|SMTP_FROM|visible|address"
  "SMTP_FROM_NAME|SMTP_FROM_NAME|visible|"
  "LIGDICASH_SMS_API_KEY|SMS_API_KEY|secret|"
  "LIGDICASH_SMS_TOKEN|SMS_TOKEN|secret|"
  "LIGDICASH_SMS_API_URL|SMS_API_URL|visible|https"
)

# Writes KEY='value' in an env file without any external command (no value in a command line),
# atomically, mode 600. Single quotes: Docker Compose reads the value as is (no $ nor #).
env_put() {
  local file=$1 key=$2 value=$3 line out='' found=false
  while IFS= read -r line || [ -n "$line" ]; do
    if [[ $line == "$key="* ]]; then
      out+="$key='$value'"$'\n'
      found=true
    else
      out+="$line"$'\n'
    fi
  done <"$file"
  $found || out+="$key='$value'"$'\n'
  (umask 077 && printf '%s' "$out" >"$file.new")
  mv -f "$file.new" "$file"
  chmod 600 "$file"
}

# True when KEY has no real value yet in FILE (absent, empty or __FILL_ME__).
env_missing() {
  local value
  value=$(env_get "$1" "$2")
  value=${value#\'}
  value=${value%\'}
  [ -z "$value" ] || [ "$value" = __FILL_ME__ ]
}

# Checks a typed value; prints why it is refused, nothing when it is accepted.
external_refusal() {
  local value=$1 rule=$2
  case "$value" in *"'"* | *$'\n'*) echo "apostrophe ou retour à la ligne non pris en charge" && return ;; esac
  case "$rule" in
    port) [[ $value =~ ^[0-9]{1,5}$ ]] || echo "un numéro de port est attendu (ex. 465 ou 587)" ;;
    bool) [[ $value =~ ^(true|false)$ ]] || echo "true (port 465) ou false (STARTTLS, port 587) est attendu" ;;
    address) [[ $value =~ ^[^[:space:]\<\>@]+@[^[:space:]\<\>@]+$ ]] || echo "l'adresse seule est attendue (ex. no-reply@integriscloud.com), le nom va dans SMTP_FROM_NAME" ;;
    https) [[ $value =~ ^https://[^[:space:]]+$ ]] || echo "une adresse https:// est attendue" ;;
    host) [[ $value =~ ^[A-Za-z0-9.-]+$ ]] || echo "un nom d'hôte est attendu (ex. mail.integriscloud.com)" ;;
  esac
}

# Asks the external secrets that are missing (or the one of --replace), then writes them after
# a summary and a confirmation.
ask_external() {
  local file=$SECRETS/api.env entry ours theirs kind rule value again refusal count=0
  local -A typed=()
  local -a order=()
  [ -s "$file" ] || die "$file manquant : gen-secrets.sh app --bundle … d'abord"
  if [ -n "$REPLACE" ]; then
    local known=false
    for entry in "${EXTERNAL[@]}"; do
      IFS='|' read -r ours theirs kind rule <<<"$entry"
      if [ "$REPLACE" = "$ours" ] || [ "$REPLACE" = "$theirs" ]; then known=true; fi
    done
    $known || die "--replace : nom inconnu ($REPLACE) ; noms possibles : $(for entry in "${EXTERNAL[@]}"; do printf '%s ' "${entry%%|*}"; done)"
  fi
  say "Secrets externes (plateforme mère Integris Cloud)"
  echo "Une valeur à la fois. Les secrets sont invisibles à la saisie et demandés deux fois ;"
  echo "après chaque saisie, seule sa longueur est affichée."
  for entry in "${EXTERNAL[@]}"; do
    IFS='|' read -r ours theirs kind rule <<<"$entry"
    if [ -n "$REPLACE" ]; then
      [ "$REPLACE" = "$ours" ] || [ "$REPLACE" = "$theirs" ] || continue
    elif ! env_missing "$file" "$ours"; then
      continue
    fi
    while :; do
      if [ "$kind" = secret ]; then
        read -r -s -p "$ours (plateforme mère : $theirs), invisible : " value
        echo
      else
        read -r -p "$ours (plateforme mère : $theirs) : " value
      fi
      if [ -z "$value" ]; then
        warn "valeur vide refusée"
        continue
      fi
      refusal=$(external_refusal "$value" "$rule")
      if [ -n "$refusal" ]; then
        warn "$refusal"
        continue
      fi
      if [ "$kind" = secret ]; then
        read -r -s -p "$ours, encore une fois : " again
        echo
        if [ "$value" != "$again" ]; then
          warn "les deux saisies diffèrent : recommencez"
          continue
        fi
      fi
      break
    done
    unset again
    typed[$ours]=$value
    order+=("$ours|$theirs")
    echo "  $ours : ${#value} caractères"
    count=$((count + 1))
  done
  if [ "$count" -eq 0 ]; then
    echo "  toutes les valeurs externes sont déjà renseignées (--replace <NOM> pour en changer une)"
    return
  fi
  say "Récapitulatif (noms et longueurs seulement)"
  for entry in "${order[@]}"; do
    printf '  %-24s <- %-22s %3d caractères\n' "${entry%%|*}" "${entry#*|}" "${#typed[${entry%%|*}]}"
  done
  read -r -p "Écrire ces $count valeur(s) dans $file ? Tapez « oui » : " value
  if [ "$value" != oui ]; then
    typed=()
    die "arrêt : rien n'a été écrit"
  fi
  for entry in "${order[@]}"; do env_put "$file" "${entry%%|*}" "${typed[${entry%%|*}]}"; done
  typed=()
  echo "  $count valeur(s) écrite(s) dans $file (root, 600)"
  local left=()
  for entry in "${EXTERNAL[@]}"; do
    if env_missing "$file" "${entry%%|*}"; then left+=("${entry%%|*}"); fi
  done
  if [ "${#left[@]}" -gt 0 ]; then warn "encore à saisir : ${left[*]}"; fi
}

case "$ROLE" in
  data)
    SHARED=$SECRETS/shared.env
    if [ ! -e "$SHARED" ]; then
      say "Génération des mots de passe du serveur Données"
      {
        echo "# Passwords generated on this server (gen-secrets.sh data). Never copy this file."
        for name in DB_SUPERUSER_PASSWORD DB_OWNER_PASSWORD DB_APP_PASSWORD MINIO_ROOT_PASSWORD \
          MINIO_API_SECRET_KEY MINIO_WORKER_SECRET_KEY MINIO_BACKUP_SECRET_KEY \
          REDIS_HEALTH_PASSWORD REDIS_API_PASSWORD REDIS_WORKER_PASSWORD REDIS_COLLAB_PASSWORD; do
          echo "$name=$(random_hex 32)"
        done
      } >"$SHARED"
      chmod 600 "$SHARED"
    fi
    set -a
    # shellcheck disable=SC1090
    . "$SHARED"
    set +a
    export REDIS_HEALTH_HASH REDIS_API_HASH REDIS_WORKER_HASH REDIS_COLLAB_HASH
    REDIS_HEALTH_HASH=$(sha "$REDIS_HEALTH_PASSWORD")
    REDIS_API_HASH=$(sha "$REDIS_API_PASSWORD")
    REDIS_WORKER_HASH=$(sha "$REDIS_WORKER_PASSWORD")
    REDIS_COLLAB_HASH=$(sha "$REDIS_COLLAB_PASSWORD")

    say "Fichiers du serveur Données"
    write_env postgres.env DB_SUPERUSER_PASSWORD DB_OWNER_PASSWORD DB_APP_PASSWORD
    write_env minio.env MINIO_ROOT_PASSWORD
    write_env redis.env REDIS_HEALTH_PASSWORD
    write_env seed.env DB_OWNER_PASSWORD MINIO_ROOT_PASSWORD
    # backup.env (restic password typed by you, account of the backup space) is written by
    # deploy/backup/setup.sh, on every server.
    install -d -m 0700 -o 999 -g 0 "$SECRETS/redis"
    # The ACL file holds SHA-256 hashes only, readable by the Redis user of the container.
    render "$DEPLOY/data/redis/users.acl.tmpl" "$SECRETS/redis/users.acl" \
      REDIS_HEALTH_HASH REDIS_API_HASH REDIS_WORKER_HASH REDIS_COLLAB_HASH
    render "$DEPLOY/data/redis/redis.conf.tmpl" "$SECRETS/redis/redis.conf" DATA_IP
    chown -R 999:0 "$SECRETS/redis"
    chmod 600 "$SECRETS/redis/users.acl" "$SECRETS/redis/redis.conf"
    render "$DEPLOY/data/postgres/pg_hba.conf.tmpl" "$SECRETS/pg_hba.conf" APP_IP DATA_IP
    chown 999:0 "$SECRETS/pg_hba.conf"
    chmod 600 "$SECRETS/pg_hba.conf"
    echo "  $SECRETS/redis/{redis.conf,users.acl} et $SECRETS/pg_hba.conf écrits"

    # Data directories, owned by the user of each container (images postgres and redis: 999,
    # Chainguard MinIO: 65532).
    install -d -m 0755 "$SRV"
    install -d -m 0700 -o 999 -g 999 "$SRV/postgres" "$SRV/redis"
    install -d -m 0700 "$SRV/backup" "$SRV/backup/staging"
    install -d -m 0700 -o 65532 -g 65532 "$SRV/minio" "$SRV/backup/staging/minio"

    make_bundles
    write_release
    ;;

  app)
    if $EXTERNAL_ONLY; then
      ask_external
      say "Terminé."
      exit 0
    fi
    read_bundle
    say "Secrets générés sur le serveur Application"
    export AUTH_SECRET ALTCHA_HMAC_KEY COLLAB_INTERNAL_SECRET
    AUTH_SECRET=$(random_hex 48)
    ALTCHA_HMAC_KEY=$(random_hex 48)
    COLLAB_INTERNAL_SECRET=$(random_hex 48)
    if [ -e "$SECRETS/api.env" ]; then
      # Keep the secret shared by the API and the collaboration server in step.
      COLLAB_INTERNAL_SECRET=$(env_get "$SECRETS/api.env" COLLAB_INTERNAL_SECRET)
    fi
    write_env api.env DB_APP_PASSWORD REDIS_API_PASSWORD MINIO_API_SECRET_KEY AUTH_SECRET \
      ALTCHA_HMAC_KEY COLLAB_INTERNAL_SECRET APP_DOMAIN FILES_DOMAIN
    write_env collab.env REDIS_COLLAB_PASSWORD COLLAB_INTERNAL_SECRET APP_DOMAIN
    write_env web.env
    write_env migrate.env DB_OWNER_PASSWORD
    write_release
    forget_bundle
    ask_external
    ;;

  compile1 | compile2)
    read_bundle
    export WORKER_NAME=compile-${ROLE#compile}
    say "Fichiers du serveur $WORKER_NAME"
    write_env worker.env WORKER_NAME REDIS_WORKER_PASSWORD MINIO_WORKER_SECRET_KEY
    write_env sandbox.env
    write_release
    # Group of the Docker socket, given to the worker container (it starts the sandboxes).
    env_set "$SECRETS/release.env" DOCKER_GID "$(getent group docker | cut -d: -f3)"
    forget_bundle
    ;;
esac
say "Terminé."
