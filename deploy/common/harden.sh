#!/usr/bin/env bash
# Hardening shared by the 4 production servers (docs/spec.md, "Réseau et pare-feu", step 15).
#   sudo /opt/integris/deploy/common/harden.sh <app|data|compile1|compile2> [--dry-run]
# Safe to run again. It first prints what it will do, then, in this order:
#   1. packages: security updates only, automatic; fail2ban, nftables, chrony, Docker;
#   2. SSH: no root, the administration account from ADMIN_IPS only (05-integris-acces.conf,
#      rewritten, never removed), password or key (SSH_PASSWORD_LOGIN), fail2ban on SSH;
#   3. kernel settings, swap and low swappiness, no LLMNR nor MulticastDNS, persistent journal,
#      the internal name of the data server;
#   4. the firewall of the role, nothing new from ISOLATED_IPS (latex-dev) but app-latex's 443,
#      tested on the generated rules (also with --dry-run); refused unless one open SSH session
#      comes from ADMIN_IPS, then applied with an automatic rollback after 2 minutes unless you confirm it from a NEW SSH
#      session (a mistake never locks you out);
#   5. Docker without its own firewall rules (every service uses the host network, nftables
#      stays the only filter), its weekly cleanup and, on the compilation servers, gVisor (runsc).
# --dry-run prints the files it would write and changes nothing.
set -euo pipefail
. "$(dirname "$0")/lib.sh"

ROLE=${1:-}
DRY_RUN=false
[ "${2:-}" = "--dry-run" ] && DRY_RUN=true
case "$ROLE" in
  app | data | compile1 | compile2) ;;
  *) die "usage : harden.sh <app|data|compile1|compile2> [--dry-run]" ;;
esac
KIND=${ROLE%[12]}

require_root
load_inventory APP_IP DATA_IP COMPILE1_IP COMPILE2_IP PRIVATE_NET ADMIN_IPS ADMIN_USER \
  SSH_PASSWORD_LOGIN DNS_SERVERS NTP_SERVERS ISOLATED_IPS BACKUP_HOST_IP BACKUP_PORT
case "$SSH_PASSWORD_LOGIN" in
  yes | no) ;;
  *) die "SSH_PASSWORD_LOGIN vaut yes ou no (trouvé : $SSH_PASSWORD_LOGIN)" ;;
esac

. /etc/os-release
[ "${VERSION_ID:-}" = 13 ] || warn "ce kit est écrit pour Debian 13 (trouvé : ${PRETTY_NAME:-inconnu})"

# Guard: this machine must be the server of its role, by name and private address, never
# latex-dev (or any ISOLATED_IPS machine), and never a container: a container shares the kernel
# of its host, whose sysctl, swap and clock this script would change.
case "$ROLE" in
  app) OWN_IP=$APP_IP HOSTNAME_KEY=APP_HOSTNAME ;;
  data) OWN_IP=$DATA_IP HOSTNAME_KEY=DATA_HOSTNAME ;;
  compile1) OWN_IP=$COMPILE1_IP HOSTNAME_KEY=COMPILE1_HOSTNAME ;;
  compile2) OWN_IP=$COMPILE2_IP HOSTNAME_KEY=COMPILE2_HOSTNAME ;;
esac
OWN_HOSTNAME=${!HOSTNAME_KEY:-}
[ -n "$OWN_HOSTNAME" ] ||
  die "$HOSTNAME_KEY est vide dans l'inventaire : mettez-y le nom de ce serveur (sortie de « hostname »)"
[ "$(hostname)" = "$OWN_HOSTNAME" ] ||
  die "cette machine s'appelle « $(hostname) », pas « $OWN_HOSTNAME » ($HOSTNAME_KEY) : mauvais serveur, rôle ou inventaire"
ip -4 -o addr show | grep -qw "inet $OWN_IP" ||
  die "ce serveur n'a pas l'adresse $OWN_IP du rôle $ROLE (ip -4 addr) : mauvais rôle ou inventaire"
for item in $(list_items "$ISOLATED_IPS"); do
  for address in $(ip -4 -o addr show | awk '{sub(/\/.*/, "", $4); print $4}'); do
    ! ip_in_list "$address" "$item" ||
      die "cette machine porte l'adresse $address (ISOLATED_IPS : latex-dev) : ce script ne s'y applique jamais"
  done
done
if in_container; then
  $DRY_RUN || die "conteneur détecté : ce script ne s'applique que sur une VM de production (le noyau est partagé avec l'hôte)"
  warn "conteneur détecté : dry-run seulement, rien ne sera appliqué"
fi

# An isolated machine is never one of the 4 servers nor an administration address: the firewall
# would cut them.
for item in $(list_items "$ISOLATED_IPS"); do
  for own in $APP_IP $DATA_IP $COMPILE1_IP $COMPILE2_IP; do
    ! ip_in_list "$own" "$item" || die "ISOLATED_IPS ($item) contient $own, un des 4 serveurs"
  done
  ! ip_in_list "${item%/*}" "$ADMIN_IPS" || die "ISOLATED_IPS ($item) recoupe ADMIN_IPS"
done

# Swap: the data server holds PostgreSQL, Redis and MinIO in 3.8 GB.
SWAP_SIZE=$([ "$KIND" = data ] && echo 4G || echo 2G)
SSH_MODE=$([ "$SSH_PASSWORD_LOGIN" = yes ] && echo 'mot de passe ou clé' || echo 'clé seulement')

cat <<EOF

Ce script va, sur ce serveur ($ROLE, $OWN_IP) :
  1. installer les mises à jour de sécurité automatiques, fail2ban, nftables, chrony ;
  2. SSH : root refusé, compte $ADMIN_USER depuis $ADMIN_IPS seulement (05-integris-acces.conf,
     réécrit, jamais supprimé), connexion par $SSH_MODE,
     fail2ban (3 essais, bannissement d'une heure, plus long en cas de récidive) ;
  3. créer un swap de $SWAP_SIZE (/swapfile, swappiness 10), couper LLMNR et MulticastDNS,
     régler le noyau, garder le journal, nommer data.latex.internal ($DATA_IP) et
     backup.latex.internal ($BACKUP_HOST_IP, port $BACKUP_PORT) ;
  4. appliquer le pare-feu du rôle : SSH depuis $ADMIN_IPS seulement$([ "$KIND" = app ] && echo ', 80/443 ouverts'),
     réseau privé $PRIVATE_NET refusé sauf les 4 serveurs sur leurs ports ;
     rien de nouveau depuis $ISOLATED_IPS (latex-dev)$([ "$KIND" = app ] && echo ' sauf le 443 (Uptime Kuma)'),
     sortie vers la sauvegarde $BACKUP_HOST_IP:$BACKUP_PORT ;
     règles testées avant tout, annulé tout seul au bout de 2 minutes sans confirmation depuis une
     nouvelle session ;
  5. installer Docker sans règles de pare-feu ni routage (services en réseau hôte ou sans réseau,
     testé)$([ "$KIND" = compile ] && echo ', gVisor') et son nettoyage hebdomadaire.
EOF
if ! $DRY_RUN; then
  read -r -p "Tapez « oui » pour continuer : " answer
  [ "$answer" = oui ] || die "arrêt : rien n'a été modifié"
fi

# One line "IP NAME" in a hosts file, replacing any line for NAME; the file is rewritten in place
# (same inode), never replaced.
hosts_set() {
  local file=$1 name=$2 address=$3 lines
  lines=$(grep -v "[[:space:]]${name//./\\.}\$" "$file" || true)
  printf '%s\n%s %s\n' "$lines" "$address" "$name" >"$file"
}

# Writes a file (or shows it with --dry-run).
put() {
  local target=$1 mode=$2 content
  content=$(cat)
  if $DRY_RUN; then
    printf '\n--- %s (%s)\n%s\n' "$target" "$mode" "$content"
    return
  fi
  install -d "$(dirname "$target")"
  printf '%s\n' "$content" >"$target"
  chmod "$mode" "$target"
}

# ───────────── 1. Packages ─────────────

say "Paquets (mises à jour de sécurité automatiques, fail2ban, nftables, chrony)"
if ! $DRY_RUN; then
  # Debian over HTTPS: the firewall only lets HTTPS out for packages.
  sed -i 's|http://deb.debian.org|https://deb.debian.org|g; s|http://security.debian.org|https://security.debian.org|g' \
    /etc/apt/sources.list.d/*.sources /etc/apt/sources.list 2>/dev/null || true
  apt-get update -q
  DEBIAN_FRONTEND=noninteractive apt-get install -yq --no-install-recommends \
    ca-certificates curl gnupg jq openssl gettext-base sudo nftables fail2ban python3 python3-systemd \
    unattended-upgrades apt-listchanges needrestart chrony
  # restic: every server backs up at least its settings (deploy/backup).
  DEBIAN_FRONTEND=noninteractive apt-get install -yq restic
fi

put /etc/apt/apt.conf.d/20auto-upgrades 0644 <<'EOF'
APT::Periodic::Update-Package-Lists "1";
APT::Periodic::Unattended-Upgrade "1";
APT::Periodic::AutocleanInterval "7";
EOF
# Security updates only; no automatic reboot (a kernel update is announced by needrestart and
# applied during a maintenance window, deploy/README.md "Mises à jour du système").
put /etc/apt/apt.conf.d/52integris-unattended 0644 <<'EOF'
Unattended-Upgrade::Origins-Pattern {
  "origin=Debian,codename=${distro_codename}-security,label=Debian-Security";
};
Unattended-Upgrade::Automatic-Reboot "false";
Unattended-Upgrade::Remove-Unused-Dependencies "true";
EOF

# ───────────── 2. Administration account and SSH ─────────────

KEYS_FILE=$KIT_ROOT/${ADMIN_AUTHORIZED_KEYS_FILE:-deploy/authorized_keys}
HAS_KEYS=false
if [ -s "$KEYS_FILE" ]; then
  grep -qE '^(ssh-ed25519|ecdsa-sha2-|ssh-rsa|sk-)' "$KEYS_FILE" || die "$KEYS_FILE ne contient pas de clé publique SSH"
  HAS_KEYS=true
fi
[ "$SSH_PASSWORD_LOGIN" = yes ] || $HAS_KEYS ||
  die "SSH_PASSWORD_LOGIN=no sans clé publique dans $KEYS_FILE : vous ne pourriez plus vous connecter"

say "Compte d'administration $ADMIN_USER, SSH par $SSH_MODE"
if ! $DRY_RUN; then
  if ! id "$ADMIN_USER" >/dev/null 2>&1; then
    adduser --disabled-password --gecos "Integris LaTeX administration" "$ADMIN_USER"
  fi
  usermod -aG sudo "$ADMIN_USER"
  # An account without a password could not log in with SSH_PASSWORD_LOGIN=yes, nor use sudo
  # when it asks for one.
  if passwd -S "$ADMIN_USER" | awk '{exit !($2 == "L" || $2 == "NP")}'; then
    echo "Choisissez le mot de passe de $ADMIN_USER :"
    passwd "$ADMIN_USER"
  fi
  if $HAS_KEYS; then
    install -d -m 700 -o "$ADMIN_USER" -g "$ADMIN_USER" "/home/$ADMIN_USER/.ssh"
    install -m 600 -o "$ADMIN_USER" -g "$ADMIN_USER" "$KEYS_FILE" "/home/$ADMIN_USER/.ssh/authorized_keys"
  fi
fi

if [ "$SSH_PASSWORD_LOGIN" = yes ]; then
  AUTH_LINES='# Temporary: password accepted until the switch to a key (deploy/README.md 2.3).
PasswordAuthentication yes
KbdInteractiveAuthentication no
PubkeyAuthentication yes'
else
  AUTH_LINES='PasswordAuthentication no
KbdInteractiveAuthentication no
PubkeyAuthentication yes
AuthenticationMethods publickey'
fi
# Who may connect, read first by sshd (the first value of a setting wins): the administration
# account from ADMIN_IPS only, no root. Same name and same rules as the file set by hand on the
# 4 servers before this kit: it is rewritten (never removed), and the firewall limits SSH to the
# same addresses.
SSH_ACCESS=/etc/ssh/sshd_config.d/05-integris-acces.conf
SSH_SETTINGS=/etc/ssh/sshd_config.d/10-integris.conf
ALLOW_USERS=$(list_items "$ADMIN_IPS" | sed "s/^/$ADMIN_USER@/" | paste -sd' ' -)
SSH_SAVED=$(mktemp -d)
for file in "$SSH_ACCESS" "$SSH_SETTINGS"; do
  if [ -e "$file" ]; then cp -p "$file" "$SSH_SAVED/"; fi
done
put "$SSH_ACCESS" 0644 <<EOF
# Integris LaTeX (deploy/common/harden.sh): who may connect over SSH.
AllowUsers $ALLOW_USERS
PermitRootLogin no
MaxAuthTries 3
LoginGraceTime 20
EOF
put "$SSH_SETTINGS" 0644 <<EOF
# Integris LaTeX (deploy/common/harden.sh): how to connect (who: 05-integris-acces.conf).
$AUTH_LINES
PermitEmptyPasswords no
MaxStartups 10:30:60
X11Forwarding no
AllowAgentForwarding no
# Local forwarding only: the MinIO console is reached through an SSH tunnel.
AllowTcpForwarding local
PermitTunnel no
ClientAliveInterval 300
ClientAliveCountMax 2
EOF

# While passwords are accepted, three failures ban the address for an hour, longer each time.
# The firewall already limits SSH to ADMIN_IPS: fail2ban is the second line, and never bans them.
put /etc/fail2ban/jail.d/integris.local 0644 <<EOF
[DEFAULT]
banaction = nftables-multiport
banaction_allports = nftables-allports
backend = systemd
bantime = 1h
bantime.increment = true
bantime.maxtime = 1w
findtime = 10m
maxretry = 3
ignoreip = 127.0.0.1/8 ::1 $(list_items "$ADMIN_IPS" | paste -sd' ' -)

[sshd]
enabled = true
mode = aggressive
EOF

# Puts the SSH files back as they were before this run (05-integris-acces.conf is restored,
# never removed).
restore_ssh() {
  local file
  for file in "$SSH_ACCESS" "$SSH_SETTINGS"; do
    if [ -e "$SSH_SAVED/$(basename "$file")" ]; then
      cp -p "$SSH_SAVED/$(basename "$file")" "$file"
    elif [ "$file" = "$SSH_SETTINGS" ]; then
      rm -f "$file"
    fi
  done
}

if ! $DRY_RUN; then
  if ! sshd -t; then
    restore_ssh
    die "configuration SSH refusée par sshd -t : fichiers remis en l'état, rien n'a été rechargé"
  fi
  # Safety net, whatever happens to this session: the previous SSH files come back by
  # themselves after 2 minutes, unless the confirmation below cancels it.
  SSH_ROLLBACK=/root/integris-ssh-rollback
  rm -rf -- "${SSH_ROLLBACK:?}"
  cp -a "$SSH_SAVED" "$SSH_ROLLBACK"
  {
    echo '#!/bin/sh'
    for file in "$SSH_ACCESS" "$SSH_SETTINGS"; do
      if [ -e "$SSH_ROLLBACK/$(basename "$file")" ]; then
        echo "cp -p '$SSH_ROLLBACK/$(basename "$file")' '$file'"
      elif [ "$file" = "$SSH_SETTINGS" ]; then
        echo "rm -f '$file'"
      fi
    done
    echo 'systemctl reload ssh'
  } >"$SSH_ROLLBACK/restore.sh"
  systemctl stop integris-ssh-rollback.timer integris-ssh-rollback.service 2>/dev/null || true
  systemctl reset-failed integris-ssh-rollback.service 2>/dev/null || true
  systemd-run --unit=integris-ssh-rollback --on-active=120 --quiet sh "$SSH_ROLLBACK/restore.sh"
  systemctl reload ssh
  cat <<EOF

SSH est rechargé. Gardez cette session ouverte et, depuis un AUTRE terminal, ouvrez une
NOUVELLE session :
    ssh $ADMIN_USER@<adresse publique de ce serveur>
($SSH_MODE), puis revenez ici. Sans « oui » avant 2 minutes, la configuration SSH d'avant
revient toute seule.
EOF
  if read -r -t 110 -p "La nouvelle session de $ADMIN_USER fonctionne ? Tapez « oui » : " answer && [ "$answer" = oui ]; then
    systemctl stop integris-ssh-rollback.timer 2>/dev/null || true
    rm -rf -- "${SSH_ROLLBACK:?}"
  else
    echo
    systemctl stop integris-ssh-rollback.timer 2>/dev/null || true
    rm -rf -- "${SSH_ROLLBACK:?}"
    restore_ssh
    systemctl reload ssh
    die "arrêt : la configuration SSH d'avant est rétablie"
  fi
  systemctl enable --now fail2ban
  systemctl restart fail2ban
fi
rm -rf -- "${SSH_SAVED:?}"

# ───────────── 3. System settings ─────────────

say "Réglages du noyau, swap de $SWAP_SIZE, LLMNR et MulticastDNS coupés, journal, heure"
put /etc/sysctl.d/90-integris.conf 0644 <<'EOF'
net.ipv4.ip_forward = 0
net.ipv4.conf.all.rp_filter = 1
net.ipv4.conf.default.rp_filter = 1
net.ipv4.conf.all.accept_redirects = 0
net.ipv4.conf.default.accept_redirects = 0
net.ipv4.conf.all.send_redirects = 0
net.ipv4.conf.all.accept_source_route = 0
net.ipv4.conf.all.log_martians = 1
net.ipv4.tcp_syncookies = 1
net.ipv6.conf.all.accept_redirects = 0
net.ipv6.conf.default.accept_redirects = 0
kernel.kptr_restrict = 2
kernel.dmesg_restrict = 1
kernel.unprivileged_bpf_disabled = 1
fs.protected_hardlinks = 1
fs.protected_symlinks = 1
fs.suid_dumpable = 0
# The swap is a safety net against the OOM killer, not working memory.
vm.swappiness = 10
EOF

# Name resolution without LLMNR (port 5355) nor MulticastDNS (5353): nothing to answer on a
# network shared with other machines.
put /etc/systemd/resolved.conf.d/90-integris.conf 0644 <<'EOF'
[Resolve]
LLMNR=no
MulticastDNS=no
EOF

put /etc/systemd/journald.conf.d/90-integris.conf 0644 <<'EOF'
[Journal]
Storage=persistent
SystemMaxUse=1G
EOF

# Addresses as `server`, names (such as 0.debian.pool.ntp.org) as `pool`.
put /etc/chrony/sources.d/integris.sources 0644 <<EOF
$(list_items "$NTP_SERVERS" | sed -E '/^[0-9.]+$/ s/^/server /; /^server /! s/^/pool /; s/$/ iburst/')
EOF

if ! $DRY_RUN; then
  sysctl --system >/dev/null
  # Swap file of the role's size, made again only when its size differs.
  wanted=$(numfmt --from=iec "$SWAP_SIZE")
  if [ "$(stat -c %s /swapfile 2>/dev/null || echo 0)" != "$wanted" ]; then
    echo "  /swapfile : création ($SWAP_SIZE)"
    swapoff /swapfile 2>/dev/null || true
    rm -f /swapfile
    fallocate -l "$SWAP_SIZE" /swapfile
    chmod 600 /swapfile
    mkswap /swapfile >/dev/null
  else
    echo "  /swapfile : déjà de $SWAP_SIZE"
  fi
  grep -q '^/swapfile ' /etc/fstab || echo '/swapfile none swap sw 0 0' >>/etc/fstab
  swapon --show=NAME --noheadings | grep -qx /swapfile || swapon /swapfile
  if systemctl is-active --quiet systemd-resolved; then
    systemctl restart systemd-resolved
  fi
  # The default Debian pool is resolved to addresses the firewall does not open.
  sed -i 's/^pool /#pool /' /etc/chrony/chrony.conf
  systemctl restart systemd-journald chrony
  # Every server reaches the data server and the backup space by the names of their
  # certificates. Also in cloud-init's template when there is one: it may rewrite /etc/hosts at
  # boot (manage_etc_hosts).
  for hosts in /etc/hosts /etc/cloud/templates/hosts.debian.tmpl; do
    [ -f "$hosts" ] || continue
    hosts_set "$hosts" "$INTERNAL_DATA_HOST" "$DATA_IP"
    hosts_set "$hosts" backup.latex.internal "$BACKUP_HOST_IP"
  done
  # Services nobody needs on these servers (absent ones are skipped).
  for unit in rpcbind.service rpcbind.socket avahi-daemon.service avahi-daemon.socket \
    cups.service exim4.service; do
    systemctl disable --now "$unit" 2>/dev/null || true
  done
  swapon --show
  if ss -lunp | grep -E ':(5353|5355)\b'; then
    warn "un service écoute encore sur 5353 ou 5355 (ci-dessus)"
  fi
fi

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
    APP_IP DATA_IP COMPILE1_IP COMPILE2_IP PRIVATE_NET BACKUP_HOST_IP BACKUP_PORT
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
  local input output role_in role_out expected_in expected_out policy line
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
  [ "$KIND" = app ] && return 0
  policy=$(chain_rules "$RULES" output | sed -n 's/.*policy \([a-z]*\);.*/\1/p')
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
  echo "  TEST sortie : policy drop ; seuls sortent : les réponses, la boucle locale, ICMP, DNS vers $(nft_list "$DNS_SERVERS" DNS_SERVERS) (53), NTP par chrony et root (123), HTTPS par root et _apt (443, paquets et images)$([ "$KIND" = compile ] && echo ", Redis et MinIO de $DATA_IP (6379, 9000)"), la sauvegarde $BACKUP_HOST_IP:$BACKUP_PORT : OK"
}
test_flows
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
  # Checks before anything is applied: the rules parse, and this session will still get in.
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
    systemctl restart fail2ban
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

# ───────────── 5. Docker (and gVisor) ─────────────

say "Docker$([ "$KIND" = compile ] && echo ' et gVisor (runsc)'), nettoyage hebdomadaire"
if ! $DRY_RUN; then
  install -d -m 0755 /etc/apt/keyrings
  if [ ! -s /etc/apt/keyrings/docker.asc ]; then
    curl -fsSL https://download.docker.com/linux/debian/gpg -o /etc/apt/keyrings/docker.asc
  fi
  # Fingerprint of the Docker release key, checked before trusting it.
  gpg --show-keys --with-colons /etc/apt/keyrings/docker.asc | grep -q '^fpr:::::::::9DC858229FC7DD38854AE2D88D81803C0EBFCD88:' ||
    die "clé du dépôt Docker inattendue (/etc/apt/keyrings/docker.asc)"
  printf 'deb [arch=%s signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/debian %s stable\n' \
    "$(dpkg --print-architecture)" "$VERSION_CODENAME" >/etc/apt/sources.list.d/docker.list
  if [ "$KIND" = compile ] && [ ! -s /etc/apt/keyrings/gvisor.gpg ]; then
    curl -fsSL https://gvisor.dev/archive.key | gpg --dearmor -o /etc/apt/keyrings/gvisor.gpg
    printf 'deb [arch=%s signed-by=/etc/apt/keyrings/gvisor.gpg] https://storage.googleapis.com/gvisor/releases release main\n' \
      "$(dpkg --print-architecture)" >/etc/apt/sources.list.d/gvisor.list
  fi
  apt-get update -q
  DEBIAN_FRONTEND=noninteractive apt-get install -yq docker-ce docker-ce-cli containerd.io \
    docker-compose-plugin
  [ "$KIND" = compile ] && DEBIAN_FRONTEND=noninteractive apt-get install -yq runsc
fi

# No Docker firewall rules: every service runs on the host network (nftables above is the only
# filter, a published port would bypass it), and the sandboxes have no network.
if [ "$KIND" = compile ]; then
  put /etc/docker/daemon.json 0644 <<'EOF'
{
  "iptables": false,
  "ip6tables": false,
  "ip-forward": false,
  "live-restore": true,
  "no-new-privileges": true,
  "log-driver": "journald",
  "runtimes": { "runsc": { "path": "/usr/bin/runsc" } }
}
EOF
else
  put /etc/docker/daemon.json 0644 <<'EOF'
{
  "iptables": false,
  "ip6tables": false,
  "ip-forward": false,
  "live-restore": true,
  "no-new-privileges": true,
  "log-driver": "journald"
}
EOF
fi

if ! $DRY_RUN; then
  systemctl restart docker
  install -d -m 0700 "$SECRETS"
  install -d -m 0755 "$SRV"
  install -m 0644 "$DEPLOY/ops/integris-docker-cleanup.service" "$DEPLOY/ops/integris-docker-cleanup.timer" \
    /etc/systemd/system/
  systemctl daemon-reload
  systemctl enable --now integris-docker-cleanup.timer
fi

say "Terminé. Services qui écoutent sur le réseau (à relire) :"
if ! $DRY_RUN; then
  ss -tulpn | grep -v '127.0.0.1\|\[::1\]\|127.0.0.53\|127.0.0.54' || true
  check_listeners "$KIND" "$DATA_IP" || warn "un port écoute hors de ce que le rôle prévoit (ci-dessus)"
fi
