#!/usr/bin/env bash
# First data of the database (docs/spec.md step 2: the 4 plans, the public templates), once,
# after the first migration. Runs here because it needs MinIO root to upload the templates:
#   sudo /opt/integris/deploy/data/seed.sh <tag>      (the version deployed on Application)
# Safe to run again (upserts); it never creates development data in production.
set -euo pipefail
. "$(dirname "$0")/../common/lib.sh"
require_root
TAG=${1:?usage : seed.sh <tag>}
[[ $TAG =~ ^[0-9a-f]{40}$ ]] || die "tag : le commit complet (40 caractères hexadécimaux) attendu"
# The inventory is the source of truth (release.env may predate IMAGE_REPO being filled in).
load_inventory IMAGE_REPO
REPO=$IMAGE_REPO
check_filled "$SECRETS/seed.env"
bounded 900 docker run --rm --network "${INTEGRIS_DOCKER_NETWORK:-host}" --env-file "$SECRETS/seed.env" \
  -e NODE_EXTRA_CA_CERTS=/certs/ca.crt -v "$SECRETS/tls/ca.crt:/certs/ca.crt:ro" \
  -w /repo/packages/db "$REPO-tools:$TAG" node_modules/.bin/tsx prisma/seed.ts
say "Données initiales en place (plans, modèles publics)."
