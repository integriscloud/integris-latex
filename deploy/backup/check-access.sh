#!/usr/bin/env bash
# Isolation of the repositories on the backup space, seen from this server
# (deploy/ETAPE-9-sauvegardes.md, line 16):
#   sudo /opt/integris/deploy/backup/check-access.sh
# The restic password is the same on the 4 servers: what keeps a compilation server from reading
# the backup of the database is the REST server's --private-repos (each account integris-<role>
# reaches its own repository only). With this server's own account (backup.env), over TLS checked
# by the pinned certificate: its repository answers (200, or 404 before the first backup); each
# other repository refuses (401 or 403); without an account, 401. The account's password goes to
# curl through a temporary file (600), never in a command line, never printed. Every call is
# bounded. Nothing is written.
set -euo pipefail
. "$(dirname "$0")/../common/lib.sh"
require_root
ENV_FILE=$SECRETS/backup.env
[ -s "$ENV_FILE" ] || die "$ENV_FILE manquant (deploy/backup/setup.sh)"
set -a
# shellcheck disable=SC1090
. "$ENV_FILE"
set +a
check_pinned_cert "$RESTIC_CACERT" "$(env_get "$DEPLOY/inventory.env" BACKUP_CERT_SHA256)"
ROLE=$(env_get "$SECRETS/release.env" ROLE)

# rest:https://<account>:<password>@<host>:<port>/<account>/
url=${RESTIC_REPOSITORY#rest:https://}
credentials=${url%%@*}
ACCOUNT=${credentials%%:*}
PASSWORD=${credentials#*:}
location=${url#*@}
HOST_PORT=${location%%/*}
BASE=https://$HOST_PORT
[ "$ACCOUNT" = "integris-$ROLE" ] || die "compte $ACCOUNT dans backup.env, attendu integris-$ROLE"

WORK=$(mktemp -d)
trap 'rm -rf -- "${WORK:?}"' EXIT
(umask 077 && printf 'machine %s login %s password %s\n' "${HOST_PORT%%:*}" "$ACCOUNT" "$PASSWORD" >"$WORK/netrc")
unset PASSWORD credentials url RESTIC_REPOSITORY
status() { bounded 20 curl -sS -o /dev/null -w '%{http_code}' --max-time 15 --cacert "$RESTIC_CACERT" "$@" 2>/dev/null || true; }

FAILED=0
line() {
  printf '  %s%*s %s\n' "$1" $((62 - ${#1})) '' "$2"
}
check() {
  local label=$1 pattern=$2 code=$3
  if [[ $code =~ $pattern ]]; then line "$label" "HTTP $code OK"; else
    line "$label" "HTTP ${code:-aucune réponse} ÉCHEC"
    FAILED=1
  fi
}

say "Cloisonnement des dépôts sur $BASE (compte $ACCOUNT)"
check "$ACCOUNT → son dépôt (200, ou 404 avant la 1re sauvegarde)" '^(200|404)$' \
  "$(status --netrc-file "$WORK/netrc" "$BASE/$ACCOUNT/config")"
for other in data app compile1 compile2; do
  [ "$other" = "$ROLE" ] && continue
  check "$ACCOUNT → dépôt integris-$other : refusé" '^(401|403)$' \
    "$(status --netrc-file "$WORK/netrc" "$BASE/integris-$other/config")"
  check "$ACCOUNT → instantanés de integris-$other : refusé" '^(401|403)$' \
    "$(status --netrc-file "$WORK/netrc" "$BASE/integris-$other/snapshots/")"
done
check "sans compte → son dépôt : refusé" '^401$' "$(status "$BASE/$ACCOUNT/config")"

[ "$FAILED" -eq 0 ] || die "cloisonnement non conforme (ci-dessus) : ne lancez aucune sauvegarde, signalez-le"
say "Cloisonnement conforme : $ACCOUNT n'atteint que son propre dépôt."
