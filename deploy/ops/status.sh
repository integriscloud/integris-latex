#!/usr/bin/env bash
# State of this server at a glance: version, containers and their health, disk, firewall,
# timers; on Application the public health checks, on Données the last backup.
#   sudo /opt/integris/deploy/ops/status.sh
set -euo pipefail
. "$(dirname "$0")/../common/lib.sh"
require_root
RELEASE=$SECRETS/release.env
ROLE=$(env_get "$RELEASE" ROLE)
say "Rôle $ROLE, version $(env_get "$RELEASE" IMAGE_TAG) (précédente : $(env_get "$RELEASE" IMAGE_TAG_PREVIOUS))"
bounded 20 "$DEPLOY/ops/dc" ps --format 'table {{.Service}}\t{{.Status}}\t{{.Image}}'
say "Disque"
df -h / "$SRV" 2>/dev/null | sort -u
say "Pare-feu (nftables) et bannissements (fail2ban)"
echo "  règles d'entrée acceptées : $(nft list chain inet integris input 2>/dev/null | grep -c accept || true)"
fail2ban-client status sshd 2>/dev/null | grep -E 'Currently banned|Total banned' || true
say "Réseau de l'hôte (Docker)"
check_docker_network || warn "remise en état : deploy/README.md 8.13"
say "Ports d'écoute"
check_listeners "${ROLE%[12]}" "$(env_get "$DEPLOY/inventory.env" DATA_IP)" || true
case $ROLE in
  app)
    load_inventory APP_DOMAIN FILES_DOMAIN
    say "Santé publique"
    for url in "https://$APP_DOMAIN/healthz" "https://$APP_DOMAIN/api/health/ready" \
      "https://$APP_DOMAIN/api/health/backup"; do
      printf '  %s -> ' "$url"
      bounded 20 curl -s --connect-timeout 5 --max-time 15 -o /dev/null -w '%{http_code}\n' --resolve "${APP_DOMAIN}:443:127.0.0.1" "$url" || echo erreur
    done
    systemctl list-timers integris-certbot.timer --no-pager | sed -n 2p
    ;;
  data)
    say "Dernières sauvegardes"
    systemctl list-timers integris-backup.timer --no-pager | sed -n 2p
    journalctl -u integris-backup.service -n 5 --no-pager -o cat || true
    ;;
esac
