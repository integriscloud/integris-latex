#!/usr/bin/env bash
# First invitation code of the closed beta, written directly in the database: the back-office
# creates the next ones, but its first super-administrator needs an account, and creating an
# account needs a code (docs/spec.md, "décisions étape 15").
#   sudo /opt/integris/deploy/data/first-invite.sh <CODE> [utilisations]   (défaut : 5)
set -euo pipefail
. "$(dirname "$0")/../common/lib.sh"
require_root
CODE=$(printf '%s' "${1:-}" | tr '[:lower:]' '[:upper:]')
USES=${2:-5}
[[ $CODE =~ ^[A-Z0-9-]{3,32}$ ]] || die "code : 3 à 32 lettres, chiffres ou tirets"
[[ $USES =~ ^[1-9][0-9]{0,5}$ ]] || die "nombre d'utilisations invalide"
# The SQL goes in through stdin: a time limit, SIGKILL 5 seconds after.
timeout -k 5 60 "$DEPLOY/ops/dc" exec -T -u postgres postgres psql -v ON_ERROR_STOP=1 -d integris_latex \
  -v code="$CODE" -v uses="$USES" <<'SQL'
INSERT INTO "BetaInvitation" (id, code, "maxUses", note)
VALUES ('cli-' || md5(random()::text), :'code', :'uses'::int, 'Premier code (deploy/data/first-invite.sh)');
SQL
say "Code d'invitation $CODE créé ($USES utilisations)."
