#!/usr/bin/env bash
# Read-only access of this server to the private images of GHCR (deploy/ETAPE-7-app-latex.md):
#   sudo /opt/integris/deploy/ops/registry-login.sh             log in (token typed, read -s)
#   sudo /opt/integris/deploy/ops/registry-login.sh --check <commit>   are the images there?
# The token is a GitHub "classic" personal access token with the read:packages scope only,
# dedicated to the servers (it can read the images, nothing else; revoke it on GitHub to cut the
# access). It is typed twice without echo and handed to `docker login --password-stdin`: never in
# a command line nor in a log. Storage: Docker keeps it in /root/.docker/config.json (root, 600),
# base64-encoded, not encrypted, as every `docker login`; the backup of the server's settings
# does not include it.
set -euo pipefail
. "$(dirname "$0")/../common/lib.sh"
require_root
load_inventory IMAGE_REPO
REGISTRY=${IMAGE_REPO%%/*}
[ "$REGISTRY" = ghcr.io ] || die "IMAGE_REPO ($IMAGE_REPO) n'est pas sur ghcr.io"

if [ "${1:-}" = --check ]; then
  TAG=${2:-}
  [[ $TAG =~ ^[0-9a-f]{40}$ ]] || die "usage : registry-login.sh --check <commit, 40 caractères hexadécimaux>"
  missing=0
  for name in app worker tools; do
    image="$IMAGE_REPO-$name:$TAG"
    if bounded 60 docker manifest inspect "$image" >/dev/null 2>&1; then
      echo "  $image : présente"
    else
      echo "  $image : ABSENTE (ou accès refusé)"
      missing=1
    fi
  done
  [ "$missing" -eq 0 ] || die "images manquantes : lancez le workflow Images sur ce commit (deploy/ETAPE-7-app-latex.md)"
  say "Les trois images du commit $TAG sont sur $REGISTRY."
  exit 0
fi

cat <<MSG

Accès en lecture seule de ce serveur aux images privées de $IMAGE_REPO :
  - le compte GitHub qui a créé le jeton (saisie visible) ;
  - le jeton « classic » limité à read:packages (saisi deux fois, invisible).
Docker le garde dans /root/.docker/config.json (root, 600). Pour couper l'accès : révoquez-le
sur GitHub, puis « docker logout $REGISTRY » ici.
MSG
read -r -p "Compte GitHub : " account
[[ $account =~ ^[A-Za-z0-9-]{1,39}$ ]] || die "nom de compte GitHub invalide"
while :; do
  read -r -s -p "Jeton read:packages (invisible) : " token
  echo
  [ -n "$token" ] || { warn "jeton vide"; continue; }
  read -r -s -p "Encore une fois : " again
  echo
  [ "$token" = "$again" ] && break
  warn "les deux saisies diffèrent"
done
unset again
echo "  jeton : ${#token} caractères"
# The token goes through stdin only.
printf '%s' "$token" | timeout -k 5 60 docker login "$REGISTRY" -u "$account" --password-stdin >/dev/null ||
  die "connexion refusée par $REGISTRY (jeton ou compte)"
unset token
chmod 600 /root/.docker/config.json
say "Connecté à $REGISTRY en lecture (jeton dans /root/.docker/config.json, 600)."
echo "Vérifiez les images d'un commit : sudo $0 --check <commit>"
