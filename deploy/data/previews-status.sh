#!/usr/bin/env bash
# Progress of the gallery previews of the public templates (deploy/ETAPE-8-compilation.md): the
# API schedules them every minute and the compilation servers draw them; this only reads.
#   sudo /opt/integris/deploy/data/previews-status.sh [--timeout <seconds> | --once]
# Read-only session (default_transaction_read_only) of the local superuser over the socket of the
# postgres container (peer, no password). Prints the counts when they change, every 15 s, until
# no preview is waiting or after --timeout (default 1800 s); exits 1 on a failed preview (the
# template goes back to the drafts) or on timeout, with the templates concerned. --once: the
# counts once, exit 0 (before any worker).
set -euo pipefail
. "$(dirname "$0")/../common/lib.sh"

TIMEOUT=1800 ONCE=false
case "${1:-}" in
  --timeout) TIMEOUT=${2:-} ;;
  --once) ONCE=true ;;
  '') ;;
  *) TIMEOUT=invalid ;;
esac
if ! [[ $TIMEOUT =~ ^[1-9][0-9]{0,4}$ ]]; then die "usage : previews-status.sh [--timeout <secondes> | --once]"; fi
require_root
require_role_machine data false
DC=$DEPLOY/ops/dc

sql() {
  bounded 20 "$DC" exec -T -u postgres -e PGOPTIONS='-c default_transaction_read_only=on' postgres \
    timeout -k 2 15 psql -d integris_latex -v ON_ERROR_STOP=1 -AtF ' ' -c "$1"
}
COUNTS=$(
  cat <<'SQL'
select
  count(*) filter (where "sourceHash" is not null and "previewHash" = "sourceHash" and "previewError" is null),
  count(*) filter (where "sourceHash" is not null and "previewHash" = "sourceHash" and "previewError" is not null),
  count(*) filter (where "sourceHash" is null or "previewHash" is distinct from "sourceHash"),
  count(*) filter (where "isPublished"),
  count(*)
from "Template" where scope = 'PUBLIC'
SQL
)
FAILED_LIST=$(
  cat <<'SQL'
select name || ' : ' || left(regexp_replace("previewError", '\s+', ' ', 'g'), 160) from "Template"
where scope = 'PUBLIC' and "previewHash" = "sourceHash" and "previewError" is not null order by name
SQL
)
PENDING_LIST=$(
  cat <<'SQL'
select name from "Template"
where scope = 'PUBLIC' and ("sourceHash" is null or "previewHash" is distinct from "sourceHash") order by name
SQL
)

deadline=$((SECONDS + TIMEOUT))
last=
say "Aperçus des modèles publics (prêts / en échec / en attente / publiés / total)"
while :; do
  counts=$(sql "$COUNTS") || die "lecture de la base impossible (postgres arrêté ?)"
  read -r ready failed pending published total <<<"$counts"
  [[ "$ready $failed $pending $published $total" =~ ^[0-9]+( [0-9]+){4}$ ]] || die "réponse inattendue de la base : $counts"
  line="$ready prêts, $failed en échec, $pending en attente, $published publiés, sur $total modèles publics"
  if [ "$line" != "$last" ]; then echo "  $(date +%H:%M:%S) $line"; last=$line; fi
  if $ONCE; then exit 0; fi
  if [ "$failed" -gt 0 ]; then
    warn "aperçus en échec (le modèle repasse en brouillon) :"
    sql "$FAILED_LIST" | sed 's/^/    /'
    exit 1
  fi
  if [ "$total" -gt 0 ] && [ "$pending" -eq 0 ]; then
    say "Tous les aperçus sont prêts ($ready modèles, $published publiés)."
    exit 0
  fi
  if [ "$SECONDS" -ge "$deadline" ]; then
    warn "pas terminé après $TIMEOUT s (worker arrêté ? voir « dc logs worker » sur compile1 et compile2) ; en attente :"
    sql "$PENDING_LIST" | sed 's/^/    /'
    exit 1
  fi
  sleep 15
done
