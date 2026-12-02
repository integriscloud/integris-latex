#!/usr/bin/env bash
# Retention of the backups (docs/spec.md: 7 daily, 4 weekly, 6 monthly), run by the
# administrator from their WORKSTATION, every week:
#   deploy/backup/storage/prune.sh latex-dev [--dry-run]      (an SSH alias or <account>@<address>)
# The servers may not delete anything (append-only) and the backup space does not have the
# restic password: this script opens an SSH tunnel to the loopback-only REST server of latex-dev
# (rest-admin), asks for the restic password and the rest-admin account here, then forgets the
# old snapshots of the 4 repositories, prunes them, then reads back 5 % of the data of each.
# Decryption happens on the workstation.
# Needs restic and ssh on the workstation. Every call is bounded (timeout -k).
set -euo pipefail
TARGET=${1:?usage : prune.sh <compte>@<latex-dev> [--dry-run]}
DRY=()
[ "${2:-}" = --dry-run ] && DRY=(--dry-run)
PORT=18444
command -v restic >/dev/null || { echo "restic absent du poste (apt install restic)" >&2; exit 1; }

echo "Ce script va : ouvrir un tunnel SSH vers $TARGET (127.0.0.1:8444), puis, pour les dépôts"
echo "integris-data, integris-app, integris-compile1 et integris-compile2 : garder 7 sauvegardes"
NOTE=
[ ${#DRY[@]} -eq 0 ] || NOTE=" (essai : rien n'est supprimé)"
echo "quotidiennes, 4 hebdomadaires et 6 mensuelles, supprimer les autres$NOTE,"
echo "puis relire 5 % des données de chaque dépôt."
read -r -p "Compte rest-admin : " ADMIN
read -r -s -p "Mot de passe de rest-admin : " ADMIN_PASSWORD
echo
read -r -s -p "Mot de passe de chiffrement des sauvegardes (restic) : " RESTIC_PASSWORD
echo
export RESTIC_PASSWORD

timeout -k 5 60 ssh -f -N -o ExitOnForwardFailure=yes -o ConnectTimeout=20 -o ControlMaster=yes -o ControlPath="$HOME/.ssh/integris-prune-%C" \
  -L "$PORT:127.0.0.1:8444" "$TARGET"
trap 'timeout -k 5 20 ssh -o ControlPath="$HOME/.ssh/integris-prune-%C" -O exit "$TARGET" 2>/dev/null; unset RESTIC_PASSWORD' EXIT
# restic, bounded: 4 hours for a prune or a check, far above what the beta needs.
restic_run() { timeout -k 10 14400 restic "$@" </dev/null; }

for repository in integris-data integris-app integris-compile1 integris-compile2; do
  echo "==> $repository"
  export RESTIC_REPOSITORY="rest:http://$ADMIN:$ADMIN_PASSWORD@127.0.0.1:$PORT/$repository/"
  if ! timeout -k 5 120 restic cat config </dev/null >/dev/null 2>&1; then
    echo "  pas encore de dépôt (aucune sauvegarde reçue) ou mot de passe différent : ignoré"
    continue
  fi
  restic_run forget --tag integris-latex --group-by host,tags \
    --keep-daily 7 --keep-weekly 4 --keep-monthly 6 --prune "${DRY[@]}"
  if [ ${#DRY[@]} -eq 0 ]; then restic_run check --read-data-subset=5%; fi
  restic_run snapshots --compact | tail -n 5
done
