#!/usr/bin/env bash
# Backup space of the beta on latex-dev (deploy/ETAPE-9-sauvegardes.md), run BY THE
# ADMINISTRATOR on latex-dev, from the repository:
#   sudo deploy/backup/storage/install.sh --check     read only: what is in place
#   sudo deploy/backup/storage/install.sh             install or update (safe to run again)
#   sudo deploy/backup/storage/install.sh --kuma-push the URL of the Uptime Kuma « Push » monitor
#                                                     of the backups (pasted), then one check
# Installs: /opt/integris-backup (compose.yml of the two restic REST servers, freshness.sh),
# /etc/integris-backup (self-signed certificate of make-cert.sh, kept if present; empty account
# files, 600), /srv/integris-backup/repositories (root, 700), the hourly freshness check
# (integris-backup-freshness.timer), then starts the REST servers: rest-server, append-only,
# TLS, on 172.16.0.224:8443 only; rest-admin on 127.0.0.1:8444 only. No account is created here
# (add-account.sh), no password is asked, the firewall is not touched (firewall-8443.sh).
set -euo pipefail

say() { printf '\033[1m==> %s\033[0m\n' "$*"; }
die() { printf '\033[31mERREUR : %s\033[0m\n' "$*" >&2; exit 1; }
bounded() { local limit=$1; shift; timeout -k 5 "$limit" "$@" </dev/null; }

HERE=$(cd "$(dirname "$0")" && pwd)
CHECK=false KUMA=false
case "${1:-}" in
  --check) CHECK=true ;;
  --kuma-push) KUMA=true ;;
  '') ;;
  *) die "usage : install.sh [--check | --kuma-push]" ;;
esac
[ "$(id -u)" -eq 0 ] || die "lancez ce script avec sudo"
[ "$(hostname)" = latex-dev ] || die "ce script ne s'applique qu'à latex-dev (cette machine : $(hostname))"
ip -4 -o addr show | grep -qw 'inet 172.16.0.224' || die "172.16.0.224 absente : ce n'est pas latex-dev"

show_state() {
  say "État de l'espace de sauvegarde"
  for path in /opt/integris-backup/compose.yml /etc/integris-backup/tls/server.crt \
    /etc/integris-backup/htpasswd /etc/integris-backup/htpasswd-admin /srv/integris-backup/repositories; do
    if [ -e "$path" ]; then echo "  $(stat -c '%a %U' "$path") $path"; else echo "  absent  $path"; fi
  done
  if [ -s /etc/integris-backup/tls/server.crt ]; then
    echo "  BACKUP_CERT_SHA256=$(openssl x509 -in /etc/integris-backup/tls/server.crt -noout -fingerprint -sha256 |
      sed 's/^.*=//' | tr -d ':' | tr 'A-F' 'a-f')"
  fi
  echo "  comptes des serveurs : $(cut -d: -f1 /etc/integris-backup/htpasswd 2>/dev/null | paste -sd' ' || true)"
  echo "  compte de la rétention : $(cut -d: -f1 /etc/integris-backup/htpasswd-admin 2>/dev/null | paste -sd' ' || true)"
  echo "  en écoute (8443, 8444) : $(ss -Htln | awk '{print $4}' | grep -E ':(8443|8444)$' | sort -u | paste -sd' ' || true)"
  echo "  pare-feu 8443 : $(bounded 10 nft list chain inet latex input 2>/dev/null | grep -c 'tcp dport 8443' || true) règle(s)"
  if [ -s /opt/integris-backup/compose.yml ]; then
    bounded 30 docker compose --project-directory /opt/integris-backup ps --format '  {{.Service}} {{.Status}}' || true
  fi
  # Isolation: each account reaches its own repository only (--private-repos), and nothing can be
  # deleted (--append-only). Read from the running container, not only from compose.yml.
  local id options
  id=$(bounded 20 docker ps -q --filter label=com.docker.compose.project=integris-backup-storage \
    --filter label=com.docker.compose.service=rest-server 2>/dev/null | head -n 1)
  if [ -n "$id" ]; then
    options=$(bounded 20 docker inspect --format '{{range .Config.Env}}{{println .}}{{end}}' "$id" | sed -n 's/^OPTIONS=//p')
    if [[ " $options " == *" --private-repos "* && " $options " == *" --append-only "* ]]; then
      echo "  TEST cloisonnement : rest-server lancé avec --private-repos et --append-only : OK"
    else
      echo "  TEST cloisonnement : ÉCHEC, options de rest-server : $options"
    fi
    echo "  TEST sans compte : HTTP $(bounded 20 curl -sS -o /dev/null -w '%{http_code}' --max-time 10 \
      --cacert /etc/integris-backup/tls/server.crt --resolve backup.latex.internal:8443:172.16.0.224 \
      https://backup.latex.internal:8443/integris-data/config 2>/dev/null || true) (401 attendu)"
  else
    echo "  TEST cloisonnement : rest-server ne tourne pas"
  fi
  echo "  contrôle de fraîcheur : $(systemctl is-enabled integris-backup-freshness.timer 2>/dev/null || echo absent)"
  [ -s /var/lib/integris-backup/status.json ] && echo "  dernier état : $(cat /var/lib/integris-backup/status.json)"
  return 0
}

if $CHECK; then
  show_state
  exit 0
fi
if $KUMA; then
  [ -x /opt/integris-backup/freshness.sh ] || die "lancez d'abord install.sh sans option"
  read -r -p "URL de la sonde Push (http://127.0.0.1:3001/api/push/…) : " url
  url=${url%%\?*}
  [[ $url =~ ^http://127\.0\.0\.1:3001/api/push/[A-Za-z0-9_-]+$ ]] ||
    die "URL inattendue (http://127.0.0.1:3001/api/push/<jeton>) : rien n'est enregistré"
  (umask 077 && printf '%s\n' "$url" >/etc/integris-backup/kuma-push.url)
  echo "  enregistrée dans /etc/integris-backup/kuma-push.url (600)"
  bounded 120 /opt/integris-backup/freshness.sh || true
  exit 0
fi

say "Dossiers et fichiers"
install -d -m 0755 /opt/integris-backup /etc/integris-backup
install -d -m 0700 /srv/integris-backup /srv/integris-backup/repositories
install -m 0644 "$HERE/compose.yml" /opt/integris-backup/compose.yml
install -m 0755 "$HERE/freshness.sh" /opt/integris-backup/freshness.sh
for file in htpasswd htpasswd-admin; do
  [ -e "/etc/integris-backup/$file" ] || install -m 0600 /dev/null "/etc/integris-backup/$file"
done

say "Certificat TLS (auto-signé, gardé s'il existe)"
"$HERE/make-cert.sh"

say "Contrôle de fraîcheur des sauvegardes (chaque heure)"
install -m 0644 "$HERE/integris-backup-freshness.service" "$HERE/integris-backup-freshness.timer" /etc/systemd/system/
bounded 30 systemctl daemon-reload
bounded 30 systemctl enable --now integris-backup-freshness.timer

say "Serveurs REST restic"
bounded 600 docker compose --project-directory /opt/integris-backup pull --quiet
bounded 120 docker compose --project-directory /opt/integris-backup up -d
sleep 3
show_state
