#!/usr/bin/env bash
# Goes back to the version deployed before (deploy/README.md, "Revenir en arrière"):
#   sudo /opt/integris/deploy/ops/rollback.sh [tag]     (default: IMAGE_TAG_PREVIOUS)
# Same order as an update, reversed: Application first, then the compilation servers. The
# database is not touched: migrations are additive, the previous version runs on the new schema.
# Restoring the database (deploy/README.md, "Restaurer la base") is a last resort.
set -euo pipefail
. "$(dirname "$0")/../common/lib.sh"
require_root
TAG=${1:-$(env_get "$SECRETS/release.env" IMAGE_TAG_PREVIOUS)}
[ -n "$TAG" ] || die "aucune version précédente connue : rollback.sh <tag>"
exec "$DEPLOY/ops/update.sh" "$TAG" --rollback
