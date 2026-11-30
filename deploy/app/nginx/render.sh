#!/usr/bin/env bash
# Writes the Nginx configuration of the application server into /opt/integris/deploy/secrets/nginx from
# the templates of the kit and deploy/inventory.env, then checks it. Before the Let's Encrypt
# certificates exist, only port 80 is configured (challenges and redirect).
#   sudo /opt/integris/deploy/app/nginx/render.sh
set -euo pipefail
. "$(dirname "$0")/../../common/lib.sh"
require_root
load_inventory APP_DOMAIN FILES_DOMAIN
SRC=$DEPLOY/app/nginx
OUT=$SECRETS/nginx
install -d -m 0700 "$OUT"
install -d -m 0755 "$SRV/acme"
find "${OUT:?}" -maxdepth 1 -type f \( -name '*.conf' -o -name '*.inc' \) -delete
render "$SRC/00-integris.conf.tmpl" "$OUT/00-integris.conf"
render "$SRC/05-http.conf.tmpl" "$OUT/05-http.conf" APP_DOMAIN FILES_DOMAIN
if [ -s "$LETSENCRYPT/live/$APP_DOMAIN/fullchain.pem" ] &&
  [ -s "$LETSENCRYPT/live/$FILES_DOMAIN/fullchain.pem" ]; then
  install -m 0644 "$SRC/security-headers.inc" "$OUT/security-headers.inc"
  render "$SRC/10-latex.conf.tmpl" "$OUT/10-latex.conf" APP_DOMAIN FILES_DOMAIN
  render "$SRC/20-latex-files.conf.tmpl" "$OUT/20-latex-files.conf" FILES_DOMAIN
  echo "Configuration complète (HTTP et HTTPS) écrite dans $OUT."
else
  echo "Certificats Let's Encrypt absents : seul le port 80 est configuré (deploy/README.md)."
fi
chmod 0600 "$OUT"/*
