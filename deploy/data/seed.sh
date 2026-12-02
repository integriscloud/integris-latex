#!/usr/bin/env bash
# First data of the database (docs/spec.md step 2: the 4 plans, the public templates), once,
# after the first migration. Runs here because it needs MinIO root to upload the templates:
#   sudo /opt/integris/deploy/data/seed.sh <tag>      (the version deployed on Application)
# Safe to run again (upserts); it never creates development data in production.
set -euo pipefail
. "$(dirname "$0")/../common/lib.sh"
require_root
TAG=${1:?usage : seed.sh <tag>}
REPO=$(env_get "$SECRETS/release.env" IMAGE_REPO)
check_filled "$SECRETS/seed.env"
bounded 900 docker run --rm --network "${INTEGRIS_DOCKER_NETWORK:-host}" --env-file "$SECRETS/seed.env" \
  -e NODE_EXTRA_CA_CERTS=/certs/ca.crt -v "$SECRETS/tls/ca.crt:/certs/ca.crt:ro" \
  -w /repo/packages/db "$REPO-tools:$TAG" node_modules/.bin/tsx prisma/seed.ts
say "Données initiales en place (plans, modèles publics)."
