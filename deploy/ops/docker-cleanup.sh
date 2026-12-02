#!/usr/bin/env bash
# Weekly Docker cleanup of every server (integris-docker-cleanup.timer, installed by harden.sh):
#   sudo /opt/integris/deploy/ops/docker-cleanup.sh [--dry-run]
# Removes what nothing needs any more: images of the kit other than the version in place and
# the previous one (rollback.sh), untagged images, build cache and stopped containers older
# than a week. Never touches the TeX Live image of the sandboxes nor any data volume. Then
# warns when less than 15 % of the disk is free.
set -euo pipefail
. "$(dirname "$0")/../common/lib.sh"
require_root
DRY_RUN=false
[ "${1:-}" = --dry-run ] && DRY_RUN=true
RELEASE=$SECRETS/release.env

run() {
  if $DRY_RUN; then echo "  (essai) $*"; else "$@"; fi
}

say "Disque avant : $(df -h --output=avail / | tail -1 | tr -d ' ') libres"

REPO=$(env_get "$RELEASE" IMAGE_REPO)
if [ -n "$REPO" ]; then
  KEEP=" $(env_get "$RELEASE" IMAGE_TAG) $(env_get "$RELEASE" IMAGE_TAG_PREVIOUS) "
  say "Images $REPO-* : on garde les versions${KEEP% }"
  docker image ls --format '{{.Repository}}:{{.Tag}}' | grep -E "^${REPO//./\\.}-(app|worker|tools):" |
    while IFS= read -r image; do
      tag=${image##*:}
      case "$KEEP" in
        *" $tag "*) ;;
        *) run docker image rm "$image" || warn "$image gardée (encore utilisée)" ;;
      esac
    done
fi

say "Images sans nom, cache de construction et conteneurs arrêtés de plus d'une semaine"
run bounded 600 docker image prune -f
run docker builder prune -f --filter until=168h
run docker container prune -f --filter until=168h

used=$(df --output=pcent / | tail -1 | tr -dc '0-9')
say "Disque après : $(df -h --output=avail / | tail -1 | tr -d ' ') libres ($used % utilisés)"
[ "$used" -le 85 ] || warn "moins de 15 % du disque libre : voir docker system df et /srv/integris"
