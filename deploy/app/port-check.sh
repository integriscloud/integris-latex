#!/usr/bin/env bash
# Do the ports 80 and 443 of the public address reach this server (deploy/ETAPE-7-app-latex.md)?
#   sudo /opt/integris/deploy/app/port-check.sh
# Before Nginx: for 2 minutes at most, answers on 80 and 443 (plain HTTP on both) a word drawn at
# random; from your PC, `curl http://<APP_PUBLIC_IP>/` and `curl http://<APP_PUBLIC_IP>:443/` must
# return it. Then everything stops by itself. Refused when something already listens there.
set -euo pipefail
. "$(dirname "$0")/../common/lib.sh"
require_root
load_inventory APP_PUBLIC_IP
for port in 80 443; do
  if ss -Htln "( sport = :$port )" | grep -q .; then
    die "le port $port est déjà utilisé (Nginx démarré ?) : ce test se fait avant"
  fi
done
WORD=integris-$(random_hex 4)
cat <<MSG

Pendant 2 minutes au plus, ce serveur répond « $WORD » sur les ports 80 et 443.
Depuis votre PC, dans un autre terminal :
    curl -m 5 http://$APP_PUBLIC_IP/
    curl -m 5 http://$APP_PUBLIC_IP:443/
Chacune doit afficher « $WORD ». Revenez ici et tapez Entrée pour arrêter (sinon, arrêt seul).
MSG
for port in 80 443; do
  timeout -k 2 120 python3 -c '
import http.server, sys
word, port = sys.argv[1].encode(), int(sys.argv[2])
class Answer(http.server.BaseHTTPRequestHandler):
    def do_GET(self):
        self.send_response(200); self.send_header("Content-Type", "text/plain")
        self.send_header("Content-Length", str(len(word) + 1)); self.end_headers()
        self.wfile.write(word + b"\n")
    def log_message(self, fmt, *args):
        sys.stderr.write("  requête reçue sur %d depuis %s\n" % (port, self.client_address[0]))
http.server.HTTPServer(("0.0.0.0", port), Answer).serve_forever()' "$WORD" "$port" &
done
read -r -t 120 _ || true
kill %1 %2 2>/dev/null || true
wait 2>/dev/null || true
say "Test des ports terminé : plus rien n'écoute sur 80 et 443."
