#!/usr/bin/env bash
# Env files of the kit: every value typed by hand (passwords of other platforms) is written so
# that its reader gets it back exactly (common/lib.sh env_quote, env_put, env_read):
#   compose  read by Docker Compose (env_file of api.env…): checked in a container's environment;
#   shell    sourced by bash (set -a; . file): checked by sourcing it.
# No value is ever printed: only counts and the names of the cases that fail.
#   bash deploy/tests/env-files.sh          (docker needed for the Compose part, else skipped)
set -euo pipefail
. "$(dirname "$0")/../common/lib.sh"
WORK=$(mktemp -d)
trap 'rm -rf -- "${WORK:?}"' EXIT

# One case per special character, then mixes; written literally on purpose.
# shellcheck disable=SC2016,SC1003
declare -A CASES=(
  [apostrophe]="it's"
  [double_quote]='say "hi"'
  [dollar]='pa$word'
  [dollars]='a$$b'
  [braces]='x${HOME}y'
  [backtick]='a`id`b'
  [backslash]='C:\path\n'
  [hash]='abc#def'
  [hash_space]='abc #def'
  [spaces]='  two  spaces  '
  [equals]='a=b==c'
  [semicolon]='a;b&c|d<e>f'
  [unicode]='mot-de-passé-ç'
  [everything]="a'b\"c\$d\`e\\f#g h\${X}\$\$ =;&|*?~!%^()[]{}"
  [trailing_backslash]='end\'
  [only_quote]="'"
)
failed=()

# Compose: one service, every case in its env_file; the container's own environment
# (/proc/self/environ) is compared with the expected values, in python, never printed.
BUSYBOX=busybox@sha256:a7dbc319b1438115a207e11930dc4bb3e643dcb3ec0bdd694bb36cd8fad289ec
compose_check() {
  local name file=$WORK/compose.env
  : >"$file"
  for name in "${!CASES[@]}"; do env_put "$file" "V_$name" "${CASES[$name]}" compose; done
  printf 'services:\n  t:\n    image: %s\n    env_file: compose.env\n    network_mode: none\n' \
    "$BUSYBOX" >"$WORK/compose.yml"
  for name in "${!CASES[@]}"; do printf '%s\0%s\0' "V_$name" "${CASES[$name]}"; done >"$WORK/expected"
  (cd "$WORK" && timeout -k 5 120 docker compose -p integris-env-test -f compose.yml run --rm -T --quiet-pull t \
    cat /proc/self/environ </dev/null) >"$WORK/environ"
  python3 -I - "$WORK/expected" "$WORK/environ" <<'PY'
import sys
raw = open(sys.argv[1], 'rb').read().split(b'\0')[:-1]
expected = {raw[i].decode(): raw[i + 1].decode() for i in range(0, len(raw), 2)}
got = dict(item.split(b'=', 1) for item in open(sys.argv[2], 'rb').read().split(b'\0') if b'=' in item)
bad = sorted(name for name, value in expected.items() if got.get(name.encode(), b'').decode() != value)
print(' '.join(bad))
PY
}

for name in "${!CASES[@]}"; do
  value=${CASES[$name]}
  # Back through env_read (the scripts' way to read an env_file value).
  env_put "$WORK/read.env" KEY "$value" compose
  [ "$(env_read "$WORK/read.env" KEY)" = "$value" ] || failed+=("env_read:$name")
  # Sourced by bash.
  env_put "$WORK/shell.env" KEY "$value" shell
  got=$(set -a && . "$WORK/shell.env" && printf '%s' "$KEY")
  [ "$got" = "$value" ] || failed+=("shell:$name")
done
# Values that must stay refused.
for refused in $'line\nbreak' $'tab\there' $'cr\r'; do
  [ -n "$(env_value_refusal "$refused")" ] || failed+=("refusal")
done
if command -v docker >/dev/null && docker compose version >/dev/null 2>&1; then
  bad=$(compose_check)
  for name in $bad; do failed+=("compose:$name"); done
  compose="Docker Compose"
else
  compose="Docker Compose absent : partie sautée"
fi
if [ "${#failed[@]}" -gt 0 ]; then
  die "valeurs non restituées à l'identique : ${failed[*]}"
fi
echo "env-files : ${#CASES[@]} valeurs restituées à l'identique (env_read, bash, $compose) ; retour à la ligne, tabulation et retour chariot refusés"
