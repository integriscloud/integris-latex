#!/usr/bin/env bash
# The firewall of a hardened server, applied again from the templates of the kit, without the rest
# of harden.sh (deploy/README.md 8.14), after a change of the rules or of the inventory:
#   sudo /opt/integris/deploy/common/firewall-reload.sh <app|data|compile1|compile2> [--dry-run]
# The same part as harden.sh (common/firewall.sh): the rules are tested (lines TEST, also with
# --dry-run), checked by nft -c, refused unless an open SSH session comes from ADMIN_IPS, applied
# with a rollback after 2 minutes unless confirmed from a NEW SSH session, then saved in
# /etc/nftables.conf. Keep a second SSH session open while it runs.
set -euo pipefail
. "$(dirname "$0")/lib.sh"

ROLE=${1:-}
DRY_RUN=false
[ "${2:-}" = "--dry-run" ] && DRY_RUN=true
case "$ROLE" in
  app | data | compile1 | compile2) ;;
  *) die "usage : firewall-reload.sh <app|data|compile1|compile2> [--dry-run]" ;;
esac
# shellcheck disable=SC2034 # read by common/firewall.sh
KIND=${ROLE%[12]}
require_root
load_inventory APP_IP DATA_IP COMPILE1_IP COMPILE2_IP PRIVATE_NET ADMIN_IPS ADMIN_USER \
  DNS_SERVERS NTP_SERVERS ISOLATED_IPS BACKUP_HOST_IP BACKUP_PORT SMTP_RELAY_IP SMTP_RELAY_PORT
require_role_machine "$ROLE" "$DRY_RUN"
$DRY_RUN || grep -q '^table inet integris' /etc/nftables.conf 2>/dev/null ||
  die "ce serveur n'a pas encore le pare-feu du kit : harden.sh $ROLE d'abord"

cat <<MSG

Ce script va, sur ce serveur ($ROLE, $ROLE_IP), remplacer le pare-feu par celui du kit :
  - règles produites depuis common/nftables et l'inventaire, puis testées (lignes TEST) ;
  - vérifiées par nft -c, refusées si aucune session SSH ouverte ne vient de $ADMIN_IPS ;
  - appliquées avec retour automatique aux règles actuelles au bout de 2 minutes, sauf
    confirmation depuis une NOUVELLE session SSH ; puis enregistrées dans /etc/nftables.conf.
Rien d'autre n'est modifié (SSH, paquets, Docker restent tels quels).
MSG
if ! $DRY_RUN; then
  read -r -p "Tapez « oui » pour continuer : " answer
  [ "$answer" = oui ] || die "arrêt : rien n'a été modifié"
fi

. "$(dirname "$0")/firewall.sh"

if $DRY_RUN; then
  say "--dry-run : rien n'a été modifié"
else
  say "Pare-feu rechargé et enregistré."
  echo "  $(nft list ruleset | grep -c 'policy drop') chaînes en policy drop ; tables : $(nft list tables | paste -sd, -)"
fi
