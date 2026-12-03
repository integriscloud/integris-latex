#!/usr/bin/env bash
# Firewall of latex-dev for the backup space (deploy/ETAPE-9-sauvegardes.md), run BY THE
# ADMINISTRATOR on latex-dev, from the repository:
#   sudo deploy/backup/storage/firewall-8443.sh [--dry-run]
# Adds ONE rule to the input chain of latex-dev's own table (inet latex, /etc/nftables.conf):
#   ip saddr 172.16.0.220-172.16.0.223 tcp dport 8443 accept
# and changes nothing else: SSH, 80 and 443 (test-latex), the loopback (pnpm dev) and the tables
# of Docker stay as they are (the file only replaces the table inet latex). The new rules are
# checked by nft -c, applied with an automatic return to the current ones after 2 minutes unless
# confirmed from a NEW SSH session, then saved in /etc/nftables.conf (the previous file kept in
# /etc/nftables.conf.avant-8443). Every call is bounded.
set -euo pipefail

say() { printf '\033[1m==> %s\033[0m\n' "$*"; }
die() { printf '\033[31mERREUR : %s\033[0m\n' "$*" >&2; exit 1; }
bounded() { local limit=$1; shift; timeout -k 5 "$limit" "$@" </dev/null; }

DRY_RUN=false
[ "${1:-}" = --dry-run ] && DRY_RUN=true
CONF=${INTEGRIS_NFT_CONF:-/etc/nftables.conf}
SOURCES=172.16.0.220-172.16.0.223
RULE="ip saddr $SOURCES tcp dport 8443 accept comment \"integris-backup: restic des 4 serveurs\""
ANCHOR='tcp dport { 22, 80, 443 } accept'

[ "$(id -u)" -eq 0 ] || die "lancez ce script avec sudo"
[ "$(hostname)" = latex-dev ] || die "ce script ne s'applique qu'à latex-dev (cette machine : $(hostname))"
ip -4 -o addr show | grep -qw 'inet 172.16.0.224' || die "172.16.0.224 absente : ce n'est pas latex-dev"
command -v nft >/dev/null || die "nft absent"
[ -s "$CONF" ] || die "$CONF absent"
grep -q '^table inet latex {' "$CONF" || die "$CONF ne contient pas la table inet latex attendue : rien n'est modifié"
# Once the rule is in, the anchor may be gone (firewall-ssh.sh splits it): only needed to add it.
grep -qF "tcp dport 8443" "$CONF" || [ "$(grep -cF "$ANCHOR" "$CONF")" = 1 ] ||
  die "ligne « $ANCHOR » introuvable (ou en double) dans $CONF"

WORK=$(mktemp -d)
trap 'rm -rf -- "${WORK:?}"' EXIT
NEW=$WORK/nftables.conf
if grep -qF "tcp dport 8443" "$CONF"; then
  cp "$CONF" "$NEW"
  echo "  la règle 8443 est déjà dans $CONF"
else
  # The rule right after the line that opens SSH, 80 and 443, with the same indentation.
  awk -v anchor="$ANCHOR" -v rule="$RULE" '
    { print }
    index($0, anchor) { match($0, /^[ \t]*/); printf "%s%s\n", substr($0, 1, RLENGTH), rule }
  ' "$CONF" >"$NEW"
fi
say "Différence avec $CONF (une seule ligne ajoutée attendue)"
{ diff -u "$CONF" "$NEW" || true; } | sed -n '3,$p' | grep -E '^[-+]' || echo "  (aucune)"
added=$(diff "$CONF" "$NEW" | grep -c '^>' || true)
removed=$(diff "$CONF" "$NEW" | grep -c '^<' || true)
if [ "$removed" != 0 ] || [ "$added" -gt 1 ]; then die "le fichier produit change autre chose qu'une ligne : arrêt"; fi
bounded 20 nft -c -f "$NEW" || die "nft -c refuse le fichier produit : rien n'est modifié"
echo "  TEST syntaxe : nft -c accepte le fichier : OK"
if ! grep -q '^delete table inet latex' "$NEW" || grep -q 'flush ruleset' "$NEW"; then
  die "le fichier ne remplace pas seulement la table inet latex : arrêt"
fi
echo "  TEST portée : le fichier ne remplace que la table inet latex (Docker et les autres tables restent) : OK"

if $DRY_RUN; then
  say "--dry-run : rien n'a été modifié. Règles qui seraient appliquées :"
  sed -n '/^table inet latex {/,/^}/p' "$NEW"
  exit 0
fi
if bounded 10 nft list chain inet latex input 2>/dev/null | grep -q 'tcp dport 8443' && cmp -s "$CONF" "$NEW"; then
  say "Déjà en place (chargée et enregistrée) : rien à faire."
  exit 0
fi

cat <<MSG

Ce script va, sur latex-dev :
  - ajouter à la chaîne input de la table inet latex : $RULE
  - l'appliquer avec retour automatique aux règles actuelles au bout de 2 minutes, sauf
    confirmation depuis une NOUVELLE session SSH ;
  - puis l'enregistrer dans $CONF (l'ancien gardé dans $CONF.avant-8443).
Rien d'autre ne change : SSH, 80, 443, la boucle locale et les tables de Docker restent.
MSG
read -r -p "Tapez « oui » pour continuer : " answer
[ "$answer" = oui ] || die "arrêt : rien n'a été modifié"

tables_before=$(bounded 10 nft list tables | sort | paste -sd' ')
PREVIOUS=/root/latex-nft-avant-8443.conf
{
  echo 'table inet latex'
  echo 'delete table inet latex'
  bounded 10 nft list table inet latex
} >"$PREVIOUS"
chmod 600 "$PREVIOUS"
bounded 20 nft -c -f "$PREVIOUS" || die "les règles actuelles ne se rechargent pas : arrêt, rien n'a été modifié"
# Safety net, whatever happens to this session.
bounded 20 systemctl stop integris-latexdev-nft-rollback.timer integris-latexdev-nft-rollback.service 2>/dev/null || true
bounded 20 systemctl reset-failed integris-latexdev-nft-rollback.service 2>/dev/null || true
bounded 20 systemd-run --unit=integris-latexdev-nft-rollback --on-active=120 --quiet nft -f "$PREVIOUS"
bounded 20 nft -f "$NEW"
cat <<MSG

Règle appliquée. Ouvrez une NOUVELLE session SSH vers latex-dev depuis votre PC, vérifiez qu'elle
passe (et, si vous voulez, https://test-latex.integriscloud.com), puis revenez ici.
Sans « oui » avant 2 minutes, les règles précédentes reviennent seules.
MSG
if read -r -t 110 -p "La nouvelle session SSH fonctionne ? Tapez « oui » : " answer && [ "$answer" = oui ]; then
  bounded 20 systemctl stop integris-latexdev-nft-rollback.timer 2>/dev/null || true
  cp -p "$CONF" "$CONF.avant-8443"
  install -m 0755 "$NEW" "$CONF"
  rm -f -- "$PREVIOUS"
else
  echo
  bounded 20 systemctl stop integris-latexdev-nft-rollback.timer 2>/dev/null || true
  bounded 20 nft -f "$PREVIOUS"
  die "pas de confirmation : les règles précédentes ont été remises (rien n'est enregistré)"
fi

say "Vérifications"
tables_after=$(bounded 10 nft list tables | sort | paste -sd' ')
if [ "$tables_before" = "$tables_after" ]; then echo "  tables inchangées : $tables_after"; else
  echo "  ATTENTION : tables avant « $tables_before », après « $tables_after »"
fi
bounded 10 nft list chain inet latex input | grep -E 'dport|policy' | sed 's/^[[:space:]]*/  /'
code=$(bounded 15 curl -sS -o /dev/null -w '%{http_code}' --max-time 10 \
  --resolve test-latex.integriscloud.com:443:127.0.0.1 https://test-latex.integriscloud.com/ 2>/dev/null || true)
echo "  test-latex (Nginx local) : HTTP ${code:-aucune réponse}"
echo "  en écoute : $(ss -Htln | awk '{print $4}' | grep -E ':(22|80|443|3000|4000|1234|8443)$' | sort -u | paste -sd' ')"
say "Pare-feu de latex-dev : 8443 ouvert aux seules adresses $SOURCES, enregistré dans $CONF."
