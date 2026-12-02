#!/usr/bin/env bash
# Puts the host network of a server hardened before 2 December 2026 back to what the kit wants,
# without a reboot (deploy/README.md 8.13). There, the Docker package started dockerd before
# daemon.json existed: iptables-nft tables (ip filter, ip nat, ip6 nat), the docker0 bridge,
# a FORWARD chain in DROP; and its daemon.json has no "bridge": "none".
#   sudo /opt/integris/deploy/ops/docker-network-fix.sh <app|data|compile1|compile2> [--dry-run]
# Installs the kit's daemon.json, restarts Docker (no container runs yet on these servers; later,
# live-restore keeps them running), removes docker0, loads /etc/nftables.conf again when another
# table is there (the state after a boot), then runs the TEST of harden.sh. Safe to run again.
set -euo pipefail
. "$(dirname "$0")/../common/lib.sh"

ROLE=${1:-}
DRY_RUN=false
[ "${2:-}" = --dry-run ] && DRY_RUN=true
case "$ROLE" in
  app | data | compile1 | compile2) ;;
  *) die "usage : docker-network-fix.sh <app|data|compile1|compile2> [--dry-run]" ;;
esac
KIND=${ROLE%[12]}
require_root
require_role_machine "$ROLE" "$DRY_RUN"
DAEMON_JSON=$DEPLOY/common/docker/daemon.json
if [ "$KIND" = compile ]; then DAEMON_JSON=$DEPLOY/common/docker/daemon-compile.json; fi

say "État actuel"
echo "  tables nftables : $(nft list tables | paste -sd, -)"
echo "  docker0 : $(ip -br link show docker0 2>/dev/null || echo absent)"
echo "  réseaux Docker en pont : $(bounded 20 docker network ls --filter driver=bridge --format '{{.Name}}' | paste -sd, - || true)"
echo "  conteneurs : $(bounded 20 docker ps -q | wc -l) en cours"
if cmp -s "$DAEMON_JSON" /etc/docker/daemon.json; then
  echo "  /etc/docker/daemon.json : déjà celui du kit"
else
  echo "  /etc/docker/daemon.json : différent du kit :"
  diff /etc/docker/daemon.json "$DAEMON_JSON" | sed 's/^/    /' || true
fi

cat <<MSG

Ce script va : installer le daemon.json du kit ("bridge": "none"), redémarrer Docker, supprimer
docker0 s'il existe, recharger /etc/nftables.conf si une autre table que inet integris (et
f2b-table) est présente, relancer fail2ban dans ce cas, puis vérifier (TEST réseau Docker).
Le pare-feu rechargé est celui déjà confirmé : les sessions SSH ouvertes continuent.
MSG
if $DRY_RUN; then
  say "Test, sans rien changer"
  check_docker_network || true
  say "--dry-run : rien n'a été modifié"
  exit 0
fi
read -r -p "Tapez « oui » pour continuer : " answer
[ "$answer" = oui ] || die "arrêt : rien n'a été modifié"

install -m 0644 "$DAEMON_JSON" /etc/docker/daemon.json
bounded 180 systemctl restart docker
docker_network_reset
check_docker_network || die "TEST réseau Docker : voir ci-dessus"
if [ "$KIND" = compile ]; then check_runsc || die "TEST gVisor : voir ci-dessus"; fi
say "Réseau de l'hôte conforme au kit."
