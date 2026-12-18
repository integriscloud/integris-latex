# Mise en production d'Integris LaTeX (bêta fermée)

Ce kit met en ligne `latex.integriscloud.com` sur les quatre serveurs Debian 13 de
docs/spec.md (« Technique, sécurité et déploiement », « Réseau et pare-feu »). Vous le lancez
vous-même, serveur par serveur, dans l'ordre ci-dessous. Chaque commande est prête à coller ;
le résultat attendu suit.

- **Aucun secret dans le dépôt.** Les mots de passe et clés sont générés sur les serveurs
  (`scripts/gen-secrets.sh`) ; vous ne fournissez que les valeurs de `env/REQUIRED-VALUES.md`.
- **Tout passe par le pare-feu** : nftables refuse tout sauf la matrice des flux, et c'est le seul
  filtre. Docker n'ajoute aucune règle et ne route rien (`"iptables": false`,
  `"ip-forward": false`, chaîne `forward` en `drop`) : tous les services sont en `network_mode:
host`, les bacs à sable de compilation en `none`, aucun port publié. Sur l'Application, web, api
  et collab n'écoutent que sur `127.0.0.1`, Nginx seul sur 80/443 ; sur Données, PostgreSQL, Redis
  et MinIO n'écoutent que sur 172.16.0.221. `harden.sh` le teste dès le dry-run (`TEST
services`), et `ops/status.sh` contrôle les ports réellement ouverts.
- **Adresses publiques et privées** : l'hébergeur traduit chaque adresse publique
  (`*_PUBLIC_IP`, utilisée par le DNS et par votre SSH) vers l'adresse privée de la machine
  (`APP_IP`…, en 172.16.0.0/16). Les serveurs se parlent par leurs adresses privées. Ce réseau
  privé est partagé avec d'autres machines : il n'est **pas** de confiance. Seules les 4 adresses
  y passent, sur les ports de leur rôle.
- **TLS entre serveurs** : une autorité interne, créée sur votre poste, signe le certificat du
  serveur Données (`data.latex.internal`, son adresse privée) ; PostgreSQL, Redis et MinIO
  n'acceptent que TLS, avec mot de passe, et n'écoutent que sur cette adresse privée.

| Rôle          | Adresse publique → privée     | Machine                          | Conteneurs                                      |
| ------------- | ----------------------------- | -------------------------------- | ----------------------------------------------- |
| Application   | 102.204.24.220 → 172.16.0.220 | 4 CPU, 7,8 Go, 201 Go, swap 2 Go | web, api, collab, Nginx (+ certbot, migrations) |
| Données       | 102.204.24.221 → 172.16.0.221 | 4 CPU, 3,8 Go, 323 Go, swap 4 Go | PostgreSQL 18, Redis 8, MinIO                   |
| Compilation 1 | 102.204.24.222 → 172.16.0.222 | 8 CPU, 7,8 Go, 59 Go, swap 2 Go  | worker + bacs à sable TeX Live (gVisor)         |
| Compilation 2 | 102.204.24.223 → 172.16.0.223 | 8 CPU, 7,8 Go, 59 Go, swap 2 Go  | worker + bacs à sable TeX Live (gVisor)         |

Les 4 machines sont en Debian 13, avec le compte `debian` (sudo sans mot de passe), à l'heure
UTC. Les flux : SSH depuis `ADMIN_IPS` seulement (102.180.94.121) ; 80 et 443 sur l'Application
seulement ; Application → Données sur 5432, 6379 et 9000 ; Compilation → Données sur 6379 et
9000 ; rien d'autre, ni depuis Internet ni depuis le réseau privé.

**latex-dev** (102.204.24.224 → 172.16.0.224), le serveur de développement où tourne Claude Code,
est dans le même réseau privé partagé. Il ne joint pas les adresses publiques de la production
(pas de retour NAT, « hairpin ») ; elle-même ne joint pas la sienne. Pour la bêta, il porte
l'espace de sauvegarde et Uptime Kuma, tous deux par son adresse **privée** :

- **Les 4 serveurs → latex-dev 8443** : la sauvegarde de chaque nuit (serveur REST restic en ajout
  seul, certificat auto-signé épinglé). Leur seule sortie vers latex-dev.
- **latex-dev → Application 443** : Uptime Kuma, sur le port public du site. Sa seule entrée en
  production.
- **Isolement** : les 4 pare-feu refusent toute connexion nouvelle venant de latex-dev
  (`ISOLATED_IPS`), avant toute autre règle, sauf ce 443 de l'Application. Seules les réponses
  aux connexions ouvertes par le serveur lui-même (sa sauvegarde) reviennent. latex-dev ne
  touche jamais la production : ni SSH, ni base, ni ping.

Dans ce document, `<admin>` est la valeur `ADMIN_USER` de l'inventaire (`debian`), `<tag>` le
commit dont la CI a construit les images (étape 1.4). Pour SSH et `scp` depuis votre poste,
utilisez l'adresse **publique** (`<APP_PUBLIC_IP>`…) ; l'inventaire et les certificats
utilisent les adresses **privées**. Les chemins sur les serveurs :

| Chemin                                                 | Contenu                                                                                                                               |
| ------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------- |
| `/opt/integris/deploy`, `/opt/integris/docker/texlive` | le kit (root, non modifiable par les autres comptes)                                                                                  |
| `/opt/integris/deploy/secrets/`                        | secrets et réglages générés sur le serveur (dossier 700, fichiers 600, root) ; jamais dans le dépôt, qui n'en contient que `.gitkeep` |
| `/srv/integris/`                                       | données (Données) et défis Let's Encrypt (Application)                                                                                |

---

## 1. Sur votre poste d'administration

### 1.1 Prérequis

- Les 4 serveurs installés en Debian 13, joignables en SSH avec le compte `debian` (mot de
  passe pour l'instant) depuis une adresse d'administration.
- DNS : enregistrements **A** `latex.integriscloud.com` et `latex-files.integriscloud.com` vers
  `APP_PUBLIC_IP` (102.204.24.220). Vérification :

  ```sh
  dig +short latex.integriscloud.com latex-files.integriscloud.com
  ```

  Attendu : deux fois `102.204.24.220`.

- `openssl`, `git` et `ssh` sur le poste.
- Résolveurs DNS et serveurs NTP, relevés sur app-latex le 1er décembre 2026 et valables pour
  les 4 serveurs : DNS `172.16.0.28` et `8.8.8.8`, NTP `0.debian.pool.ntp.org` et
  `1.debian.pool.ntp.org` (déjà dans l'inventaire). Pour les relire : `resolvectl dns` et
  `timedatectl show-timesync -p ServerName`.

### 1.2 Inventaire et clés SSH

```sh
git clone <dépôt> integris-latex && cd integris-latex && git checkout <tag>
cp deploy/inventory.env.example deploy/inventory.env
"${EDITOR:-nano}" deploy/inventory.env
```

Les adresses, le réseau privé, `ADMIN_IPS=102.180.94.121`, `ADMIN_USER=debian` et
`SSH_PASSWORD_LOGIN=yes`, `DNS_SERVERS` et `NTP_SERVERS` sont déjà remplis ; complétez
`LETSENCRYPT_EMAIL` et `IMAGE_REPO` (pas nécessaires au durcissement) ; `ISOLATED_IPS`, `BACKUP_HOST_IP` (latex-dev, adresse privée) et `BACKUP_PORT` sont remplis ; `BACKUP_CERT_SHA256` est rempli (certificat de l'espace de sauvegarde fait le 3 décembre 2026, 3.5 ; voir `deploy/env/REQUIRED-VALUES.md`).

Pour le passage à la clé (2.3, facultatif maintenant, recommandé), créez la clé et sa partie
publique dans le kit :

```sh
ssh-keygen -t ed25519 -f ~/.ssh/id_ed25519_integris_prod -C integris-prod   # avec une phrase de passe
cat ~/.ssh/id_ed25519_integris_prod.pub > deploy/authorized_keys
```

`inventory.env` et `authorized_keys` ne sont jamais commités (`deploy/.gitignore`).

### 1.3 Autorité de certification interne

Rien à faire sur le poste. L'autorité interne est créée **sur data-latex** par
`data/setup-data.sh` (3.1) : une autorité éphémère, limitée par ses contraintes de nom à
`data.latex.internal` et 172.16.0.221, signe le certificat de PostgreSQL, Redis et MinIO
(825 jours), puis **sa clé est détruite** (elle n'a existé qu'en mémoire, dans `/run`). Personne
ne peut donc signer un autre certificat, ni ici ni ailleurs. Son certificat public part vers
app-latex et les workers dans les bundles chiffrés. L'espace de sauvegarde n'en dépend pas : il a
son propre certificat, auto-signé et épinglé (3.5).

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

### 2.1 Lancer le durcissement

À faire sur **chaque** serveur ; l'ordre entre serveurs est libre. `<rôle>` vaut `data`,
`compile1`, `compile2` ou `app`, et `<IP publique>` l'adresse publique du serveur. Gardez
**deux** sessions SSH ouvertes pendant cette étape, toutes deux depuis 102.180.94.121.

```sh
scp integris-kit.tar.gz debian@<IP publique>:
ssh -t debian@<IP publique>
sudo mkdir -p /opt/integris && sudo tar -xzf integris-kit.tar.gz -C /opt/integris --no-same-owner --exclude=deploy/secrets && rm integris-kit.tar.gz
sudo find /opt/integris -path /opt/integris/deploy/secrets -prune -o -exec chown root:root {} + && sudo find /opt/integris -path /opt/integris/deploy/secrets -prune -o -exec chmod go-w {} + && sudo install -d -m 0700 -o root -g root /opt/integris/deploy/secrets
sudo /opt/integris/deploy/common/harden.sh <rôle> --dry-run | less   # ce qui sera écrit, sans rien changer
sudo /opt/integris/deploy/common/harden.sh <rôle>
```

L'extraction et les droits du kit **ne touchent jamais** à `/opt/integris/deploy/secrets` : `tar`
l'exclut, `chown` et `chmod` le sautent (`-prune`), et seul le dossier lui-même est remis en
`0700` root. Ses fichiers gardent les propriétaires que les conteneurs attendent (999 pour
PostgreSQL et Redis, 65532 pour MinIO, `common/lib.sh` `secure_secrets`). Utilisez toujours ces
deux lignes pour installer une nouvelle version du kit.

Le script affiche d'abord ce qu'il va faire et attend `oui`. Il refuse de démarrer si le nom de la machine (`hostname`) ou son adresse privée ne sont pas ceux du rôle dans l'inventaire (`*_HOSTNAME`, `*_IP`), si elle porte une adresse de `ISOLATED_IPS` (latex-dev), ou, hors `--dry-run`, s'il tourne dans un conteneur, qui partage le noyau de son hôte. Puis il s'arrête deux fois
pour vous protéger :

1. **Après le rechargement de SSH** : depuis un autre terminal, `ssh debian@<IP publique>` doit
   ouvrir une session (mot de passe tant que `SSH_PASSWORD_LOGIN=yes`) ; tapez `oui`. Sinon, la
   configuration SSH d'avant est remise : tout de suite si vous répondez autre chose, ou au bout
   de 2 minutes par un minuteur systemd si vous ne répondez pas ou si votre session tombe. Le fichier `/etc/ssh/sshd_config.d/05-integris-acces.conf`
   (posé à la main avant le kit : `AllowUsers debian@102.180.94.121`, `PermitRootLogin no`,
   `MaxAuthTries 3`, `LoginGraceTime 20`) est réécrit avec les mêmes règles, tirées de
   `ADMIN_USER` et `ADMIN_IPS`, et n'est **jamais supprimé** : en cas de refus, il est remis tel
   qu'il était. Le reste des réglages SSH va dans `10-integris.conf`.
2. **Avant et après le pare-feu** : il teste d'abord les règles produites (aussi avec
   `--dry-run`, lignes `TEST`) : latex-dev refusé juste après les réponses, avant SSH et les
   ports du rôle, avec le seul 443 de l'Application en exception ; sortie vers la sauvegarde
   (172.16.0.224:8443) avant le refus du réseau privé. Il vérifie ensuite la syntaxe (`nft -c`) et qu'au moins une
   session SSH ouverte vient de `ADMIN_IPS` ; sinon il s'arrête **sans rien appliquer** (c'est le
   cas si l'hébergeur masquait votre adresse). Après application, ouvrez une **nouvelle** session
   `ssh debian@<IP publique>`, puis tapez `oui`. Sans réponse, ou si votre session tombe, les
   règles d'avant reviennent toutes seules **au bout de 2 minutes** (un minuteur systemd, armé
   avant l'application, indépendant de votre session). Sur un serveur sans pare-feu, « les règles
   d'avant » veut dire aucune règle : tout redevient ouvert, comme avant. Si les règles d'avant
   ne peuvent pas être rechargées telles quelles (règles écrites par iptables-nft, annoncées par
   une ligne `ATTENTION` avant l'application), le pare-feu est vidé à la place : jamais les
   nouvelles règles sans confirmation.

Il installe aussi : un swap de **4 Go** sur Données et **2 Go** ailleurs (`/swapfile`,
`vm.swappiness = 10`), systemd-resolved **sans LLMNR ni MulticastDNS** (ports 5355 et 5353
fermés), fail2ban sur SSH (3 échecs → bannissement d'une heure, de plus en plus long en cas de
récidive, jamais pour `ADMIN_IPS`), et le nettoyage hebdomadaire de Docker (8.11).

### 2.2 Vérifications

Attendu à la fin : `Terminé`, et une liste de ports d'écoute qui ne contient que `22` (et rien
d'autre que `127.0.0.1` sur l'Application avant l'étape 5). Depuis votre poste :

```sh
ssh root@<IP publique>                # refusé : Permission denied
ssh debian@<IP publique> 'sudo nft list ruleset | head -5; sudo fail2ban-client status sshd | tail -2'
ssh debian@<IP publique> 'sudo swapon --show; sysctl vm.swappiness; resolvectl status | grep -E "LLMNR|MulticastDNS"; sudo ss -lunp | grep -cE ":(5353|5355)\b"'
ssh debian@<IP publique> 'docker info --format "{{.SecurityOptions}} {{json .Runtimes}}"; systemctl list-timers integris-docker-cleanup.timer --no-pager | sed -n 2p'
```

Isolement de latex-dev, sur chaque serveur (à lancer de temps en temps : le compteur doit rester à 0,
ou presque) :

```sh
ssh debian@<IP publique> 'sudo nft list set inet integris isolated; sudo nft list chain inet integris input | grep -A1 "@isolated jump"; sudo nft list chain inet integris role_isolated'
```

Attendu : `elements = { 172.16.0.224 }` ; `ip saddr @isolated counter packets … drop` juste après
le saut ; `role_isolated` vide, sauf `tcp dport 443 accept` sur l'Application. Ne le testez **pas**
depuis latex-dev : il ne doit jamais ouvrir de connexion vers la production.

Attendu : la table `inet integris`, fail2ban actif ; `/swapfile` de 4G (Données) ou 2G,
`vm.swappiness = 10` ; `-LLMNR -mDNS` et `0` port 5353/5355 ; sur les serveurs de compilation
`runsc` dans les runtimes ; le minuteur de nettoyage. À partir d'ici, toutes les commandes se
font en `debian` avec `sudo`.

### 2.3 Passer SSH à la clé (facultatif, recommandé)

Tant que le mot de passe est accepté, seuls le pare-feu (102.180.94.121) et fail2ban protègent
SSH, et le compte `debian` a sudo sans mot de passe : quiconque obtient ce mot de passe depuis
votre adresse est root. Passez à la clé dès que possible, un serveur à la fois :

1. Sur le poste : la clé de 1.2 dans `deploy/authorized_keys`, puis l'archive du kit (1.5) et sa
   réinstallation sur le serveur (comme en 2.1, sans relancer `harden.sh`).
2. Sur le serveur, depuis une session ouverte de 102.180.94.121 :

   ```sh
   sudo /opt/integris/deploy/common/ssh-key-only.sh
   ```

   Il affiche ce qu'il va faire, installe la clé, vous fait vérifier depuis un autre terminal
   que `ssh -i ~/.ssh/id_ed25519_integris_prod -o PasswordAuthentication=no debian@<IP publique> true`
   passe, puis refuse les mots de passe. Une **nouvelle** session par clé doit confirmer avant
   2 minutes, sinon les mots de passe sont de nouveau acceptés.

3. Attendu : « SSH en clé seulement ». `ssh -o PubkeyAuthentication=no debian@<IP publique>`
   est refusé (`Permission denied (publickey)`). Mettez `SSH_PASSWORD_LOGIN=no` dans
   l'`inventory.env` de votre poste (le script l'a fait sur le serveur) : un `harden.sh` relancé
   garde la clé seule.

Connexion au registre (Application, Données, Compilation 1 et 2) :

```sh
sudo docker login ghcr.io -u <compte GitHub>     # collez le jeton read:packages
```

Attendu : `Login Succeeded`.

---

## 3. Serveur Données

### 3.1 Certificat, secrets et démarrage (`deploy/ETAPE-6-data-services.md`)

```sh
sudo /opt/integris/deploy/data/setup-data.sh --dry-run   # tests du kit et plan, rien ne change
sudo /opt/integris/deploy/data/setup-data.sh             # « oui », puis la phrase de passe deux fois
```

Dans l'ordre, sur data-latex :

1. **Certificat interne** : autorité éphémère, certificat de `data.latex.internal` et
   172.16.0.221, clé de l'autorité détruite (1.3).
2. **Secrets, générés ici** (`scripts/gen-secrets.sh data`) : mots de passe PostgreSQL
   (`postgres`, `integris_owner`, `integris_app`), un utilisateur Redis par service (`health`,
   `api`, `worker`, `collab` ; `default` coupé), une clé MinIO par service (`integris-api`,
   `integris-worker`, `integris-backup`) et le compte root de MinIO. Fichiers root 600 dans
   `/opt/integris/deploy/secrets`. **Rien n'est affiché**, jamais.
3. **Bundles chiffrés** pour les autres serveurs, dans `/home/debian` : `app.bundle.gpg` (comptes
   `integris_app`, `integris_owner`, Redis `api` et `collab`, clé MinIO `integris-api`) et
   `compile.bundle.gpg` (Redis `worker`, clé MinIO `integris-worker`), chacun avec le certificat
   de l'autorité. Ils sont chiffrés (gpg symétrique, AES-256) avec une **phrase de passe que vous
   tapez** (`read -s`, deux fois, jamais affichée ni écrite ; gardez-la dans votre gestionnaire de
   mots de passe). Seuls leurs SHA-256 sont affichés.
4. **PostgreSQL, Redis et MinIO** (images épinglées par empreinte), en réseau hôte, sur
   172.16.0.221 seulement.
5. **MinIO** : buckets (aucun public), politiques et clés (`data/minio/setup.sh`).
6. **Tests** : ports d'écoute (172.16.0.221 seulement ; pour MinIO, en plus, la boucle locale que
   MinIO ajoute toujours sur 9000, jamais 0.0.0.0), droits des secrets (dossiers 0700, fichiers
   0600, groupe root, propriétaire root ou l'utilisateur du conteneur), TLS vérifié par
   l'autorité, refus sans TLS, plafonds de mémoire.

`setup-data.sh --verify-only` refait seulement ces tests, sans rien modifier ni redémarrer.
Chaque test se termine de lui-même en moins de 15 secondes, même si un service ne répond jamais.

Relancer `setup-data.sh` ne régénère rien (secrets, certificat, bundles) : il corrige les droits
s'il le faut (et redémarre alors les services pour prouver qu'ils démarrent avec), puis refait les
tests.

### 3.2 Transport des bundles (par votre poste, jamais par latex-dev)

Les serveurs ne se parlent pas en SSH, et latex-dev ne voit jamais un secret. Chaque bundle passe
par votre PC, **chiffré**, avec son SHA-256 vérifié aux trois bouts :

```sh
scp prod2:app.bundle.gpg .            # data-latex → PC
sha256sum app.bundle.gpg              # le même SHA-256 que celui affiché par setup-data.sh
scp app.bundle.gpg prod1:             # PC → app-latex
ssh prod1 'sha256sum app.bundle.gpg'  # encore le même
rm app.bundle.gpg                     # rien ne reste sur le PC (le fichier est chiffré de toute façon)
```

De même pour `compile.bundle.gpg` vers `prod3` et `prod4`. Sur le serveur de destination,
`gen-secrets.sh <rôle> --bundle /home/debian/<…>.bundle.gpg` demande la phrase de passe
(`read -s`), déchiffre en mémoire, écrit les fichiers du rôle (root 600) et le certificat de
l'autorité, puis **efface le bundle**. Une phrase de passe fausse ne laisse rien d'écrit. Sur
data-latex, effacez les bundles une fois les trois serveurs servis :
`sudo shred -u /home/debian/app.bundle.gpg /home/debian/compile.bundle.gpg`
(`gen-secrets.sh data --bundles` les refait au besoin, avec les mêmes secrets).

Avant cela, `app/check-data-access.sh` vérifie depuis app-latex, avec le bundle, chaque compte
contre data-latex (bon mot de passe accepté, mauvais refusé, droits limités), sans rien
installer (`deploy/ETAPE-6-data-services.md`).

### 3.3 Mémoire

Les plafonds sont fixés dans `data/compose.yml` : PostgreSQL 1,4 Go (`shared_buffers` 384 Mo),
Redis 640 Mo (données plafonnées à 384 Mo) et MinIO 1 Go (`GOMEMLIMIT` 800 Mio), soit 3 Go sur
3,8 Go. Le reste va au système et aux sauvegardes, avec 4 Go de swap en secours.
`setup-data.sh` vérifie les plafonds appliqués :

```sh
sudo docker stats --no-stream --format 'table {{.Name}}\t{{.MemUsage}}'
```

### 3.4 Données initiales

Elles viennent avec la mise en place de l'Application (5.4). Le serveur n'accepte aucune
connexion en clair : Redis n'a pas de port en clair (`port 0`), PostgreSQL refuse tout ce qui
n'est pas `hostssl` (« no encryption »).

### 3.5 Espace de sauvegarde (latex-dev, provisoire)

> **Provisoire.** Pour la bêta, les sauvegardes vont sur **latex-dev** (172.16.0.224, son adresse privée), la
> seule machine hors des 4 serveurs, qui porte aussi la supervision et le développement. Une
> panne ou une compromission de latex-dev ne touche pas la production, mais une panne de
> l'hébergeur peut toucher les 5 machines à la fois. **Avant la fin de la bêta, déplacez les
> sauvegardes vers un stockage séparé** (autre hébergeur ou autre site) : même serveur REST en
> ajout seul ou stockage objet, `BACKUP_HOST_IP`, `BACKUP_PORT`, `ISOLATED_IPS` et le
> certificat épinglé à changer (8.6), puis `harden.sh` et `setup.sh --reset` sur chaque serveur.

**Pas à pas** : `deploy/ETAPE-9-sauvegardes.md`. Sur latex-dev, lancés par vous depuis le dépôt :
`backup/storage/install.sh` (serveurs REST, certificat, contrôle de fraîcheur ; `--check` en
lecture seule), `add-account.sh` (lignes des serveurs, compte de la rétention),
`firewall-8443.sh` (une seule règle ajoutée au pare-feu de latex-dev, minuteur de retour arrière).
Sur chaque serveur : `backup/pin-cert.sh` (certificat et empreinte épinglés), `setup.sh`,
`backup.sh`, `restore-test.sh`. Les commandes ci-dessous en sont le détail.

Principe :

- **Chiffré avant de partir.** Chaque serveur chiffre ses sauvegardes avec le mot de passe
  restic que **vous** saisissez sur ce serveur (`setup.sh`) et gardez dans votre gestionnaire
  de mots de passe. Il n'est jamais stocké sur latex-dev ni dans le dépôt. latex-dev ne reçoit
  que des données chiffrées.
- **Ajout seul.** Le serveur REST n'accepte des serveurs que l'ajout et la lecture : un serveur
  compromis ne peut ni effacer ni modifier une sauvegarde. Chaque serveur a son compte et son
  dépôt : `integris-data`, `integris-app`, `integris-compile1`, `integris-compile2`.
- **Contenu.**
  - **Données** : dump PostgreSQL compressé (`pg_dump` format custom) et rôles, miroir des
    fichiers MinIO, réglages.
  - **Les autres** : leurs réglages (secrets du kit, inventaire, pare-feu, SSH, fail2ban, Docker ;
    Let's Encrypt sur l'Application).
  - Chaque nuit, à quelques minutes d'écart : Données 02:30 UTC, Application 02:35,
    Compilation 1 02:40, Compilation 2 02:45.
- **Rétention.**
  - Règle : 7 quotidiennes, 4 hebdomadaires, 6 mensuelles.
  - Elle demande le mot de passe restic, et les serveurs n'ont pas le droit de supprimer. Elle se
    lance donc **depuis votre poste**, chaque semaine (8.3), à travers un tunnel SSH vers un
    second serveur REST de latex-dev qui n'écoute que sur sa boucle locale.

**Sur latex-dev** (une seule fois). Le port 443 y est déjà pris par Nginx : le serveur REST
écoute sur **8443**, sur l'adresse **privée** de latex-dev seulement (172.16.0.224) : les
serveurs ne joignent pas son adresse publique. Il tourne sur le réseau de l'hôte, ce qui laisse
le pare-feu de latex-dev décider. Un port publié par Docker passerait outre ce pare-feu.

Le certificat TLS est **auto-signé**, fait sur latex-dev, et sa clé n'en sort jamais. Les 4
serveurs l'**épinglent** : restic ne fait confiance qu'à ce certificat-là (`--cacert`, par
`RESTIC_CACERT`), et chaque sauvegarde vérifie d'abord son empreinte SHA-256
(`BACKUP_CERT_SHA256`). Un autre certificat, même signé par une autorité reconnue, est refusé.

```sh
sudo mkdir -p /opt/integris-backup /etc/integris-backup /srv/integris-backup/repositories
sudo install -m 0644 deploy/backup/storage/compose.yml /opt/integris-backup/
sudo deploy/backup/storage/make-cert.sh                                   # clé et certificat, empreinte
install -m 0644 /etc/integris-backup/tls/server.crt deploy/backup/backup-server.crt
command -v htpasswd || sudo apt install apache2-utils                      # pour htpasswd
sudo install -m 0600 /dev/null /etc/integris-backup/htpasswd
sudo install -m 0600 /dev/null /etc/integris-backup/htpasswd-admin
sudo htpasswd -B /etc/integris-backup/htpasswd-admin integris-admin       # compte de la rétention (8.3)
cd /opt/integris-backup && sudo docker compose up -d
```

`make-cert.sh` affiche le sujet, `DNS:backup.latex.internal, IP Address:172.16.0.224`, la date
de fin (5 ans) et la ligne `BACKUP_CERT_SHA256=…`. Mettez cette ligne dans `inventory.env` ;
`deploy/backup/backup-server.crt` (public) et l'empreinte partent avec le kit (1.5) vers les 4
serveurs. Relancé, le script garde le certificat existant et réaffiche son empreinte.

**Fait le 3 décembre 2026** : le certificat public est commité (`deploy/backup/backup-server.crt`,
`O=Integris Cloud, CN=backup.latex.internal`, `DNS:backup.latex.internal, IP Address:172.16.0.224`,
valable jusqu'au 2 décembre 2031) et son empreinte est dans `inventory.env.example` :
`BACKUP_CERT_SHA256=bdcf8b08e58e0a3026192c3904ae4ed3195b5616cff9e2dfdb07b1737247403e`. Un
nouveau certificat (renouvellement, autre stockage) change les deux, puis `pin-cert.sh` sur
chaque serveur.

Pare-feu de latex-dev : `firewall-8443.sh`, lancé **par vous**, ajoute à la chaîne `input` de
sa table `inet latex` (politique `drop`) cette seule règle, avec retour arrière automatique
sauf confirmation depuis une nouvelle session ; seules les 4 adresses privées de la production
entrent sur 8443 :

```
ip saddr 172.16.0.220-172.16.0.223 tcp dport 8443 accept
```

Attendu : `sudo docker compose ps` montre `rest-server` et `rest-admin` « Up » ; `sudo ss -ltn`
montre `172.16.0.224:8443` et `127.0.0.1:8444`, rien d'autre de neuf. Le serveur REST n'écoute
pas sur l'adresse publique : même sans pare-feu, il n'y serait pas joignable.

**Sur chaque serveur de production** (Données maintenant ; Compilation en 4, Application en 5.1,
une fois `gen-secrets.sh` passé) :

```sh
sudo /opt/integris/deploy/backup/setup.sh
```

Il vérifie d'abord l'empreinte de `deploy/backup/backup-server.crt` (il s'arrête si elle n'est
pas celle de l'inventaire), affiche ce qu'il va faire, demande deux fois le mot de passe restic
(le **même** sur les 4 serveurs, 20 caractères au moins, jamais affiché), écrit `backup.env`,
`restic-password` et le certificat épinglé (`secrets/tls/backup-server.crt`), installe la
sauvegarde de chaque nuit, puis affiche une ligne `integris-<rôle>:$2y$…`. Ajoutez cette ligne
sur latex-dev, puis rechargez le serveur REST :

```sh
sudoedit /etc/integris-backup/htpasswd          # une ligne par serveur
cd /opt/integris-backup && sudo docker compose restart rest-server
```

Vérification depuis le serveur de production (par l'adresse privée de latex-dev, que son
pare-feu de sortie autorise sur 8443 seulement) :

```sh
curl -s -o /dev/null -w '%{http_code}\n' --cacert /opt/integris/deploy/secrets/tls/backup-server.crt https://backup.latex.internal:8443/
```

Attendu : `401` (le serveur répond, en TLS vérifié avec le certificat épinglé, et exige un
compte). Un délai dépassé : regardez sur latex-dev `sudo tcpdump -ni any tcp port 8443 -c 3`
pendant le `curl` ; la source doit être l'adresse privée du serveur (172.16.0.22x), sinon
signalez-le avant de toucher au pare-feu.

## 4. Serveurs de compilation (1 puis 2)

Pour `compile1` (puis la même chose pour `compile2` avec `<COMPILE2_PUBLIC_IP>`) :

```sh
scp compile.bundle.gpg <admin>@<COMPILE1_PUBLIC_IP>:   # 3.2, SHA-256 vérifié
ssh -t <admin>@<COMPILE1_PUBLIC_IP>
sudo /opt/integris/deploy/scripts/gen-secrets.sh compile1 --bundle /home/<admin>/compile.bundle.gpg
sudo /opt/integris/deploy/backup/setup.sh                  # 3.5 : ligne htpasswd pour latex-dev
sudo /opt/integris/deploy/compile/build-texlive.sh        # ~10 Go, 15 à 40 minutes, 25 Go libres exigés
sudo /opt/integris/deploy/ops/update.sh <tag>
sudo /opt/integris/deploy/ops/dc logs --tail 5 sandbox-proxy worker
```

Pas à pas, avec les contrôles et les résultats attendus : `deploy/ETAPE-8-compilation.md`. Avant de
tirer une image, `ops/egress-check.sh compile1` vérifie la sortie du pare-feu (root en HTTPS, rien
d'autre) ; une fois le worker lancé, `compile/check-compile.sh` vérifie les comptes du worker
(Redis et MinIO en TLS, bucket `projects` refusé), le bac à sable (gVisor, sans réseau, non root,
lecture seule) et le proxy ; sur data-latex, `data/previews-status.sh` suit les aperçus de la
galerie (lecture seule).

**Disque (59 Go)** : le système et Docker occupent environ 4 Go ; l'image TeX Live 9,2 Go (sa
construction demande jusqu'à 12 Go de plus, rendus ensuite) ; l'image du worker et la version
précédente moins de 2 Go ; le journal 1 Go au plus ; les bacs à sable travaillent en mémoire
(`tmpfs`). Il reste plus de 30 Go, assez pour reconstruire l'image TeX Live de l'année suivante à
côté de l'ancienne. Le nettoyage hebdomadaire (8.11) retire le reste.

Attendu : `worker.env` et `sandbox.env` écrits ; « OK : main.pdf produit dans le bac à sable
gVisor » ; « Version <tag> en place sur compile1 » ; dans les journaux, `sandbox proxy
listening`, puis deux lignes `worker connected to Redis` (files `compile` et `wizard-preview`).
Après `compile2`, effacez la copie du bundle sur votre poste : `rm compile.bundle.gpg`.

Le worker n'a **pas** le socket Docker : seul le conteneur `sandbox-proxy` (sans réseau, sans
secret) le voit, et il refuse tout ce qui n'est pas un bac à sable conforme à `sandbox.env`
(docs/spec.md, « Socket Docker des serveurs de compilation »). Vérification :

```sh
sudo /opt/integris/deploy/ops/dc exec worker docker run --rm alpine true
```

Attendu : `refused by the sandbox proxy: container name`. Risque résiduel accepté : le proxy
lui-même a l'accès au démon ; un worker compromis peut lancer des bacs à sable conformes (sans
réseau ni montage, en nombre limité) et arrêter les compilations de son serveur.

---

## 5. Serveur Application

### 5.1 Images et secrets (`deploy/ETAPE-7-app-latex.md`)

```sh
sudo /opt/integris/deploy/ops/registry-login.sh                     # jeton GHCR read:packages, invisible
sudo /opt/integris/deploy/ops/registry-login.sh --check <commit>    # les 3 images du commit
sudo /opt/integris/deploy/scripts/gen-secrets.sh app --bundle /home/<admin>/app.bundle.gpg
sudo /opt/integris/deploy/backup/setup.sh                  # 3.5 : ligne htpasswd pour latex-dev
```

`registry-login.sh` : un jeton GitHub « classic » limité à `read:packages`, dédié aux serveurs,
saisi deux fois sans écho ; Docker le garde dans `/root/.docker/config.json` (root, 600, encodé en
base64, pas chiffré). Pour couper l'accès : révoquez-le sur GitHub. Le serveur Données en a
besoin aussi (image `tools` des données initiales, 5.4).

`gen-secrets.sh app` : la phrase de passe du bundle, puis l'effacement du bundle, puis les
**secrets externes**, un par un, sous le nom qu'ils portent sur la plateforme Integris Cloud
(tableau dans `env/REQUIRED-VALUES.md`). Les secrets (clés, jetons, mots de passe, compte SMTP)
sont invisibles et demandés deux fois, les autres valeurs sont visibles ; tous les caractères
imprimables sont acceptés (apostrophe, guillemets, `$`, accent grave, barre oblique inverse, `#`,
espaces), seuls le retour à la ligne et les caractères de contrôle sont refusés, et chaque valeur
est écrite au format que Docker Compose relit à l'identique (`deploy/tests/env-files.sh`) ; après
chaque saisie, seule la longueur s'affiche ; une valeur vide est refusée ; un récapitulatif (noms et longueurs)
précède la confirmation et l'écriture (`api.env`, root 600). Relancé, il ne redemande que ce qui
manque (`--external`) ; `--replace <NOM>` en remplace un seul. `BETA_MODE=closed` est déjà réglé.

### 5.2 Ports, puis certificats Let's Encrypt

```sh
sudo /opt/integris/deploy/app/port-check.sh    # avant Nginx : 80 et 443 arrivent-ils jusqu'ici ?
sudo /opt/integris/deploy/app/init-certs.sh
```

`port-check.sh` répond un mot tiré au hasard sur 80 et 443 pendant 2 minutes au plus ; depuis
votre PC, `curl -m 5 http://102.204.24.220/` et `curl -m 5 http://102.204.24.220:443/` doivent
l'afficher. Pour `init-certs.sh`, attendu : deux certificats obtenus (`Successfully received
certificate`), « Configuration complète (HTTP et HTTPS) », puis le minuteur
`integris-certbot.timer` dans la liste.

### 5.3 Base de données, puis démarrage

```sh
sudo /opt/integris/deploy/ops/update.sh <tag>
```

Attendu : « Migrations de la base » (`All migrations have been successfully applied`),
redémarrage de `api`, `web`, `collab` (chacun `healthy`), puis la réponse de la vérification
publique, par exemple `{"status":"ok","database":true,"redis":true,"storage":true,"workers":2}`.
Tant que les serveurs de compilation ne sont pas installés, elle répond HTTP 503 avec
`"workers":0` : `update.sh` le signale (`ATTENTION`) sans échouer.

### 5.4 Données initiales et premier code d'invitation (serveur Données)

```sh
ssh -t <admin>@<DATA_PUBLIC_IP>
sudo /opt/integris/deploy/data/seed.sh <tag>
sudo /opt/integris/deploy/data/first-invite.sh EQUIPE-INTEGRIS 5
```

Attendu : `Plans: 4 ensured.`, `Templates: … uploaded`, puis « Code d'invitation
EQUIPE-INTEGRIS créé (5 utilisations) ». Les aperçus de la galerie se fabriquent ensuite tout
seuls sur les serveurs de compilation (quelques minutes).

### 5.5 Premières sauvegardes (les 4 serveurs)

Les minuteurs sont posés par `setup.sh` (3.5). Lancez une première sauvegarde à la main sur
chaque serveur, Données en premier :

```sh
sudo /opt/integris/deploy/backup/backup.sh
```

Attendu sur Données : dump PostgreSQL, miroir MinIO, `created restic repository` (premier
passage), `snapshot … saved`, contrôle d'un échantillon, puis « Sauvegarde terminée ».
`https://latex.integriscloud.com/api/health/backup` répond alors `{"status":"ok",…}`. Sur les
autres : « réglages de <rôle> », puis « Sauvegarde terminée ». La rétention se fait depuis votre
poste (8.3).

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

Suivez `deploy/monitoring/uptime-kuma.md` sur latex-dev (provisoire, comme les sauvegardes) :
Uptime Kuma dans Docker, interface sur `127.0.0.1:3001` seulement, ouverte par un tunnel SSH.
Vous créez vous-même le compte administrateur au premier accès. Il surveille
`latex.integriscloud.com`, `latex-files.integriscloud.com`, la santé de l'API, la sauvegarde de la
nuit et l'échéance du certificat.

latex-dev ne joint pas l'adresse publique de l'Application : Uptime Kuma la sonde par son
adresse privée, 172.16.0.220:443, sous les vrais noms (résolus vers 172.16.0.220 dans son seul
conteneur : TLS vérifie le bon certificat). Il ne voit donc pas le chemin public (DNS, traduction
d'adresse de l'hébergeur, accès depuis Internet) : ajoutez une **surveillance externe gratuite**
de ce chemin, décrite dans le même document.

## 7. Vérifications finales (dans l'ordre)

| Vérification           | Commande                                                                                                              | Attendu                                                                                                                 |
| ---------------------- | --------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| En-têtes du site       | `curl -sI https://latex.integriscloud.com/fr`                                                                         | 200, `strict-transport-security`, `content-security-policy`, `x-content-type-options: nosniff`, `x-frame-options: DENY` |
| Redirection HTTP       | `curl -sI http://latex.integriscloud.com/fr`                                                                          | 301 vers `https://`                                                                                                     |
| Domaine des fichiers   | `curl -sI https://latex-files.integriscloud.com/`                                                                     | 404, `x-robots-tag`, aucun `set-cookie`                                                                                 |
| Documentation OpenAPI  | `curl -sI https://latex.integriscloud.com/api/docs`                                                                   | 404                                                                                                                     |
| Webhook LigdiCash      | `curl -s -o /dev/null -w '%{http_code}\n' https://latex.integriscloud.com/api/payments/ligdicash/callback`            | 403 (GET refusé ; LigdiCash envoie un POST)                                                                             |
| Santé                  | `curl -s https://latex.integriscloud.com/api/health/ready`                                                            | `"status":"ok"`, `"workers":2`                                                                                          |
| Ports exposés          | depuis un poste hors liste d'administration : `nc -zv 102.204.24.221 5432` ; `nc -zv 102.204.24.220 22`               | délai dépassé (rien ne répond)                                                                                          |
| Réseau privé           | depuis une autre machine de 172.16.0.0/16 (**pas** latex-dev) : `nc -zv 172.16.0.221 5432` ; `nc -zv 172.16.0.222 22` | délai dépassé                                                                                                           |
| Isolement de latex-dev | 2.2, sur chaque serveur (compteurs et règles, sans connexion depuis latex-dev)                                        | `elements = { 172.16.0.224 }`, seul le 443 de l'Application en exception                                                |
| Bêta fermée            | ouvrir `/fr/signup` dans un navigateur                                                                                | champ « Code d'invitation », bandeau « Version bêta »                                                                   |
| Compilation            | créer un projet, compiler                                                                                             | PDF affiché, servi par `latex-files.integriscloud.com`                                                                  |
| Restauration           | 8.4                                                                                                                   | `Test de restauration : OK`                                                                                             |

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
   `sudo tar -xzf integris-kit.tar.gz -C /opt/integris --no-same-owner --exclude=deploy/secrets`, puis les droits du kit comme en 2.1
   (l'archive ne contient aucun secret : ceux du serveur restent en place ; chaque script du kit
   remet aussi ce dossier en 700).
2. Données : `sudo /opt/integris/deploy/backup/backup.sh --db-only` → « Sauvegarde terminée ».
3. Compilation 1, puis 2 : `sudo /opt/integris/deploy/ops/update.sh <tag>` → chaque worker finit
   ses compilations en cours (jusqu'à 10 minutes) avant de s'arrêter ; les jobs en attente
   restent dans la file.
4. Application : `sudo /opt/integris/deploy/ops/update.sh <tag>` → migrations, puis `api`,
   `web`, `collab` l'un après l'autre (environ 2 secondes de page de maintenance pour chacun ;
   l'éditeur se reconnecte seul).
5. Si le kit a changé `data/compose.yml` : Données, `sudo /opt/integris/deploy/ops/update.sh <tag>`.

`update.sh` n'enregistre la nouvelle version (`IMAGE_TAG`, et l'ancienne dans
`IMAGE_TAG_PREVIOUS`, dans `secrets/release.env`) qu'une fois ses images téléchargées : après un
téléchargement échoué, relancez simplement la même commande ; `status.sh` et `rollback.sh`
désignent toujours la version en place.

### 8.2 Revenir en arrière

Dans l'ordre inverse : Application, puis Compilation 1 et 2.

```sh
sudo /opt/integris/deploy/ops/rollback.sh          # version précédente (IMAGE_TAG_PREVIOUS)
sudo /opt/integris/deploy/ops/rollback.sh <tag>    # ou une version précise
```

Attendu : « Version <tag> en place », sans migration. En dernier recours seulement, restaurer la
base (8.5).

### 8.3 Sauvegardes

- **Quand :** automatiques chaque nuit sur les 4 serveurs : Données 02:30 UTC, Application
  02:35, Compilation 1 02:40, Compilation 2 02:45 (`systemctl list-timers integris-backup.timer`).
- **État :**
  - `sudo journalctl -u integris-backup -n 30` sur chaque serveur ;
  - la sonde « Sauvegarde de la nuit » d'Uptime Kuma passe au rouge après 26 heures sans succès
    sur Données.
- **Liste :** `sudo bash -c 'set -a; . /opt/integris/deploy/secrets/backup.env; restic snapshots'`.
- **Rétention, chaque semaine, depuis votre poste :** 7 quotidiennes, 4 hebdomadaires,
  6 mensuelles. Il faut `restic` sur le poste.

  ```sh
  bash deploy/backup/storage/prune.sh latex-dev --dry-run   # ce qui serait supprimé
  bash deploy/backup/storage/prune.sh latex-dev
  ```

  - `latex-dev` est l'alias SSH de votre poste. Il passe par **son propre agent SSH**
    (`IdentityAgent ~/.ssh/latex-agent.sock`, l'agent de GNOME refusant de signer) : à lancer
    avant le script, voir « Poste d'administration : agent SSH de latex-dev » dans
    `deploy/ETAPE-9-sauvegardes.md` (partie 8, lignes 23a à 23c, la commande de chaque semaine).

  - Le script ouvre un tunnel SSH vers le serveur REST local de latex-dev (`127.0.0.1:8444`).
  - Il demande le compte `integris-admin` (3.5) et le mot de passe restic. Ils restent sur votre
    poste : le déchiffrement s'y fait, pas sur latex-dev.
  - Il applique la règle aux 4 dépôts (`forget --prune`), puis relit 5 % des données de chacun
    (`check --read-data-subset=5%`).
  - Sans rétention, l'espace grossit d'environ la taille des changements de chaque jour. Surveillez
    `sudo du -sh /srv/integris-backup/repositories/*` sur latex-dev.

- **Depuis un serveur de production**, `restic forget` est refusé (ajout seul) : c'est voulu.

### 8.4 Tester la restauration (chaque mois)

```sh
sudo /opt/integris/deploy/backup/restore-test.sh
```

À lancer sur chaque serveur de production, qui relit son propre dépôt sur latex-dev. Le dernier
instantané est restauré dans `/srv/integris/restore-test`.

- **Données :** la base est chargée dans un PostgreSQL jetable **sans réseau**, puis comparée à
  la production. Attendu :
  - les deux lignes de comptes (utilisateurs, projets, paiements, audit) presque identiques ;
  - le nombre d'objets par bucket ;
  - le nombre de fichiers de réglages ;
  - puis `Test de restauration : OK`.
- **Les autres serveurs :** chaque fichier de réglages restauré est comparé à celui en place.
  Attendu : `N fichiers de réglages restaurés, 0 modifiés depuis`, puis `Test de restauration : OK`.

Le résultat est consigné dans `/var/log/integris-restore-tests.log`. Il faut au moins la taille
de la sauvegarde en espace libre.

### 8.5 Restaurer la production (dernier recours)

À décider avant d'agir : tout ce qui a été écrit depuis l'instantané est perdu.

Sur **Application** : arrêter ce qui écrit.

```sh
sudo /opt/integris/deploy/ops/dc stop api collab web
```

Sur **Données** : restaurer l'instantané choisi (`restic snapshots`), la base puis les fichiers.

```sh
sudo bash -c 'set -a; . /opt/integris/deploy/secrets/backup.env; restic restore <id> --target /srv/integris/restore'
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
sudo /opt/integris/deploy/ops/update.sh "$(sudo sed -n 's/^IMAGE_TAG=//p' /opt/integris/deploy/secrets/release.env)" --no-migrate
```

### 8.6 Renouveler le certificat interne (avant sa date de fin, 825 jours)

La clé de l'autorité n'existe plus : on en refait une. Sur data-latex,
`sudo /opt/integris/deploy/data/setup-data.sh --renew-tls` (nouvelle autorité éphémère, nouveau
certificat), puis `sudo /opt/integris/deploy/ops/dc restart` (quelques secondes d'interruption) et
`sudo /opt/integris/deploy/scripts/gen-secrets.sh data --bundles` : les bundles portent le
nouveau certificat de l'autorité. Sur app-latex et les workers, installez-le depuis le bundle
(3.2), puis redémarrez leurs services : l'ancien certificat n'y est plus reconnu.

### 8.7 Mises à jour du système

Les correctifs de sécurité s'installent seuls chaque nuit, **sans redémarrage**. Quand un noyau
ou une bibliothèque l'exige (`sudo needrestart -b`, ou le fichier `/var/run/reboot-required`),
redémarrez un serveur à la fois, la nuit : Compilation 1, Compilation 2, puis Données et
Application ensemble (interruption de quelques minutes, annoncée aux utilisateurs). Les
conteneurs repartent seuls (`restart: unless-stopped`).

### 8.8 Ajouter une adresse d'administration

Modifiez `ADMIN_IPS` dans `inventory.env`, réinstallez le kit, puis sur chaque serveur
`sudo /opt/integris/deploy/common/harden.sh <rôle>` (mêmes confirmations qu'en 2). Lancez-le
depuis une adresse déjà autorisée : il refuse d'appliquer un pare-feu qui couperait votre
session. Si votre adresse a déjà changé, suivez 8.12.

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
- **Console MinIO** : `ssh -L 9001:172.16.0.221:9001 <admin>@<DATA_PUBLIC_IP>`, puis https://127.0.0.1:9001
  (certificat interne), compte `integris-root` (`/opt/integris/deploy/secrets/minio.env`).
- **Sortir de la bêta** : `BETA_MODE=off` dans `/opt/integris/deploy/secrets/api.env`, puis
  `sudo /opt/integris/deploy/ops/dc up -d api`.
- **Pages légales** : les passages « À COMPLÉTER » sont dans `apps/web/messages/{fr,en}.json`
  (namespace `Legal`) ; la version définitive se livre comme une mise à jour.

### 8.11 Nettoyage de Docker et disque

Chaque dimanche à 04:00 UTC (`integris-docker-cleanup.timer`, sur les 4 serveurs) : les images
du kit autres que la version en place et la précédente (gardée pour `rollback.sh`), les images
sans nom, le cache de construction et les conteneurs arrêtés de plus d'une semaine. L'image TeX
Live et les données ne sont jamais touchées. À la main, avec `--dry-run` pour voir sans rien
supprimer :

```sh
sudo /opt/integris/deploy/ops/docker-cleanup.sh --dry-run
sudo journalctl -u integris-docker-cleanup -n 20
```

Attendu : l'espace libre avant et après ; une alerte « moins de 15 % du disque libre » si le
disque se remplit (alors `sudo docker system df` et `sudo du -sh /srv/integris/*`).

### 8.12 Secours : votre adresse a changé (console Proxmox)

SSH n'accepte que 102.180.94.121, deux fois : le pare-feu (`set admin` de nftables) et
`AllowUsers debian@102.180.94.121` (`05-integris-acces.conf`). Si votre adresse change (box
redémarrée, autre connexion), SSH ne répond plus, ni au pare-feu ni à sshd. On repasse alors par la
**console Proxmox** de la machine, qui ne passe ni par le réseau ni par SSH.

1. Notez votre nouvelle adresse (`curl -s https://ifconfig.me` depuis votre PC).
2. Ouvrez la console Proxmox de la VM (interface Proxmox de l'hébergeur → la VM → _Console_) et
   connectez-vous en `debian` avec son mot de passe (la console accepte le mot de passe même
   après le passage à la clé, 2.3).
3. Ouvrez SSH à la nouvelle adresse, sans toucher au reste (remplacez `NOUVELLE_IP`) :

   ```sh
   sudo nft add element inet integris admin '{ NOUVELLE_IP }'
   sudo sed -i 's|^AllowUsers .*|& debian@NOUVELLE_IP|' /etc/ssh/sshd_config.d/05-integris-acces.conf
   sudo sshd -t && sudo systemctl reload ssh
   ```

   Ces deux changements valent jusqu'au prochain redémarrage (pare-feu) ou au prochain
   `harden.sh` (les deux fichiers sont réécrits depuis l'inventaire).

4. Depuis votre PC, `ssh prod1` (ou le serveur concerné) doit répondre de nouveau.
5. Rendez-le durable : mettez la nouvelle adresse dans `ADMIN_IPS` de l'inventaire (votre poste),
   refaites l'archive du kit, installez-la, puis `sudo /opt/integris/deploy/common/harden.sh <rôle>`
   (8.8). Retirez l'ancienne adresse si elle ne sert plus.

En dernier recours seulement, si l'étape 3 échoue : `sudo nft flush ruleset` ouvre le pare-feu en
entier jusqu'au prochain redémarrage ou `harden.sh`. Faites l'étape 5 tout de suite après.

### 8.13 Réseau de l'hôte après Docker (remise en état d'app-latex et data-latex)

**Ce qui s'est passé** (relevé sur data-latex le 2 décembre 2026, sans doute pareil sur
app-latex) : le paquet Docker démarre `dockerd` dès son installation. Avec les kits antérieurs à
ce jour, `daemon.json` n'était posé qu'après l'installation. Ce premier `dockerd` a donc créé ses
tables iptables-nft (`ip filter` avec `DOCKER`, `DOCKER-FORWARD` et `FORWARD` en `DROP` ;
`ip nat` avec `MASQUERADE` de 172.17.0.0/16 ; `ip6 nat`) et le pont `docker0`. C'est la
quatrième `policy drop` observée avant le redémarrage. Le redémarrage a effacé les tables
(`/etc/nftables.conf` commence par `flush ruleset`, et `dockerd` repart avec `"iptables": false`).
En revanche, `docker0` revient à chaque démarrage tant que `daemon.json` n'a pas
`"bridge": "none"`.

Le kit pose désormais `daemon.json` **avant** le paquet Docker (et gVisor avant Docker sur la
compilation), avec `"bridge": "none"` : tous nos conteneurs sont en `host` ou `none`. Après
l'installation, `harden.sh` vérifie (`TEST réseau Docker`) :

- `nft list tables` ne montre que `inet integris`, ou en plus `inet f2b-table`, la table de
  fail2ban pour ses bannissements ;
- pas d'interface `docker0` ;
- aucun réseau Docker en pont ;
- `net.ipv4.ip_forward` vaut 0.

`ops/status.sh` (une fois les services en place) et `ops/docker-network-fix.sh --dry-run` refont
ce test.

**Remise en état sans redémarrer**, sur un serveur durci avec un ancien kit (app-latex,
data-latex), une fois le kit à jour installé :

```sh
sudo /opt/integris/deploy/ops/docker-network-fix.sh <rôle> --dry-run   # état actuel, rien ne change
sudo /opt/integris/deploy/ops/docker-network-fix.sh <rôle>             # « oui » pour appliquer
```

Le script :

1. pose le `daemon.json` du kit ;
2. redémarre Docker ;
3. supprime `docker0` ;
4. si une autre table que celles du kit et de fail2ban est présente, recharge
   `/etc/nftables.conf` (le pare-feu déjà confirmé, précédé de `flush ruleset` : l'état
   d'après un démarrage) et relance fail2ban ;
5. lance le `TEST réseau Docker`.

Les sessions SSH ouvertes continuent. Aucun conteneur ne tourne encore sur ces serveurs.
Plus tard, `live-restore` les garderait en marche pendant le redémarrage de Docker.

**Ou par un redémarrage contrôlé** :

1. `sudo install -m 0644 /opt/integris/deploy/common/docker/daemon.json /etc/docker/daemon.json` ;
2. `sudo systemctl reboot` ;
3. au retour, `sudo /opt/integris/deploy/ops/docker-network-fix.sh <rôle> --dry-run`, qui doit
   afficher `TEST réseau Docker : … OK` sans rien changer.

### 8.14 Recharger le pare-feu seul (changement des règles ou de l'inventaire)

Après une modification de `common/nftables/*.nft.tmpl` ou d'une adresse de l'inventaire (par
exemple `SMTP_RELAY_IP`), sans relancer tout `harden.sh` : gardez une seconde session SSH ouverte,
puis sur le serveur concerné :

```sh
sudo /opt/integris/deploy/common/firewall-reload.sh <app|data|compile1|compile2> --dry-run
```

```sh
sudo /opt/integris/deploy/common/firewall-reload.sh <app|data|compile1|compile2>
```

Le script produit les règles, les teste (lignes `TEST`, identiques à celles de `harden.sh`), les
vérifie par `nft -c`, puis les applique avec retour automatique aux anciennes règles au bout de
2 minutes : confirmez depuis une **nouvelle** session SSH, comme pour `harden.sh`. Rien d'autre
n'est modifié.

### 8.15 SSH de latex-dev limité à votre adresse

latex-dev porte les sauvegardes, le compte de rétention et la supervision : son port 22 n'est
ouvert qu'à 102.180.94.121 (décision du 3 décembre 2026, **appliqué et confirmé le même jour**,
kit `8109fff`). `firewall-ssh.sh`, lancé **par vous**
sur latex-dev depuis la copie de travail du kit, remplace dans la chaîne `input` de sa table
`inet latex` la ligne `tcp dport { 22, 80, 443 } accept` par :

```
ip saddr 102.180.94.121 tcp dport 22 accept
tcp dport { 80, 443 } accept
```

Rien d'autre ne change : 80 et 443 (test-latex), 8443 (sauvegardes), la boucle locale
(`pnpm dev`), les sessions déjà ouvertes et les tables de Docker. SSH par IPv6 se ferme avec
(latex-dev n'a pas d'adresse IPv6 publique). Contrairement à `firewall-8443.sh`, la confirmation
est une **commande séparée**, lancée depuis une **nouvelle** session SSH :

```sh
sudo deploy/backup/storage/firewall-ssh.sh --dry-run    # ce qui changerait, rien n'est appliqué
sudo deploy/backup/storage/firewall-ssh.sh              # applique ; retour automatique dans 2 minutes
sudo deploy/backup/storage/firewall-ssh.sh --confirm    # depuis une NOUVELLE session : garde et enregistre
sudo deploy/backup/storage/firewall-ssh.sh --rollback   # remet tout de suite les règles précédentes
sudo deploy/backup/storage/firewall-ssh.sh --status     # lecture seule
```

- Le script s'arrête si aucune session SSH ouverte ne vient de 102.180.94.121 (vous ne vous
  connectez pas depuis cette adresse), ou si le fichier produit change autre chose que cette
  ligne.
- `--confirm` refuse s'il ne voit aucune session SSH ouverte **depuis** l'application, ou si le
  délai de 2 minutes est passé (les règles précédentes sont alors déjà revenues ; relancez).
- Une fois confirmé : `/etc/nftables.conf` enregistré, l'ancien gardé dans
  `/etc/nftables.conf.avant-ssh`. `test-latex (Nginx local) : HTTP 401` est le résultat attendu
  (authentification de la préversion : Nginx répond).
- La ligne « en écoute » ne montre que les ports que le pare-feu concerne ou que latex-dev sert
  (22, 80, 443, 3000, 4000, 1234, 8443) : 127.0.0.1:3001 (Uptime Kuma) et 127.0.0.1:8444
  (`rest-admin`), sur la boucle locale, n'y figurent pas.
  `ss -Htln | grep -E ':(3001|8444) '` les montre.

**Avant de l'appliquer**, vérifiez que vous pouvez vous connecter à la **console Proxmox** de
latex-dev (interface Proxmox de l'hébergeur → la VM → _Console_, compte `debian` et son mot de
passe) : c'est le seul accès si votre adresse change.

**Secours par la console Proxmox** (la console ne passe ni par le réseau ni par SSH) :

- Dans les 2 minutes suivant l'application : rien à faire, les règles précédentes reviennent
  seules ; ou, tout de suite :
  `sudo ~/integris-kit-<commit>/deploy/backup/storage/firewall-ssh.sh --rollback`.
- Après la confirmation, pour rouvrir SSH à toutes les adresses **jusqu'au prochain
  redémarrage** (aucun guillemet à taper, utile si le clavier de la console est mal configuré) :

  ```sh
  sudo nft insert rule inet latex input tcp dport 22 accept
  ```

- Pour revenir **durablement** aux règles d'avant (8443 compris) :

  ```sh
  sudo cp /etc/nftables.conf.avant-ssh /etc/nftables.conf && sudo nft -c -f /etc/nftables.conf && sudo nft -f /etc/nftables.conf
  ```

- Si votre adresse a seulement changé (`curl -s https://ifconfig.me` depuis votre PC), mettez la
  nouvelle à la place (remplacez `NOUVELLE_IP`) :

  ```sh
  sudo sed -i 's/ip saddr 102.180.94.121 tcp dport 22/ip saddr NOUVELLE_IP tcp dport 22/' /etc/nftables.conf && sudo nft -c -f /etc/nftables.conf && sudo nft -f /etc/nftables.conf
  ```

  puis signalez-la-moi : l'adresse est écrite dans `firewall-ssh.sh` (`ADMIN_IP`) et dans
  `inventory.env.example` (`ADMIN_IPS`).

`sudo nft list chain inet latex input` montre les règles chargées. Ne lancez jamais
`nft flush ruleset` sur latex-dev : il effacerait aussi les règles de Docker (test-latex).
