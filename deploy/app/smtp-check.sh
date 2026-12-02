#!/usr/bin/env bash
# Connection test of app-latex to the SMTP server of api.env (deploy/ETAPE-7-app-latex.md):
#   sudo /opt/integris/deploy/app/smtp-check.sh [--servername <name>] [--save]
# Bounded steps, from this server: TCP connection, banner and EHLO (does the server offer
# STARTTLS?), then TLS (STARTTLS on 587, implicit with SMTP_SECURE=true) and the check of its
# certificate, against SMTP_TLS_SERVERNAME (or --servername) when set, else against SMTP_HOST.
# No login, no message sent, no identifier read: only SMTP_HOST, SMTP_PORT, SMTP_SECURE and
# SMTP_TLS_SERVERNAME. --save writes the --servername that passed into api.env (then restart api:
# sudo /opt/integris/deploy/ops/dc up -d api).
set -euo pipefail
. "$(dirname "$0")/../common/lib.sh"

NAME='' SAVE=false
while [ $# -gt 0 ]; do
  case $1 in
    --servername) NAME=${2:?--servername <nom>}; shift 2 ;;
    --save) SAVE=true; shift ;;
    *) die "usage : smtp-check.sh [--servername <nom>] [--save]" ;;
  esac
done
require_root
require_role_machine app true
FILE=$SECRETS/api.env
[ -s "$FILE" ] || die "$FILE manquant (gen-secrets.sh app)"
HOST=$(env_read "$FILE" SMTP_HOST)
PORT=$(env_read "$FILE" SMTP_PORT)
SECURE=$(env_read "$FILE" SMTP_SECURE)
[ -n "$NAME" ] || NAME=$(env_read "$FILE" SMTP_TLS_SERVERNAME)
[[ $HOST =~ ^[A-Za-z0-9.-]+$ ]] || die "SMTP_HOST manquant ou invalide dans $FILE"
[[ $PORT =~ ^[0-9]{1,5}$ ]] || die "SMTP_PORT manquant ou invalide dans $FILE"
[[ -z $NAME || $NAME =~ ^[A-Za-z0-9.-]{1,253}$ ]] || die "nom de serveur invalide : $NAME"
say "Serveur SMTP $HOST:$PORT (SMTP_SECURE=${SECURE:-false})"

# 1. TCP, bounded: a refusal of the firewall shows here.
# shellcheck disable=SC2016 # the inner script gets host and port as $1 and $2
if ! timeout -k 2 8 bash -c 'exec 3<>"/dev/tcp/$1/$2"' _ "$HOST" "$PORT" 2>/dev/null; then
  die "connexion TCP impossible vers $HOST:$PORT en 8 s (pare-feu : common/firewall-reload.sh app ; ou serveur arrêté)"
fi
echo "  TCP : connexion établie"

# 2. Banner and EHLO in clear (port 587), bounded: what does the server offer?
if [ "${SECURE:-false}" != true ]; then
  # shellcheck disable=SC2016 # the inner script gets host and port as $1 and $2
  dialogue=$(timeout -k 2 15 bash -c '
    exec 3<>"/dev/tcp/$1/$2"
    read_reply() { local line; while IFS= read -r -t 8 line <&3; do printf "%s\n" "${line%$'"'"'\r'"'"'}"; [[ $line == [0-9][0-9][0-9]" "* ]] && break; done; }
    read_reply
    printf "EHLO app-latex\r\n" >&3
    read_reply
    printf "QUIT\r\n" >&3
    read_reply' _ "$HOST" "$PORT" 2>/dev/null || true)
  banner=$(sed -n '1p' <<<"$dialogue")
  [[ $banner == 220* ]] || die "pas de bannière SMTP 220 (reçu : ${banner:-rien})"
  echo "  bannière : $banner"
  echo "  EHLO : $(grep -E '^250[- ]' <<<"$dialogue" | sed -E 's/^250[- ]//' | sed 1d | paste -sd, - | sed 's/,/, /g')"
  grep -qiE '^250[- ]STARTTLS' <<<"$dialogue" ||
    die "le serveur ne propose pas STARTTLS : l'API refuse d'envoyer en clair (requireTLS)"
  echo "  STARTTLS : proposé"
fi

# 3. TLS and certificate, bounded. Checked against the name, or the address.
args=(-connect "$HOST:$PORT" -verify_return_error -showcerts)
[ "${SECURE:-false}" = true ] || args+=(-starttls smtp)
if [ -n "$NAME" ]; then
  args+=(-servername "$NAME" -verify_hostname "$NAME")
  against="le nom $NAME"
elif [[ $HOST =~ ^[0-9.]+$ ]]; then
  args+=(-verify_ip "$HOST")
  against="l'adresse $HOST"
else
  args+=(-servername "$HOST" -verify_hostname "$HOST")
  against="le nom $HOST"
fi
tls=$(timeout -k 2 20 openssl s_client "${args[@]}" </dev/null 2>&1 || true)
certificate=$(sed -n '/-----BEGIN CERTIFICATE-----/,/-----END CERTIFICATE-----/{p;/-----END CERTIFICATE-----/q}' <<<"$tls")
[ -n "$certificate" ] || die "pas de session TLS ($(grep -m1 -iE 'error|errno|unable' <<<"$tls" || echo 'aucune réponse'))"
echo "  TLS : $(grep -m1 -oE 'Protocol *: *TLSv[0-9.]+|New, TLSv[0-9.]+' <<<"$tls" | sed 's/.*TLS/TLS/') ; certificat :"
openssl x509 -noout -subject -issuer -ext subjectAltName -enddate <<<"$certificate" 2>/dev/null | sed 's/^/    /'
verdict=$(grep -m1 -oE 'Verify return code: [0-9]+ \([^)]*\)' <<<"$tls" || echo 'Verify return code: ? (inconnu)')
if [[ $verdict == "Verify return code: 0 (ok)" ]]; then
  echo "  TEST SMTP : STARTTLS et certificat vérifié contre $against : OK"
  if $SAVE && [ -n "$NAME" ]; then
    env_put "$FILE" SMTP_TLS_SERVERNAME "$NAME" compose
    echo "  SMTP_TLS_SERVERNAME=$NAME enregistré dans $FILE ; redémarrez l'API : sudo /opt/integris/deploy/ops/dc up -d api"
  fi
else
  warn "certificat refusé contre $against : $verdict"
  names=$(openssl x509 -noout -ext subjectAltName <<<"$certificate" 2>/dev/null | grep -oE 'DNS:[^,[:space:]]+' | sed 's/DNS://' | paste -sd' ' -)
  [ -z "$names" ] || echo "  noms du certificat : $names ; essayez : sudo $0 --servername <l'un d'eux> --save"
  die "TEST SMTP : l'API refusera ce certificat (vérification obligatoire)"
fi
