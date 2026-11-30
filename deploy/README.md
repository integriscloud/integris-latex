# Mise en production d'Integris LaTeX (bêta fermée)

Ce kit met en ligne `latex.integriscloud.com` sur les quatre serveurs Debian 13 de
docs/spec.md (« Technique, sécurité et déploiement », « Réseau et pare-feu »). Vous le lancez
vous-même, serveur par serveur, dans l'ordre ci-dessous. Chaque commande est prête à coller ;
le résultat attendu suit.

- **Aucun secret dans le dépôt.** Les mots de passe et clés sont générés sur les serveurs
  (`secrets/gen-secrets.sh`) ; vous ne fournissez que les valeurs de `env/REQUIRED-VALUES.md`.
- **Tout passe par le pare-feu** : nftables refuse tout sauf la matrice des flux ; Docker n'ajoute
  aucune règle (tous les services sont sur le réseau de l'hôte).
- **TLS entre serveurs** : une autorité interne, créée sur votre poste, signe le certificat du
  serveur Données (`data.latex.internal`) ; PostgreSQL, Redis et MinIO n'acceptent que TLS.

| Rôle               | IP (inventaire)              | Conteneurs                                      |
| ------------------ | ---------------------------- | ----------------------------------------------- |
| Application        | `APP_IP`                     | web, api, collab, Nginx (+ certbot, migrations) |
| Données            | `DATA_IP`                    | PostgreSQL 18, Redis 8, MinIO                   |
| Compilation 1 et 2 | `COMPILE1_IP`, `COMPILE2_IP` | worker + bacs à sable TeX Live (gVisor)         |

Dans ce document, `<admin>` est la valeur `ADMIN_USER` de l'inventaire et `<tag>` le commit dont
la CI a construit les images (étape 1.4). Les chemins sur les serveurs :

| Chemin                                                 | Contenu                                                |
| ------------------------------------------------------ | ------------------------------------------------------ |
| `/opt/integris/deploy`, `/opt/integris/docker/texlive` | le kit (lecture seule, root)                           |
| `/etc/integris-latex/`                                 | secrets et réglages du serveur (mode 600, root)        |
| `/srv/integris/`                                       | données (Données) et défis Let's Encrypt (Application) |

---

## 1. Sur votre poste d'administration

### 1.1 Prérequis

- Les 4 serveurs installés en Debian 13, joignables en SSH (root ou compte initial de
  l'hébergeur) depuis une adresse d'administration.
- DNS : enregistrements **A** `latex.integriscloud.com` et `latex-files.integriscloud.com` vers
  `APP_IP`. Vérification :

  ```sh
  dig +short latex.integriscloud.com latex-files.integriscloud.com
  ```

  Attendu : deux fois `APP_IP`.

- `openssl`, `git` et `ssh` sur le poste.
- Les résolveurs DNS et serveurs NTP de l'hébergeur : sur un serveur,
  `cat /etc/resolv.conf` et `chronyc sources` (ou demandez-les à l'hébergeur).

### 1.2 Inventaire et clés SSH

```sh
git clone <dépôt> integris-latex && cd integris-latex && git checkout <tag>
cp deploy/inventory.env.example deploy/inventory.env
cat ~/.ssh/id_ed25519.pub > deploy/authorized_keys   # une ligne par administrateur
"${EDITOR:-nano}" deploy/inventory.env
```

Remplissez chaque ligne (voir `deploy/env/REQUIRED-VALUES.md`). Ces deux fichiers ne sont
jamais commités (`deploy/.gitignore`).

### 1.3 Autorité de certification interne

```sh
deploy/ca/make-ca.sh <DATA_IP>             # ~/integris-latex-ca/ca.key et ca.crt
deploy/ca/issue-cert.sh <DATA_IP>          # data.key et data.crt pour data.latex.internal
```

Attendu : `data.crt: OK`, puis le sujet, `DNS:data.latex.internal, IP Address:<DATA_IP>` et la
date de fin (dans 825 jours). Gardez `~/integris-latex-ca/ca.key` **hors ligne** (clé USB
chiffrée) : elle ne va jamais sur un serveur.

### 1.4 Images

GitHub → Actions → **Images** → _Run workflow_ sur la branche à livrer (après une CI verte).
Attendu dans le résumé de l'exécution : trois images
`ghcr.io/<propriétaire>/integris-latex-{app,worker,tools}:<sha>`. `<tag>` est ce `<sha>`.
Créez un jeton GitHub (_fine-grained_ ou classique) limité à `read:packages` pour les serveurs.

Sans registre : voir 7.9.

### 1.5 Archive du kit

```sh
git archive --format=tar -o integris-kit.tar <tag> deploy docker/texlive
tar -rf integris-kit.tar deploy/inventory.env deploy/authorized_keys
gzip -f integris-kit.tar
```

Attendu : `integris-kit.tar.gz` (quelques centaines de Ko).

---

## 2. Durcissement des 4 serveurs

À faire sur **chaque** serveur ; l'ordre entre serveurs est libre. `<rôle>` vaut `data`,
`compile1`, `compile2` ou `app`. Gardez **deux** sessions SSH ouvertes pendant cette étape.

```sh
scp integris-kit.tar.gz root@<IP>:/root/
ssh -t root@<IP>
mkdir -p /opt/integris && tar -xzf /root/integris-kit.tar.gz -C /opt/integris && rm /root/integris-kit.tar.gz
chown -R root:root /opt/integris && chmod -R go-w /opt/integris
/opt/integris/deploy/common/harden.sh <rôle>
```

Le script s'arrête deux fois pour vous protéger :

1. **Avant de recharger SSH** : depuis un autre terminal, `ssh <admin>@<IP>` doit fonctionner
   par clé ; tapez `oui`. Avant cela, il vous fait choisir le mot de passe **sudo** de `<admin>`.
2. **Après le pare-feu** : ouvrez une **nouvelle** session `ssh <admin>@<IP>` depuis une adresse
   d'administration, puis tapez `oui` dans les 120 secondes. Sans réponse, les règles
   précédentes reviennent toutes seules.

Attendu à la fin : `Terminé`, et une liste de ports d'écoute qui ne contient que `22` (et rien
d'autre que `127.0.0.1` sur l'Application avant l'étape 5). Vérifications :

```sh
ssh root@<IP>                       # refusé : Permission denied (publickey)
ssh <admin>@<IP> 'sudo nft list ruleset | head -5; sudo fail2ban-client status sshd | tail -2'
ssh <admin>@<IP> 'docker info --format "{{.SecurityOptions}} {{json .Runtimes}}"'
```

Attendu : la table `inet integris`, fail2ban actif, et sur les serveurs de compilation `runsc`
dans les runtimes. À partir d'ici, toutes les commandes se font en `<admin>` avec `sudo`.

Connexion au registre (Application, Données, Compilation 1 et 2) :

```sh
sudo docker login ghcr.io -u <compte GitHub>     # collez le jeton read:packages
```

Attendu : `Login Succeeded`.

---

## 3. Serveur Données

### 3.1 Secrets et fichiers

```sh
sudo /opt/integris/deploy/secrets/gen-secrets.sh data
```

Attendu : `postgres.env`, `minio.env`, `redis.env`, `seed.env`, `backup.env`, `redis/…` et
`pg_hba.conf` écrits ; pour un dépôt sftp, une **clé publique** à ajouter dans `authorized_keys`
du compte de sauvegarde ; deux _bundles_ dans `/home/<admin>` ; enfin le **mot de passe des
sauvegardes**, à noter tout de suite dans votre gestionnaire de mots de passe.

Pour un dépôt S3 : `sudoedit /etc/integris-latex/backup.env` (clés `AWS_…`).

Récupérez les bundles sur votre poste (ils seront effacés après usage) :

```sh
scp <admin>@<DATA_IP>:'app.bundle.env compile.bundle.env' .
ssh <admin>@<DATA_IP> 'shred -u app.bundle.env compile.bundle.env'
```

### 3.2 Certificat

```sh
ssh <admin>@<DATA_IP> mkdir -p integris-tls
scp ~/integris-latex-ca/{ca.crt,data.crt,data.key} <admin>@<DATA_IP>:integris-tls/
ssh -t <admin>@<DATA_IP> sudo /opt/integris/deploy/ca/install-tls.sh data
```

Attendu : le sujet et `DNS:data.latex.internal` du certificat, puis « Certificats installés ».

### 3.3 Démarrage

```sh
sudo /opt/integris/deploy/ops/dc up -d
sleep 30; sudo /opt/integris/deploy/ops/dc ps
```

Attendu : `postgres`, `redis` et `minio` « Up … (healthy) ». Vérifications TLS :

```sh
openssl s_client -connect data.latex.internal:6379 -CAfile /etc/integris-latex/tls/ca.crt \
  -verify_return_error </dev/null 2>&1 | grep -E 'Verify return code'
openssl s_client -connect data.latex.internal:9000 -CAfile /etc/integris-latex/tls/ca.crt \
  -verify_return_error </dev/null 2>&1 | grep -E 'Verify return code'
openssl s_client -starttls postgres -connect data.latex.internal:5432 \
  -CAfile /etc/integris-latex/tls/ca.crt -verify_return_error </dev/null 2>&1 | grep -E 'Verify return code'
```

Attendu : trois fois `Verify return code: 0 (ok)`. Aucun port en clair n'est ouvert : Redis
n'écoute qu'en TLS (`port 0`), PostgreSQL refuse toute connexion sans TLS (`hostssl`).

### 3.4 MinIO : buckets et clés

```sh
sudo /opt/integris/deploy/data/minio/setup.sh
```

Attendu : `integris-api`, `integris-backup`, `integris-worker` « enabled », puis « MinIO prêt ».

---

## 4. Serveurs de compilation (1 puis 2)

Pour `compile1` (puis la même chose pour `compile2` avec `<COMPILE2_IP>`) :

```sh
scp compile.bundle.env <admin>@<COMPILE1_IP>:
ssh <admin>@<COMPILE1_IP> mkdir -p integris-tls
scp ~/integris-latex-ca/ca.crt <admin>@<COMPILE1_IP>:integris-tls/
ssh -t <admin>@<COMPILE1_IP>
sudo /opt/integris/deploy/secrets/gen-secrets.sh compile1 --bundle /home/<admin>/compile.bundle.env
sudo /opt/integris/deploy/ca/install-tls.sh compile1
sudo /opt/integris/deploy/compile/build-texlive.sh        # ~10 Go, 15 à 40 minutes
sudo /opt/integris/deploy/ops/update.sh <tag>
sudo /opt/integris/deploy/ops/dc logs --tail 5 worker
```

Attendu : `worker.env écrit` ; « OK : main.pdf produit dans le bac à sable gVisor » ;
« Version <tag> en place sur compile1 » ; dans les journaux, deux lignes
`worker connected to Redis` (files `compile` et `wizard-preview`).
Après `compile2`, effacez la copie du bundle sur votre poste : `shred -u compile.bundle.env`.

---

## 5. Serveur Application

### 5.1 Secrets

```sh
scp app.bundle.env <admin>@<APP_IP>: && shred -u app.bundle.env
ssh <admin>@<APP_IP> mkdir -p integris-tls
scp ~/integris-latex-ca/ca.crt <admin>@<APP_IP>:integris-tls/
ssh -t <admin>@<APP_IP>
sudo /opt/integris/deploy/secrets/gen-secrets.sh app --bundle /home/<admin>/app.bundle.env
sudo /opt/integris/deploy/ca/install-tls.sh app
sudoedit /etc/integris-latex/api.env       # chaque ligne __FILL_ME__ (env/REQUIRED-VALUES.md)
```

`BETA_MODE=closed` est déjà réglé : la bêta est fermée.

### 5.2 Certificats Let's Encrypt

```sh
sudo /opt/integris/deploy/app/init-certs.sh
```

Attendu : deux certificats obtenus (`Successfully received certificate`), « Configuration
complète (HTTP et HTTPS) », puis le minuteur `integris-certbot.timer` dans la liste.

### 5.3 Base de données, puis démarrage

```sh
sudo /opt/integris/deploy/ops/update.sh <tag>
```

Attendu : « Migrations de la base » (`All migrations have been successfully applied`),
redémarrage de `api`, `web`, `collab` (chacun `healthy`), puis la réponse de la vérification
publique, par exemple `{"status":"ok","database":true,"redis":true,"storage":true,"workers":2}`.

### 5.4 Données initiales et premier code d'invitation (serveur Données)

```sh
ssh -t <admin>@<DATA_IP>
sudo /opt/integris/deploy/data/seed.sh <tag>
sudo /opt/integris/deploy/data/first-invite.sh EQUIPE-INTEGRIS 5
```

Attendu : `Plans: 4 ensured.`, `Templates: … uploaded`, puis « Code d'invitation
EQUIPE-INTEGRIS créé (5 utilisations) ». Les aperçus de la galerie se fabriquent ensuite tout
seuls sur les serveurs de compilation (quelques minutes).

### 5.5 Sauvegardes automatiques (serveur Données)

```sh
sudo install -m 0644 /opt/integris/deploy/backup/integris-backup.{service,timer} /etc/systemd/system/
sudo systemctl daemon-reload && sudo systemctl enable --now integris-backup.timer
sudo /opt/integris/deploy/backup/backup.sh
```

Attendu : dump PostgreSQL, miroir MinIO, `snapshot … saved`, rétention, contrôle, puis
« Sauvegarde terminée ». `https://latex.integriscloud.com/api/health/backup` répond alors
`{"status":"ok",…}`.

### 5.6 Premier super-administrateur

1. Inscrivez-vous sur `https://latex.integriscloud.com/fr/signup` avec le code
   `EQUIPE-INTEGRIS`.
2. Sur le serveur Application :

   ```sh
   sudo /opt/integris/deploy/ops/dc run --rm superadmin grant <téléphone> --reason "Mise en production"
   ```

   Attendu : le rôle accordé, écrit au journal d'audit. Le back-office (`/fr/admin`) gère
   ensuite les **codes d'invitation** et les **signalements**.

---

## 6. Supervision

Suivez `deploy/monitoring/uptime-kuma.md` sur la machine de supervision (hors des 4 serveurs).

## 7. Vérifications finales (dans l'ordre)

| Vérification          | Commande                                                                                                   | Attendu                                                                                                                 |
| --------------------- | ---------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| En-têtes du site      | `curl -sI https://latex.integriscloud.com/fr`                                                              | 200, `strict-transport-security`, `content-security-policy`, `x-content-type-options: nosniff`, `x-frame-options: DENY` |
| Redirection HTTP      | `curl -sI http://latex.integriscloud.com/fr`                                                               | 301 vers `https://`                                                                                                     |
| Domaine des fichiers  | `curl -sI https://latex-files.integriscloud.com/`                                                          | 404, `x-robots-tag`, aucun `set-cookie`                                                                                 |
| Documentation OpenAPI | `curl -sI https://latex.integriscloud.com/api/docs`                                                        | 404                                                                                                                     |
| Webhook LigdiCash     | `curl -s -o /dev/null -w '%{http_code}\n' https://latex.integriscloud.com/api/payments/ligdicash/callback` | 403 (GET refusé ; LigdiCash envoie un POST)                                                                             |
| Santé                 | `curl -s https://latex.integriscloud.com/api/health/ready`                                                 | `"status":"ok"`, `"workers":2`                                                                                          |
| Ports exposés         | depuis un poste hors liste d'administration : `nc -zv <DATA_IP> 5432` ; `nc -zv <APP_IP> 22`               | délai dépassé (rien ne répond)                                                                                          |
| Bêta fermée           | ouvrir `/fr/signup` dans un navigateur                                                                     | champ « Code d'invitation », bandeau « Version bêta »                                                                   |
| Compilation           | créer un projet, compiler                                                                                  | PDF affiché, servi par `latex-files.integriscloud.com`                                                                  |
| Restauration          | 8.4                                                                                                        | `Test de restauration : OK`                                                                                             |

`sudo /opt/integris/deploy/ops/status.sh` résume l'état de chaque serveur (version, conteneurs,
disque, pare-feu, et santé publique ou dernières sauvegardes selon le rôle).

---

## 8. Opérations courantes

### 8.1 Mettre à jour (interruption de quelques secondes)

Les migrations d'une version ne font qu'**ajouter** (colonnes, tables) : la version en cours
fonctionne sur le nouveau schéma, et un retour arrière ne touche pas la base. Une suppression
de colonne attend la version suivante.

1. Construisez les images du nouveau commit (1.4) → `<tag>`. Si le kit a changé, refaites
   l'archive (1.5) et réinstallez-la sur chaque serveur :
   `sudo tar -xzf integris-kit.tar.gz -C /opt/integris`.
2. Données : `sudo /opt/integris/deploy/backup/backup.sh --db-only` → « Sauvegarde terminée ».
3. Compilation 1, puis 2 : `sudo /opt/integris/deploy/ops/update.sh <tag>` → chaque worker finit
   ses compilations en cours (jusqu'à 10 minutes) avant de s'arrêter ; les jobs en attente
   restent dans la file.
4. Application : `sudo /opt/integris/deploy/ops/update.sh <tag>` → migrations, puis `api`,
   `web`, `collab` l'un après l'autre (environ 2 secondes de page de maintenance pour chacun ;
   l'éditeur se reconnecte seul).
5. Si le kit a changé `data/compose.yml` : Données, `sudo /opt/integris/deploy/ops/update.sh <tag>`.

### 8.2 Revenir en arrière

Dans l'ordre inverse : Application, puis Compilation 1 et 2.

```sh
sudo /opt/integris/deploy/ops/rollback.sh          # version précédente (IMAGE_TAG_PREVIOUS)
sudo /opt/integris/deploy/ops/rollback.sh <tag>    # ou une version précise
```

Attendu : « Version <tag> en place », sans migration. En dernier recours seulement, restaurer la
base (8.5).

### 8.3 Sauvegardes

- Automatiques chaque nuit à 02:30 UTC (7 quotidiennes, 4 hebdomadaires, 3 mensuelles).
- État : `sudo journalctl -u integris-backup -n 30` sur Données ; la sonde « Sauvegarde de la
  nuit » d'Uptime Kuma passe au rouge après 26 heures sans succès.
- Liste : `sudo bash -c 'set -a; . /etc/integris-latex/backup.env; restic snapshots'` (pour sftp,
  ajoutez `-o "sftp.command=ssh -i /root/.ssh/integris-backup <hôte> -s sftp"`).

### 8.4 Tester la restauration (chaque mois)

```sh
sudo /opt/integris/deploy/backup/restore-test.sh
```

Le dernier instantané est restauré dans `/srv/integris/restore-test`, la base chargée dans un
PostgreSQL jetable **sans réseau**, puis comparée à la production. Attendu : les deux lignes de
comptes (utilisateurs, projets, paiements, audit) presque identiques, le nombre d'objets par
bucket, puis `Test de restauration : OK`, consigné dans `/var/log/integris-restore-tests.log`.
Il faut au moins la taille de la sauvegarde en espace libre.

### 8.5 Restaurer la production (dernier recours)

À décider avant d'agir : tout ce qui a été écrit depuis l'instantané est perdu. Pour un dépôt
sftp, ajoutez à chaque commande `restic` l'option
`-o "sftp.command=ssh -i /root/.ssh/integris-backup <hôte> -s sftp"`.

Sur **Application** : arrêter ce qui écrit.

```sh
sudo /opt/integris/deploy/ops/dc stop api collab web
```

Sur **Données** : restaurer l'instantané choisi (`restic snapshots`), la base puis les fichiers.

```sh
sudo bash -c 'set -a; . /etc/integris-latex/backup.env; restic restore <id> --target /srv/integris/restore'
R=/srv/integris/restore/srv/integris/backup/staging
DC=/opt/integris/deploy/ops/dc
sudo $DC exec -T -u postgres postgres dropdb integris_latex
sudo $DC exec -T -u postgres postgres createdb -O integris_owner integris_latex
sudo cat $R/db/integris_latex.dump | sudo $DC exec -T -u postgres postgres pg_restore -d integris_latex --exit-on-error
# Le miroir des fichiers revient dans le dossier monté en /backup du conteneur MinIO.
sudo cp -a $R/minio/. /srv/integris/backup/staging/minio/
sudo chown -R 65532:65532 /srv/integris/backup/staging/minio
sudo $DC exec -T minio bash -c 'mc alias set local https://data.latex.internal:9000 "$MINIO_ROOT_USER" "$MINIO_ROOT_PASSWORD" >/dev/null
  for b in /backup/*/; do mc mirror --overwrite "$b" "local/$(basename "$b")"; done'
sudo rm -rf /srv/integris/restore
```

Attendu : aucune erreur de `pg_restore`, puis une ligne par fichier copié par `mc mirror`.

Sur **Application** : redémarrer la version en place.

```sh
sudo /opt/integris/deploy/ops/update.sh "$(sudo sed -n 's/^IMAGE_TAG=//p' /etc/integris-latex/release.env)" --no-migrate
```

### 8.6 Renouveler le certificat interne (avant sa date de fin, 825 jours)

Sur le poste : `deploy/ca/issue-cert.sh <DATA_IP>`, puis 3.2, puis sur Données
`sudo /opt/integris/deploy/ops/dc restart` (quelques secondes d'interruption). La CA (10 ans)
reste la même : rien à changer sur les autres serveurs.

### 8.7 Mises à jour du système

Les correctifs de sécurité s'installent seuls chaque nuit, **sans redémarrage**. Quand un noyau
ou une bibliothèque l'exige (`sudo needrestart -b`, ou le fichier `/var/run/reboot-required`),
redémarrez un serveur à la fois, la nuit : Compilation 1, Compilation 2, puis Données et
Application ensemble (interruption de quelques minutes, annoncée aux utilisateurs). Les
conteneurs repartent seuls (`restart: unless-stopped`).

### 8.8 Ajouter une adresse d'administration

Modifiez `ADMIN_IPS` dans `inventory.env`, réinstallez le kit, puis sur chaque serveur
`sudo /opt/integris/deploy/common/harden.sh <rôle>` (mêmes confirmations qu'en 2).

### 8.9 Sans registre (secours)

Sur l'Application, avec un clone du dépôt (clé de déploiement en lecture) :

```sh
sudo git clone <dépôt> /opt/integris-src
sudo /opt/integris/deploy/ops/update.sh <tag> --build /opt/integris-src
```

Pour les serveurs de compilation, construisez l'image `worker` sur l'Application et
transférez-la par votre poste :

```sh
sudo docker build --network host -f /opt/integris-src/deploy/docker/app.Dockerfile --target worker \
  -t <IMAGE_REPO>-worker:<tag> /opt/integris-src
sudo docker save <IMAGE_REPO>-worker:<tag> | gzip > worker.tar.gz      # puis scp via le poste
sudo docker load -i worker.tar.gz                                       # sur Compilation 1 et 2
```

puis `sudo /opt/integris/deploy/ops/update.sh <tag>` y trouve l'image déjà présente (le
`pull` échoue sans registre : lancez `sudo /opt/integris/deploy/ops/dc up -d worker`).

### 8.10 Divers

- **Journaux** : `sudo /opt/integris/deploy/ops/dc logs -f --tail 100 api` (pino JSON). Nginx
  n'écrit jamais les jetons des liens (`/pdf/…`, `/p/…`) ni les paramètres d'URL.
- **Console MinIO** : `ssh -L 9001:127.0.0.1:9001 <admin>@<DATA_IP>`, puis https://127.0.0.1:9001
  (certificat interne), compte `integris-root` (`/etc/integris-latex/minio.env`).
- **Sortir de la bêta** : `BETA_MODE=off` dans `/etc/integris-latex/api.env`, puis
  `sudo /opt/integris/deploy/ops/dc up -d api`.
- **Pages légales** : les passages « À COMPLÉTER » sont dans `apps/web/messages/{fr,en}.json`
  (namespace `Legal`) ; la version définitive se livre comme une mise à jour.
