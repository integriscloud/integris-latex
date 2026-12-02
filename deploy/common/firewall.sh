# shellcheck shell=bash
# Firewall of a role (docs/spec.md, "Réseau et pare-feu"), sourced by common/harden.sh (part 4)
# and common/firewall-reload.sh, never run alone. Needs ROLE, KIND, DRY_RUN and the inventory.
# The rules are rendered from the templates of common/nftables, tested (also with --dry-run),
# checked by nft -c, refused unless an open SSH session comes from ADMIN_IPS, then applied with
# an automatic rollback after 2 minutes unless confirmed from a NEW SSH session.

# ───────────── 4. Firewall ─────────────

say "Pare-feu nftables du rôle $ROLE"
export NFT_ADMIN_IPS NFT_ISOLATED_IPS NFT_DNS_SERVERS OUTPUT_POLICY
NFT_ADMIN_IPS=$(nft_list "$ADMIN_IPS" ADMIN_IPS)
NFT_ISOLATED_IPS=$(nft_list "$ISOLATED_IPS" ISOLATED_IPS)
NFT_DNS_SERVERS=$(nft_list "$DNS_SERVERS" DNS_SERVERS)
[ -n "$(list_items "$NTP_SERVERS")" ] || die "NTP_SERVERS est vide"
# Output refused by default on Données and Compilation (docs/spec.md, "Pare-feu").
OUTPUT_POLICY=$([ "$KIND" = app ] && echo accept || echo drop)
RULES=$(mktemp)
trap 'rm -f "$RULES"' EXIT
{
  render "$DEPLOY/common/nftables/base.nft.tmpl" - \
    NFT_ADMIN_IPS NFT_ISOLATED_IPS NFT_DNS_SERVERS OUTPUT_POLICY
  echo
  render "$DEPLOY/common/nftables/$KIND.nft.tmpl" - \
    APP_IP DATA_IP COMPILE1_IP COMPILE2_IP PRIVATE_NET BACKUP_HOST_IP BACKUP_PORT \
    SMTP_RELAY_IP SMTP_RELAY_PORT
} >"$RULES"

# Rules of one chain of the generated ruleset, without comments nor blank lines.
chain_rules() {
  awk -v head="chain $2 {" 'index($0, head) {on = 1; next} on && /^ *}/ {exit}
    on && !/^ *(#|$)/ {sub(/^ +/, ""); print}' "$1"
}

# Tests of the generated rules, with --dry-run too: latex-dev is refused before anything else,
# app-latex's 443 is its only way in, and the backup leaves before the private network is refused.
test_firewall() {
  local input isolated output expected seen=false line n=0 isolation=0 established=0 backup=0 private=0
  grep -q "elements = { $NFT_ISOLATED_IPS }" "$RULES" || die "TEST : $ISOLATED_IPS absent du set isolated"
  input=$(chain_rules "$RULES" input)
  while IFS= read -r line; do
    n=$((n + 1))
    case "$line" in
      'ct state established,related accept') established=$n ;;
      'ip saddr @isolated jump role_isolated') isolation=$n ;;
      'ip saddr @isolated counter drop') if [ "$isolation" -eq $((n - 1)) ]; then seen=true; fi ;;
    esac
    # Before the isolation: only the loopback, the replies and the invalid packets.
    if [ "$isolation" -eq 0 ]; then
      case "$line" in
        'type filter hook input '* | 'iif lo accept' | 'ct state established,related accept' | 'ct state invalid drop') ;;
        *) die "TEST : la règle « $line » passe avant l'isolement de $ISOLATED_IPS" ;;
      esac
    fi
  done <<<"$input"
  if [ "$established" -eq 0 ] || ! $seen; then
    die "TEST : l'entrée ne refuse pas $ISOLATED_IPS juste après les réponses (ct state established)"
  fi
  isolated=$(chain_rules "$RULES" role_isolated)
  expected=
  if [ "$KIND" = app ]; then expected='tcp dport 443 accept'; fi
  [ "$isolated" = "$expected" ] ||
    die "TEST : depuis $ISOLATED_IPS, attendu « ${expected:-rien} », trouvé « $isolated »"
  ! grep -n '@isolated' "$RULES" | grep -v -e 'jump role_isolated' -e 'counter drop$' | grep -q . ||
    die "TEST : une autre règle mentionne @isolated"
  echo "  TEST isolement : rien de nouveau n'entre depuis $ISOLATED_IPS (latex-dev), avant toute autre règle, $([ "$KIND" = app ] && echo 'sauf le 443 (Uptime Kuma)' || echo 'sans exception') : OK"
  output=$(chain_rules "$RULES" role_output)
  n=0
  while IFS= read -r line; do
    n=$((n + 1))
    if [ "$backup" -eq 0 ] && [ "$line" = "ip daddr $BACKUP_HOST_IP tcp dport $BACKUP_PORT accept" ]; then backup=$n; fi
    if [ "$private" -eq 0 ] && [ "$line" = "ip daddr $PRIVATE_NET drop" ]; then private=$n; fi
  done <<<"$output"
  [ "$backup" -gt 0 ] || die "TEST : pas de sortie vers la sauvegarde $BACKUP_HOST_IP:$BACKUP_PORT"
  [ "$private" -eq 0 ] || [ "$backup" -lt "$private" ] ||
    die "TEST : la sortie vers la sauvegarde vient après le refus de $PRIVATE_NET"
  if [ "$OUTPUT_POLICY" = drop ]; then
    echo "  TEST sauvegarde : sortie vers $BACKUP_HOST_IP:$BACKUP_PORT autorisée, tout le reste refusé (policy drop) : OK"
  else
    echo "  TEST sauvegarde : sortie vers $BACKUP_HOST_IP:$BACKUP_PORT autorisée avant le refus de $PRIVATE_NET : OK"
  fi
}
test_firewall

# Exact flows of the role, with --dry-run too: who may come in on which port (the real need of
# each client), and on Données and Compilation, the output policy and every way out.
test_flows() {
  local input output role_in role_out expected_in expected_out policy line smtp_rules
  input=$(chain_rules "$RULES" input)
  # In the common input chain, nothing is accepted but the loopback, the replies, ICMP and SSH
  # from the administration addresses; every port of the role is in role_input.
  while IFS= read -r line; do
    case "$line" in
      *accept*)
        case "$line" in
          'iif lo accept' | 'ct state established,related accept' | 'ip protocol icmp '* | 'meta l4proto ipv6-icmp '* | 'tcp dport 22 ip saddr @admin ct state new accept') ;;
          *) die "TEST entrée : règle commune inattendue « $line »" ;;
        esac
        ;;
    esac
  done <<<"$input"
  role_in=$(chain_rules "$RULES" role_input)
  role_out=$(chain_rules "$RULES" role_output)
  case "$KIND" in
    app)
      expected_in='tcp dport { 80, 443 } accept'
      expected_out="ip daddr $DATA_IP tcp dport { 5432, 6379, 9000 } accept
ip daddr $BACKUP_HOST_IP tcp dport $BACKUP_PORT accept
ip daddr $SMTP_RELAY_IP tcp dport $SMTP_RELAY_PORT accept
ip daddr $PRIVATE_NET drop"
      ;;
    data)
      expected_in="ip saddr $APP_IP tcp dport { 5432, 6379, 9000 } accept
ip saddr { $COMPILE1_IP, $COMPILE2_IP } tcp dport { 6379, 9000 } accept"
      expected_out="ip daddr $BACKUP_HOST_IP tcp dport $BACKUP_PORT accept"
      ;;
    compile)
      expected_in=
      expected_out="ip daddr $DATA_IP tcp dport { 6379, 9000 } accept
ip daddr $BACKUP_HOST_IP tcp dport $BACKUP_PORT accept"
      ;;
  esac
  [ "$role_in" = "$expected_in" ] || die "TEST entrée : role_input inattendu :
$role_in"
  [ "$role_out" = "$expected_out" ] || die "TEST sortie : role_output inattendu :
$role_out"
  case "$KIND" in
    app) echo "  TEST entrée : SSH depuis $ADMIN_IPS ; 80 et 443 pour tous ; rien d'autre : OK" ;;
    data) echo "  TEST entrée : SSH depuis $ADMIN_IPS ; 5432, 6379, 9000 depuis $APP_IP (app) ; 6379, 9000 depuis $COMPILE1_IP et $COMPILE2_IP (workers) ; rien d'autre : OK" ;;
    compile) echo "  TEST entrée : SSH depuis $ADMIN_IPS ; rien d'autre : OK" ;;
  esac
  # E-mails: the SMTP server of Integris Cloud, from app-latex only, before the /16 is refused
  # (its place in role_output is checked above). Counted on the whole ruleset, comments aside.
  smtp_rules=$(grep -v '^[[:space:]]*#' "$RULES" | grep -cF "ip daddr $SMTP_RELAY_IP " || true)
  if [ "$KIND" = app ]; then
    [ "$smtp_rules" = 1 ] || die "TEST SMTP : $smtp_rules règle(s) vers $SMTP_RELAY_IP, attendu 1 (role_output)"
    echo "  TEST SMTP : sortie vers $SMTP_RELAY_IP:$SMTP_RELAY_PORT (serveur SMTP de la plateforme mère) autorisée avant le refus de $PRIVATE_NET, et seulement celle-là dans ce réseau : OK"
  else
    [ "$smtp_rules" = 0 ] || die "TEST SMTP : seul app-latex joint le serveur SMTP ($SMTP_RELAY_IP)"
    echo "  TEST SMTP : aucune sortie vers le serveur SMTP $SMTP_RELAY_IP (réservé à app-latex) : OK"
  fi
  policy=$(chain_rules "$RULES" output | sed -n 's/.*policy \([a-z]*\);.*/\1/p')
  if [ "$KIND" = app ]; then
    [ "$policy" = accept ] || die "TEST sortie : policy $policy, attendu accept (Application)"
    echo "  TEST sortie : policy accept vers Internet (API LigdiCash et SMS, Let's Encrypt, paquets, images) ; dans $PRIVATE_NET, seuls $DATA_IP (5432, 6379, 9000), la sauvegarde $BACKUP_HOST_IP:$BACKUP_PORT et le serveur SMTP $SMTP_RELAY_IP:$SMTP_RELAY_PORT, le reste refusé : OK"
    FLOWS_TESTED=true
    return 0
  fi
  [ "$policy" = drop ] || die "TEST sortie : policy $policy, attendu drop"
  output=$(chain_rules "$RULES" output | grep accept)
  [ "$output" = "oif lo accept
ct state established,related accept
ip protocol icmp accept
meta l4proto ipv6-icmp accept
ip daddr @resolvers meta l4proto { tcp, udp } th dport 53 accept
meta skuid { 0, _chrony } udp dport 123 accept
meta skuid { 0, _apt } tcp dport 443 accept" ] || die "TEST sortie : règles communes inattendues :
$output"
  echo "  TEST sortie : policy drop ; seuls sortent : les réponses, la boucle locale, ICMP, DNS vers $(nft_list "$DNS_SERVERS" DNS_SERVERS) (53), NTP par chrony et root (123), HTTPS par root et _apt (443 : paquets Debian, dépôts Docker et gVisor, images GHCR)$([ "$KIND" = compile ] && echo ", Redis et MinIO de $DATA_IP (6379, 9000)"), la sauvegarde $BACKUP_HOST_IP:$BACKUP_PORT : OK"
  FLOWS_TESTED=true
}
# A test that stops early without die (a failed command in a condition does not stop the script)
# leaves FLOWS_TESTED false: nothing is applied then.
FLOWS_TESTED=false
test_flows
$FLOWS_TESTED || die "TEST : tests des flux interrompus (rien n'a été appliqué)"
# The containers of the role: host network or none, no published port, listening where allowed.
python3 -I "$DEPLOY/common/check-compose.py" "$KIND" "$DEPLOY" || die "TEST services : voir ci-dessus"

if $DRY_RUN; then
  printf '\n--- /etc/nftables.conf\n'
  cat "$RULES"
  if command -v nft >/dev/null; then
    nft -c -f "$RULES" || die "règles refusées par nft -c"
    echo "  TEST syntaxe : nft -c accepte ces règles : OK"
  else
    echo "  TEST syntaxe : nft absent (installé par harden.sh), nft -c passera juste avant l'application"
  fi
else
  # Checks before anything is applied: every test went to its end, the rules parse, and this
  # session will still get in.
  $FLOWS_TESTED || die "TEST : tests des flux interrompus (rien n'a été appliqué)"
  nft -c -f "$RULES" || die "règles refusées par nft -c (rien n'a été appliqué)"
  require_admin_session "$ADMIN_IPS"
  # The rules in place now, preceded by a flush: restoring them removes the new ones (an empty
  # ruleset, as on a new server, gives an open firewall again).
  PREVIOUS=/root/integris-nft-previous.conf
  { echo 'flush ruleset'; nft list ruleset; } >"$PREVIOUS"
  chmod 600 "$PREVIOUS"
  # Rules written by iptables-nft (xt matches) do not always load back: the rollback then empties
  # the firewall instead (everything open, SSH included), never leaves the new rules in place.
  if ! nft -c -f "$PREVIOUS" >/dev/null 2>&1; then
    warn "les règles actuelles ne se rechargent pas telles quelles (iptables-nft ?) : sans confirmation, le pare-feu sera vidé (tout ouvert)"
  fi
  RESTORE="nft -f '$PREVIOUS' || nft flush ruleset"
  # Safety net, whatever happens to this session: the previous rules come back by themselves
  # after 2 minutes, unless the confirmation below cancels it.
  systemctl stop integris-nft-rollback.timer integris-nft-rollback.service 2>/dev/null || true
  systemctl reset-failed integris-nft-rollback.service 2>/dev/null || true
  systemd-run --unit=integris-nft-rollback --on-active=120 --quiet sh -c "$RESTORE"
  nft -f "$RULES"
  cat <<EOF

Le pare-feu est appliqué. Ouvrez une NOUVELLE session SSH depuis une adresse d'administration
(ssh $ADMIN_USER@<adresse publique>) pour vérifier qu'elle passe, puis revenez ici.
Sans « oui » avant 2 minutes, les règles précédentes sont remises automatiquement.
EOF
  if read -r -t 110 -p "La nouvelle session SSH fonctionne ? Tapez « oui » : " answer && [ "$answer" = oui ]; then
    systemctl stop integris-nft-rollback.timer 2>/dev/null || true
    install -m 0644 "$RULES" /etc/nftables.conf
    systemctl enable nftables
    rm -f "$PREVIOUS"
    # fail2ban rebuilds its own table after a flush of the ruleset.
    bounded 120 systemctl restart fail2ban
  else
    echo
    systemctl stop integris-nft-rollback.timer 2>/dev/null || true
    if nft -f "$PREVIOUS"; then
      rm -f "$PREVIOUS"
      die "pas de confirmation : les règles précédentes ont été remises (rien n'est enregistré)"
    fi
    nft flush ruleset
    die "pas de confirmation : les règles précédentes ne se rechargeaient pas, le pare-feu est vidé (tout ouvert ; copie dans $PREVIOUS)"
  fi
fi

