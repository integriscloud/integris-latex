#!/usr/bin/env bash
# Accounts of the backup space on latex-dev (deploy/ETAPE-9-sauvegardes.md), run BY THE
# ADMINISTRATOR on latex-dev, from the repository:
#   sudo deploy/backup/storage/add-account.sh            a server's line, printed by its setup.sh
#   sudo deploy/backup/storage/add-account.sh --admin    the retention account (rest-admin)
# A server's line is a bcrypt hash (no secret), pasted here; it replaces that server's previous
# line. The retention account's password is typed twice by htpasswd (invisible); keep it in your
# password manager. The REST server concerned is restarted. Every call is bounded.
set -euo pipefail

say() { printf '\033[1m==> %s\033[0m\n' "$*"; }
die() { printf '\033[31mERREUR : %s\033[0m\n' "$*" >&2; exit 1; }
bounded() { local limit=$1; shift; timeout -k 5 "$limit" "$@" </dev/null; }

[ "$(id -u)" -eq 0 ] || die "lancez ce script avec sudo"
[ "$(hostname)" = latex-dev ] || die "ce script ne s'applique qu'à latex-dev (cette machine : $(hostname))"
DIR=/etc/integris-backup
[ -d "$DIR" ] || die "$DIR absent : lancez d'abord install.sh"
DC=(docker compose --project-directory /opt/integris-backup)

if [ "${1:-}" = --admin ]; then
  [ -s "$DIR/htpasswd-admin" ] && echo "  le compte integris-admin existe : son mot de passe va être remplacé"
  htpasswd -B "$DIR/htpasswd-admin" integris-admin
  chmod 600 "$DIR/htpasswd-admin"
  bounded 60 "${DC[@]}" restart rest-admin
  say "Compte de la rétention : $(cut -d: -f1 "$DIR/htpasswd-admin" | paste -sd' ') (rest-admin redémarré)"
  exit 0
fi

read -r -p "Ligne affichée par setup.sh (integris-<rôle>:\$2y\$…) : " line
[[ $line =~ ^integris-(data|app|compile1|compile2):\$2[aby]\$[0-9]{2}\$[./A-Za-z0-9]{53}$ ]] ||
  die "ligne invalide (attendu : integris-data|app|compile1|compile2, puis un hachage bcrypt)"
user=${line%%:*}
grep -v "^$user:" "$DIR/htpasswd" >"$DIR/htpasswd.new" || true
printf '%s\n' "$line" >>"$DIR/htpasswd.new"
chmod 600 "$DIR/htpasswd.new"
mv -f "$DIR/htpasswd.new" "$DIR/htpasswd"
bounded 60 "${DC[@]}" restart rest-server
say "Compte $user enregistré ; comptes : $(cut -d: -f1 "$DIR/htpasswd" | paste -sd' ') (rest-server redémarré)"
