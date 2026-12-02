# Valeurs à fournir pour la mise en production

Tout le reste (mots de passe, clés, secrets) est **généré sur les serveurs** par
`deploy/scripts/gen-secrets.sh`. Aucune de ces valeurs n'est écrite dans le dépôt.

## Dans `deploy/inventory.env` (poste d'administration, rien de secret)

| Valeur                                                    | Exemple                                                                         | Usage                                                                                    |
| --------------------------------------------------------- | ------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| `APP_PUBLIC_IP` … `COMPILE2_PUBLIC_IP`                    | 102.204.24.220 … 223                                                            | DNS, SSH depuis le poste                                                                 |
| `APP_IP`, `DATA_IP`, `COMPILE1_IP`, `COMPILE2_IP`         | 172.16.0.220 … 223                                                              | Trafic entre serveurs : pare-feu, adresses d'écoute, certificat interne, `/etc/hosts`    |
| `APP_HOSTNAME` … `COMPILE2_HOSTNAME`                      | app-latex, data-latex, compilation-1, compilation-2 (remplis)                   | Garde-fou de `harden.sh` : nom (`hostname`) et adresse privée du rôle, sinon refus       |
| `PRIVATE_NET`                                             | 172.16.0.0/16                                                                   | Réseau privé partagé, refusé sauf les 4 serveurs                                         |
| `ADMIN_IPS`                                               | 102.180.94.121                                                                  | Seules adresses autorisées en SSH                                                        |
| `ADMIN_USER`                                              | debian                                                                          | Compte d'administration (sudo), existant sur les 4 serveurs                              |
| `SSH_PASSWORD_LOGIN`                                      | yes, puis no après 2.3                                                          | Mot de passe accepté en SSH ou clé seulement                                             |
| `deploy/authorized_keys`                                  | `ssh-ed25519 AAAA… integris-prod` (`~/.ssh/id_ed25519_integris_prod.pub`)       | Clé(s) publique(s), nécessaires au passage à la clé (2.3)                                |
| `DNS_SERVERS`, `NTP_SERVERS`                              | `172.16.0.28 8.8.8.8` ; `0.debian.pool.ntp.org 1.debian.pool.ntp.org` (remplis) | Sortie 53 vers ces résolveurs ; sortie 123 pour chrony seulement                         |
| `APP_DOMAIN`, `FILES_DOMAIN`                              | latex.integriscloud.com, latex-files.integriscloud.com                          | Enregistrements A vers `APP_PUBLIC_IP`                                                   |
| `LETSENCRYPT_EMAIL`                                       | admin@integriscloud.com                                                         | Avis d'expiration Let's Encrypt                                                          |
| `IMAGE_REPO`                                              | ghcr.io/integris-cloud/integris-latex                                           | Registre des images (minuscules)                                                         |
| `ISOLATED_IPS`                                            | 172.16.0.224 (latex-dev, rempli)                                                | Rien de nouveau n'entre depuis ces machines ; sauf le 443 de l'Application (Uptime Kuma) |
| `BACKUP_HOST_IP`, `BACKUP_PORT`                           | 172.16.0.224, 8443 (remplis)                                                    | Espace de sauvegarde (latex-dev, adresse privée) : serveur REST restic en ajout seul     |
| `BACKUP_CERT_SHA256` et `deploy/backup/backup-server.crt` | empreinte affichée par `make-cert.sh` (README 3.5)                              | Certificat auto-signé de l'espace de sauvegarde, épinglé                                 |

## Dans `/opt/integris/deploy/secrets/api.env` (serveur Application, `sudoedit`)

| Valeur                                                                             | Source                                                                                                |
| ---------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| `LIGDICASH_API_URL`, `LIGDICASH_API_KEY`, `LIGDICASH_AUTH_TOKEN`                   | Compte marchand LigdiCash de production d'Integris Cloud                                              |
| `LIGDICASH_SMS_USER`, `LIGDICASH_SMS_API_KEY`, `LIGDICASH_SMS_TOKEN`               | Compte sms.ligdicash.io (expéditeur INTEGRIS validé)                                                  |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_FROM` | SMTP d'Integris (TLS obligatoire) ; `SMTP_USER` et `SMTP_PASSWORD` vides s'il n'y a pas d'identifiant |
| `BILLING_SUPPORT_EMAIL`                                                            | Adresse de facturation (remboursements, reçus, pages légales)                                         |
| `BILLING_COMPANY_NAME`, `BILLING_RCCM`, `BILLING_IFU`, `BILLING_ADDRESS`           | Mentions légales d'Integris Cloud (reçus et mentions légales)                                         |
| `VAT_RATE_PERCENT`                                                                 | 0 tant que le comptable n'a pas tranché                                                               |

L'API refuse de démarrer tant qu'une de ces valeurs manque (`update.sh` le vérifie avant).

## Ailleurs

| Valeur                                                                    | Où                                                                                                                                                                                                           |
| ------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Jeton GitHub en lecture des paquets (`read:packages`)                     | `docker login ghcr.io` sur chaque serveur                                                                                                                                                                    |
| Machine de l'espace de sauvegarde                                         | Debian avec Docker, hors des 4 serveurs, pare-feu : 443 depuis `DATA_PUBLIC_IP` seulement (adresse de sortie du serveur Données vers Internet, à vérifier avec `curl -s https://ifconfig.me` depuis Données) |
| Mots de passe des sauvegardes (`RESTIC_PASSWORD`, compte `integris-data`) | Affichés une fois par `gen-secrets.sh data` : à noter hors des serveurs, puis à installer sur l'espace de sauvegarde (README 3.5)                                                                            |
| Clé de l'autorité interne (`ca.key`)                                      | Créée sur le poste d'administration, à garder hors ligne                                                                                                                                                     |
| Textes « À COMPLÉTER » des pages légales                                  | `apps/web/messages/{fr,en}.json`, namespace `Legal` (nouvelle version à déployer)                                                                                                                            |
