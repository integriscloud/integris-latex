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
| `LETSENCRYPT_EMAIL`                                       | contact@integriscloud.com (rempli)                                              | Avis d'expiration Let's Encrypt                                                          |
| `IMAGE_REPO`                                              | ghcr.io/integriscloud/integris-latex (rempli)                                   | Registre des images (minuscules)                                                         |
| `ISOLATED_IPS`                                            | 172.16.0.224 (latex-dev, rempli)                                                | Rien de nouveau n'entre depuis ces machines ; sauf le 443 de l'Application (Uptime Kuma) |
| `BACKUP_HOST_IP`, `BACKUP_PORT`                           | 172.16.0.224, 8443 (remplis)                                                    | Espace de sauvegarde (latex-dev, adresse privée) : serveur REST restic en ajout seul     |
| `BACKUP_CERT_SHA256` et `deploy/backup/backup-server.crt` | **rempli** : `bdcf8b08…403e`, certificat commité (README 3.5, 3 décembre 2026)  | Certificat auto-signé de l'espace de sauvegarde, épinglé                                 |

## Dans `/opt/integris/deploy/secrets/api.env` (serveur Application)

Les **secrets externes** sont saisis par `gen-secrets.sh app` (5.1), un par un, jamais affichés :

| Notre variable          | Nom sur la plateforme Integris Cloud | Saisie                    |
| ----------------------- | ------------------------------------ | ------------------------- |
| `LIGDICASH_API_KEY`     | `LIGDICASH_API_KEY`                  | invisible, deux fois      |
| `LIGDICASH_AUTH_TOKEN`  | `LIGDICASH_AUTH_TOKEN`               | invisible, deux fois      |
| `SMTP_HOST`             | `SMTP_HOST`                          | visible                   |
| `SMTP_PORT`             | `SMTP_PORT`                          | visible (465 ou 587)      |
| `SMTP_SECURE`           | `SMTP_SECURE`                        | visible (`true`, `false`) |
| `SMTP_USER`             | `SMTP_USER`                          | invisible, deux fois      |
| `SMTP_PASSWORD`         | `SMTP_PASSWORD`                      | invisible, deux fois      |
| `SMTP_FROM`             | `SMTP_FROM`                          | visible (adresse seule)   |
| `SMTP_FROM_NAME`        | `SMTP_FROM_NAME`                     | visible                   |
| `LIGDICASH_SMS_API_KEY` | `SMS_API_KEY`                        | invisible, deux fois      |
| `LIGDICASH_SMS_TOKEN`   | `SMS_TOKEN`                          | invisible, deux fois      |
| `LIGDICASH_SMS_API_URL` | `SMS_API_URL`                        | visible (`https://…`)     |

Déjà remplis dans le modèle (`env/api.env.tmpl`), publics : `BILLING_COMPANY_NAME=IntegrisCloud`,
`BILLING_ADDRESS=Secteur 09, Accart Ville, Bobo-Dioulasso, Burkina Faso`,
`BILLING_SUPPORT_EMAIL=contact@integriscloud.com`, `PAYMENT_PROVIDER=ligdicash`,
`SMS_PROVIDER=ligdicash`, `MAIL_PROVIDER=smtp`, `BETA_MODE=closed`, `VAT_RATE_PERCENT=0`.

Facultatifs, à donner quand Integris Cloud les aura (`sudoedit`, puis redémarrage de `api`) :
`BILLING_RCCM`, `BILLING_IFU` (affichés seulement s'ils sont renseignés) ; pour les pages
légales, `LEGAL_PUBLICATION_DIRECTOR`, `LEGAL_PRIVACY_CONTACT`, `LEGAL_HOSTING_PROVIDER`,
`LEGAL_RETENTION_ACCOUNTS`, `LEGAL_RETENTION_LOGS`, `LEGAL_RETENTION_BILLING`,
`LEGAL_CIL_DECLARATION` (« à compléter » et bandeau « Version provisoire » tant qu'une valeur
manque). `LIGDICASH_SMS_USER` reste vide sauf demande de LigdiCash.

Connexion avec Google (facultative, cachée tant qu'elles manquent) : `GOOGLE_CLIENT_ID` et
`GOOGLE_CLIENT_SECRET`, les deux ensemble, ajoutées avec `sudoedit` puis redémarrage de `api`. Le
client se crée dans Google Cloud Console (« ID client OAuth », application Web) avec l'URI de
redirection exacte `https://<APP_DOMAIN>/api/auth/google/callback`. Le secret ne passe jamais par
un message ni par le dépôt.

## Ailleurs

| Valeur                                                                    | Où                                                                                                                                                                                                           |
| ------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Jeton GitHub en lecture des paquets (`read:packages`)                     | `docker login ghcr.io` sur chaque serveur                                                                                                                                                                    |
| Machine de l'espace de sauvegarde                                         | Debian avec Docker, hors des 4 serveurs, pare-feu : 443 depuis `DATA_PUBLIC_IP` seulement (adresse de sortie du serveur Données vers Internet, à vérifier avec `curl -s https://ifconfig.me` depuis Données) |
| Mots de passe des sauvegardes (`RESTIC_PASSWORD`, compte `integris-data`) | Affichés une fois par `gen-secrets.sh data` : à noter hors des serveurs, puis à installer sur l'espace de sauvegarde (README 3.5)                                                                            |
| Clé de l'autorité interne (`ca.key`)                                      | Créée sur le poste d'administration, à garder hors ligne                                                                                                                                                     |
| Textes « À COMPLÉTER » des pages légales                                  | `apps/web/messages/{fr,en}.json`, namespace `Legal` (nouvelle version à déployer)                                                                                                                            |
