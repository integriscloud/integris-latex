#!/usr/bin/env bash
# Output firewall of a data or compilation server, seen from the server itself, before images are
# pulled or built (deploy/ETAPE-8-compilation.md):
#   sudo /opt/integris/deploy/ops/egress-check.sh <data|compile1|compile2>
# These roles have an output policy drop (common/nftables/base.nft.tmpl): root (Docker pulls,
# the daemon runs as root) reaches HTTPS (443), an ordinary user does not, and nothing leaves on
# port 80. Every test is bounded (a refusal of the firewall is a silent drop: it ends by timeout).
# Root tests check the certificate of each registry (system authorities). Nothing is changed.
set -euo pipefail
. "$(dirname "$0")/../common/lib.sh"

ROLE=${1:-}
case "$ROLE" in
  data | compile1 | compile2) ;;
  *) die "usage : egress-check.sh <data|compile1|compile2> (app-latex a une sortie ouverte)" ;;
esac
require_root
require_role_machine "$ROLE" false

# Registries of the images: GHCR (worker image), Docker Hub (TeX Live base, Redis, PostgreSQL),
# Chainguard (MinIO). Their blobs come from the CDN names below.
HOSTS=(ghcr.io pkg-containers.githubusercontent.com registry-1.docker.io auth.docker.io
  production.cloudflare.docker.com cgr.dev)
FAILED=0
result() {
  if [ "$2" = ok ]; then printf '  %s%*s OK\n' "$1" $((62 - ${#1})) ''; else
    printf '  %s%*s ÉCHEC : %s\n' "$1" $((62 - ${#1})) '' "$3"
    FAILED=1
  fi
}
# First IPv4 address of a name (resolvers are allowed for every user).
address_of() { bounded 10 getent ahostsv4 "$1" | awk 'NR == 1 {print $1}'; }

say "HTTPS par root (443), certificat vérifié"
for host in "${HOSTS[@]}"; do
  reply=$(bounded 15 openssl s_client -connect "$host:443" -servername "$host" -verify_return_error \
    -brief </dev/null 2>&1 || true)
  if grep -q 'Verification: OK' <<<"$reply"; then
    result "root → $host:443" ok
  else
    result "root → $host:443" ko "$(grep -m1 -iE 'error|errno|refused|timeout' <<<"$reply" || echo 'pas de réponse en 15 s')"
  fi
done

say "Refus attendus (sortie fermée pour le reste)"
target=$(address_of ghcr.io)
[ -n "$target" ] || die "ghcr.io ne se résout pas (DNS)"
# shellcheck disable=SC2016 # the inner script gets the address as $1
if bounded 10 setpriv --reuid=65534 --regid=65534 --clear-groups -- \
  timeout -k 1 6 bash -c 'exec 3<>"/dev/tcp/$1/443"' _ "$target" 2>/dev/null; then
  result "utilisateur ordinaire (nobody) → ghcr.io:443 : refusé" ko "connexion établie"
else
  result "utilisateur ordinaire (nobody) → ghcr.io:443 : refusé" ok
fi
target=$(address_of deb.debian.org)
[ -n "$target" ] || die "deb.debian.org ne se résout pas (DNS)"
# shellcheck disable=SC2016 # the inner script gets the address as $1
if bounded 10 timeout -k 1 6 bash -c 'exec 3<>"/dev/tcp/$1/80"' _ "$target" 2>/dev/null; then
  result "root → deb.debian.org:80 (HTTP) : refusé" ko "connexion établie"
else
  result "root → deb.debian.org:80 (HTTP) : refusé" ok
fi

[ "$FAILED" -eq 0 ] || die "sortie du pare-feu non conforme (ci-dessus) : rien n'a été modifié"
say "Sortie conforme : root en HTTPS (images), rien d'autre."
