#!/usr/bin/env bash
# First Let's Encrypt certificates of the two public domains (HTTP-01 challenge on port 80),
# then the full Nginx configuration and the renewal timer (twice a day, reload after renewal).
#   sudo /opt/integris/deploy/app/init-certs.sh
# Needs the A records of APP_DOMAIN and FILES_DOMAIN pointing to this server.
set -euo pipefail
. "$(dirname "$0")/../common/lib.sh"
require_root
load_inventory APP_DOMAIN FILES_DOMAIN LETSENCRYPT_EMAIL APP_PUBLIC_IP
DC=$DEPLOY/ops/dc

# The domains point to the public address; the provider forwards it to this server.
for domain in "$APP_DOMAIN" "$FILES_DOMAIN"; do
  resolved=$(getent ahostsv4 "$domain" | awk 'NR==1 {print $1}')
  [ "$resolved" = "$APP_PUBLIC_IP" ] || die "$domain résout vers « ${resolved:-rien} », pas $APP_PUBLIC_IP (enregistrement DNS A)"
done

say "Nginx en HTTP seul (défis Let's Encrypt)"
"$DEPLOY/app/nginx/render.sh"
bounded 300 "$DC" up -d nginx
bounded 30 "$DC" exec -T nginx nginx -s reload

for domain in "$APP_DOMAIN" "$FILES_DOMAIN"; do
  say "Certificat de $domain"
  bounded 300 "$DC" run --rm certbot certonly --webroot -w /var/www/acme -d "$domain" \
    --cert-name "$domain" --email "$LETSENCRYPT_EMAIL" --agree-tos --no-eff-email \
    --non-interactive --key-type ecdsa
done

say "Configuration complète (HTTPS) et rechargement"
"$DEPLOY/app/nginx/render.sh"
bounded 30 "$DC" exec -T nginx nginx -t
bounded 30 "$DC" exec -T nginx nginx -s reload

say "Renouvellement automatique"
install -m 0644 "$DEPLOY/app/integris-certbot.service" /etc/systemd/system/
install -m 0644 "$DEPLOY/app/integris-certbot.timer" /etc/systemd/system/
systemctl daemon-reload
systemctl enable --now integris-certbot.timer
systemctl list-timers integris-certbot.timer --no-pager
