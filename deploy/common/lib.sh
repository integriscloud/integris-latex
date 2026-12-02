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

# Runs a command with a time limit: SIGTERM after <seconds>, SIGKILL 5 seconds later (a
# `docker compose exec` may ignore SIGTERM), stdin from /dev/null (an exec waiting for input never
# ends). bounded <seconds> <command...>
bounded() {
  local limit=$1
  shift
  timeout -k 5 "$limit" "$@" </dev/null
}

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

# Values typed by hand (passwords of other platforms): any printable character, quotes, $, `,
# \, # and spaces included; only control characters (newline, tab…) are refused. Prints why a
# value is refused, nothing when it is accepted.
env_value_refusal() {
  if [[ $1 == *[[:cntrl:]]* ]]; then
    echo "retour à la ligne ou caractère de contrôle non pris en charge"
  fi
}

# Encodes a value for an env file, the way that file is read:
#   compose  read by Docker Compose (env_file, --env-file): double quotes, \ and " escaped by \,
#            $ doubled ($$), anything else as is;
#   shell    sourced by bash (set -a; . file): double quotes, \ " $ and ` escaped by \.
# Pure bash: the value never appears in a command line. env_quote <compose|shell> <value>
env_quote() {
  local value=$2
  value=${value//\\/\\\\}
  value=${value//\"/\\\"}
  case $1 in
    compose) value=${value//\$/\$\$} ;;
    shell)
      value=${value//\$/\\\$}
      value=${value//\`/\\\`}
      ;;
    *) die "env_quote : format inconnu ($1)" ;;
  esac
  printf '"%s"' "$value"
}

# Writes KEY=<encoded value> in an env file (replacing its line, or added at the end), atomically,
# mode 600, without any external command. env_put <file> <key> <value> [compose|shell]
env_put() {
  local file=$1 key=$2 value=$3 format=${4:-compose} line out='' found=false encoded
  [ -z "$(env_value_refusal "$value")" ] || die "$key : $(env_value_refusal "$value")"
  encoded=$(env_quote "$format" "$value")
  if [ -e "$file" ]; then
    while IFS= read -r line || [ -n "$line" ]; do
      if [[ $line == "$key="* ]]; then
        out+="$key=$encoded"$'\n'
        found=true
      else
        out+="$line"$'\n'
      fi
    done <"$file"
  fi
  $found || out+="$key=$encoded"$'\n'
  (umask 077 && printf '%s' "$out" >"$file.new")
  mv -f "$file.new" "$file"
  chmod 600 "$file"
}

# Reads back the value of KEY written for Docker Compose (env_quote compose), or a plain or
# single-quoted value, without sourcing the file; prints it on stdout (for $(…), never shown).
env_read() {
  local file=$1 key=$2 line raw='' out='' i char
  while IFS= read -r line || [ -n "$line" ]; do
    if [[ $line == "$key="* ]]; then raw=${line#"$key="}; fi
  done <"$file"
  if [[ $raw == \"*\" && ${#raw} -ge 2 ]]; then
    raw=${raw:1:${#raw}-2}
    for ((i = 0; i < ${#raw}; i++)); do
      char=${raw:i:1}
      if [ "$char" = "\\" ] && [ $((i + 1)) -lt ${#raw} ]; then
        i=$((i + 1))
        out+=${raw:i:1}
      elif [ "$char" = '$' ] && [ "${raw:i+1:1}" = '$' ]; then
        i=$((i + 1))
        out+='$'
      else
        out+=$char
      fi
    done
  elif [[ $raw == \'*\' && ${#raw} -ge 2 ]]; then
    out=${raw:1:${#raw}-2}
  else
    out=$raw
  fi
  printf '%s' "$out"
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

# Guard of the scripts that change a server: this machine must be the server of its role, by
# name (*_HOSTNAME) and private address (*_IP) in the inventory, never latex-dev (ISOLATED_IPS),
# and never a container, which shares the kernel of its host (sysctl, swap, clock): there only a
# dry-run goes on. require_role_machine <app|data|compile1|compile2> <dry-run: true|false>.
# Sets ROLE_IP.
require_role_machine() {
  local role=$1 dry_run=$2 hostname_key own_hostname item address
  load_inventory APP_IP DATA_IP COMPILE1_IP COMPILE2_IP ISOLATED_IPS
  # shellcheck disable=SC2153 # the *_IP values come from the inventory
  case "$role" in
    app) ROLE_IP=$APP_IP hostname_key=APP_HOSTNAME ;;
    data) ROLE_IP=$DATA_IP hostname_key=DATA_HOSTNAME ;;
    compile1) ROLE_IP=$COMPILE1_IP hostname_key=COMPILE1_HOSTNAME ;;
    compile2) ROLE_IP=$COMPILE2_IP hostname_key=COMPILE2_HOSTNAME ;;
    *) die "rôle inconnu : $role" ;;
  esac
  own_hostname=${!hostname_key:-}
  [ -n "$own_hostname" ] ||
    die "$hostname_key est vide dans l'inventaire : mettez-y le nom de ce serveur (sortie de « hostname »)"
  [ "$(hostname)" = "$own_hostname" ] ||
    die "cette machine s'appelle « $(hostname) », pas « $own_hostname » ($hostname_key) : mauvais serveur, rôle ou inventaire"
  ip -4 -o addr show | grep -qw "inet $ROLE_IP" ||
    die "ce serveur n'a pas l'adresse $ROLE_IP du rôle $role (ip -4 addr) : mauvais rôle ou inventaire"
  for item in $(list_items "$ISOLATED_IPS"); do
    for address in $(ip -4 -o addr show | awk '{sub(/\/.*/, "", $4); print $4}'); do
      ! ip_in_list "$address" "$item" ||
        die "cette machine porte l'adresse $address (ISOLATED_IPS : latex-dev) : ce script ne s'y applique jamais"
    done
  done
  if in_container; then
    $dry_run || die "conteneur détecté : ce script ne s'applique que sur une VM de production (le noyau est partagé avec l'hôte)"
    warn "conteneur détecté : dry-run seulement, rien ne sera appliqué"
  fi
}

# Tables allowed in nftables: the kit's, and the one fail2ban creates for its bans.
NFT_TABLES_ALLOWED=('table inet integris' 'table inet f2b-table')

# The host network once Docker runs: no other nftables table (Docker writes none with
# "iptables": false), no docker0 nor any Docker bridge network ("bridge": "none"), no routing.
check_docker_network() {
  local extra bridges bad=0 patterns=() table
  for table in "${NFT_TABLES_ALLOWED[@]}"; do patterns+=(-e "$table"); done
  extra=$(nft list tables | grep -v -x "${patterns[@]}" || true)
  if [ -n "$extra" ]; then
    warn "tables nftables en trop : $(paste -sd, - <<<"$extra")"
    bad=1
  fi
  if ip link show docker0 >/dev/null 2>&1; then
    warn "l'interface docker0 existe"
    bad=1
  fi
  bridges=$(bounded 20 docker network ls --filter driver=bridge --format '{{.Name}}')
  if [ -n "$bridges" ]; then
    warn "réseau Docker en pont : $bridges"
    bad=1
  fi
  if [ "$(sysctl -n net.ipv4.ip_forward)" != 0 ]; then
    warn "net.ipv4.ip_forward vaut $(sysctl -n net.ipv4.ip_forward)"
    bad=1
  fi
  if [ "$bad" -eq 0 ]; then
    echo "  TEST réseau Docker : tables nftables inet integris (et f2b-table de fail2ban) seulement, pas de docker0, aucun réseau Docker en pont, routage coupé : OK"
  fi
  return "$bad"
}

# Removes what a dockerd started without the kit's daemon.json left behind: the docker0 bridge,
# and its iptables-nft tables, by loading /etc/nftables.conf again ("flush ruleset" then the
# role's rules: the state after a boot; open sessions keep going, SSH from ADMIN_IPS is allowed).
docker_network_reset() {
  local patterns=() table
  if ip link show docker0 >/dev/null 2>&1; then
    ip link delete docker0
    echo "  docker0 supprimé"
  fi
  for table in "${NFT_TABLES_ALLOWED[@]}"; do patterns+=(-e "$table"); done
  if nft list tables | grep -q -v -x "${patterns[@]}"; then
    grep -q '^table inet integris' /etc/nftables.conf ||
      die "/etc/nftables.conf n'est pas celui du kit : rien n'est rechargé"
    nft -f /etc/nftables.conf
    bounded 120 systemctl restart fail2ban
    echo "  tables nftables de Docker supprimées (/etc/nftables.conf rechargé, fail2ban relancé)"
  fi
}

# gVisor on a compilation server: runsc installed and known to Docker.
check_runsc() {
  local version
  version=$(bounded 20 runsc --version 2>/dev/null | head -1) || { warn "runsc absent"; return 1; }
  bounded 20 docker info --format '{{json .Runtimes}}' | grep -q '"runsc"' || { warn "Docker ne connaît pas le runtime runsc"; return 1; }
  echo "  TEST gVisor : $version, runtime runsc connu de Docker : OK"
}

# Passphrase of the encrypted bundles (secrets carried from data-latex to the other servers
# through your workstation): typed by you, never displayed, never written, kept in your password
# manager. read_passphrase VAR [--new]: --new asks twice and wants 20 characters at least.
read_passphrase() {
  local var=$1 first again
  while :; do
    IFS= read -r -s -p "Phrase de passe des bundles (20 caractères au moins) : " first
    echo
    if [ "${2:-}" != --new ]; then break; fi
    if [ "${#first}" -lt 20 ]; then
      warn "trop courte"
      continue
    fi
    IFS= read -r -s -p "Encore une fois : " again
    echo
    [ "$first" = "$again" ] && break
    warn "les deux saisies diffèrent"
  done
  printf -v "$var" '%s' "$first"
}

# Symmetric gpg (AES-256, integrity protected) with the passphrase in the variable named $2; the
# passphrase goes through a pipe (never in the arguments, never on disk), gpg works in a tmpfs
# home that is erased. encrypt_to FILE VAR < plaintext ; decrypt_from FILE VAR > plaintext.
gpg_with_passphrase() {
  local var=$1 home status=0
  shift
  home=$(mktemp -d /run/integris-gpg.XXXXXX)
  gpg --homedir "$home" --batch --yes --quiet --no-symkey-cache --pinentry-mode loopback \
    --passphrase-fd 3 "$@" 3< <(printf '%s' "${!var}") || status=$?
  gpgconf --homedir "$home" --kill all 2>/dev/null || true
  rm -rf -- "${home:?}"
  return "$status"
}
encrypt_to() {
  gpg_with_passphrase "$2" --symmetric --cipher-algo AES256 --s2k-mode 3 --s2k-digest-algo SHA512 \
    --s2k-count 65011712 --output "$1"
}
decrypt_from() { gpg_with_passphrase "$2" --decrypt "$1"; }

# Decrypts an encrypted bundle of the data server (passphrase typed here, read -s) into the
# environment of the calling script only: NAME=value lines, values in [A-Za-z0-9+/=]. Nothing is
# written, nothing printed but the bundle's SHA-256. bundle_load FILE
bundle_load() {
  local file=$1 plain line name
  if [ -z "$file" ] || [ ! -s "$file" ]; then die "bundle introuvable : $file"; fi
  echo "  bundle $file : SHA-256 $(sha256sum "$file" | cut -d' ' -f1)"
  read_passphrase BUNDLE_PASSPHRASE
  plain=$(decrypt_from "$file" BUNDLE_PASSPHRASE) ||
    die "déchiffrement impossible : phrase de passe incorrecte ou bundle abîmé (rien n'a été écrit)"
  unset BUNDLE_PASSPHRASE
  while IFS= read -r line; do
    case "$line" in '#'* | '') continue ;; esac
    [[ $line =~ ^([A-Z0-9_]+)=([A-Za-z0-9+/=]*)$ ]] || die "ligne inattendue dans le bundle"
    name=${BASH_REMATCH[1]}
    printf -v "$name" '%s' "${BASH_REMATCH[2]}"
    export "${name?}"
  done <<<"$plain"
  [ -n "${INTERNAL_CA_B64:-}" ] || die "le bundle ne contient pas le certificat de l'autorité interne"
}

# Rights of the secrets directory: directories 0700, files 0600, group root everywhere (never a
# group of the host: there, gid 999 is systemd-journal), owner root except what a container reads
# as its own user: postgres and redis images uid 999 (tls/postgres, tls/redis, redis/,
# pg_hba.conf, private keys included), Chainguard MinIO 65532 (tls/minio). Only the public
# certificate of the internal authority (tls/ca.crt, mounted into the Node containers) and the
# placeholder .gitkeep may be readable by others.
secret_owner() {
  case "$1" in
    tls/postgres | tls/postgres/* | tls/redis | tls/redis/* | redis | redis/* | pg_hba.conf) echo 999 ;;
    tls/minio | tls/minio/*) echo 65532 ;;
    *) echo 0 ;;
  esac
}
# secret_mode_problems: one line per item that breaks this rule (mode, uid:gid, path, what is
# wrong; never the content), the directory itself included.
secret_mode_problems() {
  local mode uid gid path wrong expected
  while read -r mode uid gid path; do
    wrong=
    expected=$(secret_owner "$path")
    if [ "$uid" != "$expected" ]; then wrong="propriétaire attendu $expected"; fi
    if [ "$gid" != 0 ]; then wrong="${wrong:+$wrong, }groupe attendu root"; fi
    case "$path" in
      .gitkeep | tls/ca.crt) ;;
      *) if (((8#$mode & 8#077) != 0)); then wrong="${wrong:+$wrong, }accessible au groupe ou aux autres"; fi ;;
    esac
    if [ -n "$wrong" ]; then printf '%s %s:%s %s (%s)\n' "$mode" "$uid" "$gid" "$path" "$wrong"; fi
  done < <(stat -c '%a %u %g .' "$SECRETS"; find "$SECRETS" -mindepth 1 -printf '%m %U %G %P\n')
}
# secure_secrets: puts every item right (owner, group, mode); prints what was wrong before.
secure_secrets() {
  local before path
  before=$(secret_mode_problems)
  chown root:root "$SECRETS"
  chmod 0700 "$SECRETS"
  while IFS= read -r -d '' path; do
    path=${path#"$SECRETS"/}
    chown -h "$(secret_owner "$path"):0" "$SECRETS/$path"
  done < <(find "$SECRETS" -mindepth 1 -print0)
  find "$SECRETS" -mindepth 1 -type d -exec chmod 0700 {} +
  find "$SECRETS" -mindepth 1 -type f ! -name .gitkeep ! -path "$SECRETS/tls/ca.crt" -exec chmod 0600 {} +
  printf '%s' "$before"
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
