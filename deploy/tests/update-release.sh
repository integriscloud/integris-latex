#!/usr/bin/env bash
# Versions recorded by ops/update.sh and used by ops/rollback.sh (release.env: IMAGE_TAG,
# IMAGE_TAG_PREVIOUS): a failed download records nothing, a successful one records the new
# version and the one it replaced, a rollback goes back to that one. Runs without root nor
# Docker: `id` and `docker` are stubs, the kit is this checkout.
#   bash deploy/tests/update-release.sh
set -euo pipefail
HERE=$(cd "$(dirname "$0")/.." && pwd)
WORK=$(mktemp -d)
trap 'rm -rf -- "${WORK:?}"' EXIT

mkdir -p "$WORK/kit" "$WORK/secrets" "$WORK/bin"
ln -s "$HERE" "$WORK/kit/deploy"
cat >"$WORK/bin/id" <<'SH'
#!/bin/sh
echo 0
SH
# docker: `compose … pull` fails while $WORK/fail-pull exists; every compose command logs the
# IMAGE_TAG it was given (environment first, as Compose does, then the env file).
cat >"$WORK/bin/docker" <<SH
#!/usr/bin/env bash
if [ "\$1" = compose ]; then
  tag=\${IMAGE_TAG:-\$(sed -n 's/^IMAGE_TAG=//p' "$WORK/secrets/release.env")}
  case " \$* " in
    *" pull "*) echo "pull \$tag" >>"$WORK/calls"; [ ! -e "$WORK/fail-pull" ] ;;
    *" up "*) echo "up \$tag" >>"$WORK/calls" ;;
    *" ps "*) echo container ;;
  esac
  exit \$?
fi
case "\$1 \$2" in
  "inspect --format") echo healthy ;;
esac
exit 0
SH
chmod +x "$WORK/bin/id" "$WORK/bin/docker"
printf 'ROLE=compile1\nIMAGE_REPO=ghcr.io/test/integris\nIMAGE_TAG=old\nIMAGE_TAG_PREVIOUS=older\n' \
  >"$WORK/secrets/release.env"
: >"$WORK/secrets/worker.env"
: >"$WORK/secrets/sandbox.env"

run() {
  PATH="$WORK/bin:$PATH" KIT_ROOT="$WORK/kit" SECRETS_DIR="$WORK/secrets" \
    timeout -k 5 60 bash "$HERE/ops/$1" "${@:2}" >"$WORK/out" 2>&1
}
value() { sed -n "s/^$1=//p" "$WORK/secrets/release.env"; }
failures=0
check() {
  if [ "$2" = "$3" ]; then
    echo "ok   $1"
  else
    echo "FAIL $1: '$2' (attendu '$3')"
    failures=$((failures + 1))
  fi
}

# 1. Download fails: nothing recorded, nothing started.
touch "$WORK/fail-pull"
if run update.sh new; then check "échec du téléchargement : code de sortie" 0 1; fi
check "échec : IMAGE_TAG inchangé" "$(value IMAGE_TAG)" old
check "échec : IMAGE_TAG_PREVIOUS inchangé" "$(value IMAGE_TAG_PREVIOUS)" older
check "échec : téléchargement de la nouvelle version" "$(cat "$WORK/calls")" "pull new"

# 2. Second try succeeds: the version before is still the running one.
rm -f -- "$WORK/fail-pull" "$WORK/calls"
run update.sh new
check "second essai : message" "$(grep -c 'précédente : old)' "$WORK/out")" 1
check "second essai : IMAGE_TAG" "$(value IMAGE_TAG)" new
check "second essai : IMAGE_TAG_PREVIOUS" "$(value IMAGE_TAG_PREVIOUS)" old
check "second essai : images de la nouvelle version" "$(sort -u "$WORK/calls")" $'pull new\nup new'

# 3. Rollback: back to the version before, which stays recorded as such.
rm -f -- "$WORK/calls"
run rollback.sh
check "retour arrière : IMAGE_TAG" "$(value IMAGE_TAG)" old
check "retour arrière : IMAGE_TAG_PREVIOUS" "$(value IMAGE_TAG_PREVIOUS)" old
check "retour arrière : images de l'ancienne version" "$(sort -u "$WORK/calls")" $'pull old\nup old'

[ "$failures" -eq 0 ] || { echo "$failures échec(s)"; exit 1; }
echo "Versions de update.sh et rollback.sh : tout est correct."
