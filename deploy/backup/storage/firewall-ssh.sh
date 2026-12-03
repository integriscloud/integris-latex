#!/usr/bin/env bash
# SSH of latex-dev limited to the administrator's address (docs/spec.md, "Reste avant d'ouvrir la
# bêta plus largement", point 2), run BY THE ADMINISTRATOR on latex-dev, from the kit worktree:
#   sudo deploy/backup/storage/firewall-ssh.sh --dry-run    what would change, nothing applied
#   sudo deploy/backup/storage/firewall-ssh.sh              applies, with a return after 2 minutes
#   sudo deploy/backup/storage/firewall-ssh.sh --confirm    from a NEW SSH session: keeps and saves
#   sudo deploy/backup/storage/firewall-ssh.sh --rollback   puts the previous rules back now
#   sudo deploy/backup/storage/firewall-ssh.sh --status     read only
# In the input chain of latex-dev's own table (inet latex, /etc/nftables.conf), the line
#   tcp dport { 22, 80, 443 } accept
# becomes
#   ip saddr 102.180.94.121 tcp dport 22 accept
#   tcp dport { 80, 443 } accept
# and nothing else changes: 80 and 443 (test-latex), 8443 (backups), the loopback (pnpm dev), the
# open sessions (established) and the tables of Docker stay as they are (the file only replaces
# the table inet latex). SSH over IPv6 is closed with it (latex-dev has no global IPv6 address).
# The apply step loads the new rules and starts a systemd timer that loads the previous ones
# after 2 minutes; only --confirm, run from an SSH session opened AFTER the apply step, stops the
# timer and saves /etc/nftables.conf (the previous file kept in /etc/nftables.conf.avant-ssh).
# Every call is bounded.
set -euo pipefail

say() { printf '\033[1m==> %s\033[0m\n' "$*"; }
die() { printf '\033[31mERREUR : %s\033[0m\n' "$*" >&2; exit 1; }
bounded() { local limit=$1; shift; timeout -k 5 "$limit" "$@" </dev/null; }

ADMIN_IP=102.180.94.121
MODE=${1:-apply}
CONF=${INTEGRIS_NFT_CONF:-/etc/nftables.conf}
STATE=${INTEGRIS_NFT_STATE:-/root}
PREVIOUS=$STATE/latex-nft-avant-ssh.conf
PENDING=$STATE/latex-nft-ssh.pending.conf
SESSIONS=$STATE/latex-nft-ssh.sessions
UNIT=integris-latexdev-ssh-rollback
OLD_LINE='tcp dport { 22, 80, 443 } accept'
SSH_RULE="ip saddr $ADMIN_IP tcp dport 22 accept comment \"integris-admin: SSH de l'administrateur\""
WEB_RULE='tcp dport { 80, 443 } accept'

case $MODE in
  apply | --dry-run | --confirm | --rollback | --status) ;;
  *) die "usage : firewall-ssh.sh [--dry-run | --confirm | --rollback | --status]" ;;
esac
[ "$(id -u)" -eq 0 ] || die "lancez ce script avec sudo"
[ "$(hostname)" = latex-dev ] || die "ce script ne s'applique qu'à latex-dev (cette machine : $(hostname))"
ip -4 -o addr show | grep -qw 'inet 172.16.0.224' || die "172.16.0.224 absente : ce n'est pas latex-dev"
command -v nft >/dev/null || die "nft absent"
[ -s "$CONF" ] || die "$CONF absent"
grep -q '^table inet latex {' "$CONF" || die "$CONF ne contient pas la table inet latex attendue : rien n'est modifié"

ssh_sessions() { { pgrep -x sshd-session || pgrep -x sshd || true; } | sort; }
live_ssh_rule() { bounded 10 nft list chain inet latex input 2>/dev/null | grep -q "ip saddr $ADMIN_IP tcp dport 22 accept"; }
timer_active() { bounded 10 systemctl is-active --quiet "$UNIT.timer" 2>/dev/null; }
show_chain() { bounded 10 nft list chain inet latex input | grep -E 'dport|policy' | sed 's/^[[:space:]]*/  /'; }
checks_after() {
  code=$(bounded 15 curl -sS -o /dev/null -w '%{http_code}' --max-time 10 \
    --resolve test-latex.integriscloud.com:443:127.0.0.1 https://test-latex.integriscloud.com/ 2>/dev/null || true)
  echo "  test-latex (Nginx local) : HTTP ${code:-aucune réponse}"
  echo "  en écoute : $(ss -Htln | awk '{print $4}' | grep -E ':(22|80|443|3000|4000|1234|8443)$' | sort -u | paste -sd' ')"
  echo "  sessions SSH ouvertes depuis $ADMIN_IP : $(ss -Htn state established '( sport = :22 )' | awk '{print $4}' | grep -c "^$ADMIN_IP:" || true)"
}
clean_pending() { rm -f -- "${PENDING:?}" "${PREVIOUS:?}" "${SESSIONS:?}"; }

if [ "$MODE" = --status ]; then
  say "Chaîne input de la table inet latex"
  show_chain
  if timer_active; then echo "  retour arrière automatique : EN ATTENTE (confirmez avec --confirm, ou --rollback)"; else
    echo "  retour arrière automatique : aucun en attente"
  fi
  if live_ssh_rule; then echo "  SSH limité à $ADMIN_IP : oui (chargé)"; else echo "  SSH limité à $ADMIN_IP : non (chargé)"; fi
  if grep -qF "ip saddr $ADMIN_IP tcp dport 22 accept" "$CONF"; then echo "  enregistré dans $CONF : oui"; else
    echo "  enregistré dans $CONF : non"
  fi
  exit 0
fi

if [ "$MODE" = --rollback ]; then
  [ -s "$PREVIOUS" ] || die "aucune application en attente ($PREVIOUS absent) : rien à remettre (après --confirm, voir /etc/nftables.conf.avant-ssh)"
  bounded 20 systemctl stop "$UNIT.timer" 2>/dev/null || true
  bounded 20 nft -f "$PREVIOUS"
  clean_pending
  show_chain
  say "Règles précédentes remises (rien n'a été enregistré)."
  exit 0
fi

if [ "$MODE" = --confirm ]; then
  for file in "$PENDING" "$PREVIOUS" "$SESSIONS"; do
    [ -s "$file" ] || die "aucune application en attente ($file absent) : lancez d'abord le script sans option"
  done
  if ! timer_active; then
    clean_pending
    die "délai de 2 minutes dépassé : les règles précédentes sont revenues, rien n'est enregistré ; relancez le script sans option"
  fi
  live_ssh_rule || die "la règle SSH n'est pas chargée : rien n'est enregistré (--status)"
  new_session=$(comm -13 "$SESSIONS" <(ssh_sessions) | head -n 1)
  [ -n "$new_session" ] ||
    die "aucune session SSH ouverte depuis l'application : lancez --confirm depuis une NOUVELLE session (le minuteur continue)"
  bounded 20 systemctl stop "$UNIT.timer" 2>/dev/null || true
  live_ssh_rule || die "les règles précédentes sont revenues pendant la confirmation : rien n'est enregistré ; relancez le script"
  cp -p "$CONF" "$CONF.avant-ssh"
  install -m 0755 "$PENDING" "$CONF"
  clean_pending
  say "Vérifications"
  show_chain
  checks_after
  say "SSH de latex-dev limité à $ADMIN_IP, enregistré dans $CONF (ancien fichier : $CONF.avant-ssh)."
  exit 0
fi

# apply or --dry-run
[ -s "$PENDING" ] && timer_active && die "une application attend déjà sa confirmation : --confirm (nouvelle session) ou --rollback"
WORK=$(mktemp -d)
trap 'rm -rf -- "${WORK:?}"' EXIT
NEW=$WORK/nftables.conf
if grep -qF "ip saddr $ADMIN_IP tcp dport 22 accept" "$CONF"; then
  live_ssh_rule && { say "Déjà en place (chargée et enregistrée) : rien à faire."; exit 0; }
  die "la règle est dans $CONF mais pas chargée : vérifiez avec --status avant tout"
fi
[ "$(grep -cF "$OLD_LINE" "$CONF")" = 1 ] || die "ligne « $OLD_LINE » introuvable (ou en double) dans $CONF : rien n'est modifié"
[ "$(grep -cE 'dport[^;]*\b22\b' "$CONF")" = 1 ] || die "$CONF ouvre le 22 ailleurs que sur la ligne attendue : rien n'est modifié"
# The line replaced by the two rules, with the same indentation.
awk -v old="$OLD_LINE" -v ssh="$SSH_RULE" -v web="$WEB_RULE" '
  index($0, old) { match($0, /^[ \t]*/); indent = substr($0, 1, RLENGTH); printf "%s%s\n%s%s\n", indent, ssh, indent, web; next }
  { print }
' "$CONF" >"$NEW"

say "Différence avec $CONF (une ligne remplacée par deux attendue)"
{ diff -u "$CONF" "$NEW" || true; } | sed -n '3,$p' | grep -E '^[-+]' || echo "  (aucune)"
removed=$(diff "$CONF" "$NEW" | grep '^<' || true)
added=$(diff "$CONF" "$NEW" | grep -c '^>' || true)
if [ "$(printf '%s\n' "$removed" | grep -c .)" != 1 ] || ! printf '%s' "$removed" | grep -qF "$OLD_LINE" || [ "$added" != 2 ]; then
  die "le fichier produit change autre chose que la ligne attendue : arrêt"
fi
bounded 20 nft -c -f "$NEW" || die "nft -c refuse le fichier produit : rien n'est modifié"
echo "  TEST syntaxe : nft -c accepte le fichier : OK"
if ! grep -q '^delete table inet latex' "$NEW" || grep -q 'flush ruleset' "$NEW"; then
  die "le fichier ne remplace pas seulement la table inet latex : arrêt"
fi
echo "  TEST portée : le fichier ne remplace que la table inet latex (Docker et les autres tables restent) : OK"
grep -qF 'ct state established,related accept' "$NEW" || die "pas de « ct state established,related accept » : les sessions ouvertes seraient coupées, arrêt"
echo "  TEST sessions ouvertes : established,related accepté en tête de chaîne : OK"
from_admin=$(ss -Htn state established '( sport = :22 )' | awk '{print $4}' | grep -c "^$ADMIN_IP:" || true)
[ "$from_admin" -ge 1 ] || die "aucune session SSH ouverte depuis $ADMIN_IP : vous ne vous connectez pas depuis cette adresse, arrêt"
echo "  TEST adresse : $from_admin session(s) SSH ouverte(s) depuis $ADMIN_IP : OK"
others=$(ss -Htn state established '( sport = :22 )' | awk '{print $4}' | sed 's/:[0-9]*$//' | grep -vxF "$ADMIN_IP" | sort -u | paste -sd' ' || true)
[ -z "$others" ] || echo "  ATTENTION : sessions SSH depuis d'autres adresses ($others) : elles ne pourront plus se reconnecter"

if [ "$MODE" = --dry-run ]; then
  say "--dry-run : rien n'a été modifié. Règles qui seraient appliquées :"
  sed -n '/^table inet latex {/,/^}/p' "$NEW"
  exit 0
fi

cat <<MSG

Ce script va, sur latex-dev :
  - n'accepter le port 22 que depuis $ADMIN_IP (80, 443 et 8443 inchangés) ;
  - l'appliquer avec retour automatique aux règles actuelles au bout de 2 minutes ;
  - ne l'enregistrer dans $CONF que sur « --confirm », lancé depuis une NOUVELLE session SSH.
Les sessions SSH déjà ouvertes restent ouvertes. Rien d'autre ne change.
MSG
read -r -p "Tapez « oui » pour continuer : " answer
[ "$answer" = oui ] || die "arrêt : rien n'a été modifié"

{
  echo 'table inet latex'
  echo 'delete table inet latex'
  bounded 10 nft list table inet latex
} >"$WORK/previous.conf"
bounded 20 nft -c -f "$WORK/previous.conf" || die "les règles actuelles ne se rechargent pas : arrêt, rien n'a été modifié"
install -m 0600 "$WORK/previous.conf" "$PREVIOUS"
install -m 0600 "$NEW" "$PENDING"
(umask 077 && ssh_sessions >"$SESSIONS")
# Safety net, whatever happens to this session.
bounded 20 systemctl stop "$UNIT.timer" "$UNIT.service" 2>/dev/null || true
bounded 20 systemctl reset-failed "$UNIT.service" 2>/dev/null || true
bounded 20 systemd-run --unit="$UNIT" --on-active=120 --quiet nft -f "$PREVIOUS"
bounded 20 nft -f "$NEW"
timer_active || echo "  ATTENTION : le minuteur de retour arrière n'apparaît pas actif (--status)"
show_chain
cat <<MSG

Règle appliquée, retour automatique dans 2 minutes. Depuis votre PC, ouvrez un SECOND terminal :
  ssh latex-dev
puis, dans cette nouvelle session :
  sudo $(realpath "$0") --confirm
Sans confirmation avant 2 minutes, les règles précédentes reviennent seules.
MSG
