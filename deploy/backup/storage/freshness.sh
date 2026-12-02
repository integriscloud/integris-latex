#!/usr/bin/env bash
# Freshness of the backups, on latex-dev (installed by install.sh in /opt/integris-backup, run
# every hour by integris-backup-freshness.timer): the newest snapshot file of each repository
# must be under 26 hours old. The data is encrypted, only the dates of the files are read.
# Writes /var/lib/integris-backup/status.json (read by `install.sh --check`), and, when
# /etc/integris-backup/kuma-push.url holds the URL of an Uptime Kuma « Push » monitor, sends it
# up or down with the repositories concerned. Exits 1 when a backup is missing or late.
set -euo pipefail

REPOSITORIES=/srv/integris-backup/repositories
MAX_HOURS=26
now=$(date +%s)
ok=true
late=()
entries=()
for repository in integris-data integris-app integris-compile1 integris-compile2; do
  # No repository yet (no backup received): find fails, the result stays empty.
  newest=$(find "$REPOSITORIES/$repository/snapshots" -type f -printf '%T@\n' 2>/dev/null | sort -n | tail -n 1 || true)
  if [ -z "$newest" ]; then
    entries+=("\"$repository\":{\"ok\":false,\"lastSnapshot\":null}")
    late+=("$repository:aucune")
    ok=false
    continue
  fi
  newest=${newest%.*}
  hours=$(((now - newest) / 3600))
  fresh=true
  if [ "$hours" -ge "$MAX_HOURS" ]; then
    fresh=false
    ok=false
    late+=("$repository:${hours}h")
  fi
  entries+=("\"$repository\":{\"ok\":$fresh,\"lastSnapshot\":\"$(date -u -d "@$newest" +%Y-%m-%dT%H:%M:%SZ)\",\"ageHours\":$hours}")
done
install -d -m 0755 /var/lib/integris-backup
printf '{"ok":%s,"checkedAt":"%s","maxAgeHours":%s,"repositories":{%s}}\n' "$ok" \
  "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$MAX_HOURS" "$(IFS=,; echo "${entries[*]}")" \
  >/var/lib/integris-backup/status.json.new
mv -f /var/lib/integris-backup/status.json.new /var/lib/integris-backup/status.json
chmod 644 /var/lib/integris-backup/status.json

if [ -s /etc/integris-backup/kuma-push.url ]; then
  url=$(head -n 1 /etc/integris-backup/kuma-push.url)
  if $ok; then status=up msg="4 sauvegardes de moins de ${MAX_HOURS} h"; else status=down msg="en retard : ${late[*]}"; fi
  timeout -k 5 20 curl -fsS -o /dev/null --max-time 15 --get "$url" \
    --data-urlencode "status=$status" --data-urlencode "msg=$msg" --data-urlencode "ping=" ||
    echo "Uptime Kuma injoignable ($url)" >&2
fi
$ok || { echo "sauvegardes en retard ou absentes : ${late[*]}" >&2; exit 1; }
echo "4 sauvegardes de moins de ${MAX_HOURS} h"
