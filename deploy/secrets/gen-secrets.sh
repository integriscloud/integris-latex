#!/usr/bin/env bash
# Generates every random secret ON THE SERVER and writes the environment files of its role in
# /etc/integris-latex (mode 600, root). No secret is in the repository (deploy/README.md).
#   sudo deploy/secrets/gen-secrets.sh data
#   sudo deploy/secrets/gen-secrets.sh app      --bundle /home/<admin>/app.bundle.env
#   sudo deploy/secrets/gen-secrets.sh compile1 --bundle /home/<admin>/compile.bundle.env
#   sudo deploy/secrets/gen-secrets.sh compile2 --bundle /home/<admin>/compile.bundle.env
# The data server generates the passwords of PostgreSQL, Redis and MinIO and leaves two bundles
# in the home of the administration account: app.bundle.env and compile.bundle.env. Copy them
# through your workstation (the servers do not talk SSH to each other); they are erased once used.
# A file that already exists is never overwritten: run again after a change of template only
# after moving the old file away.
set -euo pipefail
. "$(dirname "$0")/../common/lib.sh"

ROLE=${1:-}
BUNDLE=
[ "${2:-}" = --bundle ] && BUNDLE=${3:-}
case "$ROLE" in
  data | app | compile1 | compile2) ;;
  *) die "usage : gen-secrets.sh <data|app|compile1|compile2> [--bundle <fichier>]" ;;
esac
require_root
load_inventory APP_IP DATA_IP ADMIN_USER APP_DOMAIN FILES_DOMAIN IMAGE_REPO
install -d -m 0700 "$SECRETS"
umask 077

# Renders a template of deploy/env into /etc/integris-latex unless the file exists.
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

# Reads the bundle written by the data server, then erases it.
read_bundle() {
  [ -n "$BUNDLE" ] && [ -s "$BUNDLE" ] || die "bundle introuvable : --bundle <fichier> (voir deploy/README.md)"
  set -a
  # shellcheck disable=SC1090
  . "$BUNDLE"
  set +a
}

forget_bundle() { shred -u "$BUNDLE" 2>/dev/null || rm -f "$BUNDLE"; }

sha() { printf '%s' "$1" | sha256sum | cut -d' ' -f1; }

case "$ROLE" in
  data)
    load_inventory BACKUP_REPOSITORY
    SHARED=$SECRETS/shared.env
    if [ ! -e "$SHARED" ]; then
      say "Génération des mots de passe du serveur Données"
      {
        echo "# Passwords generated on this server (gen-secrets.sh data). Never copy this file."
        for name in DB_SUPERUSER_PASSWORD DB_OWNER_PASSWORD DB_APP_PASSWORD MINIO_ROOT_PASSWORD \
          MINIO_API_SECRET_KEY MINIO_WORKER_SECRET_KEY MINIO_BACKUP_SECRET_KEY \
          REDIS_HEALTH_PASSWORD REDIS_API_PASSWORD REDIS_WORKER_PASSWORD REDIS_COLLAB_PASSWORD \
          RESTIC_PASSWORD; do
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
    write_env backup.env BACKUP_REPOSITORY RESTIC_PASSWORD MINIO_BACKUP_SECRET_KEY
    install -d -m 0755 "$SECRETS/redis"
    # The ACL file holds SHA-256 hashes only, readable by the Redis user of the container.
    render "$DEPLOY/data/redis/users.acl.tmpl" "$SECRETS/redis/users.acl" \
      REDIS_HEALTH_HASH REDIS_API_HASH REDIS_WORKER_HASH REDIS_COLLAB_HASH
    render "$DEPLOY/data/redis/redis.conf.tmpl" "$SECRETS/redis/redis.conf" DATA_IP
    chown -R 999:999 "$SECRETS/redis"
    chmod 600 "$SECRETS/redis/users.acl"
    render "$DEPLOY/data/postgres/pg_hba.conf.tmpl" "$SECRETS/pg_hba.conf" APP_IP DATA_IP
    chown 999:999 "$SECRETS/pg_hba.conf"
    chmod 600 "$SECRETS/pg_hba.conf"
    echo "  $SECRETS/redis/{redis.conf,users.acl} et $SECRETS/pg_hba.conf écrits"

    # Data directories, owned by the user of each container (images postgres and redis: 999,
    # Chainguard MinIO: 65532).
    install -d -m 0755 "$SRV"
    install -d -m 0700 -o 999 -g 999 "$SRV/postgres" "$SRV/redis"
    install -d -m 0700 "$SRV/backup" "$SRV/backup/staging"
    install -d -m 0700 -o 65532 -g 65532 "$SRV/minio" "$SRV/backup/staging/minio"

    # sftp backups: a key of root for the backup host only (its public key goes there).
    if [[ $BACKUP_REPOSITORY == sftp:* ]]; then
      env_set "$SECRETS/backup.env" AWS_ACCESS_KEY_ID ""
      env_set "$SECRETS/backup.env" AWS_SECRET_ACCESS_KEY ""
      if [ ! -e /root/.ssh/integris-backup ]; then
        install -d -m 0700 /root/.ssh
        ssh-keygen -q -t ed25519 -N '' -C "integris-backup@$(hostname)" -f /root/.ssh/integris-backup
      fi
      echo
      echo "Clé publique à autoriser sur l'espace de sauvegarde (authorized_keys du compte sftp) :"
      cat /root/.ssh/integris-backup.pub
    fi

    say "Bundles pour les autres serveurs (dans /home/$ADMIN_USER, à copier par votre poste)"
    HOME_DIR=/home/$ADMIN_USER
    {
      echo "# For gen-secrets.sh app, then erased. Never commit, never keep."
      echo "DB_APP_PASSWORD=$DB_APP_PASSWORD"
      echo "DB_OWNER_PASSWORD=$DB_OWNER_PASSWORD"
      echo "REDIS_API_PASSWORD=$REDIS_API_PASSWORD"
      echo "REDIS_COLLAB_PASSWORD=$REDIS_COLLAB_PASSWORD"
      echo "MINIO_API_SECRET_KEY=$MINIO_API_SECRET_KEY"
    } >"$HOME_DIR/app.bundle.env"
    {
      echo "# For gen-secrets.sh compile1 and compile2, then erased. Never commit, never keep."
      echo "REDIS_WORKER_PASSWORD=$REDIS_WORKER_PASSWORD"
      echo "MINIO_WORKER_SECRET_KEY=$MINIO_WORKER_SECRET_KEY"
    } >"$HOME_DIR/compile.bundle.env"
    chown "$ADMIN_USER:" "$HOME_DIR/app.bundle.env" "$HOME_DIR/compile.bundle.env"
    chmod 600 "$HOME_DIR/app.bundle.env" "$HOME_DIR/compile.bundle.env"
    echo "  $HOME_DIR/app.bundle.env et $HOME_DIR/compile.bundle.env écrits"
    write_release
    cat <<MSG

Mot de passe de chiffrement des sauvegardes (RESTIC_PASSWORD) : notez-le MAINTENANT dans votre
gestionnaire de mots de passe, hors des serveurs. Sans lui, aucune sauvegarde n'est lisible.
    $RESTIC_PASSWORD
MSG
    ;;

  app)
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
    echo
    echo "À compléter vous-même : sudoedit $SECRETS/api.env (lignes __FILL_ME__)."
    ;;

  compile1 | compile2)
    read_bundle
    export WORKER_NAME=compile-${ROLE#compile}
    say "Fichiers du serveur $WORKER_NAME"
    write_env worker.env WORKER_NAME REDIS_WORKER_PASSWORD MINIO_WORKER_SECRET_KEY
    write_release
    # Group of the Docker socket, given to the worker container (it starts the sandboxes).
    env_set "$SECRETS/release.env" DOCKER_GID "$(getent group docker | cut -d: -f3)"
    forget_bundle
    ;;
esac
say "Terminé."
