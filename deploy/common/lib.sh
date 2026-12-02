#!/usr/bin/env bash
# Shared helpers of the deployment kit (sourced, never run). Every script runs as root on a
# Debian 13 server, from the kit installed in /opt/integris (deploy/README.md).
set -euo pipefail

KIT_ROOT=${KIT_ROOT:-/opt/integris}
DEPLOY=$KIT_ROOT/deploy
# Overridable for a test bench only; production always uses the defaults.
# Secrets generated on this server (scripts/gen-secrets.sh): root only, never in the repository
# (deploy/.gitignore keeps only secrets/.gitkeep).
SECRETS=${SECRETS_DIR:-$DEPLOY/secrets}
SRV=${SRV_DIR:-/srv/integris}
LETSENCRYPT=${LETSENCRYPT_DIR:-/etc/letsencrypt}
export SECRETS_DIR=$SECRETS SRV_DIR=$SRV LETSENCRYPT_DIR=$LETSENCRYPT
export INTERNAL_DATA_HOST=data.latex.internal

say() { printf '\033[1m==> %s\033[0m\n' "$*"; }
warn() { printf '\033[33mATTENTION : %s\033[0m\n' "$*" >&2; }
die() {
  printf '\033[31mERREUR : %s\033[0m\n' "$*" >&2
  exit 1
}

# Root only; the secrets directory is put back to 700 (a new copy of the kit may have widened it).
require_root() {
  [ "$(id -u)" -eq 0 ] || die "lancez ce script avec sudo"
  if [ -d "$SECRETS" ]; then chmod 700 "$SECRETS"; fi
}

# Loads deploy/inventory.env and checks the values a script needs: load_inventory APP_IP ...
load_inventory() {
  local file=${INVENTORY:-$DEPLOY/inventory.env}
  [ -f "$file" ] || die "$file manquant (copiez inventory.env.example et remplissez-le)"
  set -a
  # shellcheck disable=SC1090
  . "$file"
  set +a
  local name
  for name in "$@"; do
    [ -n "${!name:-}" ] || die "$name est vide dans $file"
  done
}

# Fills ${NAME} placeholders of a template with the listed variables only (others stay as is;
# an unset variable gives an empty value). Target "-" writes to the standard output. Plain bash:
# nothing to install before harden.sh --dry-run.
render() {
  local template=$1 target=$2
  shift 2
  local text name
  text=$(<"$template")
  for name in "$@"; do
    # Quoted replacement: "&" in a value stays literal (bash 5.2 patsub_replacement).
    text=${text//"\${$name}"/"${!name-}"}
  done
  if [ "$target" = - ]; then
    printf '%s\n' "$text"
  else
    printf '%s\n' "$text" >"$target"
  fi
}

# Value of KEY in an env file (last occurrence), or empty.
env_get() { sed -n "s/^$2=//p" "$1" 2>/dev/null | tail -n 1; }

# Sets KEY=VALUE in an env file (replaced in place, appended when absent), mode 600.
env_set() {
  local file=$1 key=$2 value=$3
  touch "$file"
  chmod 600 "$file"
  if grep -q "^$key=" "$file"; then
    local escaped=${value//\\/\\\\}
    escaped=${escaped//&/\\&}
    escaped=${escaped//|/\\|}
    sed -i "s|^$key=.*|$key=$escaped|" "$file"
  else
    printf '%s=%s\n' "$key" "$value" >>"$file"
  fi
}

# Random secret, hexadecimal: safe in URLs, env files and Redis ACLs.
random_hex() { openssl rand -hex "${1:-32}"; }

# Refuses to go on while a file still holds values to fill in.
check_filled() {
  local file
  for file in "$@"; do
    if grep -nE '^[A-Z0-9_]+=.*__(FILL_ME|GENERATE)__' "$file"; then
      die "$file contient encore des valeurs à remplir (lignes ci-dessus)"
    fi
  done
}

# List separated by commas and/or spaces -> one item per line.
list_items() { printf '%s' "$1" | tr ',' ' ' | tr -s ' ' '\n' | sed '/^$/d'; }

# List separated by commas and/or spaces -> nftables set elements ("a, b"), or an error when empty.
nft_list() {
  local value=$1 name=$2
  [ -n "$(list_items "$value")" ] || die "$name est vide"
  list_items "$value" | paste -sd, - | sed 's/,/, /g'
}

# SHA-256 fingerprint of a certificate, as 64 lowercase hex digits; and the same normalization
# of a fingerprint copied by hand (colons, spaces and case ignored).
cert_sha256() { openssl x509 -in "$1" -noout -fingerprint -sha256 | sed 's/^.*=//' | tr -d ':' | tr 'A-F' 'a-f'; }
normalize_sha256() { printf '%s' "$1" | tr -d ': ' | tr 'A-F' 'a-f'; }

# Refuses a pinned certificate whose fingerprint is not the expected one: check_pinned_cert FILE SHA256.
check_pinned_cert() {
  local actual expected
  [ -s "$1" ] || die "certificat $1 absent"
  expected=$(normalize_sha256 "$2")
  [[ $expected =~ ^[0-9a-f]{64}$ ]] || die "empreinte SHA-256 invalide : $2"
  actual=$(cert_sha256 "$1") || die "$1 n'est pas un certificat lisible"
  [ "$actual" = "$expected" ] ||
    die "le certificat $1 n'a pas l'empreinte épinglée (attendue $expected, trouvée $actual) : rien n'est envoyé"
}

# TCP listeners of this server outside the loopback, against what its role allows (the static
# side is common/check-compose.py): SSH everywhere; Nginx on 80/443 (app); PostgreSQL, Redis and
# MinIO on DATA_IP only (data); nothing else. check_listeners <app|data|compile> [DATA_IP]
check_listeners() {
  local kind=$1 data_ip=${2:-} line address port process bad=0
  while read -r line; do
    address=$(awk '{print $4}' <<<"$line")
    port=${address##*:}
    address=${address%:*}
    process=$(grep -o 'users:(("[^"]*"' <<<"$line" | cut -d'"' -f2)
    case "$address" in 127.* | '[::1]' | '[::ffff:127.'*) continue ;; esac
    case "$kind:$port:$address:$process" in
      *:22:*:sshd) ;;
      app:80:*:nginx | app:443:*:nginx) ;;
      data:5432:"$data_ip":* | data:6379:"$data_ip":* | data:9000:"$data_ip":* | data:9001:"$data_ip":*) ;;
      *)
        warn "écoute non prévue : $address:$port (${process:-?})"
        bad=1
        ;;
    esac
  done < <(ss -Htlnp)
  if [ "$bad" -eq 0 ]; then
    echo "  ports d'écoute hors boucle locale : conformes au rôle $kind"
  fi
  return "$bad"
}

# True inside a container (Docker, Podman, systemd-nspawn, LXC): it shares the host's kernel.
in_container() {
  if systemd-detect-virt --container --quiet 2>/dev/null; then return 0; fi
  [ -e /.dockerenv ] || [ -e /run/.containerenv ] || grep -qa 'container=' /proc/1/environ 2>/dev/null
}

# Source addresses of the SSH sessions open on this server, one per line.
ssh_peers() {
  ss -Htn state established '( sport = :22 )' | awk '{print $4}' |
    sed -E 's/:[0-9]+$//; s/^\[//; s/\]$//; s/^::ffff://' | sort -u
}

# True when the address $1 belongs to the comma-separated list of addresses or networks $2.
ip_in_list() {
  python3 -c '
import ipaddress, sys
address = ipaddress.ip_address(sys.argv[1])
networks = [ipaddress.ip_network(n.strip(), strict=False) for n in sys.argv[2].split(",") if n.strip()]
sys.exit(0 if any(address in network for network in networks) else 1)' "$1" "$2"
}

# Refuses to go on unless at least one open SSH session comes from ADMIN_IPS: a firewall that
# only lets ADMIN_IPS in would otherwise cut the session running this script.
require_admin_session() {
  local peers peer allowed=false
  peers=$(ssh_peers)
  [ -n "$peers" ] || die "aucune session SSH ouverte sur ce serveur : lancez ce script depuis une session SSH"
  for peer in $peers; do
    if ip_in_list "$peer" "$1"; then
      echo "  session SSH depuis $peer : dans ADMIN_IPS"
      allowed=true
    else
      warn "session SSH depuis $peer : HORS de ADMIN_IPS ($1), elle sera coupée"
    fi
  done
  $allowed || die "aucune session SSH ne vient de ADMIN_IPS ($1) : le pare-feu vous couperait (rien n'a été appliqué)"
}
