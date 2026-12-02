#!/usr/bin/env bash
# Backup settings of this server (deploy/README.md 3.5), on each of the 4 servers:
#   sudo /opt/integris/deploy/backup/setup.sh
# Asks for the restic password (typed twice, never shown, never sent to the backup space: you
# keep it in your password manager, the same for the 4 servers), generates the password of this
# server's account on the backup space, writes /opt/integris/deploy/secrets/backup.env (600), then
# prints the line to add to the htpasswd file of the backup space (a bcrypt hash, no secret).
# Installs the backup space's certificate (deploy/backup/backup-server.crt) once its fingerprint
# matches BACKUP_CERT_SHA256, then the nightly timer. Safe to run again: an existing backup.env is kept unless --reset.
set -euo pipefail
. "$(dirname "$0")/../common/lib.sh"
require_root
load_inventory BACKUP_HOST_IP BACKUP_PORT BACKUP_CERT_SHA256
check_pinned_cert "$DEPLOY/backup/backup-server.crt" "$BACKUP_CERT_SHA256"
RELEASE=$SECRETS/release.env
ROLE=$(env_get "$RELEASE" ROLE)
[ -n "$ROLE" ] || die "$RELEASE sans ROLE : lancez d'abord gen-secrets.sh"
TARGET=$SECRETS/backup.env
export BACKUP_USER=integris-$ROLE BACKUP_PORT SECRETS_DIR=$SECRETS
# Each server at its own time, a few minutes apart: the backup space receives them one by one.
case "$ROLE" in
  data) AT=02:30 ;;
  app) AT=02:35 ;;
  compile1) AT=02:40 ;;
  compile2) AT=02:45 ;;
  *) die "rôle inconnu : $ROLE" ;;
esac

cat <<MSG

Ce script va, sur ce serveur ($ROLE) :
  1. vous demander le mot de passe de chiffrement des sauvegardes (restic) ;
  2. générer le mot de passe du compte $BACKUP_USER de l'espace de sauvegarde ;
  3. écrire $TARGET et $SECRETS/restic-password (root, 600) ;
  4. afficher la ligne htpasswd de $BACKUP_USER à ajouter sur l'espace de sauvegarde ;
  5. installer le certificat épinglé de l'espace de sauvegarde (empreinte $(normalize_sha256 "$BACKUP_CERT_SHA256" | cut -c1-16)…) ;
  6. installer la sauvegarde de chaque nuit (integris-backup.timer, $AT UTC) :
     $([ "$ROLE" = data ] && echo "base PostgreSQL, fichiers MinIO et réglages" || echo "réglages du serveur")
MSG

if [ -s "$TARGET" ] && [ "${1:-}" != --reset ]; then
  echo "  $TARGET existe déjà : gardé (--reset pour le refaire)."
else
  read -r -p "Tapez « oui » pour continuer : " answer
  [ "$answer" = oui ] || die "arrêt : rien n'a été modifié"
  command -v htpasswd >/dev/null || DEBIAN_FRONTEND=noninteractive bounded 600 apt-get install -yq apache2-utils >/dev/null
  # The same password on the 4 servers, typed here, never displayed, never written elsewhere.
  while :; do
    read -r -s -p "Mot de passe de chiffrement des sauvegardes (20 caractères au moins) : " RESTIC_PASSWORD
    echo
    [ "${#RESTIC_PASSWORD}" -ge 20 ] || { warn "trop court"; continue; }
    read -r -s -p "Encore une fois : " again
    echo
    [ "$RESTIC_PASSWORD" = "$again" ] && break
    warn "les deux saisies diffèrent"
  done
  unset again
  BACKUP_REST_PASSWORD=$(random_hex 32)
  MINIO_BACKUP_SECRET_KEY=
  if [ "$ROLE" = data ]; then
    MINIO_BACKUP_SECRET_KEY=$(env_get "$SECRETS/shared.env" MINIO_BACKUP_SECRET_KEY)
    [ -n "$MINIO_BACKUP_SECRET_KEY" ] || die "MINIO_BACKUP_SECRET_KEY absent de $SECRETS/shared.env"
  fi
  export BACKUP_REST_PASSWORD MINIO_BACKUP_SECRET_KEY
  umask 077
  printf '%s' "$RESTIC_PASSWORD" >"$SECRETS/restic-password"
  chmod 600 "$SECRETS/restic-password"
  render "$DEPLOY/env/backup.env.tmpl" "$TARGET" \
    BACKUP_USER BACKUP_REST_PASSWORD BACKUP_PORT SECRETS_DIR MINIO_BACKUP_SECRET_KEY
  chmod 600 "$TARGET"
  echo "  $TARGET et $SECRETS/restic-password écrits"
  say "Ligne à ajouter dans /etc/integris-backup/htpasswd sur l'espace de sauvegarde (README 3.5) :"
  htpasswd -nbB "$BACKUP_USER" "$BACKUP_REST_PASSWORD" | sed '/^$/d'
  unset RESTIC_PASSWORD BACKUP_REST_PASSWORD
fi

install -d -m 0700 "$SECRETS/tls"
install -m 0600 "$DEPLOY/backup/backup-server.crt" "$SECRETS/tls/backup-server.crt"
echo "  certificat de l'espace de sauvegarde : $SECRETS/tls/backup-server.crt (empreinte vérifiée)"
install -m 0644 "$DEPLOY/backup/integris-backup.service" "$DEPLOY/backup/integris-backup.timer" \
  /etc/systemd/system/
install -d /etc/systemd/system/integris-backup.timer.d
printf '[Timer]\nOnCalendar=\nOnCalendar=*-*-* %s:00 UTC\n' "$AT" \
  >/etc/systemd/system/integris-backup.timer.d/10-integris-time.conf
systemctl daemon-reload
systemctl enable integris-backup.timer >/dev/null
systemctl start integris-backup.timer
say "Sauvegarde de chaque nuit programmée à $AT UTC. Premier essai, une fois la ligne ajoutée : sudo $DEPLOY/backup/backup.sh"
