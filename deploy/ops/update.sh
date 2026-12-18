#!/usr/bin/env bash
# Deploys a version (an image tag = a commit built by .github/workflows/images.yml) on this
# server, with a short interruption only (deploy/README.md, "Mettre à jour"):
#   sudo /opt/integris/deploy/ops/update.sh <tag> [--build <repository>] [--no-migrate]
# Order across servers: back up the database on Données (backup.sh --db-only), then
# Compilation 1, Compilation 2, then Application.
#   compile: the worker finishes its compilations in progress (stop_grace_period), then the new
#            one starts; the queue keeps the waiting jobs.
#   app:     migrations first (additive only: the running version keeps working), then api,
#            web and collab one after the other, each one healthy before the next; Nginx shows
#            the maintenance page during the few seconds of each restart.
#   data:    images of the kit (pinned in data/compose.yml), only when the kit changed them.
# --build <repository>: fallback without registry, the images are built here from a clone of the
# repository at <tag> (deploy/README.md, "Sans registre").
# The tag deployed before is kept in release.env (IMAGE_TAG_PREVIOUS) for rollback.sh.
set -euo pipefail
. "$(dirname "$0")/../common/lib.sh"
require_root

TAG=${1:-}
[ -n "$TAG" ] || die "usage : update.sh <tag> [--build <dépôt>] [--no-migrate]"
[[ $TAG =~ ^[A-Za-z0-9_.-]{1,128}$ ]] || die "tag invalide : $TAG"
shift
BUILD=
MIGRATE=true
ROLLBACK=false
while [ $# -gt 0 ]; do
  case $1 in
    --build) BUILD=${2:?--build <dépôt>}; shift 2 ;;
    --no-migrate) MIGRATE=false; shift ;;
    # rollback.sh: the version left behind is not recorded as the one to go back to.
    --rollback) MIGRATE=false; ROLLBACK=true; shift ;;
    *) die "option inconnue : $1" ;;
  esac
done

RELEASE=$SECRETS/release.env
ROLE=$(env_get "$RELEASE" ROLE)
REPO=$(env_get "$RELEASE" IMAGE_REPO)
CURRENT=$(env_get "$RELEASE" IMAGE_TAG)
DC=$DEPLOY/ops/dc

# Waits until a service of the role reports healthy (healthcheck of compose.yml).
wait_healthy() {
  local service=$1 id status
  for _ in $(seq 60); do
    id=$(bounded 20 "$DC" ps -q "$service")
    status=$(bounded 20 docker inspect --format '{{if .State.Health}}{{.State.Health.Status}}{{else}}{{.State.Status}}{{end}}' "$id" 2>/dev/null || true)
    case $status in
      healthy | running) echo "  $service : $status"; return 0 ;;
      unhealthy) break ;;
    esac
    sleep 2
  done
  bounded 30 "$DC" logs --tail 50 "$service" >&2 || true
  die "$service n'est pas en bonne santé ($status) : lancez rollback.sh"
}

build_images() {
  local repo=$1
  [ -d "$repo/.git" ] || die "$repo n'est pas un clone du dépôt"
  git -C "$repo" fetch --quiet origin
  git -C "$repo" -c advice.detachedHead=false checkout --quiet "$TAG"
  local targets=()
  case $ROLE in
    app) targets=(runtime:app tools:tools) ;;
    compile1 | compile2) targets=(worker:worker) ;;
    *) return 0 ;;
  esac
  local target
  for target in "${targets[@]}"; do
    say "Construction de $REPO-${target#*:}:$TAG (sur ce serveur)"
    docker build --network host -f "$repo/deploy/docker/app.Dockerfile" --target "${target%%:*}" \
      -t "$REPO-${target#*:}:$TAG" "$repo"
  done
}

case $ROLE in
  app) check_filled "$SECRETS/api.env" "$SECRETS/collab.env" "$SECRETS/migrate.env" ;;
  compile1 | compile2) check_filled "$SECRETS/worker.env" "$SECRETS/sandbox.env" ;;
esac

say "$ROLE : version $TAG (précédente : ${CURRENT:-aucune})"

# The new tag reaches Compose through the environment (it wins over release.env) and is recorded
# only once its images are here: a failed download leaves release.env on the running version,
# so the next try still names it as the one before and rollback.sh still goes back to it.
export IMAGE_TAG=$TAG
if [ -n "$BUILD" ]; then
  build_images "$BUILD"
elif [ "$ROLE" != data ]; then
  bounded 900 "$DC" --profile tools pull --quiet
fi
[ "$TAG" = "$CURRENT" ] || $ROLLBACK || env_set "$RELEASE" IMAGE_TAG_PREVIOUS "$CURRENT"
env_set "$RELEASE" IMAGE_TAG "$TAG"

case $ROLE in
  data)
    bounded 300 "$DC" up -d --remove-orphans
    for service in postgres redis minio; do wait_healthy "$service"; done
    ;;
  compile1 | compile2)
    docker image inspect integris/texlive:2026 >/dev/null 2>&1 ||
      die "image integris/texlive:2026 absente (compile/build-texlive.sh)"
    bounded 300 "$DC" up -d --remove-orphans sandbox-proxy worker
    wait_healthy sandbox-proxy
    wait_healthy worker
    ;;
  app)
    if $MIGRATE; then
      say "Migrations de la base (integris_owner)"
      bounded 900 "$DC" run --rm migrate
    fi
    for service in api web collab; do
      say "Redémarrage de $service"
      bounded 300 "$DC" up -d --no-deps "$service"
      wait_healthy "$service"
    done
    bounded 300 "$DC" up -d --no-deps nginx
    wait_healthy nginx
    bounded 30 "$DC" exec -T nginx nginx -s reload
    say "Vérification publique"
    load_inventory APP_DOMAIN APP_IP
    # 503 while a dependency is missing: no worker before the compilation servers are installed,
    # which is not a failure of this update.
    ready=$(bounded 30 curl -sS --connect-timeout 5 --max-time 20 -w '\n%{http_code}' \
      --resolve "$APP_DOMAIN:443:127.0.0.1" "https://$APP_DOMAIN/api/health/ready" || true)
    echo "${ready%$'\n'*}"
    if [ "${ready##*$'\n'}" != 200 ]; then
      warn "vérification publique : HTTP ${ready##*$'\n'} (sans worker, c'est attendu tant que les serveurs de compilation ne sont pas installés)"
    fi
    ;;
esac
bounded 600 docker image prune -f --filter "until=720h" >/dev/null
say "Version $TAG en place sur $ROLE."
