#!/usr/bin/env bash
# Hardening shared by the 4 production servers (docs/spec.md, "Réseau et pare-feu", step 15).
#   sudo /opt/integris/deploy/common/harden.sh <app|data|compile1|compile2> [--dry-run]
# Safe to run again. In this order:
#   1. packages: security updates only, automatic; fail2ban, nftables, chrony, Docker;
#   2. the administration account (key only), then SSH: no root, no password, admin account only;
#   3. kernel network settings, persistent journal, the internal name of the data server;
#   4. the firewall of the role, applied with an automatic rollback unless you confirm it from a
#      NEW SSH session within 120 seconds (a mistake never locks you out);
#   5. Docker without its own firewall rules (every service uses the host network, nftables
#      stays the only filter) and, on the compilation servers, gVisor (runsc).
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
load_inventory APP_IP DATA_IP COMPILE1_IP COMPILE2_IP ADMIN_IPS ADMIN_USER \
  ADMIN_AUTHORIZED_KEYS_FILE DNS_SERVERS NTP_SERVERS
[ "$KIND" = data ] && load_inventory BACKUP_HOST_IP

. /etc/os-release
[ "${VERSION_ID:-}" = 13 ] || warn "ce kit est écrit pour Debian 13 (trouvé : ${PRETTY_NAME:-inconnu})"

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
    ca-certificates curl gnupg jq openssl gettext-base sudo nftables fail2ban python3-systemd \
    unattended-upgrades apt-listchanges needrestart chrony
  [ "$KIND" = data ] && DEBIAN_FRONTEND=noninteractive apt-get install -yq restic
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

KEYS_FILE=$KIT_ROOT/$ADMIN_AUTHORIZED_KEYS_FILE
[ -s "$KEYS_FILE" ] || die "aucune clé publique dans $KEYS_FILE"
grep -qE '^(ssh-ed25519|ecdsa-sha2-|ssh-rsa|sk-)' "$KEYS_FILE" || die "$KEYS_FILE ne contient pas de clé publique SSH"

say "Compte d'administration $ADMIN_USER (clé SSH, sudo avec mot de passe)"
if ! $DRY_RUN; then
  if ! id "$ADMIN_USER" >/dev/null 2>&1; then
    adduser --disabled-password --gecos "Integris LaTeX administration" "$ADMIN_USER"
  fi
  usermod -aG sudo "$ADMIN_USER"
  install -d -m 700 -o "$ADMIN_USER" -g "$ADMIN_USER" "/home/$ADMIN_USER/.ssh"
  install -m 600 -o "$ADMIN_USER" -g "$ADMIN_USER" "$KEYS_FILE" "/home/$ADMIN_USER/.ssh/authorized_keys"
  if passwd -S "$ADMIN_USER" | awk '{exit !($2 == "L" || $2 == "NP")}'; then
    echo "Choisissez le mot de passe sudo de $ADMIN_USER (il ne sert pas à SSH) :"
    passwd "$ADMIN_USER"
  fi
fi

put /etc/ssh/sshd_config.d/10-integris.conf 0644 <<EOF
# Integris LaTeX (deploy/common/harden.sh): keys only, no root, the administration account only.
PermitRootLogin no
PasswordAuthentication no
KbdInteractiveAuthentication no
PubkeyAuthentication yes
AuthenticationMethods publickey
AllowUsers $ADMIN_USER
MaxAuthTries 3
LoginGraceTime 30
X11Forwarding no
AllowAgentForwarding no
# Local forwarding only: the MinIO console is reached through an SSH tunnel.
AllowTcpForwarding local
PermitTunnel no
ClientAliveInterval 300
ClientAliveCountMax 2
EOF

put /etc/fail2ban/jail.d/integris.local 0644 <<EOF
[DEFAULT]
banaction = nftables-multiport
banaction_allports = nftables-allports
backend = systemd
bantime = 1h
bantime.increment = true
findtime = 10m
maxretry = 5
ignoreip = 127.0.0.1/8 ::1 $(printf '%s' "$ADMIN_IPS" | tr ',' ' ')

[sshd]
enabled = true
EOF

if ! $DRY_RUN; then
  sshd -t || die "configuration SSH refusée par sshd -t (rien n'a été rechargé)"
  cat <<EOF

Avant de recharger SSH : vérifiez que la connexion par clé fonctionne avec le compte
$ADMIN_USER, depuis un AUTRE terminal, sans fermer celui-ci :
    ssh $ADMIN_USER@<adresse de ce serveur>
EOF
  read -r -p "La connexion de $ADMIN_USER par clé fonctionne ? Tapez « oui » pour continuer : " answer
  [ "$answer" = oui ] || die "arrêt : SSH n'a pas été rechargé, root et les mots de passe restent permis"
  systemctl reload ssh
  systemctl enable --now fail2ban
  systemctl restart fail2ban
fi

# ───────────── 3. System settings ─────────────

say "Réglages du noyau, journal, heure, nom interne du serveur Données"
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
EOF

put /etc/systemd/journald.conf.d/90-integris.conf 0644 <<'EOF'
[Journal]
Storage=persistent
SystemMaxUse=1G
EOF

put /etc/chrony/sources.d/integris.sources 0644 <<EOF
$(printf '%s' "$NTP_SERVERS" | tr ',' '\n' | sed '/^ *$/d; s/^ */server /; s/$/ iburst/')
EOF

if ! $DRY_RUN; then
  sysctl --system >/dev/null
  # The default Debian pool is resolved to addresses the firewall does not open.
  sed -i 's/^pool /#pool /' /etc/chrony/chrony.conf
  systemctl restart systemd-journald chrony
  # Every server reaches the data server by its internal name: the certificates carry it.
  sed -i "/[[:space:]]$INTERNAL_DATA_HOST\$/d" /etc/hosts
  printf '%s %s\n' "$DATA_IP" "$INTERNAL_DATA_HOST" >>/etc/hosts
  # The data server reaches the backup host by the name of its certificate.
  if [ "$KIND" = data ]; then
    sed -i '/[[:space:]]backup\.latex\.internal$/d' /etc/hosts
    printf '%s backup.latex.internal\n' "$BACKUP_HOST_IP" >>/etc/hosts
  fi
  # Services nobody needs on these servers (absent ones are skipped).
  for unit in rpcbind.service rpcbind.socket avahi-daemon.service cups.service exim4.service; do
    systemctl disable --now "$unit" 2>/dev/null || true
  done
fi

# ───────────── 4. Firewall ─────────────

say "Pare-feu nftables du rôle $ROLE"
export NFT_ADMIN_IPS NFT_DNS_SERVERS NFT_NTP_SERVERS OUTPUT_POLICY
NFT_ADMIN_IPS=$(nft_list "$ADMIN_IPS" ADMIN_IPS)
NFT_DNS_SERVERS=$(nft_list "$DNS_SERVERS" DNS_SERVERS)
NFT_NTP_SERVERS=$(nft_list "$NTP_SERVERS" NTP_SERVERS)
# Output refused by default on Données and Compilation (docs/spec.md, "Pare-feu").
OUTPUT_POLICY=$([ "$KIND" = app ] && echo accept || echo drop)
RULES=$(mktemp)
trap 'rm -f "$RULES"' EXIT
{
  render "$DEPLOY/common/nftables/base.nft.tmpl" - \
    NFT_ADMIN_IPS NFT_DNS_SERVERS NFT_NTP_SERVERS OUTPUT_POLICY
  echo
  render "$DEPLOY/common/nftables/$KIND.nft.tmpl" - \
    APP_IP DATA_IP COMPILE1_IP COMPILE2_IP BACKUP_HOST_IP
} >"$RULES"

if $DRY_RUN; then
  printf '\n--- /etc/nftables.conf\n'
  cat "$RULES"
else
  nft -c -f "$RULES" || die "règles refusées par nft -c (rien n'a été appliqué)"
  PREVIOUS=$(mktemp)
  nft list ruleset >"$PREVIOUS"
  nft -f "$RULES"
  cat <<EOF

Le pare-feu est appliqué. Ouvrez une NOUVELLE session SSH depuis une adresse d'administration
(ssh $ADMIN_USER@<adresse>) pour vérifier qu'elle passe, puis revenez ici.
Sans « oui » dans les 120 secondes, les règles précédentes sont remises automatiquement.
EOF
  if read -r -t 120 -p "La nouvelle session SSH fonctionne ? Tapez « oui » : " answer && [ "$answer" = oui ]; then
    install -m 0644 "$RULES" /etc/nftables.conf
    systemctl enable nftables
    rm -f "$PREVIOUS"
    # fail2ban rebuilds its own table after a flush of the ruleset.
    systemctl restart fail2ban
  else
    echo
    nft -f "$PREVIOUS"
    rm -f "$PREVIOUS"
    die "pas de confirmation : les règles précédentes ont été remises (rien n'est enregistré)"
  fi
fi

# ───────────── 5. Docker (and gVisor) ─────────────

say "Docker$([ "$KIND" = compile ] && echo ' et gVisor (runsc)')"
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
fi

say "Terminé. Services qui écoutent sur le réseau (à relire) :"
$DRY_RUN || ss -tulpn | grep -v '127.0.0.1\|\[::1\]' || true
