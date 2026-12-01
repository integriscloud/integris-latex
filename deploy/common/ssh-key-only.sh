#!/usr/bin/env bash
# Optional switch of SSH to key only (deploy/README.md 2.3), once harden.sh ran with
# SSH_PASSWORD_LOGIN=yes. Safe to run again.
#   sudo /opt/integris/deploy/common/ssh-key-only.sh
# The public key(s) of ADMIN_AUTHORIZED_KEYS_FILE (e.g. ~/.ssh/id_ed25519_integris_prod.pub) go to
# the administration account; you check that the key opens a session; only then is the password
# refused, and the change is undone by itself unless a NEW key session confirms it within 120 s.
set -euo pipefail
. "$(dirname "$0")/lib.sh"

require_root
load_inventory ADMIN_USER ADMIN_IPS ADMIN_AUTHORIZED_KEYS_FILE
KEYS_FILE=$KIT_ROOT/$ADMIN_AUTHORIZED_KEYS_FILE
CONFIG=/etc/ssh/sshd_config.d/10-integris.conf
[ -s "$KEYS_FILE" ] || die "aucune clé publique dans $KEYS_FILE (cat ~/.ssh/id_ed25519_integris_prod.pub > deploy/authorized_keys, puis réinstallez le kit)"
grep -qE '^(ssh-ed25519|ecdsa-sha2-|ssh-rsa|sk-)' "$KEYS_FILE" || die "$KEYS_FILE ne contient pas de clé publique SSH"
[ -f "$CONFIG" ] || die "$CONFIG absent : lancez d'abord harden.sh"
id "$ADMIN_USER" >/dev/null 2>&1 || die "compte $ADMIN_USER absent"

cat <<EOF

Ce script va :
  1. installer $(grep -cE '^(ssh-ed25519|ecdsa-sha2-|ssh-rsa|sk-)' "$KEYS_FILE") clé(s) publique(s) dans /home/$ADMIN_USER/.ssh/authorized_keys :
$(awk '{print "       " $1 " … " $NF}' "$KEYS_FILE")
  2. vous faire vérifier qu'une session s'ouvre avec la clé, sans mot de passe ;
  3. refuser ensuite les mots de passe en SSH (clé seulement), avec retour automatique à
     l'état précédent sans confirmation depuis une nouvelle session dans les 120 secondes.
Le mot de passe du compte reste valable en local (console de l'hébergeur).
EOF
read -r -p "Tapez « oui » pour continuer : " answer
[ "$answer" = oui ] || die "arrêt : rien n'a été modifié"

say "1. Clé(s) de $ADMIN_USER"
install -d -m 700 -o "$ADMIN_USER" -g "$ADMIN_USER" "/home/$ADMIN_USER/.ssh"
install -m 600 -o "$ADMIN_USER" -g "$ADMIN_USER" "$KEYS_FILE" "/home/$ADMIN_USER/.ssh/authorized_keys"

if grep -q '^PasswordAuthentication no' "$CONFIG"; then
  say "SSH est déjà en clé seulement : rien d'autre à faire."
  exit 0
fi

say "2. Vérification de la clé"
cat <<EOF
Depuis votre poste, dans un AUTRE terminal :
    ssh -i ~/.ssh/id_ed25519_integris_prod -o PasswordAuthentication=no -o PreferredAuthentications=publickey $ADMIN_USER@<adresse publique> true
Attendu : aucune demande de mot de passe, et la commande se termine sans erreur.
EOF
read -r -p "La connexion par clé fonctionne ? Tapez « oui » : " answer
[ "$answer" = oui ] || die "arrêt : les mots de passe restent acceptés"

say "3. Mots de passe refusés en SSH"
require_admin_session "$ADMIN_IPS"
BACKUP=$(mktemp)
cp "$CONFIG" "$BACKUP"
sed -i -e '/^# Temporary: password accepted/d' -e 's/^PasswordAuthentication yes$/PasswordAuthentication no/' "$CONFIG"
grep -q '^AuthenticationMethods publickey' "$CONFIG" ||
  sed -i 's/^PubkeyAuthentication yes$/PubkeyAuthentication yes\nAuthenticationMethods publickey/' "$CONFIG"
if ! sshd -t; then
  cp "$BACKUP" "$CONFIG"
  die "configuration refusée par sshd -t : remise en l'état, rien n'a été rechargé"
fi
# Safety net if this session dies before the answer.
systemctl stop integris-ssh-rollback.timer integris-ssh-rollback.service 2>/dev/null || true
systemctl reset-failed integris-ssh-rollback.service 2>/dev/null || true
systemd-run --unit=integris-ssh-rollback --on-active=150 --quiet \
  sh -c "cp '$BACKUP' '$CONFIG' && systemctl reload ssh"
systemctl reload ssh
cat <<EOF

Les mots de passe sont refusés. Ouvrez une NOUVELLE session avec la clé
(ssh -i ~/.ssh/id_ed25519_integris_prod $ADMIN_USER@<adresse publique>), puis revenez ici.
Sans « oui » dans les 120 secondes, les mots de passe sont de nouveau acceptés.
EOF
if read -r -t 120 -p "La nouvelle session par clé fonctionne ? Tapez « oui » : " answer && [ "$answer" = oui ]; then
  systemctl stop integris-ssh-rollback.timer 2>/dev/null || true
  rm -f "$BACKUP"
  # A later harden.sh keeps the key only.
  env_set "$DEPLOY/inventory.env" SSH_PASSWORD_LOGIN no
  say "SSH en clé seulement. Mettez aussi SSH_PASSWORD_LOGIN=no dans l'inventory.env de votre poste."
else
  echo
  systemctl stop integris-ssh-rollback.timer 2>/dev/null || true
  cp "$BACKUP" "$CONFIG"
  rm -f "$BACKUP"
  systemctl reload ssh
  die "pas de confirmation : les mots de passe sont de nouveau acceptés"
fi
