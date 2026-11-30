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

# Fills ${NAME} placeholders of a template with the listed variables only (others stay as is).
# Target "-" writes to the standard output.
render() {
  local template=$1 target=$2
  shift 2
  local vars=''
  local name
  for name in "$@"; do vars+="\${$name} "; done
  if [ "$target" = - ]; then
    envsubst "$vars" <"$template"
  else
    envsubst "$vars" <"$template" >"$target"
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

# Comma-separated list -> nftables set elements ("a, b"), or an error when empty.
nft_list() {
  local value=$1 name=$2
  [ -n "$value" ] || die "$name est vide"
  printf '%s' "$value" | tr -d ' ' | sed 's/,/, /g'
}
